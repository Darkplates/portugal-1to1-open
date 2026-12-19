# W17 — Alentejo and Algarve landmarks

The module contains **36 new procedural landmarks**, including the required
southern sites and two additional monuments, the Igreja da Misericórdia de Tavira
and Forte de São Sebastião. The gallery also includes the two verified national
models. The research table records published dimensions, estimated heights,
construction periods and source URLs. [Research](RESEARCH.md)

The builders follow OSM plans with instanced masonry details, arcades, roofs and
crown profiles. Cliffs and caves use cut and layered meshes. Four quality presets
adjust tessellation and ornament. Repeated arches share primitive geometry.
Materials use W10's procedural canvases and the shared `uNight` uniform. Regional
stone, masonry and sand use added procedural canvases. The Wave 2 sky service
supplies wetness, fog, cloud shadows and aerial perspective when present.

## Public API

```js
// registry.js, worker-safe
export const LANDMARKS;
// Read-only [{ id, name, lat, lon, radius, rotationDeg, mode, heightRef,
//              heightM, notes, match: { names }, osmIds: number[] }]

// index.js, main thread
export { LANDMARKS };
export function createLandmark(id, ctx); // THREE.Group
export function disposeLandmark(object); // void
export function countTriangles(object); // number, including instances

// plugin.js, main thread
export default { id: 'landmarks-sul', order: 70, selftest(ctx) };
// selftest(ctx) => { ok: boolean, triangles: number[] }
```

`ctx.THREE` supplies the r170 namespace. The constructor reads optional
`ctx.settings.quality`, `ctx.uniforms.uNight` and `ctx.services.sky`. It defaults
to high quality and day. Unknown IDs throw `RangeError`. The unrotated root is
caller-owned. Remove it from the scene before disposal. The engine's landmark
adapter discovers the registry through `client/plugins.js` and retains ownership
of visibility and resources in the game. Place the root at the survey anchor with
`rotation.y = -rotationDeg * Math.PI / 180`. Sample terrain at the anchor for
`heightRef: 'ground'` and place at absolute zero for `'sea'`. Heights and radii
are in metres. Quality is read when a model is created.

`osmIds` contains signed OSM building IDs with negative relation IDs. Other
features used for placement are preserved in `survey-data.js` as `parts`, with
their type and ID, local X/Z and relative Copernicus open-ground height. Raw PBF
way references have type `w`. Build the same survey again using the commands below.
The layouts select archaeological features and building parts by their local OSM
names, IDs or Wikidata tags. Visible geometric details use heritage inventories
and working dimensions where full elevations were unavailable.

## Run

From the repository root with Node 24:

```powershell
node --test test/landmarks-sul/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landmarks/sul/preview.html`. The dropdown includes all
38 gallery entries. It supports the four detail presets, a 1.8 m figure, orbit
controls, camera focus on the figure, day/night and an instance-aware triangle
count. It uses the project import map for three.js r170. Use `?selftest=1` for
the three-scene WebGL smoke check, which prints `SELFTEST OK` or details the
failure. Use `?tiles=1` to request the selected landmark's L0 terrain. With the
flat Lisbon slice, southern requests fall back to the gallery surface.

```powershell
node client/landmarks/sul/survey.mjs 38.572632 -7.907103 80 Q737441
node client/landmarks/sul/raw-survey.mjs --write
node client/landmarks/sul/generate-survey.mjs --write
```

The last two commands regenerate the owned geometry files from the local PBF,
feature buckets and terrain store. Without `--write` they print their output.
The normal models load the resulting JavaScript data with no terrain-store or
PBF dependency at runtime.

## Verification

- Node 24.19.0 on Windows passed **41/41** W17 tests. The combined W17, W07/W26
  and W10 run passed **98/98** in **1.608 seconds** without skips. The W17 tests
  built each of the 36 models in all four presets, inspected CPU geometry and
  transforms, checked the ±10% envelope against the dimensional references and
  exercised night uniform bindings and W26 registry discovery. They also checked
  the two bridge spans, the 95 deterministic menhirs and the open Benagil skylight.
- Local bucket validation resolved **81 distinct feature references**, including
  **31 building replacements**. Regeneration reproduced the **46,478-byte**
  survey module and the **2,186-byte** raw-way module from the inputs on disk.
  The raw survey resolves Almendres way 312396995, Água de Prata ways 352101521
  and 352101524 and Guadiana bridge outline 553240037. Those ways are omitted
  from the W01 buckets, so the suite checks the extracted references separately.
- W09 served **13 owned gallery assets** with HTTP 200 and bytes identical to
  disk. The flat slice returned a gzip-compressed Lisbon tile and a 404 for the
  sampled southern request. All owned JavaScript passed `node --check`.
- CPU geometry measurements use W10's headless adapter. The test can use an
  existing local three.js ESM build via `PT1TO1_TEST_THREE`. Shader compilation,
  actual WebGL rendering, a full southern bake and GPU frame rate remain
  unverified. Several historic heights are working estimates, as marked in
  RESEARCH.

| Landmark, high preset | Triangles | Material count | Batches | Envelope |
| --- | ---: | ---: | ---: | ---: |
| Sé de Évora | 10,384 | 4 | 33 | 44.70 m |
| Aqueduto da Água de Prata | 12,668 | 2 | 7 | 13.04 m |
| Aqueduto da Amoreira | 18,944 | 2 | 9 | 31.06 m |
| Barragem de Alqueva | 1,636 | 2 | 3 | 96.00 m |
| Castelo de Silves | 6,764 | 3 | 3 | 16.28 m |
| Algar de Benagil | 2,680 | 2 | 3 | 27.99 m |
| Mercado de Loulé | 20,112 | 4 | 24 | 15.25 m |
| Ponte Internacional do Guadiana | 3,348 | 2 | 3 | 100.50 m |

## Corrections to wave-1 registry

| W10 entry | Verified comparison | Suggested correction |
| --- | --- | --- |
| `templo-romano-de-evora` | Building 92158127 (Q737441) is centred at **38.57263462, −7.90733941**, 20.60 m west of the existing anchor in projected distance. The inventory location is within 2 m of the OSM centroid. The 23.59 × 13.58 m surveyed podium has a local-X long-axis yaw of 59.6° modulo 180°. W10's long axis is local Z and its six-column end is −Z. | Use the surveyed centroid, `rotationDeg: -30.4`, `osmIds: [92158127]` and retain the 26 m search radius. A rebake should suppress the surveyed temple footprint. Keep the published and mapped podium sizes visible when aligning the model. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70489) |
| `farol-do-cabo-de-sao-vicente` | OSM node 199182482 (Q9300521) places the tower at **37.02291048, −8.99652137**. The anchor is 45.58 m away and the rotated W10 tower centre is 50.08 m away. Way 156529305 is the primary compound building and spans 51.28 × 43.11 m with long-axis yaw 124.83° modulo 180°. AMN and OSM both give 28 m, compared with W10's 24 m. | For the existing local tower offset and −18° yaw, move the root to **37.02285402, −8.99655822**. For a rebuilt compound, set the tower anchor directly at the OSM node, use the surveyed shell and align its long axis at about −55.17° modulo 180°. Add `osmIds: [156529305]` and use about 65 m radius for the legacy root so it covers the measured shell. Adjust the tower to 28 m and check its base against the coastal DEM, where the 16 m open estimate is affected by the cliff edge. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx) |

The Wave 1 source files are frozen. The national entries in the gallery are
the existing W10 models with their original dimensions.

## Integration requests

- In `pipeline/bake/inputs.js`, load `client/landmarks/sul/registry.js` beside
  the national registry, preserve `osmIds`, and match a building's signed ID
  against the registry before the existing name-and-radius fallback. Use
  explicit-ID matching for entries that declare a non-empty ID list. Republish
  the place index and the affected tiles so the regional entries are searchable
  and the generic rendering suppresses their replacement buildings. The current
  W26 loader discovers the models, while the current baker loads W10 only.
- Validate the anchor tile lifetime for the long aqueducts and Guadiana bridge.
  W26 currently mounts a model with the L0 tile containing its anchor. Sector
  loading can hide the ends before the rest of the feature leaves view.
- At Benagil, the visual mesh includes the skylight and entrances. A terrain and
  collision cutout is needed to expose the chamber in the streamed world.
  Coordinate this with the ground and ocean modules. Check DTM overlap at the
  Ponta da Piedade stacks, the Cape lighthouse base and the Marvão crag.
- Check the road-to-crest fit at Alqueva and road-to-deck grade at the Guadiana
  bridge before a final regional bake. The modelled decks and reservoir wall
  provide structural meshes, and the engine owns road alignment and traversal.

## Known limitations

The long aqueduct models show approximately **1,253 m** of Água de Prata and
**1,180 m** of Amoreira. The complete conduits extend beyond those exposed
stretches. Monsaraz uses the baked village houses behind its bespoke walls.
Arch profiles, architectural ornament, interior features and local rock
surfaces are stylised. São Francisco depicts the attached Capela dos Ossos
volume and door. Interior access, terrain collision and bridge physics remain
world-level work. Mounted roots retain the quality used at creation until
remounted.

Geometry bearings and anchor elevations inherit the coverage of the local
datasets. Projected footprints, measurement scripts and source IDs allow the
placement to be checked independently of model silhouette.

Enum requests: none.

## Wave 4

W41 adds 40 exterior landmarks in Alentejo and Algarve, bringing the southern
registry to 76. The gallery offers 78 entries including the two national
models, with a separate Wave 4 menu group. The added models reuse W10's
procedural materials, shared night uniform and instanced detail. The catalogue
includes terrain-following fortifications, lighthouses, archaeological and civic
sites, and building ensembles in Carvoeiro, Vila Real de Santo António and
Querença. [Dimensions, dates, architectural details and source links](RESEARCH.md#wave-4)

The existing `registry.js` and `index.js` interfaces above serve both tiers.
`wave4-registry.js` also exports `WAVE4_LANDMARKS`, the read-only array of 40
new records with the same schema. The generated `wave4-survey.js` exports
`WAVE4_SURVEY`, keyed by landmark ID. Each value carries the anchor latitude,
longitude, yaw, sampled elevation, search radius and named parts. Each part
has a signed `osm: [type, id]` reference, `center` and `box` coordinates,
`yaw`, `width`, `depth` and `rings`. Its spatial coordinates are
`[localX, localZ, relativeY]` in metres. Polygon holes, open line paths and point
markers use the same local frame.

The generator resolves exact v2 feature references from the local extract.
Anchors are centroids of the primary feature, including point markers where
available. Yaw uses the primary feature's minimum-area bounding rectangle.
Elevations match the v2 L0 triangle sampler, with Copernicus open-ground
sampling when an individual tile is absent. Only selected building parts
become bake replacements. In Lagos the church marker falls in a composite
building outline, so its body and belfries are a working overlay, and the
larger block keeps its existing footprint. In Moura the three mapped ruin
footprints remain roofless, and the Convento do Carmo keeps its own footprint.

### Run and verification

```powershell
node --test test/landmarks-sul/
node --test test/landmarks-sul/ test/landmarks/landmarks.test.js test/engine/ test/bake/
node client/landmarks/sul/generate-wave4-survey.mjs --write
node server/server.mjs --host 127.0.0.1 --port 0 --tiles data/tiles-v2
```

Open `/landmarks/sul/preview.html` on the printed port. Use `?id=foia` or
another ID for direct selection, `?tiles=1` for the baked anchor terrain,
and `?selftest=1` for seven WebGL scenes including Serpa, Peneco,
Vila Real de Santo António and Santa Maria. The controls retain the 1.8 m
scale figure, four quality presets, orbit, night lighting and live triangle
counts.

- On 2026-12-04 in the Windows workspace, the starting suite passed 41
  tests. The final combined suite passed 184 tests in 18.464 s with no skips
  or failures, including 84 southern tests. The southern suite measures
  all 76 models at all four presets and checks the ±10% reference envelope,
  finite transformed geometry, material budgets, night binding, registry
  discovery, exact-ID matching and Serpa's open centre.
- The survey test matched 183 v2 feature references and 2,639 coordinates.
  Maximum horizontal round-trip error was 0.0073 m. The bake loader matched
  all 99 replacement IDs. Regeneration reproduced the 83,624-byte survey in
  1.517 s with SHA-256
  `322f1cd65d3bd3a28cb00992420b60128bb9531f1a365eff38429c5d4baf4dff`.
- A read-only in-memory bake checked the L0 anchor tile, landmark string
  and `BF.LANDMARK` on real L0 and L1 footprints after a PTT1 round trip.
  The four cells covered Guadalupe (1 replacement, 0.903 s), Carmo (1,
  2.794 s), Elvas (1, 5.149 s) and Carvoeiro (17, 2.548 s). Timings are
  wall-clock samples with other Wave 4 jobs active.
- The local game server served 12 gallery files byte-for-byte and all 40
  v2 anchor tiles decoded at the expected L0 coordinates. All 23 owned
  JavaScript and ESM scripts passed syntax checks. No browser rendering or
  GPU timing was measured.

The following geometry counts were taken on 2026-12-04 at about 15:20 UTC
in Node 24.19.0 using the existing headless adapter and daylight
(`uNight.value = 0`). They include instances. At high, the 36 original
models account for 190,880 triangles and the 40 new ones add 102,911 when
enumerated together. The added totals at low, medium and ultra are 84,407,
89,659 and 104,039. Évoramonte peaks at 11,132 triangles in high and ultra.
Carvoeiro peaks at 55 batches. These are geometry counts for separate
gallery builds. Live frame costs depend on tile visibility and the GPU.

| Landmark ID | High triangles | Materials | Exact replacement IDs |
| --- | ---: | ---: | --- |
| `castelo-de-evoramonte` | 11,132 | 3 | 645954710 |
| `castelo-de-arraiolos` | 3,710 | 4 | 777307920, 777307915, 445246735 |
| `castelo-de-moura` | 2,024 | 3 | 489778510, 1303686031, 1316922165, 957053024, 957053025, 957053026 |
| `muralhas-e-aqueduto-de-serpa` | 4,632 | 2 | -20803577 |
| `castelo-de-santiago-do-cacem` | 9,344 | 2 | 1344477979, 1344477980, 1344477981, 1344477982, 1344477983, 1344477985, 1344477986, 1344477988, 1344477989 |
| `castelo-de-alcacer-do-sal` | 1,575 | 4 | -7230305, 1564508269, 1564508268, 506195759 |
| `fortaleza-de-juromenha` | 3,216 | 3 | none |
| `se-de-portalegre` | 3,486 | 4 | -12538736 |
| `ermida-de-sao-bras-evora` | 1,972 | 3 | 627027059 |
| `praca-da-republica-elvas` | 551 | 3 | none |
| `se-de-elvas` | 1,746 | 4 | -10286403 |
| `forte-de-sao-clemente` | 1,070 | 4 | -10619288 |
| `anta-grande-do-zambujeiro` | 510 | 2 | 488481886 |
| `muralhas-de-lagos` | 6,648 | 3 | 92964080 |
| `igreja-de-santo-antonio-lagos` | 1,466 | 4 | none |
| `mercado-de-escravos-lagos` | 623 | 4 | 96585011 |
| `zona-ribeirinha-de-portimao` | 1,540 | 3 | none |
| `igreja-matriz-de-portimao` | 1,852 | 4 | 99359322 |
| `foia` | 952 | 3 | none |
| `falesia-do-peneco` | 2,404 | 4 | 1358647321 |
| `torre-do-relogio-albufeira` | 1,803 | 3 | 1349503625 |
| `enseada-do-carvoeiro` | 7,359 | 4 | 491825395, 491825396, 491825398, 1332068836, 1332068837, 1332068838, 1332068839, 1332068842, 296318718, 296318719, 1529212048, 1529212049, 1529212054, 1529212055, 1529212056, 1529212057, 1529212058 |
| `farol-de-alfanzina` | 834 | 4 | 156542521 |
| `igreja-do-carmo-faro` | 2,491 | 4 | 295463814 |
| `capela-dos-ossos-faro` | 358 | 4 | 1270587542 |
| `porta-nova-faro` | 104 | 2 | none |
| `farol-do-cabo-de-santa-maria` | 1,766 | 3 | 1117354273 |
| `igreja-matriz-de-cacela-velha` | 1,625 | 4 | 132676390, 1369706121 |
| `forte-de-cacela-velha` | 644 | 3 | 132676392 |
| `praca-marques-de-pombal-vrsa` | 5,873 | 4 | 285873597, 263077464, 282223541, 282223539, 282320645 |
| `fontes-de-alte` | 384 | 4 | none |
| `largo-da-igreja-de-querenca` | 2,258 | 4 | 371937131, 371937262, 372005157 |
| `castelo-de-noudar` | 5,628 | 3 | 338652993, 812748156, 812748157, 812748158, 812748159, 812748160, 812748161, 812748162, 812748163, 812748164, 812748165, 812748166, 812748167 |
| `castelo-de-viana-do-alentejo` | 3,475 | 4 | 116949139, 923157414, 1552182344, 1010522466, 1010522467, 1010522468, 1010522469, 1010522470 |
| `castelo-de-paderne` | 648 | 2 | 449383723, 449383725, 449383724 |
| `castelo-de-loule` | 1,644 | 3 | -7233032 |
| `igreja-matriz-de-alvor` | 1,905 | 4 | 1138656030, 1138656029 |
| `ermida-de-nossa-senhora-de-guadalupe` | 473 | 3 | 322219547 |
| `castelo-de-tavira` | 2,424 | 2 | 1347026222, 1347026225, 1578263176, 1578263071 |
| `farol-da-ponta-da-piedade` | 762 | 4 | 94834690 |

### Integration requests

- Republish the affected cells and place index in the planned Wave 4 national
  bake. The v2 check exercises terrain and reads existing tiles, while the
  in-memory bake confirms the new exact replacement flags on sample cells.
- Inspect the transition between procedural and baked terrain at Peneco,
  Portimão's quays and both Carvoeiro cliff faces. Use the same L0 terrain
  datum if generating a new survey after a terrain revision. The Peneco
  model supplies the visible beach portal. Traversal into the cliff still
  depends on the streamed terrain and collision.
- Check the anchor lifetime for the Lagos wall circuit and the two springs
  at Alte. The engine mounts by the anchor tile. Where a surveyed curtain
  overlays a generic line wall, coordinate exact line suppression with Ground
  while retaining route and collision data.
- Run the gallery's WebGL self-test on the integration host. Working
  elevations, exterior ornament, the Lagos composite-footprint overlay and
  the interfaces with the surrounding scene still need visual review.

### Enum requests

None.

## Wave 7

The southern register grows from 76 to 88 entries. The 12 additions appear in
ranked order below and under **Wave 7 landmarks** in the gallery. The prior
sites checked against the brief and the new sources are listed in
[RESEARCH.md](RESEARCH.md#wave-7).

The existing `createLandmark(id, ctx)`, `disposeLandmark(object)`,
`countTriangles(object)` and `LANDMARKS` interfaces include the new models.
`wave7-survey.js` exports `entries` and `layouts`, with one layout per ID.
Each generated record adds OSM `sourceRefs` as `[type, id]` pairs, exact building
`osmIds`, exact modelled `lineIds` where applicable, the v4 anchor elevation
`groundM`, and `rebakeCells` as `zone/bx/by` strings. Layout parts retain the
projected footprint or line in `[localX, localZ, relativeHeight]` metres and
the corresponding v3 bare-ground reading. Bearings are clockwise from grid
north for local +Z, which is equivalent to the engine's existing
`rotationDeg = bearing - 180` convention.

```powershell
node client/landmarks/sul/wave7-survey.mjs --write
node --test client/landmarks/sul/wave7.test.js
node server/server.mjs --host 127.0.0.1 --port 0 --tiles data/tiles-v4
```

The generator rebuilds both regional files. Omit `--write` for standard output.
The Node test covers both regions and checks every preset, every source reference
and exact-ID bake resolution. On the printed port, the standalone gallery is
`/landmarks/sul/preview.html`. Use `?id=palacio-de-estoi` for direct selection,
`?tiles=1` for the baked anchor tile and `?selftest=1` for a WebGL smoke check
that includes every Wave 7 model.

### Measurements and browser views

The new southern models resolved 64 OSM references and 536 surveyed vertices.
Maximum horizontal round-trip error was 0.00713 m. The final Wave 7 suite
passed 27 of 27 tests in 12.16 s on Node 24.19.0 with other workers active.
The loopback game server delivered ten gallery assets byte-for-byte and all
three requested v4 tiles decoded. A real in-memory bake of all
12 replacement-building cells across the two regions found all 46 replacements
at L0 and 33 at L1. Every emitted replacement retained both its landmark string
and `BF.LANDMARK` after a codec round trip. In a separate three-cell check, all
12 modelled lines kept their landmark tags after encoding and decoding.
All 24 model anchors decode from both v3 and v4. The southern reference-height
tests passed for all 88 models. Triangle counts come from the headless geometry
adapter and include instances. Each model starts from zero bespoke triangles
in the prior client.

The full test entry point run passed 1,342 of 1,359 tests in 123.62 s, with 16
failures and one skip. One southern, 13 island, one Centro and one Lisboa
legacy test assume the older registry counts or layout maps. The individual
southern height checks and the Wave 7 survey and geometry checks pass.

Use the integrated client in manual mode, date 2026-06-21, local time 15:00,
High quality, time scale 0, and a 67° field of view. Call
`__game.teleport(lat, lon)`, step until L0 is ready, then set the player to fly.
For each row, set the camera to the listed `u, v, h` in metres. Convert the
camera position from model-local horizontal offsets to zone metres using
`E = anchorE + u*cos(r) - v*sin(r)` and
`N = anchorN - u*sin(r) - v*cos(r)`, with `r = rotationDeg * PI / 180`.
Use absolute `player.h = h`, with
`player.yaw = Math.atan2(E - anchorE, anchorN - N)` and
`player.pitch = Math.atan2(targetHeight - h, Math.hypot(u, v))`.
Aim around the midpoint of the principal object above the anchor, then call
`__game.step(1, 0)`. For the two large ensembles at
Marinha and Montemor, pan along the remainder of the model from that starting
view. The table gives the viewing setup and surveyed anchors rather than
measured display results.

| Landmark | Teleport `lat, lon` | Fly camera `u, v, h` | `rotationDeg` | Triangles Low / Medium / High / Ultra |
| --- | --- | --- | ---: | --- |
| Praia da Marinha | `37.08911805, -8.41425996` | 5, 160, 52 | −24 | 492 / 492 / 820 / 820 |
| Cais Palafítico da Carrasqueira | `38.41273009, -8.75695537` | −12, 160, 37 | 135 | 2,172 / 2,172 / 7,920 / 7,920 |
| Algar Seco — A Boneca | `37.09275470, -8.46582849` | 17, 45, 33 | −18 | 471 / 471 / 697 / 697 |
| Palácio de Estoi | `37.09667122, -7.89540518` | 0, 62, 136 | 22 | 2,714 / 2,714 / 3,794 / 3,794 |
| Cemitério das Âncoras do Barril | `37.08677447, -7.66143826` | 0, 52, 22 | −33 | 3,024 / 4,032 / 7,296 / 7,296 |
| Aldeia e Cais da Culatra | `36.99478626, -7.84144441` | 22, 177, 45 | 170 | 1,917 / 1,917 / 2,013 / 2,013 |
| Ruínas Romanas de Milreu | `37.09503925, -7.90367461` | −20, 95, 105 | 86 | 612 / 612 / 740 / 740 |
| Castelo de Montemor-o-Novo — Torres | `38.64328258, -8.21635211` | 0, 118, 323 | −143 | 488 / 512 / 688 / 688 |
| Aldeia e Cais da Armona | `37.02309340, -7.80617982` | −12, 103, 23 | 173 | 1,652 / 1,652 / 1,652 / 1,652 |
| Ruínas Romanas de Tróia | `38.48614085, -8.88477663` | −22, 138, 49 | −156 | 1,044 / 1,044 / 1,332 / 1,332 |
| Convento da Conceição — Beja | `38.01389446, -7.86298696` | 0, 67, 315 | 167 | 1,500 / 1,500 / 1,692 / 1,692 |
| Mina de São Domingos — Central Elétrica | `37.67033560, -7.49754640` | 55, 204, 194 | 132 | 446 / 446 / 494 / 494 |

### Integration requests

- Republish the place index and these nine mainland L2 cells as part of the
  next bake. Signed IDs include negative OSM relations. The old v3 and v4 tiles
  remain readable.

  | Landmark | L2 cells `zone/bx/by` | Exact building IDs |
  | --- | --- | --- |
  | Carrasqueira | `0/-7/-17` | 1126645665, 1126645666, 1126645668, 1126645670 |
  | Estoi | `0/2/-35` | −7522537 |
  | Culatra | `0/3/-37` | 237878527, 266381604, 515785148, 1119149322, 1119149323, 1119361951, 1119361973, 1119361974, 1119361976 |
  | Milreu | `0/2/-35` | 433023403, 521588341, 519737118, 519767631, −10625611, 519767633 |
  | Montemor-o-Novo | `0/-1/-14` | 488730961, 488730963, 977592345 |
  | Armona | `0/3/-36` | 519772353, 660000544, 660000567, 660000568, 667762372, 1451478031, 1451478032 |
  | Tróia | `0/-8/-16`, `0/-9/-16` | 676277192, 676277190, 284416898, 676277189, 676277180 |
  | Beja | `0/2/-23` | −22318773 |
  | São Domingos | `0/6/-28` | 184063479, 184063491, 184063508, 184063511 |

- In v4 L0 `0/0/-107/-272`, ways 284433004 and 284433016 encode at
  5.09–5.78 m while the custom plank top is at 1.65 m. Way 284433013 grades
  from 0.81 to 5.78 m. Use the registry's exact `lineIds` to mask the
  corresponding generic visible spans when the landmark is mounted, and retain
  their graph. Ground should review the remaining nearby timber footways and
  walkway collision before the next regional bake.
- Visually check the rock-to-terrain seams at Marinha and Algar Seco. The two
  Boneca apertures exist in the custom mesh, while a traversable entrance also
  requires a ground and collision cutout.
- The legacy southern registry test in `test/landmarks-sul/index.js` asserts
  76 entries and knows only the first two survey tiers. Update that fixture to
  scope its old catalogue assertions to those tiers or include the third survey.
  Run the WebGL gallery check on the integration host. The approved isolated
  QA runner returned Windows `Win32_Process: Access denied` in this session.

### Enum requests

None.

## Wave 7 (W70)

The southern registry test requires survey coverage for all 88 regional
entries across the three tiers. The two national gallery models count
separately. For the 12 Wave 7 entries, the test verifies the exact signed
building IDs against their survey parts and checks for duplicate claims
within the South and against the other regions.

```powershell
node --test test/landmarks-sul/ test/landmarks-ilhas/ client/landmarks/sul/wave7.test.js
```

On Windows with Node 24.19.0, all 275 tests in this combined run passed in
24.143 s. All 12 southern anchor tiles decoded from both v3 and v4.

The repository run passed 1,453 tests, skipped one and reported zero failures
in 304.349 s. Node could not resolve the aggregate `test/` directory, so the
verified run used explicit file patterns with two concurrent test files.

```powershell
node --test --test-concurrency=2 'test/**/*.js' 'test/**/*.mjs' client/landmarks/sul/wave7.test.js
```

### Integration requests

The southern registry fixture request above is complete. The Wave 7 gallery
and streamed views remain available for the integration host's WebGL check
with the camera setup above.

### Enum requests

None.
## Wave 8

The southern registry has 101 entries. Wave 8 adds 13 sites and reworks three
existing coastal models. The new sites include the Graça convent, two theatres,
São João do Arade, the Ponta do Altar lighthouse, the Mãe Soberana sanctuary
and the Camilo passage and stacks. The gallery has a **Wave 8 landmarks**
group and keeps the existing models. [Dimensions and sources](RESEARCH.md#wave-8)

Piedade now uses four mapped rock masses. Its two closed arch meshes have
depth-varying piers and intrados, with apertures through the full rock. Two
perimeter-lofted stacks have bedded ledges, smaller weathering features and
submerged footings. Gradient and texture scale keep the bands continuous
around the rock. Seeded scrub uses shared instancing. At Marinha, three OSM
arch nodes determine the opening positions and two polygons determine the
stacks. Camilo follows the mapped path through the rock and two separate stack
polygons. Benagil retains both entrances and the open skylight, with corrected
entrance bearings and a shell base 1.5 m below mean sea level.

`LANDMARKS`, `createLandmark(id, ctx)`, `disposeLandmark(object)` and
`countTriangles(object)` keep their signatures. The new worker-safe
`wave8-survey.js` exports `entries` and `layouts`. Each layout maps a role
to its signed OSM reference, oriented rectangle and feature rings in
`[localX, localZ, relativeHeight]` metres. The new ground-referenced anchors
are inside the principal footprint, including where a courtyard displaces
the centre of area. New replacement IDs are explicit and use the owning
L2 cell of the building's bbox centre. Camilo uses the sea datum and
`structure` mode. Existing Piedade and Marinha retain their sea origins.

```powershell
node client/landmarks/sul/wave8-survey.mjs --write
node --test --test-concurrency=2 test/landmarks-sul/ test/landmarks-ilhas/ test/landmarks-sul/wave8.test.js test/landmarks-ilhas/bake-survey.mjs client/landmarks/sul/wave7.test.js
```

Omit `--write` to print the survey files. The generator and tests use local
features-v4 and tiles-v6. The test decodes every Wave 8 anchor from both
tiles-v5 and tiles-v6, including the surveyed coastal roots. Across both
registries, 795 OSM vertices reproduce within 0.00700 m and the baker
matches all 31 exact replacement IDs. The regional run passed all 304 tests
on Node 24.19.0 in 62.964 s. It includes the earlier 33-cell island regression
bake and runs every model at all four presets. A separate in-memory bake of
the 11 Wave 8 replacement cells from features-v4 and terrain-v4 took
36.109 s. The PTT1 round trip preserved all 31 replacements at L0 and all
29 emitted at L1, with the expected landmark ID and `BF.LANDMARK` on each.

The full workspace run discovered 70 Node test files with concurrency 2.
It passed 1,520 of 1,522 tests in 165.858 s, with one missing-DEM skip and
one failure in `test/landmarks/placement-audit.test.js`. The old control
file has 547 rows, while the combined regional registries in the workspace
contain 627 entries. The Wave 8 test independently verifies the anchors
added by this work.

| Landmark, High preset | Before triangles | After triangles | After batches | Measured height |
| --- | ---: | ---: | ---: | ---: |
| Ponta da Piedade | 1,858 | 5,392 | 5 | 23.80 m including the submerged mass |
| Praia da Marinha | 820 | 5,964 | 6 | 25.16 m including the submerged mass |
| Algar de Benagil | 2,680 | 2,678 | 3 | 29.30 m including the submerged shell |
| Camilo | 0 | 3,740 | 4 | 13.70 m including the submerged mass |

These are instance-aware CPU counts. The coast tests verify closure,
submerged vertices, depth and clear rays in the apertures at every preset.
The new southern models use up to four materials and 3,740 triangles
at High. The lighthouse measures 10.00 m above the v6 datum, matching
the published reference. Unpublished heights are estimates in the
research table. The height tolerance tests measure above the surveyed
datum on land and over the visible plus submerged envelope at sea.

### Browser views

Use the integrated client in manual mode, High, time scale 0, date
2026-06-21 and local time 15:00. Select 67° FOV. Call
`await __game.teleport(lat, lon, { exact: true })` with the anchor column.
Step until the destination L0 tiles are ready. Project the camera coordinates
with `project(zone, cameraLon, cameraLat)`, set `player.mode = 'fly'`
and assign its `e, n, h, yaw, pitch` before `__game.step(1, 0)`.
The camera heights are absolute metres and both angles are radians.

| Landmark | Teleport `lat, lon` | Fly camera `lat, lon` | `h` | `yaw` | `pitch` |
| --- | --- | --- | ---: | ---: | ---: |
| Piedade, defect 12 view | 37.08150000, -8.66900000 | 37.07915732, -8.66898351 | 25 | 0 | -0.05379 |
| Piedade, all four masses | 37.08002000, -8.66744000 | 37.07839825, -8.66740613 | 25 | 0 | -0.07762 |
| Convento e Igreja da Graça | 38.56944595, -7.90733151 | 38.56949634, -7.90784386 | 300 | -1.69297 | -0.17594 |
| Castelo de São João do Arade | 37.11963132, -8.52250208 | 37.11930408, -8.52361061 | 22 | -1.22173 | -0.09495 |
| Santuário da Mãe Soberana | 37.14024173, -8.03632464 | 37.14040317, -8.03544710 | 205 | 1.79769 | -0.27995 |

The software browser self-check stopped at `Win32_Process: Access denied`
before launching. A 768 × 430 Node raster of the High geometry, a flat sea and
fixed directional light showed the apertures and silhouettes in the second
Piedade view. The defect camera clips the formation at the right edge at
that aspect ratio. Integrated terrain, water, shadows and performance remain
browser checks. The stand-alone gallery is `/landmarks/sul/preview.html`
and accepts `?id=ponta-da-piedade&selftest=1`.

### Integration requests

- Force the following six southern L2 cells and publish the refreshed place
  index. The earlier tiles remain compatible. The 15 new building flags
  prevent the generic footprints from drawing alongside the models.

  | L2 cell `zone/bx/by` | Signed replacement IDs |
  | --- | --- |
  | `0/-8/-32` | 55708220, 449046705, 449069870 |
  | `0/-5/-35` | 163879004, 101015546, 101015571 |
  | `0/1/-36` | 630776874 |
  | `0/1/-35` | -12606808, 295935570 |
  | `0/2/-23` | 386015149, 75252732 |
  | `0/2/-15` | -2174053, 154409866, 162380246, 162376211 |

- Refresh the global placement controls in `test/landmarks/survey-centres.json`
  from the integrated Wave 8 surveys. This wave's owner table reserves the
  global fixture for integration.
- Check terrain overlap at Piedade, Marinha, Camilo and Benagil. Benagil
  and Camilo's internal passages need coordinated terrain apertures before
  they can be traversed. Piedade v6 terrain reaches about 3.1 m above sea
  at the main arch's traced centre.

### Enum requests

None.

## Wave 9

The headland cliffs at Piedade, Camilo, Benagil, Marinha and Albandeira
are built with the landscape tile renderer from the directed OSM coast
and selected upper cliff ways. [Terrain measurements and interfaces](../../landscape/NOTES.md#wave-9)

The southern landmark meshes preserve the separate arches and stacks.
Stacks retain angular survey corners, polygon caps and short undercuts.
Their stratal pattern comes from the calcarenite texture. The arch
volumes use angular sections and sheltered recesses. Benagil keeps its
vault, both seaward mouths and an open skylight. The outside follows the
surveyed coastline and transitions to a flat upper crown. The landscape
plugin removes the raster from the visible chamber. Terrain collision
at Benagil and Camilo continues to follow the bake. In v7 the Camilo
tunnel centre is below the baked surface, and parts of the outer
Marinha formation still intersect the terrain. The physical heights and
positions of the offshore cavities remain estimates.

`LANDMARKS` includes the Arco da Albandeira at OSM node 4648519604.
Its height, section and opening width are working estimates. The
placement uses the mapped opening and the local direction of coastline
way 1254570615. It is a sea-level `structure` without building IDs.
`createLandmark(id, ctx)`, `disposeLandmark(object)` and
`countTriangles(object)` keep their signatures. The new entry is
available in the existing standalone southern preview.

| High landmark | Wave 8 triangles | Wave 9 triangles | Wave 9 batches |
|---|---:|---:|---:|
| Ponta da Piedade | 5,392 | 3,732 | 5 |
| Algar de Benagil | 2,678 | 2,420 | 3 |
| Praia da Marinha | 5,964 | 4,012 | 6 |
| Camilo | 3,740 | 2,302 | 4 |
| Arco da Albandeira | — | 740 | 2 |

The CPU counts include instanced scrub and sand. All four presets pass
the regional geometry tests. The arch checks trace through both Piedade
arches, the three Marinha arches, Camilo's passage, the new Albandeira
opening and the two Benagil mouths. Benagil's vertical skylight ray and
the Albandeira OSM position are checked separately.

```powershell
node --test --test-concurrency=1 test/landscape/ test/landscape/cliffs.test.js test/landmarks-sul/ test/landmarks-sul/wave8.test.js client/landmarks/sul/wave7.test.js
```

This focused run passed 163 tests in 32.841 s under Node 24.19.0. The
seven tests covering cliff geometry and stream lifecycle passed again
in 0.619 s after adding the cache for prepared patches.
The full test run passed 1,691 tests and skipped one raw terrain data
test. [Full suite command and results](../../landscape/NOTES.md#wave-9)

The regional rock appearance follows the documented ochre, heavily
karstified biocalcarenites and erosion along fractures. The maritime
platforms, notches and cave forms follow field observations from the
central Algarve. [Lagos Ciência Viva geology survey](https://scitour.lagos.cienciaviva.pt/patrimonio-geologico/ponta-piedade/) ·
[Moura et al. coastal field observations](https://www.sciencedirect.com/science/article/abs/pii/S0169555X06001590) ·
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

### Browser views

Use the integrated client in manual mode, High, Clear Nortada, FOV 67°,
date 2026-12-04 and time scale 0. Run `__game.setTime(13)` and
`await __game.teleport(lat, lon, { exact: true })` with the anchor column.
Allow the nearby L0 tiles to finish streaming. Set `player.mode = 'fly'`.
Project the camera longitude and latitude with `project(0, lon, lat)`
into `player.e, player.n`, assign `h, yaw, pitch`, then call
`__game.step(1, 0)`. Camera heights are absolute metres and both angles
are radians.

| View | Anchor `lat, lon` | Fly camera `lat, lon` | h | yaw | pitch |
|---|---|---|---:|---:|---:|
| Piedade, wide | 37.08150000, -8.66900000 | 37.07645423, -8.66896449 | 60 | 0 | -0.15 |
| Piedade, close | 37.08150000, -8.66900000 | 37.07915732, -8.66898351 | 25 | 0 | -0.12 |
| Camilo | 37.08750000, -8.66800000 | 37.08605835, -8.66798987 | 26 | 0 | -0.13 |
| Benagil | 37.08720299, -8.42371786 | 37.08576130, -8.42371236 | 12 | 0 | -0.04 |
| Marinha / Mesquita | 37.08930000, -8.41350000 | 37.08785831, -8.41349469 | 25 | 0 | -0.12 |
| Albandeira | 37.09020060, -8.40077850 | 37.08875891, -8.40077343 | 24 | 0 | -0.10 |

### Integration requests

The repository-wide placement fixture includes the Albandeira OSM control.
The v7 place-search index lacks the new entry. Refresh that index on the
next publication. Tile geometry and building flags require no rebake.
The integrated WebGL checks still need the cameras above. The available
isolated browser launcher failed the Windows process-table preflight
before launching.

### Enum requests

None.

## Wave 17 (W122)

Defect 55 came from closing the tapered stack walls with a nearly flat,
triangulated footprint. The two Ponta da Piedade stacks now loft the
surveyed polygons at −1.6 m into narrower, rounded calcarenite sections
with tidal undercuts, fissures, sheltered hollows and uneven crests.
Their peaks reach the existing working heights of 22.0 m and 11.4 m
above mean sea level. The green scrub shares one instanced batch and
its centres sit on the lofted crests. The two surveyed arches keep
their placements and through-openings. Both arches and both stacks
use area-weighted shading normals shared across adjoining triangles.

The rounded profiles and shore hollows are inferred from the mapped
rock outlines and the local erosion process. The sources describe
horizontal calcarenite beds and fracturing that opens caves and
separates stacks. [Centro Ciência Viva de Lagos](https://scitour.lagos.cienciaviva.pt/patrimonio-geologico/ponta-piedade/)
· [Portuguese geosite inventory](https://geossitios.progeo.pt/geosites/luz-de-lagos-porto-de-mos-ponta-da-piedade)
· [Fototeca Municipal de Lagos](https://fototeca.cm-lagos.pt/antigas/ponta-da-piedade)

`createLandmark(id, ctx)`, `disposeLandmark(object)` and
`countTriangles(object)` retain their signatures. The internal
`erodedStack(g, part, height, cover)` adds a closed mesh and scrub
to the landmark builder from a star-shaped survey part.
`coastalSurface(g, label, positions, smooth = false)` supports shared
normals through the optional final argument. The geometry is generated
when the landmark mounts from the existing Wave 8 survey.

| Preset | Triangles before → after | Mesh draws before → after |
|---|---:|---:|
| Low | 2,808 → 3,160 | 5 → 5 |
| Medium | 2,916 → 3,324 | 5 → 5 |
| High | 3,732 → 4,460 | 5 → 5 |
| Ultra | 4,124 → 5,052 | 5 → 5 |

These are instance-expanded CPU geometry counts, with two materials at
each preset. All presets fit the Wave 8 High allowance of 5,392 triangles.
The largest above-water stack triangle within 15° of horizontal went
from 114.109 m² to 0.422 m² across the four presets. On the needle
alone it went from 35.922 m² to 0.113 m². The greatest angle between
geometric face normals on a shared edge above water was 76.62° at Low
and Medium, 67.57° at High and 66.76° at Ultra. The regression checks
the 2 m² and 90° limits, the surveyed skirt vertices, the two peak
heights and the unit shading normals at shared vertices. The existing
coastal tests cover mesh closure, submerged footings and clear arch rays.

```powershell
node --test --test-concurrency=1 test/landmarks-sul/index.js test/landmarks-sul/wave8.test.js client/landmarks/sul/wave7.test.js
```

Node 24.19.0 passed all 142 focused tests in 13.95 s, including the
survey and tile checks. The two Piedade tests in isolation passed in
0.22 s. A side-by-side CPU silhouette render from the close pose
confirmed the two rounded crowns and both arch openings with fixed
light and a flat sea. That render covers the rock geometry only.

The full suite ran 97 explicit Node test entry points at concurrency 2
in 144.96 s. It passed 1,743 tests, skipped two and failed three outside
the South module. The Landscape v8 cliff-corridor fixture reported a
UV mismatch. The Ocean v4 coastal-fetch checks at Foz and Cascais
sampled dry positions where they expected water. All three assertions
reproduced in a focused serial run.

```powershell
$suiteFiles = @(rg -l -g '*.js' -g '*.mjs' -g '*.cjs' 'node:test' test client | Sort-Object)
node --test --test-concurrency=2 @suiteFiles
```

The [Wave 17 camera file](../../../tools/qa/cameras/wave17-W122.json)
passes the complete capture-schema validation. The first shot repeats
the reported view at 60 m ASL. The second centres the four formations
from 45 m ASL to show the eroded crests. Both fly poses use 13:00 local
time on 4 December 2026 with Clear Nortada.

### Integration requests

Replay both cameras on the host's v8 client in High. Integrated rock
appearance, scrub and the transitions to the water and neighbouring
landscape geometry await that WebGL check. GPU frame time was not
measured in the sandbox. The existing tiles can be used as baked.

### Enum requests

None.

## Wave 25 (W155)

Tavira's masonry and paved deck now share the graded crossing through
the two approach roads. See the [landmark notes](../NOTES.md#wave-25-w155)
and [replay cameras](../../../tools/qa/cameras/wave25-W155.json).

### Integration requests

See the landmark notes for fallback surface grading.

### Enum requests

None.

## Wave 30 (W228)

The Sé de Évora (defect 170) uses a cathedral-specific grey granite finish.
It has staggered joints, ≈0.40 m courses and ≈0.85 m average block width.
The procedural micrograin has a 12.5 × 20 mm source texel footprint and
the nine mip levels average in linear light. Courses are projected in metres
on static and instanced stone and stay attached as the world origin rebases.
The shared granite palette and texture continue to serve the other landmarks.

The west front has the pointed galilee opening and a recessed, layered portal
with the Apostolado, the traceried janelão and separate belfries. The west towers
are placed on the two mapped tower returns. The conical spires are different,
with a tiled cap to the north and a clock on the south tower. The north and
south transept faces have different petal counts, cut-through tracery and
recessed dark glazing. The octagonal zimbório is over the crossing between the
aisles and the raised transept, with paired lights, eight pinnacles and a conical
spire. The plan retains the cloister opening and the original signed replacement
id (`-1994209`), anchor and yaw. The foundation extends to ≈8.2 m below the model
datum at the downslope edge. The lantern cross reaches ≈43.9 m above the datum.
Tracery patterns, block size, silhouette heights, porch mouldings and individual
roof boundaries are working approximations. The footprint comes from the OSM
relation, which maps the ensemble and courtyard without separate roof contours.

The heritage inventory describes the Gothic portal and Baroque chancel. The
cathedral chapter shows the twin tower caps and octagonal zimbório. The municipal
archive and the DGEMN images reproduced in the architectural study distinguish
the south transept rose from the west janelão. The LNEC documentary references
identify the tiled tower, the clock tower and the granite fabric.
[Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69779) ·
[Cabido](https://www.evoracathedral.com/index.php/historia/catedralse/) ·
[Arquivo Municipal de Évora](https://arqm.cm-evora.pt/index.php/pt-afcme-cme-3020-358?sf_culture=pt) ·
[Architectural photographs and plan, figures 205 and 212–228](https://run.unl.pt/server/api/core/bitstreams/fa7470e7-6f91-4753-8cb9-92563719a083/content) ·
[RECAPE heritage survey, p. 23](https://siaia.apambiente.pt/AIADOC/RECAPE482/f-le039-evo.evn.t5.pe.ca.ab.eip%20tomo%2017%208%20centro%20hist%C3%B3rico2019116112558.pdf#page=30) ·
[OSM relation 1994209](https://www.openstreetmap.org/relation/1994209)

### Interfaces and verification

`createLandmark(id, ctx, tier?) → THREE.Object3D` returns a `THREE.LOD` for
`se-de-evora` when `tier` is omitted. Tiers `0`, `1` and `2` return a single
group. High switches at 195 and 560 m, with 10% hysteresis and preset distance
multipliers of 0.60, 0.80, 1.00 and 1.10. All tiers share the same four materials.
`evoraCathedral(g, { main }, tier = 0)` builds a tier in the existing model frame.
`evoraAshlarMipmaps()` returns the shared RGBA byte levels and
`applyEvoraAshlar(THREE, material)` installs the caller-owned texture and its
material hook. `disposeLandmark(object)` disposes the complete object.

| High view | Triangles | Draws |
| --- | ---: | ---: |
| `9bd21f8`, single model | 10,404 | 33 |
| Near | 9,752 | 38 |
| Middle | 6,392 | 33 |
| Far | 2,192 | 17 |

The five extra near draws cover the cut stone profiles and distinct transept
faces. The roof mesh batches all main roof planes. Near plan overlap against the
source ring and courtyard is 95.45% IoU, versus 95.47% at baseline.
Alternating twelve pairs of 32 builds after warm-up in one Node 24.19.0 process
under desktop load gave a near build-and-dispose wall p50 of 0.487 → 3.910 ms
(8.04×) and thread CPU p50 of 0.500 → 4.406 ms (8.81×). Creating and disposing
the complete LOD object took 0.546 → 6.929 ms wall p50 (12.70×) and
0.969 → 8.313 ms CPU p50 (8.58×). These figures include geometry adaptation;
GPU render time awaits integrated capture.

The landmark run reported 960 passes, zero failures and zero skips in 98.58 s.
It included one diagnostic Monte terrain test whose measurements now live in
the evidence harness. The final five W228 regression tests passed both alone
and in the full suite. All five camera records pass the full capture schema.

The serial full suite reported 2,449 passes, seven failures and two skips in
853.73 s. Both skips were for unavailable Copernicus TIFFs. The failures were:

- Cais do Sodré waterfront and its parent. `paired wall p50 ratio 1.075 exceeds
  1.055 with CPU ratio 1.106 above 1.02`.
- `test/ground/work-reduction.test.js`. The Ocean `regions.js` module did not
  export `HARBOUR_WATER_IDS` during the run.
- The Jerónimos and Mouros W215 cases. `ReferenceError: waterProfileForFeature is
  not defined` in `client/ocean/lake-mesh.js:438`. After the full suite, all four
  W215 cases and five W228 cases passed together in 4.47 s.
- Landscape High terrain snow readback. ANGLE reported `lsDetailEnabled`,
  `lsDetailPhase` and `lsDetailMap` as undeclared identifiers, then
  `groundSettledSurface: no matching overloaded function found`.
- Shared dense tile benchmark. `95th-percentile dense tile decode took 25.522 ms`.

```powershell
node test/landmarks/w228-evidence.mjs before
node test/landmarks/w228-evidence.mjs after
node test/landmarks/w228-evidence.mjs timing
node --test --test-concurrency=1 'test/landmarks{,-*}/**/*.js' client/landmarks/lisboa/wave7-registry.test.mjs client/landmarks/sul/wave7.test.js
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

[Before and after plans, elevations, metrics and timing](../../../test/landmarks/evidence/w228/)

### Integration requests

Integrated browser verification at High is pending. The eye camera sits at
1.70 m over the decoded v10 Largo and aims at the west entrance. The third camera
shows the south rose and zimbório across the cloister.

```json
[
  {"name":"se-evora-west-50m","lat":38.5717,"lon":-7.9085,"h":360,"yaw":-1.57,"pitch":-0.2,"time":12.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":30},
  {"name":"se-evora-marques-de-marialva-eye","lat":38.57162291,"lon":-7.90720159,"h":309.68,"yaw":-1.0053,"pitch":0.46,"time":16.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":30},
  {"name":"se-evora-south-transept","lat":38.57137795,"lon":-7.90602765,"h":336,"yaw":0.642,"pitch":-0.10,"time":12.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":30}
]
```

### Enum requests

None.

## Wave 30 (W234)

Nine surveyed entries add the Elvas enceinte, Santa Catarina fort,
Praia da Rocha and Três Castelos, Três Irmãos and Prainha, three
Falésia sectors, Dona Ana, and Arrifes.

### Survey and geometry

- **Elvas.** The main trace follows OSM way 741062184. Sixteen
  additional wall ways follow the outer works, including the western
  and southeastern ravelins, counterscarps, and glacis. The bastions
  retain the bends of the mapped enceinte. Battered faces reach down
  the escarpment, cap courses follow the existing grade, and the dry
  moat corridors stay open between the earthworks. The three
  barrel-vaulted portals sit on marker nodes 5218625308, 1756520187
  and 6946775816 and follow the mapped approaches. The portals use
  ≈3.5–4.0 m openings. The battlement levels, parapet widths and ditch
  cross sections are inferred. Street models keep the existing
  terrain and collision. The separate Forte de Santa Luzia already
  has a bastion and reduit model. [UNESCO](https://whc.unesco.org/en/list/1367)
  · [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70353)
- **Santa Catarina.** Wall way 1144636066 fixes the wedge-shaped
  enclosure. The landward gate follows the mapped path, the terrace
  follows OSM area 1144636068, and the two ranges follow building
  footprints 100509664 and 100509651. The uphill terrace grade is
  retained at the seaward corners with a footing extending to the
  v10 rock slope. Parapets are ≈1.5 m, and the roof and sentry-box
  profiles are working reconstructions. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74638)
  · [Turismo de Portugal topographic survey](https://revive.turismodeportugal.pt/sites/default/files/1.Forte%20de%20Santa%20Catarina%20-%20Levantamento%20Topografico.pdf)
- **Rocha and Três Irmãos.** Beach ways 98687797 and 1245711193
  identify the two areas. The Três Castelos rocks follow footprints
  1246173352 and 1527654327. Four mapped outcrops at Três Irmãos
  and Prainha retain their positions, including a cut-through arch
  inferred inside way 799801610. The profile heights span ≈10.8–16.4 m
  above sea level. The selected rock IDs have no duplicate formation
  in their current anchor tile's Landscape survey shard.
  [Turismo de Portugal coastal guide](https://www.visitportugal.com/sites/default/files/RotaseCaminhos_Algarve_PT_0.pdf#page=25)
  · [Três Irmãos](https://www.visitportugal.com/pt-pt/content/praia-dos-tres-irmaos)
- **Falésia.** Landscape supplies the continuous coastline, cliffs and
  pine cover along the ≈6 km beach. The landmark adds 79 local ribs
  with red, orange and pale bands in Belharucas, Açoteias–Alfamar and
  Rocha Baixinha. Beach way 675161585 controls the eastern sector.
  Mapped cliff traces and seaward direction supply the plan. The
  generator samples v10 ground profiles and seats the ribs at their
  crests and toes. Rib widths, band positions and gullies are
  procedural interpretations. The highest surveyed rib tops are
  ≈45.6, ≈44.6 and ≈26.8 m ASL, respectively.
  [Município de Albufeira](https://www.cm-albufeira.pt/praias/falesia-alfamar)
  · [Açoteias](https://visitalbufeira.pt/praia/praia-da-falesia-acoteias/en/)
- **Dona Ana and Arrifes.** Node 1904336139 controls Dona Ana in
  Lagos, and beach way 29437665 identifies its bay. There is one
  offshore stack on way 157865076 and one inferred arch on way
  1245077040. Heights are ≈16.3 and ≈15.8 m ASL. Beach way
  1252144318 identifies Arrifes in Albufeira, which is a separate
  site. The three main rocks there use coastline loops 93245856,
  93245885 and 93245863, with two lower islets farther out. Their
  crest heights are ≈3.4–16.2 m ASL.
  [Turismo de Portugal, Dona Ana](https://visit.portaldigital.pt/news/article?slug=praia-da-dona-ana+458)
  · [Município de Albufeira, Arrifes](https://www.cm-albufeira.pt/praias/arrifes)

Map data © OpenStreetMap contributors, ODbL. Elevations come from
the Copernicus-derived v10 tiles. The generated plan module is
60,604 bytes (22,962 bytes gzip), within an 80 KiB budget.
Only surveyed positions and profiles are stored. Meshes are
generated on mount. All materials use the extant southern palettes.
[OpenStreetMap licence](https://www.openstreetmap.org/copyright)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` returns a `THREE.LOD` for the
nine records. Tiers `0`, `1` and `2` return single groups.
The three levels share their materials and use the existing 10%
LOD hysteresis and preset distance scale. Elvas switches at 680 m
and 1,100 m in High, preserving gate detail in the Esquina eye pose.
The SUL gallery
includes a Wave 30 selection. `disposeLandmark(object)`
releases a group or the entire LOD. `collectW234Controls(featuresDirectory?)`
reads the independent OSM origin controls for the national audit.

```powershell
node client/landmarks/sul/w234-survey.mjs --check
node --test --test-concurrency=1 test/landmarks-sul/ client/landmarks/sul/wave7.test.js
node test/landmarks-sul/w234-evidence.mjs render
node test/landmarks-sul/w234-evidence.mjs timing
node test/landmarks-sul/w234-evidence.mjs cameras
```

[CPU plan and elevation evidence](../../../test/landmarks-sul/evidence/w234/)
contains all nine before/after pairs. Each PNG puts north-up plan
above south elevation. Red marks the OSM controls. The baseline
uses v10 Ground, the existing coastal cliff patches and the generic
walls or buildings claimed by the models. The after image replaces
the claimed generic meshes, as the integration below specifies.
It depicts geometry and material tints. The side-by-side pairs
share their framing. Large plans use a reduced scale. All nine pairs
decode at matching dimensions and have distinct pixels. The 18
camera records pass the full capture schema.

| High LOD | Near triangles / draws | Middle | Far |
| --- | ---: | ---: | ---: |
| Elvas | 8,544 / 11 | 5,276 / 10 | 3,084 / 6 |
| Santa Catarina | 1,102 / 16 | 802 / 15 | 338 / 11 |
| Rocha and Três Castelos | 1,100 / 2 | 248 / 2 | 164 / 2 |
| Três Irmãos and Prainha | 2,653 / 5 | 949 / 4 | 709 / 4 |
| Belharucas | 2,184 / 1 | 1,456 / 1 | 416 / 1 |
| Açoteias–Alfamar | 5,376 / 1 | 3,584 / 1 | 1,024 / 1 |
| Rocha Baixinha | 5,712 / 1 | 3,808 / 1 | 1,088 / 1 |
| Dona Ana | 1,396 / 3 | 402 / 2 | 346 / 2 |
| Arrifes | 2,742 / 5 | 866 / 5 | 574 / 5 |

The five W234 tests pass on Node 24.19.0. The independent
origin check measured a maximum error of 0.0005 m. The fitted
rock plans stayed within 3 m of their respective centroids, and the
largest measured axis deviation was 0.83°. The tests verified clear
rays through the portals and coastal arches, both Santa Catarina
footprints, the pale and red Falésia bands at each tier, and exact
claims through the bake registry. All 147 southern cases passed in
12.48 s in the final regional run. The landmark-wide run had 946 passes and two failures in
118.55 s. Both failures concern the national placement fixture,
which also lacked controls for three new Arrábida entries.
Compared with the baseline coastal builder, the vertex and index
buffers for Benagil, Camilo, Marinha and Piedade are byte-identical
across all four quality presets.

The serial repository run used the command below and reported
2,498 passes, three failures and two skips in 920.53 s.

```powershell
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

- `test/landmarks/placement-audit.test.js` reported
  `Expected values to be strictly equal: 630 !== 642`. The fixture
  is missing the twelve new controls. The isolated rerun reproduced
  the count mismatch.
- `test/landmarks/survey-generation.test.js` reported
  `Missing survey controls for` the nine W234 IDs and three
  Arrábida IDs (`convento-da-arrabida`, `convento-velho-da-arrabida`
  and `portinho-da-arrabida`).
- `test/ground/settled-surface.test.js` reported
  `Expected values to be strictly equal` in the north-first
  atlas and pitched terrain shader assertion. Its isolated rerun
  passed on the updated Ground test in the shared tree.

### First-build CPU

The v10 anchor tiles were replayed at High in one Node process under
shared desktop load. Nine alternating rounds used batches of 12 or
24 fresh payload builds and 72 complete LOD mounts and disposals.
The baseline had the earlier catalogue. The other run registered
the W234 catalogue on the same decoded tiles. The final column
simulates the pending wall mask and building claims at the two
fortifications. The table gives median CPU milliseconds per call
and medians of paired CPU ratios. It excludes file reads, GPU
uploads, browser material compilation and texture generation.
All nine unmodified v10 worker payloads are byte-identical with
either catalogue. The published v10 roads contain all 17 claimed
Elvas ways and the one claimed Santa Catarina way.
The highest paired ratio was 1.024 for worker work and 1.097
including the landmark mount.
[Raw timing samples](../../../test/landmarks-sul/evidence/w234/timing.json)

| Anchor | Worker baseline → W234 ms | Mount ms | Worker ratio | v10 with mount | Claims with mount |
| --- | ---: | ---: | ---: | ---: | ---: |
| Elvas | 82.083 → 80.750 | 9.764 | 0.984 | 1.097 | 0.971 |
| Santa Catarina | 29.292 → 30.583 | 1.514 | 1.021 | 1.064 | 1.052 |
| Rocha and Três Castelos | 7.833 → 7.833 | 0.431 | 1.000 | 1.053 | — |
| Três Irmãos and Prainha | 52.042 → 52.083 | 3.042 | 1.000 | 1.064 | — |
| Belharucas | 49.417 → 50.750 | 1.292 | 0.998 | 1.021 | — |
| Açoteias–Alfamar | 67.042 → 65.750 | 2.819 | 0.981 | 1.023 | — |
| Rocha Baixinha | 52.042 → 53.375 | 3.042 | 1.024 | 1.082 | — |
| Dona Ana | 49.500 → 48.167 | 2.167 | 0.973 | 1.017 | — |
| Arrifes | 29.333 → 29.958 | 1.306 | 1.001 | 1.052 | — |

### Integration requests

1. **Elvas and Santa Catarina wall fallbacks.** Register the two
   zone-0 `lineIds` arrays from the southern catalogue in
   `client/heritage/wall-masks.js`. This is the existing active-model
   suppression path for published tiles. It gives each line a
   `heritage.wall.<landmarkId>` fallback that the Heritage plugin
   hides when the matching model is mounted. W234 registers the
   line IDs in the bake index and verifies the existing
   `buildHeritage(tile, { landmarkWallIds })` mask in Node.
   The shared alias table is outside the southern module. The
   current v10 game can still draw the generic walls alongside
   the new stone faces until the aliases are wired.
2. **Santa Catarina building replacements.** Republish L2 owner
   `0/-5/-35` to store the two new `BF.LANDMARK` building claims.
   Refresh the place index on the next publication. W234 only
   read the published tiles.
3. **National placement fixture.** Add the nine source rows from
   `collectW234Controls(featuresDirectory)` to the surveyed rows in
   `client/landmarks/audit/generate-survey.mjs`, then regenerate
   `test/landmarks/survey-centres.json` with the other new controls.
4. **In-game replay.** Capture at High with v10 or the refreshed
   tiles. The Elvas aerial is 300 m above its model datum and the
   Rocha aerial is 80 m ASL. Inspect the Esquina approach, the fort
   above the beach, the transition from the coloured Falésia ribs to
   the Landscape cliff, and the Dona Ana viewpoint. The exact visual
   fit, terrain collision and GPU costs remain open for the browser
   replay. No ground or terrain sampler is added.

```json
[
  {"name":"muralhas-seiscentistas-de-elvas-aerial","lat":38.87647994,"lon":-7.16669452,"h":632.32,"yaw":-0.6579,"pitch":-0.4906,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"muralhas-seiscentistas-de-elvas-eye","lat":38.87988807,"lon":-7.16926431,"h":328.48,"yaw":-0.1532,"pitch":0.1293,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"fortaleza-de-santa-catarina-aerial","lat":37.11571117,"lon":-8.53081422,"h":90.84,"yaw":-0.8406,"pitch":-0.4553,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"fortaleza-de-santa-catarina-eye","lat":37.11603694,"lon":-8.53039962,"h":5.72,"yaw":-0.8646,"pitch":0.1784,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-praia-da-rocha-aerial","lat":37.11564624,"lon":-8.54571126,"h":80,"yaw":0.9512,"pitch":-0.3772,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-praia-da-rocha-eye","lat":37.11767124,"lon":-8.54735038,"h":2.28,"yaw":-1.3734,"pitch":0.2201,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-dos-tres-irmaos-aerial","lat":37.11858354,"lon":-8.58009148,"h":65,"yaw":0.5849,"pitch":-0.2931,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-dos-tres-irmaos-eye","lat":37.12016469,"lon":-8.58133851,"h":7.05,"yaw":-2.7367,"pitch":0.1428,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-das-belharucas-aerial","lat":37.08848519,"lon":-8.18046924,"h":70,"yaw":0.0125,"pitch":-0.1992,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-das-belharucas-eye","lat":37.0904043,"lon":-8.18087536,"h":3.1,"yaw":-0.5162,"pitch":0.1837,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-falesia-acoteias-aerial","lat":37.08481504,"lon":-8.16948751,"h":72,"yaw":-0.0888,"pitch":-0.2052,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-falesia-acoteias-eye","lat":37.08624202,"lon":-8.16845514,"h":3.68,"yaw":-0.3343,"pitch":0.2218,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-praia-da-falesia-aerial","lat":37.07857889,"lon":-8.14947767,"h":60,"yaw":-0.2712,"pitch":-0.2074,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-praia-da-falesia-eye","lat":37.08047119,"lon":-8.14902822,"h":2.76,"yaw":-0.7274,"pitch":0.1192,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-dona-ana-aerial","lat":37.09030901,"lon":-8.66773743,"h":55,"yaw":-0.5968,"pitch":-0.1949,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-dona-ana-eye","lat":37.09132826,"lon":-8.66949925,"h":20.49,"yaw":-1.2814,"pitch":-0.0441,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"leixoes-dos-arrifes-aerial","lat":37.07488199,"lon":-8.27733888,"h":61,"yaw":0.1126,"pitch":-0.5542,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"leixoes-dos-arrifes-eye","lat":37.07599002,"lon":-8.27757713,"h":4.73,"yaw":-2.8512,"pitch":0.0861,"time":14,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32}
]
```

### Round 2 (findings 175 and 176)

Rocha, Três Irmãos and Arrifes use faceted calcarenite courses with
vertical joints, wave-cut undercuts, ochre and orange beds, dark feet
and pale crowns. The Três Irmãos fin spans 35.81 m along the surveyed
axis. Its total depth across that axis is 5.72–5.90 m across the
three LODs. The aperture is approximately 5.8 m wide at 1.7 m
above the ground at the fin's centre.

The round-one crest estimates are in metres above sea level (ASL).
The exposed height H subtracts the v10 ground at each outline's
centre. W is the long-axis width of the mapped outline.

| Site and part | OSM way | Crest ASL (m) | Exposed H (m) | W (m) | H/W |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rocha, castle | 1246173352 | ≈16.40 | ≈16.40 | 32.51 | 0.50 |
| Rocha, spur | 1527654327 | ≈11.80 | ≈9.45 | 13.60 | 0.69 |
| Três Irmãos, arch | 799801610 | ≈14.20 | ≈9.77 | 35.81 | 0.27 |
| Três Irmãos, brother | 799801608 | ≈13.70 | ≈8.74 | 19.04 | 0.46 |
| Três Irmãos, east | 799801614 | ≈10.80 | ≈10.80 | 18.12 | 0.60 |
| Três Irmãos, outer | 799801616 | ≈16.10 | ≈16.10 | 32.90 | 0.49 |
| Arrifes, west | 93245856 | ≈13.40 | ≈12.23 | 31.12 | 0.39 |
| Arrifes, centre | 93245885 | ≈12.00 | ≈11.38 | 14.34 | 0.79 |
| Arrifes, east | 93245863 | ≈16.20 | ≈14.56 | 19.86 | 0.73 |
| Arrifes, skerry | 93245867 | ≈3.40 | ≈1.81 | 12.46 | 0.15 |
| Arrifes, outer | 93245831 | ≈5.80 | ≈4.39 | 18.84 | 0.23 |

| Site | Near triangles / draws | Middle | Far | Plan and elevation |
| --- | ---: | ---: | ---: | --- |
| Rocha | 982 / 2 | 244 / 2 | 160 / 2 | [Comparison](../../../test/landmarks-sul/evidence/w234-round-2/rochedos-da-praia-da-rocha.png) |
| Três Irmãos | 2,211 / 4 | 871 / 4 | 543 / 4 | [Site](../../../test/landmarks-sul/evidence/w234-round-2/rochedos-dos-tres-irmaos.png) · [Arch detail](../../../test/landmarks-sul/evidence/w234-round-2/tres-irmaos-arch-detail.png) |
| Arrifes | 2,450 / 5 | 856 / 5 | 564 / 5 | [Comparison](../../../test/landmarks-sul/evidence/w234-round-2/leixoes-dos-arrifes.png) |

Each CPU render places the `da67de2` version on the left,
north-up plan above elevation, and mapped OSM outlines in red.
The Rocha elevation faces east from the beach, and the other
site elevations face north from the sea. The arch detail looks
along the normal of the fin.

| Beach eye | v10 L0 tile | Ground ASL (m) | Camera ASL (m) | Standoff (m) | Target height at 67° vertical FOV |
| --- | --- | ---: | ---: | ---: | ---: |
| Rocha, facing the Três Castelos spur | `0/0/-72/-553` | 0.58 | 2.28 | 14.95 | 33% |
| Açoteias, facing the cliff rib | `0/0/-7/-560` | 1.98 | 3.68 | 18.97 | 35% |

Standoff is measured to the mapped rock edge or the rib toe.
The camera records use a 1.70 m offset from the tile ground.
The rendered sand surface sits 0.035 m above that ground at both
sites. The tests check the beach polygons and terrain clearance
to the toes and crests. Game captures at these poses remain
pending. [Capture JSON](../../../test/landmarks-sul/evidence/w234-round-2/cameras.json)

```powershell
node test/landmarks-sul/w234-evidence.mjs round2
```

The Sul run passed 147 tests. The standalone placement run passed
six and failed two because the local W232 Madeira entries were
missing survey controls. The concurrent W232 work supplied both
rows before the full suite reached placement. All eight placement
tests passed in the full suite and the fixture reproduced byte for
byte. The nine W234 source controls match W235. The full serial
suite, including the benchmark, ran once with 2,515 passes, zero
failures and two skips.

### Enum requests

None.

## Wave 30 (W240)

### Survey and models

The Pessegueiro pair uses independently placed landmarks. Santo Alberto
survives as a ruin. Its mapped four-point enceinte measures 34.48 × 20.31 m.
Broken walls, exposed casemate remnants and an estimated chapel stump sit on
the existing v10 island. The mapped coast spans 332.71 × 247.13 m. Twenty-three
sampled rocky reaches add low procedural shelves. The v10 ground datum is
19.47 m ASL. Ruin wall rises of ≈0.1–2.9 m and the inferred interior traces
are working estimates. The mapped breakwater is a survey control.
[Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=74610) ·
[Câmara Municipal de Sines](https://www.sines.pt/cmsines/uploads/document/file/12754/roteiro_da_costa_de_sines.pdf#page=1) ·
[Universidade de Évora](https://rdpc.uevora.pt/bitstream/10174/12330/18/Ficha%20de%20S%C3%ADtio_TESE%20-%2016%20Fortim%20da%20Ilha%20do%20Pessegueiro.pdf#page=1)

Nossa Senhora da Queimada follows the 50.54 × 48.19 m outline of way
187999925 inside the separately mapped ditch. The fort has two polygonal
bastions, a sea-facing battery, terraced ranges in a U, a chapel volume
and an open courtyard. The landward arch is open through the entrance wall.
A timber approach crosses the ditch. The v10 datum is 23.19 m ASL, with
an estimated battery walk ≈4.7 m higher. The ditch floor uses baked ground.
[Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=74610) ·
[Universidade de Évora](https://dspace.uevora.pt/rdpc/bitstream/10174/12330/17/Ficha%20de%20S%C3%ADtio_TESE%20-%2015%20Forte%20de%20Nossa%20Senhora%20da%20Queimado.pdf#page=1)

The new red sandstone model of Silves Castle uses the 138.63 × 120.32 m
enceinte, six mapped tower footprints, four further projections cut from
the outer trace, and the gate tower at node 3086527070. The crown and square
merlons follow the wall walks. The Moura and Cães cisterns and the Palace of
the Verandas use their mapped footprints. The ≈7 m wall-walk level and
≈12 m keep walk are approximations above the 49.82 m ASL datum. The Sé
keeps its 46.00 × 32.50 m footprint and 43.07 m ASL datum. The west façade has
a framed Gothic portal and Baroque oculus, with the tall clock and bell
chamber at its south end. The roofs articulate the nave, transept and three
chapels. The south side has a Porta do Sol surround. The tower is ≈25 m high.
[Castelo de Silves survey](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70541) ·
[Sé de Silves survey](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69825) ·
[CCDR Algarve façade plate](https://www.ccdr-alg.pt/site/sites/default/files/inline-files/03_Se_Silves_PedroGagob.pdf#page=8)

Tavira already used the landmark bridge contract. Way 171894084 is the
crossing and the final segment of 171894073 is its south approach. The stone
deck and worker boarding strips share the existing height profile. On v10
the road ties are 4.349 m and 4.139 m before the visible 5 cm road lift, and
4.40 m and 4.19 m on the model. The boarding strips match within 0.001 m at
both ends. Close range adds stone voussoirs. Middle and far LOD reduce
subdivisions and retain seven clear arch openings, cutwaters and continuous
parapets. The existing bridge record already covers both ways.
[Câmara Municipal de Tavira](https://cm-tavira.pt/site/descobrir/outro-patrimonio/)

Cabo de São Vicente is a national model. Its existing red lantern, stone
shaft and former convent or service ranges follow the surveyed compound.
The v10 base is 58.00 m ASL and the model reaches 28.00 m above it, matching
the operator's 86 m datum. The terrain carries the cliffs and the ≈60 m
approach. The independent plan identifies external fortress curtains that
the national lighthouse builder does not model, including ways 462094092,
1319860360 and 1243266332. These are national follow-up candidates if the
generic walls read poorly in the capture. The pre-v8 terrain remains low
at the cape (14.29 m on v5 and v6, 17.03 m on v7). The four upgraded or new
fort and church anchors have identical grades on v5, v6, v7, v8 and v10.
[Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx)

### Interfaces and verification

```js
createLandmark(id, ctx, tier) // THREE.Object3D, tier 0, 1, 2 or omitted for THREE.LOD
collectSurvey(directory?) // Promise<Record<string, SurveyPlan>> from w240-survey.mjs
surveySites // two audit inputs with id, region, zone, seed, radius, method and refs
```

The generated module contains source footprint vertices and DEM samples.
Builders derive stone courses, coastal shelves and roofs at mount time.
The five changed models use existing southern materials. The Ground sampler
count is unchanged.

```powershell
node client/landmarks/sul/w240-survey.mjs
node --test --test-concurrency=1 "test/landmarks-sul/*.js"
node test/landmarks-sul/w240-evidence.mjs render
node test/landmarks-sul/w240-evidence.mjs cameras
node test/landmarks-sul/w240-evidence.mjs timing
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

| Site | Near triangles / draws | Middle | Far | CPU plan and elevation |
| --- | ---: | ---: | ---: | --- |
| Santo Alberto | 1,054 / 3 | 352 / 3 | 316 / 3 | [Island](../../../test/landmarks-sul/evidence/w240/forte-de-santo-alberto-do-pessegueiro.png) · [Ruin detail](../../../test/landmarks-sul/evidence/w240/pessegueiro-fort-detail.png) |
| Nossa Senhora da Queimada | 698 / 5 | 578 / 5 | 410 / 5 | [Fort](../../../test/landmarks-sul/evidence/w240/forte-de-nossa-senhora-da-queimada.png) |
| Castelo de Silves | 4,039 / 3 | 3,559 / 3 | 729 / 2 | [Castle](../../../test/landmarks-sul/evidence/w240/castelo-de-silves.png) |
| Sé de Silves | 2,344 / 17 | 2,132 / 17 | 1,508 / 14 | [Church](../../../test/landmarks-sul/evidence/w240/se-de-silves.png) |
| Ponte Antiga de Tavira | 2,148 / 4 | 1,028 / 4 | 664 / 4 | [Bridge](../../../test/landmarks-sul/evidence/w240/ponte-antiga-de-tavira.png) |
| Cabo de São Vicente | 6,400 / 23 | 4,016 / 22 | 1,208 / 19 | [National control](../../../test/landmarks-sul/evidence/w240/farol-do-cabo-de-sao-vicente.png) |

High orthographic panels put the pre-W240 tree on the left and the candidate
on the right, with plan above elevation. Thin red lines mark the survey.
The fort panels show the intended post-refresh ownership. Integrated WebGL
appearance and GPU timings await the architect's captures. The fort and
castle meshes represent exteriors and rely on the baked collision fields.

The scoped run passed 145 tests. The four projected origins were within
0.004 m of the OSM polygon centroids. The largest bearing deviation was
0.030° and the Tavira bridge chord deviation was 0.015°. The separate camera
probe sampled v10 Ground and landscape cliff triangles and checked the eye
poses against the current model and baked building volumes. All six eye
poses stand 1.70 m above that surface.
[Camera JSON](../../../test/landmarks-sul/evidence/w240/cameras.json) ·
[Ground results](../../../test/landmarks-sul/evidence/w240/camera-ground.json)

### First-build timing

The harness alternated the `bc1b95b` catalogue and builders with the candidate
in one Node 24 process under shared desktop load. Three variants ran in all
six orders with twelve measured batches of eight fresh tile objects per
variant. The measurement combines the worker payload build with creation
and disposal of all landmark tiers using the headless adapter. The published
and simulated refresh use the same common worker source. File reads,
tile cloning, regional preparation, GPU work and browser materials are
outside the timer. The right column applies replacement claims and masks in
memory and is relevant only where publication changes. The ratios use the
median of per-batch thread CPU ratios. Absolute times are batch p50/p95
milliseconds per build under load.
[Raw timings](../../../test/landmarks-sul/evidence/w240/timing.json)

| Site | CPU baseline → published p50/p95 | Wall baseline → published p50/p95 | Published ratio | Refreshed ratio |
| --- | ---: | ---: | ---: | ---: |
| Santo Alberto | 21.38/27.38 → 23.50/27.38 | 34.69/45.47 → 36.27/52.46 | 1.091 | 1.005 |
| Nossa Senhora da Queimada | 25.38/31.38 → 25.38/31.25 | 42.02/77.56 → 42.73/94.77 | 0.994 | 0.842 |
| Castelo de Silves | 33.25/39.00 → 33.25/43.00 | 46.75/129.41 → 64.98/95.15 | 1.000 | 0.946 |
| Sé de Silves | 41.00/48.88 → 41.00/50.75 | 65.34/94.40 → 61.85/102.08 | 0.997 | — |
| Ponte Antiga de Tavira | 54.63/70.25 → 58.50/68.38 | 89.24/148.92 → 99.98/156.04 | 1.073 | — |

The highest paired median CPU ratio was 1.091. The castle's loaded CPU batch
p95 rose from 39.00 to 43.00 ms on the published tiles (+10.3%) and measured
39.13 ms with the new claims and wall mask applied.

The waterfront benchmark passed all five sites in the resumed full run.
Paired wall ratios ranged from 0.925 to 1.026 against the 1.055 limit.
Ribeira measured 1.026 wall and 0.992 CPU after the interrupted run had
reported 1.076 wall and 1.040 CPU there.
The isolated Ribeira test also passed with a paired wall ratio of 1.040
and a CPU ratio of 1.065 over 396 fresh builds per variant. Candidate
CPU batch p50/p95 was 39.17/49.50 ms and wall p50/p95 was 52.10/89.73 ms.
The isolated command reported two passes including the enclosing test.

### Repository verification

The host ended the first serial suite before its aggregate result. The
resumed verification completed the prescribed command on the shared tree
at `0b62b72` in 2,092.31 s. It ran 2,587 tests, with 2,582 passes, three
failures and two skips. The two skips require raw Copernicus TIFFs. The
nine W240 cases passed in this run.

- `test/landmarks/placement-audit.test.js` reported
  `Expected values to be strictly equal: 647 !== 649`.
- `test/landmarks/survey-generation.test.js` reported
  `Missing survey controls for forte-de-santo-alberto-do-pessegueiro, forte-de-nossa-senhora-da-queimada`.
  The national fixture and import are covered by integration request 3.
- `test/landscape/wave19.test.js` reported
  `Cabo Girão p95 64.79 ms exceeds 55 ms` in the cliff preparation benchmark.

### Integration requests

1. Rebuild v10 L2 cell `0/-8/-25` for claims 187999924 and 187999925
   and publish the two new place records. Rebuild cell `0/-4/-34` for
   four additional castle claims, 810164985, 433030648, 1122581111 and
   1146544927. Five castle tower claims and the Sé claim are already in
   v10. Published tiles can show unclaimed extrusions alongside the new models
   until refresh.
2. Register `'forte-de-nossa-senhora-da-queimada': [159309869]` in
   `client/heritage/wall-masks.js`. The castle's 55470193 alias is in place.
3. Add `import { surveySites as sulW240 } from '../sul/w240-survey.mjs';`
   to `client/landmarks/audit/survey-controls.mjs`, spread `...sulW240`
   into the national survey array and regenerate the fixture. The two
   expected new rows were verified through the existing audit collector.
   The Silves and Tavira anchors already have rows.

```json
[
  ["forte-de-santo-alberto-do-pessegueiro", 0, -58504.64, -203475.58],
  ["forte-de-nossa-senhora-da-queimada", 0, -57918.06, -204042.95]
]
```

### Cameras

```json
[
  {"name":"forte-de-santo-alberto-do-pessegueiro-aerial","lat":37.83296311,"lon":-8.79580631,"h":68,"yaw":1.2512,"pitch":-0.2491,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"forte-de-santo-alberto-do-pessegueiro-eye","lat":37.83315929,"lon":-8.79779152,"h":17.11,"yaw":-0.259,"pitch":0.1015,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"forte-de-nossa-senhora-da-queimada-aerial","lat":37.82786799,"lon":-8.78981479,"h":87.81,"yaw":1.0665,"pitch":-0.489,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"forte-de-nossa-senhora-da-queimada-eye","lat":37.82820694,"lon":-8.79067604,"h":26.21,"yaw":1.0108,"pitch":-0.041,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"castelo-de-silves-aerial","lat":37.18984818,"lon":-8.43715503,"h":94.58,"yaw":0.4128,"pitch":-0.2811,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"castelo-de-silves-eye","lat":37.19030649,"lon":-8.43811998,"h":47.61,"yaw":-0.2874,"pitch":0.2737,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"se-de-silves-aerial","lat":37.18963567,"lon":-8.43931126,"h":88.99,"yaw":-1.0049,"pitch":-0.4424,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"se-de-silves-eye","lat":37.18999919,"lon":-8.43894464,"h":42.75,"yaw":-1.457,"pitch":0.4202,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"ponte-antiga-de-tavira-aerial","lat":37.12695282,"lon":-7.65081664,"h":53.35,"yaw":-1.6672,"pitch":-0.5128,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"ponte-antiga-de-tavira-eye","lat":37.1263283,"lon":-7.64995744,"h":5.7,"yaw":-0.1045,"pitch":-0.0405,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"farol-do-cabo-de-sao-vicente-aerial","lat":37.02278142,"lon":-8.9974597,"h":115,"yaw":-1.3267,"pitch":-0.5139,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"farol-do-cabo-de-sao-vicente-eye","lat":37.02296664,"lon":-8.9957648,"h":61.95,"yaw":1.654,"pitch":0.0746,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32}
]
```

### Enum requests

None.

## Wave 30 (W250)

### Wave 32 landmark audit

The Sé de Silves west front, lower bell-tower shaft and short north tower
use the castle's existing southern `redStone` (grés de Silves).
The Baroque bell chamber and cupola retain their limewashed treatment and
the four belfry openings. Two stepped projecting buttresses frame the
alfiz. The Gothic portal and outer moulding use pointed arch sections.
Buttress dimensions (≈0.82 m wide at the foot and ≈13.5 m total rise) and
arch profiles are model estimates. The west exposure follows the art
direction in W250. The conservation report also records later exterior
paint campaigns. [Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=69825) ·
[Direção Regional de Cultura do Algarve, portal conservation and façade plates](https://www.ccdr-alg.pt/site/sites/default/files/inline-files/03_Se_Silves_PedroGagob.pdf#page=8) ·
[Turismo de Portugal, local sandstone](https://www.visitportugal.com/pt-pt/content/se-catedral-de-silves)

The OSM plan is way 92741580 (46.00 × 32.50 m, 43.07 m ASL datum).
The source centroid and the registry origin differ by 0.004 m. The
principal axis differs by 0.010°. The two coastal control origins differ
by 0.003 m at Rocha and 0.002 m at Açoteias. OSM features-v4 © OpenStreetMap
contributors, ODbL.

| High LOD | HEAD triangles / draws | W250 triangles / draws |
| --- | ---: | ---: |
| Near | 2,344 / 17 | 2,392 / 17 |
| Middle | 2,132 / 17 | 2,180 / 17 |
| Far | 1,508 / 14 | 1,556 / 14 |

The near draw count is comparable to W219's 18–21, with fewer triangles
for this narrower façade update. The existing material map and shader
sampler budget are unchanged. The CPU renders use the same scale before
and after, with the OSM trace overlaid in red on the plans.
[Plan before](../../../test/landmarks-sul/evidence/w250/se-de-silves-plan-before.png) ·
[Plan after](../../../test/landmarks-sul/evidence/w250/se-de-silves-plan-after.png) ·
[West elevation before](../../../test/landmarks-sul/evidence/w250/se-de-silves-west-elevation-before.png) ·
[West elevation after](../../../test/landmarks-sul/evidence/w250/se-de-silves-west-elevation-after.png)

### Defect 176

The v10 replay builds the same High L0 terrain and sand as the tile
worker, applies Ocean's lower sea floor and Landscape's cliff and beach
mesh changes, then samples the resulting triangles. It also queries
`CollisionWorld.ground`, which calls `sampleTerrain`, and runs the
engine's `findTeleportSpot` with the exact flight options used by Capture.
The two beach cameras are on mapped dry sand, clear of mapped colliders
and the surveyed stacks. Both clear the visible sand by at least 1.70 m
and the engine ground by at least 0.50 m. The first 75% of each sightline
to its subject was checked at six terrain positions. The old coordinates
sampled 0.61 m and 2.02 m on the rendered v10 sand in the local replay.
The prior integrated heights of 13.8 m and 17.9 m remain unreproduced.
The regional clearance and final framing still need the host capture,
including any foliage, waves and other draw-time effects.

| Eye camera | L0 tile | Engine ground (m ASL) | Surface (m ASL) | Camera (m ASL) | Minimum approach clearance (m) |
| --- | --- | ---: | ---: | ---: | ---: |
| Sé de Silves | `0/0/-54/-538` | 40.40 | 40.40 | 42.11 | 2.82 |
| Praia da Rocha, Três Castelos spur | `0/0/-72/-553` | 0.99 | 1.03 | 2.73 | 1.92 |
| Falésia, Açoteias cliff rib | `0/0/-7/-560` | 2.60 | 2.63 | 4.34 | 1.71 |

### Interfaces and verification

```js
createLandmark(id, ctx, tier) // THREE.Object3D, tier 0, 1, 2 or omitted for THREE.LOD
surveySites // Array<{ id, region, zone, seed, radius, method, refs }> from w250-survey.mjs
```

```powershell
node test/landmarks-sul/w250-cameras.mjs --write
node test/landmarks-sul/w250-evidence.mjs render
node test/landmarks-sul/w250-evidence.mjs timing
node --test --test-concurrency=1 "test/landmarks-sul/*.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The Sul run passed 148 tests with zero failures or skips. The full-suite
waterfront benchmark passed all five sites. Across the 396 fresh builds
per site and variant, paired wall ratios were 0.995–1.018 and paired CPU
ratios were 0.976–1.037 against W181. Ribeira measured 33.83/44.33 ms
candidate CPU batch p50/p95 and a paired wall ratio of 1.015.

On the Sé's owning L0 tile `0/0/-53/-538`, High at 14:30, the paired
first-build CPU ratio was **1.038** against the cathedral source at
`e1d00f5`. The Node 24.19.0 replay alternates both versions over 12
pairs of eight fresh builds in one process under load. It includes the
worker payload and the engine tile adapter's landmark mount and disposal.
Both variants share the current worker and common modules. Tile reads,
regional preparation, bitmap rasterisation, GPU work and the main-thread
submission of common ground and prop geometry are outside the timer.

| First-build batch timing | HEAD p50 / p95 (ms) | W250 p50 / p95 (ms) | Median paired ratio |
| --- | ---: | ---: | ---: |
| Thread CPU | 48.88 / 56.63 | 50.75 / 56.63 | 1.038 |
| Wall | 68.83 / 77.93 | 70.15 / 80.05 | 0.963 |

[Paired timing samples](../../../test/landmarks-sul/evidence/w250/timing.json)

### Repository verification

The serial repository run finished in 1,248.07 s with 2,608 passes,
seven failures and two skips across 2,617 tests. All W250 checks passed.
The failures outside the Sul module were:

- `test/buildings/benchmark.mjs`: `test failed` in the summary. The isolated
  run passed in 35.77 s with wall ratio 1.0064 and CPU ratio 0.9811 over
  256 builds per variant.
- `test/landmarks/placement-audit.test.js`: `649 !== 655`.
- `test/landmarks/survey-generation.test.js`: `Missing survey controls for
  santuario-da-peneda, caldeiras-da-lagoa-das-furnas,
  piscinas-naturais-dos-biscoitos, baia-de-machico,
  capela-dos-milagres-machico, forte-de-nossa-senhora-do-amparo`.
- `test/life/walker-lod.test.js`: `Expected values to be strictly equal`
  for the instance digests of `comercio-eye` (`f6227ba2…` versus `efd90af4…`),
  `comercio-centre` (`0a2423af…` versus `814c6e28…`) and
  `lisboa-augusta-arco` (`a21292c6…` versus `8dbf57fd…`).
  Their enclosing three-cascade benchmark also failed.

### Integration requests

Use the [W250 camera file](../../../test/landmarks-sul/evidence/w250/cameras.json)
in place of the earlier pose records bearing these names. Capture with
`mode: "fly"` and the supplied absolute height. Verify the eye shots on
the host with `__game.world.sampleGround(__game.player.e, __game.player.n)`
and the final camera position if the displayed ground differs from the
replay. At Praia da Rocha the view faces the Três Castelos spur. At
Açoteias it faces the cliff rib.

The optional audit import in `audit/survey-controls.mjs` is
`import { surveySites as sulW250 } from '../sul/w250-survey.mjs';`.
Use it to cross-check the existing rows below. The legacy and W234
sources already emit these IDs, so adding them to the national array
would produce duplicates. The existing claim in cell `0/-4/-34` is
sufficient. No v10 rebake or heritage wall mask is needed.

```json
[
  ["se-de-silves",0,-27120.25,-275051.8],
  ["rochedos-da-praia-da-rocha",0,-36820.87,-283163.35],
  ["arribas-da-falesia-acoteias",0,-3234.57,-286572.04]
]
```

### Camera JSON

```json
[
  {"name":"se-de-silves-aerial","lat":37.18963567,"lon":-8.43931126,"h":90,"yaw":-1.0049,"pitch":-0.4526,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"se-de-silves-eye","lat":37.1899586,"lon":-8.4389684,"h":42.11,"yaw":-1.3656,"pitch":0.4909,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-praia-da-rocha-aerial","lat":37.11736878,"lon":-8.54785843,"h":55.04,"yaw":-1.918,"pitch":-0.7207,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"rochedos-da-praia-da-rocha-eye","lat":37.11773081,"lon":-8.54739909,"h":2.73,"yaw":-1.6226,"pitch":0.1513,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-falesia-acoteias-aerial","lat":37.08548212,"lon":-8.16854308,"h":52.85,"yaw":-0.1509,"pitch":-0.3484,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32},
  {"name":"arribas-da-falesia-acoteias-eye","lat":37.08625707,"lon":-8.16844221,"h":4.34,"yaw":-0.3079,"pitch":0.262,"time":14.5,"date":"2026-06-21","weather":"clear_nortada","mode":"fly","wait":32}
]
```

### Enum requests

None.

## Wave 30 (W263)

### Survey and models

| Place | Geometry and survey controls |
|---|---|
| Lagos, Praça Gil Eanes | Replaced the former Paços do Concelho (`b/62131281`) on its surveyed 22.29 × 16.76 m footprint. Its five-bay ochre façade, iron balconies and tiled roof face the square. A low circular plinth and an original procedural interpretation of Cutileiro's stone figure sit on the D. Sebastião node (`p/779440729`). The concentric dark bands use the existing paved faces inside `a/-6808791`. |
| Lagos, Jardim da Constituição | `estatua-de-gil-eanes` uses `p/11297707934` (mapped as “Gil Eannes”). The bronze figure, marble pedestal and barrel stand on that node, about 478 m from the D. Sebastião node. |
| Beja, Praça da República | Replaced `b/282530410` with the Misericórdia's rusticated limestone loggia. Three southeast-facing openings span the 17.61 m frontage, with two openings on each return. The Pelourinho follows `p/3995961452` at the other end of the square and carries the spiral finial, armillary sphere and iron cross. Its plinth and shaft wrap the old generic pillory for compatibility. |
| Faro, Jardim Manuel Bívar | Replaced the bandstand footprint `b/295313712` with an open, red and white iron coreto. The model orients the access steps along the garden; the existing paved axis is retained. The Arco da Vila's neoclassical façade and bell now face the garden from the north side of the surveyed passage `l/93610222`. |
| Tavira, Praça da República and Gilão | Replaced `b/1578846520` with an open nine-bay Câmara gallery and added the Grande Guerra memorial at `p/5310099517`. The park keeps its mapped basin `a/-22010403` and gets its octagonal coreto (`b/476531583`), beds and coping. Four retaining sections follow the mapped water boundary (`a/-21098839`) on both sides of the Ponte Antiga. The stone faces sit 0.30 m waterward of the bank to stay visible beyond the Ground cut. |
| Elvas, Praça da República | Replaced the uniformly coloured rigid square slab with a three-tone geometric calçada clipped to the live L0 paving. The existing cathedral footprint and claim stay in place. The former side tower becomes a full, square-facing ashlar bell front with two actual openings and a triangular pediment. |

The seven new anchors are generated from `features-v4` and `tiles-v10`. The 13.8 kB plan stores centimetre-rounded survey outlines, points and quay profiles. Geometry and paving are built from those inputs. Heights and ornament sizes are working visual estimates. The garden beds are authored within the mapped park.

References used for form and orientation:

- [Fototeca Municipal de Lagos, Praça Gil Eanes](https://fototeca.cm-lagos.pt/monumentos-e-patrimonio/praca-gil-eanes-3) and [Estátua de Gil Eanes](https://fototeca.cm-lagos.pt/monumentos-e-patrimonio/estauta-de-gil-eanes).
- [Património Cultural, Igreja da Misericórdia de Beja](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69869) and [Pelourinho de Beja](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=74239).
- [Universidade do Algarve, Faro bandstand](https://sapientia.ualg.pt/bitstreams/115ff00b-87e5-4248-8afb-1652be8e32f3/download#page=47) and [Faro bandstand reference photographs](https://commons.wikimedia.org/wiki/Category:Jardim_Manuel_B%C3%ADvar).
- [Município de Tavira, Paços do Concelho inventory record](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Fichas_do_Patrimonio_Arquitetonico_Vol.-V.pdf#page=192), [Jardins Históricos](https://cm-tavira.pt/site/ambiente/jardins-historicos/) and [1890 coreto drawing](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Coreto-do-jardim.pdf#page=1).
- [Município de Elvas, Igreja de Nossa Senhora da Assunção](https://cm-elvas.pt/descobrir/patrimonio/religioso/igreja-de-nossa-senhora-da-assuncao-se-catedral/) and [square and tower photograph](https://www.civitatis.com/fr/elvas/visite-privee-elvas/).

### Interfaces and verification

`LANDMARKS` exposes seven additional records. `createLandmark(id, ctx, tier?)` returns a `THREE.LOD` for these sites and for the revised Faro gate and Elvas models. Pass `0`, `1` or `2` to build a single tier. `collectSurvey(directory?)` in `w263-survey.mjs` returns the generated plan map and `surveySites` supplies the seven national audit inputs. Run `node client/landmarks/sul/w263-survey.mjs` to regenerate the checked-in survey.

Lagos and Elvas each have one overlay shared by their three tiers. The overlay binds to streamed `gnd.calcada` faces, including the street-light weights, at the common 1.5 cm lift. Its material carries the renderer's `streetSurface` flag. The standalone preview uses the surveyed ring elevations and a procedural mip chain. The v10 area probe measured **1,465.2 / 1,480.3 m²** at Lagos and **2,672.5 / 2,688.7 m²** for the Elvas fallback, with every sampled overlay triangle 1.50 cm above the top paving. The anchor tile contributes 1,909 and 2,349 triangles respectively, one draw each. Elvas uses Ground's specific `ELVAS` motif when that attribute is present, leaving the overlay hidden. The mount and eviction test covers a square crossing an L0 seam and preserves its border faces and light weights.

All seven anchors resolve to within 4.96 mm of the independent OSM controls. The 434.98 m of Gilão masonry give 81/81 sampled segments with at least 0.60 m of exposed face over the locally rendered cut. The nearest wall end clears the bridge endpoint by 5.19 m. Node probes confirm open façade bays at every tier and check both the Faro gate's garden-facing clock and the Elvas belfry's two apertures. Locally decoded copies of the five building rows pass through the normal bake claim and worker building paths, with the L1 and older-client geometry fallbacks retained.

| High preset | Near triangles / draws | Middle triangles / draws | Far triangles / draws |
|---|---:|---:|---:|
| Praça Gil Eanes | 4,271 / 12 | 3,463 / 12 | 1,467 / 11 |
| Estátua de Gil Eanes | 408 / 5 | 392 / 5 | 236 / 5 |
| Igreja da Misericórdia de Beja | 2,340 / 10 | 1,760 / 10 | 884 / 8 |
| Pelourinho de Beja | 1,880 / 5 | 1,640 / 5 | 464 / 4 |
| Coreto Manuel Bívar | 2,384 / 13 | 1,572 / 12 | 724 / 11 |
| Praça da República de Tavira | 4,206 / 16 | 2,694 / 16 | 1,386 / 16 |
| Jardim do Coreto, including quays | 6,756 / 13 | 3,206 / 13 | 1,204 / 12 |
| Arco da Vila | 1,708 / 12 | 1,660 / 12 | 580 / 10 |
| Praça da República de Elvas | 489 / 4 | 361 / 4 | 297 / 4 |
| Sé de Elvas | 1,546 / 14 | 1,438 / 14 | 1,414 / 14 |

The table counts submitted meshes per tier in the headless geometry adapter. The two plaza rows include their standalone paving faces. Live tiles use the clipped counts above. Browser rendering and GPU timing were outside this brief.

An alternating read-only comparison with `d05ab85` built the old single meshes and the new High near tiers 80 times each after 30 warm-ups. Headless construction p50 / p95 in milliseconds under desktop load were Faro gate **0.224 / 0.338 → 0.241 / 0.401**, Elvas square **0.109 / 0.198 → 0.096 / 0.185**, and Elvas cathedral **0.380 / 0.633 → 0.374 / 0.609**. The previous triangle / draw counts were 1,684 / 11, 551 / 4 and 1,746 / 11 respectively. These figures exclude GPU work and streamed paving clipping.

```powershell
node --test 'test/landmarks-sul/*.test.js' test/landmarks-sul/index.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The final isolated southern suite passed **164/164**. Both isolated waterfront runs passed all five performance sites under shared desktop load. At Ribeira, the paired wall ratios were **1.054** and **1.046**, with candidate CPU batch p95 **36.50 ms** in both runs. The same test filter also ran the independent v7 content test, which failed on the Ribeira Ground hash in both runs. It produced `0995d3f15eea5fbbb93bdcded7d7585771c6b763eed27d1ba0165274d7cb80a5` against `a22cb90da02b5d5b037b71dbd8315094676caf4d23b585814e385cf60736f7a9` in the shared worktree.

The requested serial full suite finished in **932.85 s** with **2,733 passed, 3 failed and 2 skipped**. All W263 tests and the waterfront performance gate passed (Ribeira wall ratio **1.035**, CPU batch p95 **39.00 ms**). The remaining failures were the national survey count (655 fixture rows for 669 active entries), the national generator (missing the 14 W263–W265 controls), and the Tomar v8 paving overlap probe. An in-memory merge of all 14 published survey inputs against the existing fixture accepted 669 controls, with a maximum new origin error of 0.329 m. In Tomar's current decoded v8 paving the shared edge filter leaves 21 candidate overlay triangles, versus 2,427 when the shading attribute is excluded from that filter. Tomar's shared binder and national audit files are integration-owned.

### Corrected cameras

`test/landmarks-sul/w263-cameras.mjs` measures the settled v10 terrain, roads and areas in Node and runs exact flight teleport. These twelve poses land at the supplied coordinates and heights. Each street view is 1.74 m or more above those surfaces, clears mapped buildings by at least 6.42 m, and is 10.00–35.13 m from its subject. The Elvas aerial is 90 m above the local surface and aims between the square and tower. Compare these with the W33 captures at High, keeping the date, hour and weather fixed.

```json
[
  {"name":"lagos-gil-eanes-w263-eye","lat":37.10269243,"lon":-8.67311915,"h":9.58,"yaw":-1.2261,"pitch":0.0938,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"lagos-constituicao-w263-eye","lat":37.09938612,"lon":-8.66939618,"h":10.79,"yaw":0.3643,"pitch":-0.0063,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"beja-loggia-w263-eye","lat":38.01575062,"lon":-7.86529842,"h":289.44,"yaw":0.9637,"pitch":0.0157,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"beja-pelourinho-w263-eye","lat":38.0153013,"lon":-7.86482078,"h":289.89,"yaw":-2.4558,"pitch":0.112,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"faro-bivar-w263-eye","lat":37.01579331,"lon":-7.93504271,"h":5.08,"yaw":-0.1635,"pitch":0.1108,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"faro-arco-w263-eye","lat":37.0148843,"lon":-7.93494513,"h":8.36,"yaw":-2.7862,"pitch":0.1962,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"tavira-camara-w263-eye","lat":37.12588975,"lon":-7.6500425,"h":7.08,"yaw":-1.8173,"pitch":0.1274,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"tavira-jardim-w263-eye","lat":37.12606079,"lon":-7.64905698,"h":5.06,"yaw":-2.331,"pitch":-0.0429,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"tavira-gilao-w263-air","lat":37.12649584,"lon":-7.64925187,"h":18,"yaw":-2.9914,"pitch":-0.4243,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"elvas-republica-w263-eye","lat":38.88066451,"lon":-7.16375814,"h":335.87,"yaw":-2.4068,"pitch":-0.0798,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"elvas-republica-w263-air","lat":38.88019427,"lon":-7.16334598,"h":422.44,"yaw":0.6066,"pitch":-0.8005,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"elvas-se-w263-eye","lat":38.88084402,"lon":-7.16379093,"h":337.52,"yaw":0.5586,"pitch":0.5835,"time":15,"mode":"fly","wait":25,"date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

- In the national placement audit, import `surveySites` from `client/landmarks/sul/w263-survey.mjs`, add the seven controls and regenerate `test/landmarks/survey-centres.json` using the existing fixture generator. Faro `arco-da-vila` and both Elvas registry anchors are unchanged.
- The Tomar paving binder's edge exclusion needs to distinguish pavement ribbons from plaza border shading on `aPavingEdges`. The southern binding clips to the surveyed plaza and accepts bordered area faces. Confirm Tomar's dual-carriageway and lighting probes before applying the same source-selection rule there.
- Refresh v10 mainland L2 cells `0/-6/-35` (Lagos), `0/2/-23` (Beja), `0/2/-36` (Faro) and `0/5/-35` (Tavira), with the same v10 pipeline inputs and current registries. Five building records require updated landmark claims. Elvas already carries its existing cathedral claim and both of its changes are client-side.
- The current generic Heritage batch receives the Beja pillory from both the optional point tag and the legacy index. At integration, consider suppressing point `3995961452` in both paths when the corresponding southern model is active to remove the redundant hidden triangles. The model's wider stone sections also support builds that retain the legacy point.

### Enum requests

None.

## Wave 30 (W271)

The Alqueva model follows 458 m of the surveyed ER 255 axis (`l/33092732`)
at 154 m ASL. Its 7 m crest carries an asphalt road and concrete parapets.
The indexed arch faces taper and curve towards the 58 m foundation, with
separate concrete shading for the arch and the coping. Two adjacent spillway
mouths follow `l/1059222261` and `l/1059222259`. The powerhouse shell follows
`b/805120230` at the downstream toe. The exposed concrete and the face offsets,
gate details and powerhouse elevations are visual approximations. The cameras
and geometry retain the existing mainland anchor and absolute height datum.

The model uses published crest and foundation dimensions and exterior
reference photographs. The reservoir stays at the elevation provided by the
existing water meshes (145.70 m ASL at the v10 dam). The full-supply reference
is 152 m ASL. [APA dam inventory](https://cnpgb.apambiente.pt/content/alqueva) ·
[Secil project photographs](https://www.secil-group.com/en/secil/what-we-do/reference-works%20/alqueva-dam)

`createLandmark('barragem-de-alqueva', ctx, tier?)` builds the existing
southern LOD root, or an individual tier 0, 1 or 2. At High the transitions
are at 195 and 570 m. The existing southern `onTileAdded(key, group, payload)`
hook applies a bounded cut to the live L0 terrain and regrades the local
asphalt. The terrain cut feathers into the gorge and the two approaches.
It preserves the lake meshes and clips the sloping water ribbons where
the old DEM draped them through the wall. `onTileRemoved(key)` restores the
render attributes and indices. The helpers
`fitAlquevaSurface(tile, positions, kind)` and
`alquevaWaterIndices(tile, positions, indices)` preserve untouched buffer
identity. The crest and approach grading applies to rendering. Walking and
driving continue to sample the baked collision surface.

### Verification

`test/landmarks-sul/alqueva.test.js` checks the 458 m surveyed alignment,
the 96 m wall height and face winding at every tier. On the decoded v10
tiles and their ground, road, area and water meshes, the downstream camera
has a sightline to the wall at 74 m ASL, 80 m below the crest. Sampling at
159 points along the ray found 20 terrain or surface obstructions before
the edit and zero after it, with a closest margin of 1.32 m. The fit lowered
2,239 L0 terrain vertices and removed 143 sloping water triangles. The
crest camera sits 1.67 m above the adjusted asphalt.

| High | Triangles | Draws |
|---|---:|---:|
| Near | 4,694 | 14 |
| Middle | 1,750 | 14 |
| Far | 588 | 14 |

In one Node 24.19.0 process, 100 alternating High builds per case after
25 warm-ups gave wall p50/p95 of 0.182/0.508 ms for the 1,636-triangle
model at `ec26187`, 0.943/1.430 ms for the three new tiers together and
0.315/0.755 ms for the new middle tier alone. These headless measurements
exclude the live tile hook and GPU work.

The southern suites passed 195 checks in 27.57 s. Each of the two isolated
waterfront runs passed seven checks, including all five paired controls.
The full serial suite finished in 798.06 s with 2,780 passes, zero failures
and two skips for unavailable raw Copernicus TIFFs. The four Alqueva checks
also passed in a final focused run.
The controls used 396 first builds per variant and location against
`a7d71b8`. Wall p50 and CPU ratios are followed by candidate wall p50 in
milliseconds under desktop load.

| Site | Run 1 wall / CPU | Wall p50 | Run 2 wall / CPU | Wall p50 | Full suite wall / CPU | Wall p50 |
|---|---:|---:|---:|---:|---:|---:|
| Ribeira | 1.020 / 1.030 | 23.26 | 1.016 / 1.030 | 26.55 | 1.042 / 1.076 | 25.59 |
| Ribeira das Naus | 1.013 / 1.027 | 20.63 | 1.011 / 1.013 | 23.96 | 1.002 / 1.039 | 21.65 |
| Cais do Sodré | 1.031 / 1.030 | 24.11 | 1.033 / 1.026 | 25.77 | 1.051 / 1.036 | 22.05 |
| Gaia | 0.955 / 0.922 | 11.48 | 0.971 / 0.971 | 11.01 | 0.945 / 0.929 | 10.61 |
| Aveiro | 1.018 / 1.007 | 25.12 | 1.025 / 1.002 | 24.71 | 1.020 / 0.989 | 24.18 |

```powershell
node --test --test-concurrency=1 "test/landmarks-sul/*.test.js" test/landmarks-sul/index.js client/landmarks/sul/wave7.test.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

`test/landmarks-sul/w271-cameras.json` contains the downstream view from
about 400 m, the crest road and the aerial. The cameras use fly mode at
15:00 on 21 June in clear weather. This round used decoded tiles and CPU
geometry checks. Browser captures and GPU timings remain for integration.
Both crest tiles were also decoded and fitted with editions v5 through v10.
All editions returned finite terrain. At 127 shared-edge samples per
edition the maximum terrain seam difference stayed at its original 3.22 m.
That sample is about 165 m downstream in the existing tailwater terrain,
outside the cut.

### Round 2

The round-one captures show screen-aligned black patches over the terrain and
sky. The L0 update kept the terrain indices. Its normal rebuild passed a
cloned `Int8Array` directly to Three.js for the asphalt mesh. Accumulating
face normals in that array overflowed signed bytes and normalising back into
it truncated most components. Replaying that write path on the two affected
v10 tiles found 57 zero normals at submitted road vertices. On the terrain,
the original height cap also mapped the tops and bottoms of some vertical
skirt faces to the same elevation. It flattened 28 skirt triangles and left
24 zero normals at submitted terrain vertices.

A native D3D11 ANGLE probe on the RTX 5080 reproduced the colour failure
without a browser. Normalising a zero normal produced 13 non-finite HDR
pixels in a 256 × 144 image. The game's four High bloom levels spread those
values to 5,904 of 9,216 bloom pixels. The display composite turned 23,904
of 36,864 output pixels black. A valid packed normal produced zero
non-finite and zero black pixels on the same path.

The southern tile hook now uses
`fitAlquevaNormals(before, after, indices, source)` to accumulate in floating
point and quantise once. It preserves the input encoding and vertex
orientation. The original normal is the fallback where faces contribute no
direction. `fitAlquevaSurface` also applies the top vertex's displacement to
each terrain skirt column, preserving its depth and triangle topology.
The arch, road, spillway and powerhouse use the round-one model dimensions.

The regression tests check 233 packed road normals and 2,439 terrain
normals through the southern tile hook on v10. They find zero newly degenerate
terrain faces. A CPU depth raster casts 57,600 pixel-centre rays with
front-face culling at each of the four verification poses. It finds **zero
local coverage holes and zero escaped rays below the horizon**. The backdrop
uses the local L1 and L2 terrain outside the edited L0 tiles. The negative
control removes one L0 tile and detects missing coverage. The 74 m sightline
retains its 1.32 m closest margin. The powerhouse test clears both claim
fields before rebuilding the generic case, and exercises unclaimed and
claimed decoded inputs within the same test.

The original `barragem-alqueva-eye` pose is in the downstream toe area,
63 m to the west and 65 m downstream in the local frame. Its nearest point
on the crest is at station −68, about 71 m away. A heading of 4.0 rad faces
downstream, about 109° away from the arch centre. Use
`alqueva-w271-downstream` for the concrete wall and
`alqueva-w271-aerial-45` for the oblique aerial. Both are in
`test/landmarks-sul/w271-cameras.json`. The integrated visual rerun remains
with the architect.

The southern suites passed all 197 checks in 28.62 s. Each of the two
isolated waterfront runs passed all seven checks, including all five paired
controls. The paired wall p50 and CPU ratios against `a7d71b8` are followed
by the candidate wall p50 in milliseconds under desktop load.

| Site | Run 1 wall / CPU | Wall p50 | Run 2 wall / CPU | Wall p50 | Full suite wall / CPU | Wall p50 |
|---|---:|---:|---:|---:|---:|---:|
| Ribeira | 1.025 / 1.030 | 26.85 | 1.023 / 1.040 | 24.57 | 1.038 / 1.061 | 27.57 |
| Ribeira das Naus | 1.007 / 1.009 | 22.73 | 1.016 / 1.017 | 23.59 | 1.011 / 1.064 | 23.62 |
| Cais do Sodré | 0.985 / 0.991 | 24.89 | 1.013 / 1.011 | 22.30 | 0.988 / 1.033 | 24.98 |
| Gaia | 0.928 / 0.893 | 9.95 | 0.928 / 0.966 | 9.47 | 0.923 / 0.965 | 10.78 |
| Aveiro | 0.989 / 0.997 | 20.78 | 0.996 / 1.012 | 22.47 | 1.014 / 1.053 | 24.48 |

The full serial suite took 826.86 s for 2,829 checks, with 2,825 passes,
two failures and two skips for unavailable raw Copernicus TIFFs. The
waterfront controls and the Alqueva checks passed in that run. The national
placement check has 669 fixture controls for 680 registered landmarks.
The 11 entries missing from the fixture belong to Centro and Norte.
The regeneration test reports the eight Norte survey controls still
missing from the generator. These shared audit files are outside W271.
The existing Alqueva origin is 3.1 mm from its registered control.

### Integration requests

- Refresh mainland v10 L2 cell **`0/6/-20`** to publish the exact
  powerhouse replacement claim and the crest way metadata. The rest of
  ER 255 remains in the tile as a route, and the adjacent industrial
  building (`b/1422287092`) retains its own footprint. A PTT1 round-trip
  on the locally decoded L0 confirmed the exact building suppression.
- If crest traversal is needed, use the same crest interval and approach
  grade for the road-support and player-ground queries. The supplied crest
  pose uses fly mode at the measured visual road height.

### Enum requests

None.

## Wave 30 (W287)

### Survey and models

The southern catalogue grows from 120 to 124 records. Anchors and plans use
the local `features-v4` extract. Footing and approach elevations use decoded
`tiles-v10`. No source photographs or meshes are included.

| Landmark | Working plan and geometry |
|---|---|
| Capela de Nossa Senhora da Rocha | `b/157926593` supplies the ≈20 × 9 m chapel footprint. Three open narthex bays have two separate carved-capital columns. An octagonal dome and hexagonal spire rise above the whitewashed body. The low neck returns follow sections of `l/436972178`. The two stepped approaches are visual reconstructions fitted to the local terrain. The v10 ground at the chapel is ≈0 m ASL. The layered rock replaces that missing relief on the mapped spur of `l/1252636698`, with a ≈23.8 m crest and a landward join at the existing DEM slope. |
| Lóios and Cadaval, Évora | `b/162374707`, `b/-2174123`, `b/162550796` and `b/770898236` supply the church, convent, palace and pentagonal tower. The church has a polygonal chancel and a five-archivolt pointed portal behind a deep open porch. The two convent courts are open to the sky. The palace carries the square front tower and the pentagonal tower with crenellations. The heights, recess depth and detailing are estimates. All three tiers clear the built Templo Romano envelope and the public forecourt. |
| Mosteiro de Flor da Rosa | The fortified church follows `b/-11840624` and the palace and cloister follow `b/-11840623`. The ≈24.7 m silhouette picks out the tall crenellated church, stepped palace towers, buttresses, lancets and open cloister arcades. The neighbouring hotel extension stays on its existing footprint. |
| Ponte Romana de Vila Formosa | The mapped old tertiary bridge is `l/1368442185`. The granite model is 116.50 × 6.70 m, with six 8.95 m round spans and five smaller flood openings through the piers. The deck is level at an estimated 140.40 m ASL. The arch stations, cutwater sections and minor openings are approximations. The modern EN 369 crossing (`l/142011029`) keeps its original geometry. |

Architectural references:

- [Património Cultural inventory for Nossa Senhora da Rocha](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73026), [Museum With No Frontiers chapel and narthex survey](https://islamicart.museumwnf.org/database_item.php?id=monument%3Bisl%3Bpt%3Bmon01%3B14%3Bpt) and [EuroVelo report on the Praia Nova access](https://euroveloportugal.com/en/poi/praia-nova-6).
- [Lóios church inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69784), [Lóios convent inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69781), [Palácio Cadaval](https://palaciocadaval.com/sobre/) and [Évora Municipal Archive](https://arqm.cm-evora.pt/index.php/pt-afcme-vpc-4034-811?sf_culture=pt).
- [Flor da Rosa inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69839) and [Património Cultural monastery survey](https://www.patrimoniocultural.gov.pt/patrimonio-cultural-material/mosteiros-conventos-pt/).
- [Vila Formosa inventory and measured deck dimensions](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70180) and [CIMAA heritage trail](https://feelnature.cimaa.pt/os-percursos/percurso/alt-pr2-rota-do-castelo-da-seda).

### Interfaces and limits

- `createLandmark(id, ctx, tier?)` uses the existing southern entry point.
  The four IDs are in the audit rows below. The default returns an eager
  `THREE.LOD` and an explicit `0`, `1` or `2` builds one tier.
- `collectSurvey(featuresDir?)` returns the four model plans.
  `surveySites` exports the independent audit inputs. Run
  `node client/landmarks/sul/w287-survey.mjs` to regenerate the centimetre-rounded
  plan from the local data.
- `isVilaFormosaTile(tile)` selects the single L0 tile containing the entire
  old deck. `vilaFormosaRoadIndices(tile, key, positions, indices)` reuses
  the southern live-index masking pattern. It cuts the old asphalt, parapets,
  piers and calçada inside the surveyed corridor when the landmark is mounted.
  Tile removal restores the original index. The decoded old deck yields
  440 masked triangles in isolation. Passing all the other decoded road rows
  through the same filter yields zero removals. Ground and road support for
  movement still use the baked heights. The old span endpoints differ from
  the level model by about 1.2 m and 0.8 m, respectively.
- The Rocha reconstruction is a render surface. The baked collision grid
  still has the missing promontory. The eye pose on the crest uses a measured
  absolute height. This change uses the existing coastal stone, whitewash,
  granite, roof tile and paving materials. No terrain sampler is added.

### Evidence and reproduction

[Plan and elevation renders](../../../test/landmarks-sul/evidence/w287/)
are CPU geometry renders. [Camera JSON](../../../test/landmarks-sul/w287-cameras.json)
holds the four aerials, four eye poses and one beach pose. The Node sampler
checked the v10 ground, roads, paving, mapped building footprints and tree
points. The closest mapped tree to an eye position is 6.9 m away. The
current capture runner reads absolute `h`. The file also provides
`eye` for poses whose rendered surface agrees with the baked ground.
The local cliff-job check confirms the modeled Rocha crest stands above
the streamed cliff mesh and the neck joins the existing slope. The W234
models lie outside the new rock envelope.

```powershell
node test/landmarks-sul/w287-evidence.mjs
node test/landmarks-sul/w287-timing.mjs
node --test --test-concurrency=1 'test/landmarks-sul/*.test.js' test/landmarks-sul/index.js client/landmarks/sul/wave7.test.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The independent survey checks measured at most **4.8 mm** of anchor separation
and **0.0031°** of long-axis separation. Rays through each discrete opening
verify the Rocha porch and both sets of openings on the bridge.

| High preset | Near triangles / draws | Middle triangles / draws | Far triangles / draws |
|---|---:|---:|---:|
| Rocha | 4,827 / 12 | 3,147 / 12 | 1,527 / 11 |
| Lóios and Cadaval | 8,415 / 11 | 7,719 / 11 | 5,175 / 9 |
| Flor da Rosa | 5,403 / 6 | 5,139 / 6 | 3,963 / 6 |
| Vila Formosa | 1,390 / 5 | 982 / 5 | 778 / 5 |

The bridge submits the deck and cutwaters once for the streamed root.
The three distance tiers replace just its vault mesh. The table counts the
fixed part once in each active tier.

The paired first-build replay used production worker builders on fresh v10
decodes. A headless adapter placed and mounted the landmark and ran the live
Southern mask. The reference reproduces HEAD's generic buildings and road,
with the same shared builders for both variants. The candidate substitutes
the seven rebake claims in memory. There were 120 timed builds per variant
at each building site and 480 at the bridge, with AB/BA ordering. These are
Node 24.19.0 measurements under shared desktop load. GPU upload, real browser
texture generation and draw time are outside the replay.

| L0 tile | Thread CPU p50 (ms) | CPU change | Wall p50 (ms) | Candidate mount p50 (ms) |
|---|---:|---:|---:|---:|
| Rocha `0/0/-44/-558` | 43.00 → 46.83 | +8.9% | 45.04 → 47.18 | 2.68 |
| Évora `0/0/38/-238` | 158.83 → 161.42 | +1.6% | 163.36 → 166.26 | 7.20 |
| Flor da Rosa `0/0/81/-79` | 44.25 → 45.58 | +3.0% | 47.03 → 49.50 | 3.80 |
| Vila Formosa `0/0/58/-98` | 14.00 → 14.65 | +4.6% | 14.48 → 15.34 | 1.09 |

The southern group passed **208** checks in 53.15 s. The final focused run
after consolidating the bridge vault and deck passed **7** checks in 2.48 s.
The two isolated waterfront runs passed **7/7** each, including all five
paired performance sites. The Ribeira paired wall ratios were **1.006**
and **1.054**, with candidate CPU batch p95 **33.83** and **36.67 ms**.

The requested full serial suite took **1,058.11 s**. It passed **2,897**
tests and skipped **2** because the raw Copernicus TIFFs were unavailable.
All seven W287 checks and the five waterfront performance controls passed.
At Ribeira, the full-suite paired wall ratio was **1.053** and candidate
CPU batch p95 was **36.50 ms**. The two failures were the expected checks
of the shared placement fixture in the concurrent worktree:

- `registry origins are within 5 m of their surveyed centres and documented origin offsets`
  reported `680 !== 687`.
- `the placement fixture reproduces byte for byte from the surveys` reported
  `Missing survey controls for elevador-do-bom-jesus, ponte-516-arouca, mosteiro-de-arouca, capela-de-nossa-senhora-da-rocha, loios-e-palacio-cadaval, mosteiro-de-flor-da-rosa, ponte-romana-de-vila-formosa`.

An in-memory merge of all seven pending controls produced 687 rows and a
maximum new origin separation of 5.45 mm. No national audit files were edited.

### Integration requests

- Add `import { surveySites as sulW287 } from '../sul/w287-survey.mjs';`
  to `client/landmarks/audit/survey-controls.mjs`, spread `...sulW287` into
  its exported list, and regenerate the national fixture. Expected rows:

```json
[
  ["capela-de-nossa-senhora-da-rocha",0,-22522.08,-285507.05],
  ["loios-e-palacio-cadaval",0,19710.26,-121573.61],
  ["mosteiro-de-flor-da-rosa",0,41835.38,-40031.04],
  ["ponte-romana-de-vila-formosa",0,30066.10,-50148.31]
]
```

- Publish the seven exact building claims by rebaking v10 L2 cells
  `0/-3/-35` (Rocha), `0/2/-15` (Évora) and `0/5/-5` (Flor da Rosa).
  Vila Formosa masks the live v10 bridge without a rebake. Cell `0/3/-7`
  publishes the optional `l/1368442185` line metadata on the next bake.
- The mapped generic church shapes yield through their building claims.
  The existing public walls outside the models remain visible.
  No Heritage wall-mask row is needed.

### Enum requests

None.

### Round 2

The Rocha crest is approximately 26 m ASL at the chapel. Its shape follows
coast way `l/1252636698` and uses cliff way `l/1249999782` to locate the
western recess. The tapered mesh has battered faces, exposed bedding, tidal
undercuts, a marine opening below the tip, and a rounded scrub-covered crest.
The sea opening and erosion profiles are approximations. The easterly stairs
follow the reconstructed rock face, and the low wall segments sit on the
crest. The chapel footing extends into the rock. The mesh uses Landscape's
calcarenite palette and strata shader with vertex colours. W234's existing
models and Landscape's files retain their original code.
[Museu de Portimão geological guide](https://museudeportimao.pt/livro/Guia_Pt_08-02-2019_high.pdf#page=16) ·
[Património Cultural chapel inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73026)

The live Sul tile hook samples the visible Rocha model's near crest triangles
through `World.ground`, following Norte's regional ground hook. The player
keeps that support at walking height and receives a blocked step at the
unsupported cliff edge. The original ground query resumes on tile eviction.
The private collision grid reads baked terrain heights and uses vertical
building prisms for lateral blocking. Cold teleport, the beach stair
collision and cave traversal still use that grid.

The Lóios front uses lime-white render, shallow limestone dressings, a low
4.62 m segmental galilee entrance, a recessed five-archivolt Gothic portal,
a framed choir window, a trimmed pediment and a compact bell bay. The portal
reveal and bell-bay placement are approximate. The interior wire-like beams
were removed. The church still clears the temple and public square.
[Património Cultural church inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69784) ·
[Évora municipal archive photograph](https://arqm.cm-evora.pt/index.php/pt-afcme-edn-3298-50247) ·
[Évora medieval heritage route, photo 8](https://www.cm-evora.pt/wp-content/uploads/2020/06/planta-medieval-10.pdf#page=2) ·
[NOVA FCSH architectural study, façade view and description](https://projetos.dhlab.fcsh.unl.pt/files/original/35a4bb57ce7a98ce56661cf2a85e72e9524a2ebb.pdf#page=66)

Vila Formosa's new eye pose is on the south bank at latitude 39.21541969°,
longitude −7.78508885°, and 137.70 m ASL. It is 1.70 m above the v10 bank
and faces the spans. The accepted Flor da Rosa work and bridge model,
live road mask and aerial pose were retained.

The CPU depth raster uses decoded v10 terrain and overlays, including
Landscape's Rocha cliff meshes and the active bridge road mask. At
480 × 270 it finds 64 visible chapel pixels from the updated beach pose
and 4,470 bridge pixels with five clear gaps in the arch row. The three
Rocha tiers bound all quad areas by 43.79, 59.13 and 75.28 m². The crest
and full plan silhouette stay at least 34.0° and 4.77° from a right angle,
respectively. The walking test
drives a real Player step through the mounted ground sampler.
The [camera list](../../../test/landmarks-sul/w287-cameras.json) and
[CPU renders](../../../test/landmarks-sul/evidence/w287/) were regenerated.

| High preset | Near triangles / draws | Middle triangles / draws | Far triangles / draws |
|---|---:|---:|---:|
| Rocha | 9,360 / 13 | 5,236 / 13 | 2,940 / 12 |
| Lóios and Cadaval | 8,938 / 15 | 8,216 / 15 | 5,612 / 12 |

The landmark source prepares Rocha's immutable rock coordinates once.
The existing paired Node replay measures fresh tile builds after loading
the modules, including geometry and material allocation on mount.
Thread CPU p50 was 35.17 → 35.17 ms for Rocha and 132.83 → 136.75 ms
for Lóios. Wall p50 ratios were 1.025 and 1.045, respectively.

The southern group passed 211 tests. The one isolated waterfront run
passed all seven checks, including the five paired performance sites.
Ribeira returned a paired wall p50 ratio of 1.022 and candidate CPU
batch p50/p95 of 28.67/33.83 ms per build. Round 2 validation used Node
and CPU renders. Client visuals and GPU timings await the next capture.

Building claims require v10 L2 rebakes for `0/-3/-35` (Rocha), `0/2/-15`
(Évora) and `0/5/-5` (Flor da Rosa). Cell `0/3/-7` is optional for the Vila
Formosa line metadata. The live bridge mask works on the current tiles.

## Wave 30 (W300)

The Rocha rock now follows the W287 coast along an asymmetric, tapering
spur. The neck joins further into the landward slope. Rounded shoulders and
a descending seaward crest frame the chapel terrace at 26 m ASL. Three
tidal recesses cut into the west face, the east face and the seaward shoulder.
Two detached stacks sit beyond the surveyed tip. The headland and stacks
share one indexed calcarenite mesh in each tier. Recessed orange and ochre
beds alternate with lighter ledges. Iron staining varies down the flanks, and
the weathered crest carries muted scrub patches and low shrub clusters clear
of the porch and centre path.

The two beach-level portals share an oblique, shaded vault and floor with
continuous mouth edges. Portal stations are explicit at every tier. The
visual tunnel alignment, recess depths and stacks are procedural estimates.
The mapped W287 coastline, chapel and fort rows, anchor, claim IDs, chapel
meshes and west stair coordinates retain their original definitions. The east
stairs use the same longitudinal stations and elevations and follow the new
face laterally. The existing crest sampler still reads the visible near-tier
triangles. Beach movement and tunnel traversal remain subject to baked terrain
collision.

The local rock colour follows the Lagos–Portimão Formation sandstones and
carbonates described in the regional geosite study. VisitPortugal and
EuroVelo document the connection between the two beaches. The published
tunnel length is approximate, and the feature extract carries no surveyed
tunnel centreline at this site. The visual alignment seats both mouths above
the decoded v10 coastal surfaces.
[Geosite study](https://research.unl.pt/ws/portalfiles/portal/34021003/land_10_00918.pdf#page=11)
· [Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/praia-da-senhora-da-rocha)
· [EuroVelo](https://euroveloportugal.com/pt/poi/praia-nova)

### Interfaces and verification

`createLandmark(id, ctx, tier?)` retains its existing public interface.
`rochaRock(parts, tier)` generates `{ positions, indices, uvs, colors,
ground, outline, eastStairs, headlandVertexCount }`. `ground(x, z)` returns
the triangle height in local model metres or `undefined` off the crest.
`headlandVertexCount` marks the first stack vertex. There is no module-load
mesh generation. The game builds the selected model through the existing
Southern catalogue. `addRochaRock(g, tier)` installs the model and returns
the generated rock data. `mountRochaGround(world, player, activeGround)`
retains its existing ground-query and restore contract.

The High near crest relief is **6.23 m** outside the chapel terrace. The
middle and far tiers measure **6.30 m** and **6.24 m**. The near toe width
narrows from **25.91 to 4.65 m** between local z = 0.5 and 60 m. At y = 2.9 m
relative to the overhanging face at y = 8 m, the three near recesses measure
**5.23, 5.06 and 3.14 m**. The mean blue-channel multiplier of the weathered
shoulder is at least 15% above the exposed beds, whose G/R ratios range from
**0.55 to 0.94**. The tunnel floor is **1.17 m ASL**. The
highest decoded v10 coastal surfaces along the west and east verification
approaches are **0.03 and 0.62 m ASL**. The existing 480 × 270 beach sightline
resolves **76 chapel pixels** at the W287 pose. The High near model drops from
**9,360 to 9,014 triangles** with **13 draws** in both builds. Middle and far
submit **5,759 and 3,340 triangles**, with **13 and 12 draws**.

The [plan](../../../test/landmarks-sul/evidence/w300/plan-before-after.png),
[east elevation](../../../test/landmarks-sul/evidence/w300/east-elevation-before-after.png)
and [west elevation](../../../test/landmarks-sul/evidence/w300/west-elevation-before-after.png)
compare `d87e9c8` on the left with W300 on the right. They are CPU mesh renders
with the vertex pigments and equal projections in each pair. The red line in
plan is the W287 OSM trace. The [camera list](../../../test/landmarks-sul/evidence/w300/cameras.json)
contains the three unchanged W287 poses and a fly pose for each tunnel mouth.
Use High at 15:00 on 21 June 2026 in `clear_nortada`. These captures have not
been run in WebGL.

```powershell
node test/landmarks-sul/w300-evidence.mjs
node test/landmarks-sul/w300-evidence.mjs --timing
node --test --test-concurrency=1 'test/landmarks-sul/*.test.js' test/landmarks-sul/index.js client/landmarks/sul/wave7.test.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Test results and budget

The Southern suite passed **216/216** tests in **42.05 s**. The final focused
run passed **15/15** W287 and W300 checks in **5.20 s**, including a regression
for the final crest point landing on the surveyed tip.

Both isolated v7 waterfront runs passed **7/7**, in **103.55 s** and **107.48 s**.
Across the five controls, wall p50 ratios against W181 were **0.932–1.025**
and **0.944–1.035**. At Ribeira, candidate thread CPU p95 was **31.33 ms**
and **33.83 ms** under desktop load.

The requested serial repository run finished in **1,441.15 s** with
**3,009 passes, zero failures and two skips** out of 3,011 tests. Both
skips require raw Copernicus TIFFs. The full-suite waterfront comparison
also passed, with a Ribeira wall p50 ratio of **1.046** and thread CPU
p95 of **36.67 ms** under desktop load.

The [paired tile replay](../../../test/landmarks-sul/evidence/w300/timing.json)
used fresh v10 decodes of `0/0/-44/-558` and the same production worker
builders for both variants. Each variant builds and disposes its own landmark
with the headless adapter. Node 24.19.0 ran 14 alternating pairs of 16 builds
at High under desktop load, after three warm-up pairs. Median thread CPU
increased **5.1%** and the median of the per-pair CPU ratios was **1.025**.
The initial 12 × 12 replay had increased **10.9%**. The final generator
reuses the scalar bed factors and each station's brow and stratum terms
within the build. Texture uploads and browser rendering are outside this
measurement.

| Milliseconds per tile | W287 p50 / p95 | W300 p50 / p95 |
| --- | ---: | ---: |
| Thread CPU, worker build and landmark mount/dispose | 38.06 / 40.00 | 40.00 / 43.00 |
| Wall time through mount | 38.34 / 48.00 | 40.29 / 52.70 |
| Landmark mount wall time | 1.93 / 3.14 | 3.91 / 5.31 |

### Integration requests

Review the supplied cameras on v10 to confirm the rock finish and tunnel
openings with the game renderer. The existing v10 tile publishes the W287
chapel claim. No rebake is required for W300.

### Enum requests

None.

## Wave 30 (W311)

### Diagnosis

The two v10 L0 tiles are `0/0/-45/-558` and `0/0/-44/-558`, in L2 cell
`0/-3/-35`. The W48 camera file backs off from W300's
verification points, which were already about 17 m away from the actual
mesh thresholds. All four requested positions have baked `LC.SEA` and
terrain within 5 mm of 0 m ASL. W48's HUD shows that the captures were
framed from other positions. The table reprojects the HUD's rounded
coordinates and samples the Ground and Landscape layers in the local
v10 replay.

| W48 capture | HUD lat, lon | Baked and rendered terrain (m ASL) | Highest Ground overlay (m ASL) |
|---|---|---:|---|
| East, 12 m | 37.09683, −8.38629 | 3.66 | `gnd.sand` 3.70 |
| East, 40 m | 37.09684, −8.38627 | 1.98 | `gnd.dirt` 2.07, `gnd.sand` 2.01 |
| West, 12 m | 37.09651, −8.38681 | 10.68 | `gnd.dirt` 10.73 |
| West, 40 m | 37.09657, −8.38720 | 16.05 | `gnd.dirt` 16.10 |

The high surfaces follow the DEM. The East sand polygon drapes over the
ramp. The West captures are on the upslope side of the mapped Praia Nova
beach. The model also had a low west bed crossing the straight line
inside the bore. The W287 access steps are separate landmark geometry.
The replay preserves the steps and includes them in the camera ray checks.

The threshold datum is 1.17 m ASL and the linear distance between the
W300 mouth stations is 48.10 m. The extended straight axis leaves Praia
Nova after about 8–12 m on the west side and enters the rising cliff on
the east side. From the east threshold it reaches about 10 m ASL after
16 m and 24 m ASL after 60 m. `w311-replay.mjs` prints each layer every
4 m, including the 60 m extension on each side. The two exterior
approaches turn onto the mapped sand (OSM beach ways 119246518 and
1249999772). The Algarve tourism sources confirm the beach-to-beach
connection and give an approximate real length of 60 m. W311 uses the
existing procedural mouth stations. [Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/praia-da-senhora-da-rocha) · [EuroVelo Portugal](https://euroveloportugal.com/pt/poi/praia-nova)

### Implementation and interfaces

The Southern plugin seats the existing live terrain and sand near each
mouth. It lowers overlapping coastal platform, path and calcarenite
facets below the visible sand within the same cut. The narrow, level
approaches blend into the existing terrain from 43 to 57 m along the
approach and from 5.5 to 10 m across. The renderer reuses the existing
indices, materials and attributes. Position and normal edits are fitted
once per live geometry or position replacement, including asynchronous
Landscape mounts, and released when the landmark or tile hides.

The vault rises 3.2 m above its level floor. Its interior stations now
follow a straight line. The adjacent west bed clears the bore, leaving
the upper cliff, chapel, stairs, stacks and crest sampler in place. The
Southern walking-height query provides support along the fitted sand and
bore while the landmark is mounted. The engine's baked collision and
cold teleport inputs keep their existing data format.

- `rochaMouths` is an array of `{ side, x, z, direction: [dx, dz] }` in model metres.
  `rochaTunnelFloor` is the ASL datum. `rochaLocalPoint(e, n)` and
  `rochaZonePoint(x, z)` convert between the two frames.
- `fitRochaBeach(tile, key, positions)` returns the input or a fitted
  position buffer. `isRochaBeachTile(tile)` selects touched L0 groups.
  `mountRochaBeach(THREE, group, tile)` returns `{ update(), dispose() }`.
- `mountRochaGround(world, player, activeGround, beachGround?)` retains
  the W287 crest contract and takes an optional walking surface sampler.

### Verification

`test/landmarks-sul/w311-cameras.json` contains four corrected 12 m and
40 m views at 2.87 m ASL. Use the High preset, 21 June 2026 at 15:00,
`clear_nortada`, and the absolute `h` in the camera file. Keep the
`rocha-air`, `rocha-porch-eye` and `rocha-beach-eye` controls from
`test/landmarks-sul/evidence/w300/cameras.json`.

The v10 verification samples each approach on three tracks every 0.5 m
through 42 m. The West 255 samples range from 1.118 to 1.158 m ASL and
the East 255 samples range from 1.135 to 1.158 m ASL. The two jambs and
the lintel intercept control rays while the eye-level ray enters at all
four cameras. The central 48.10 m bore is clear at 0.15 and 1.70 m above
the floor on all three model tiers. The existing W287/W300 checks retain
the 76 visible chapel pixels at the beach control. The tiers retain
9,014, 5,759 and 3,340 triangles with 13, 13 and 12 draws. A paired
mesh comparison against `d98a845` found 49, 48 and 48 moved vertices.
All moved vertices are below 4.96 m ASL and between local z = −82.21 and
−32.41 m. Indices, crest outlines and east stair coordinates match
in all tiers. These are CPU geometry and stream-hook checks. The
browser finish and the aerial pixel comparison require a host capture.

A separate Node walk used `Player`, the decoded v10 grids and
`CollisionWorld` with the mapped building colliders. In both directions
it walked the three 20.00 m, 48.10 m and 20.00 m segments with zero
rejections and reached each waypoint within 0.01 mm. The route height
was 1.158 m on the sand and 1.170 m at the bore exit.

```powershell
node test/landmarks-sul/w311-replay.mjs
node --test --test-concurrency=1 'test/landmarks-sul/*.test.js' test/landmarks-sul/index.js client/landmarks/sul/wave7.test.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The Southern suite passed 220 of 220 checks in 43.66 s. The four W311
checks passed again after the live-attribute restore check was extended.
The isolated waterfront runs both passed 7 of 7 checks. Paired timings
are Node 24.19.0 measurements under shared desktop load.

| Isolated run | Duration | Wall p50 ratios across five sites | Ribeira CPU batch p50/p95 per build | Ribeira wall p50/p95 per build |
|---|---:|---|---|---|
| 1 | 111.80 s | 0.928–1.028 | 28.67/33.83 ms | 28.11/39.66 ms |
| 2 | 111.92 s | 0.946–1.024 | 28.67/36.50 ms | 29.69/45.95 ms |

The requested full serial suite took 1,500.19 s. It ran 3,078 checks:
3,074 passed, two failed and two were skipped. Every W311 check passed.
The failures were the Ribeira waterfront timing subtest and its parent.
Ribeira's paired wall p50 ratio was 1.089 against a limit of 1.055,
and its CPU ratio was 1.079 against 1.02. Candidate CPU batch p50/p95
was 31.33/41.50 ms per build and wall p50/p95 was 35.88/66.18 ms.
The four other waterfront subtests passed. The two isolated runs above
met the paired gate at Ribeira.

### Integration requests

Capture the four revised views and three W300 controls from the game
renderer. The terrain seat is applied to the two decoded L0 groups
through the Southern plugin. It requires no Ground edit or rebake.

### Enum requests

None.

### Round 2 — Batch 48

The west screenshots depict the landings from `findTeleportSpot(target,
tiles)` with gameplay defaults. Both HUD positions agree to all five
printed decimals. The capture then used the intended eye height inside
the terrain. The default landings are 8.67 and 13.53 m ASL, before the
capture set the eye to 2.87 m ASL. The same decoded inputs with
`{ exact: true, flightHeight: 2.87 }` retain both coordinates.

| West pose | Requested lat, lon | Batch 48 lat, lon reproduced from v10 | Displacement |
|---|---|---|---:|
| 12 m | 37.09627156, −8.38671682 | 37.09649224, −8.38673225 | 24.53 m |
| 40 m | 37.09634053, −8.38701978 | 37.09654122, −8.38694416 | 23.27 m |

`test/landmarks-sul/w311-frame.mjs` prints the first visible batch or
instance for every occupied pixel group at 480 × 270 and 67° vertical
FOV. It uses the decoded v10 tiles, the High worker payload, Ocean
bed lowering, the Landscape cliff mount, the landmark model and
boardwalk, lamp and tree models. It renders a shoreline-masked
mean-tide Ocean surface proxy and also reports a separate opaque
pass for the snapped west coordinates. Shader displacement, lighting,
shadows, alpha coverage, spray and the distant horizon are outside
the CPU raster.

| Scene layer in the west replay | Source tile or scene | Object evidence |
|---|---|---|
| Ochre slabs in both frames | Sul landmarks, `0/0/-44/-558` | `Surveyed promontory`, material `landmarks-sul.rocha-cliff`. At the snapped centres the rays strike outer triangle 886 at 4.30 and 23.92 m. |
| Large grey plane at 40 m | Ground, `0/0/-44/-558` | `gnd.terrain` west boundary skirt, easting −22,528 m. The opaque raster at normalized (0.40, 0.83) hits triangle 32749 at 36.84 m. Its three vertices are on the tile boundary and two descend to −20 m ASL. |
| Grey sliver at 12 m | Ground, `0/0/-44/-558` and `0/0/-45/-558` | Tile terrain and its boundary skirt. The sand and platform first hits are on `0/0/-45/-558`. |
| Dark timber structure and narrow pole | Landscape and Props, `0/0/-45/-558` | `landscape.boardwalk#157–160` and `prop.lamp-modern#54` contribute pixels in the opaque 40 m frame. The original W48 west 12 m frame resolves 3,639 pixels of the same lamp. |
| Remaining ground and raised access ribbon | Ground, `0/0/-45/-558` | `gnd.sand`, `gnd.platform`, `gnd.dirt`, `gnd.terrain`. The 40 m camera also exposes a few `gnd.platform` pixels on `0/0/-44/-558`. |
| Upper silhouette and vegetation | Sul landmarks, `0/0/-44/-558` | Whitewashed chapel surfaces, tile roof, sandstone details and coastal scrub. The audit prints their individual object IDs. |
| Water and sky openings | Ocean grid and scene | `Atlantic surface` and sky. The inventory includes baked Buildings meshes, with zero visible building pixels at the two west poses. |

The grey plane is a render skirt exposed by the low camera under
the hillside. It serves the terrain seam. The exact fly replay
instead sees the west tunnel vault at 12.82 and 40.86 m in the
centre pixels. The bore now reaches the first shaded cross-section
within approximately one metre of the west threshold. Both exterior
approaches and the through-ray still pass.

On the east, the raised sand is a combination of the `gnd.sand`
overlay for beach way 1249999772 and the `gnd.terrain` underneath it
in `0/0/-44/-558`. The live Southern hook now extends the grade to
a piecewise toe guided by the landward edge of that polygon. It
lowers the raised sand and the matching underlying terrain and cliff
facets on the beach side, with a blend around the cut. The remaining
landward shoulder exposes Landscape's calcarenite faces. The boardwalk
objects retain their original placements and the upper road remains
outside the extra grade. The five sampled climbs at local `(x,z)`
`(11,-101)`, `(14,-102)`, `(18,-105)`, `(22,-106)` and `(24,-110)`
go from 11.33, 9.93, 8.44, 6.24 and 5.26 m ASL to 1.16, 1.16, 1.16,
1.16 and 1.06 m. The original East 12 m and corrected East 40 m
replays resolve calcarenite, rather than sand, at both right-shoulder
probe positions. The local terrain hook still uses v10 directly.

In a paired 480 × 270 raster with the added east grade switched off
and on, the nearest object or depth changes in 1,817 aerial pixels
(1.40%) at `rocha-air`. They are confined to screen x 326–443 and
y 118–170 from the top left. The grade changes 9,973 pixels at
`rocha-beach-eye` and zero at `rocha-porch-eye`. The two variants
use the same Round 2 landmark model and sample depths with a 1 cm
tolerance.

The same four portal cameras remain in `w311-cameras.json`. Use the
exact fly path in `tools/qa/capture.mjs` and accept the West frames
only when the player coordinates match the requested pose. A custom
capture harness can check the projected positions against
`Math.hypot(player.e - e, player.n - n) < 0.1` after awaiting
`__game.teleport(lat, lon, { exact: true, mode: 'fly', h })`.
The 12 m and 40 m West HUD latitudes should read 37.09627 and
37.09634, respectively.

The original East 12 m screenshot can also be replayed as a fixed
grading control at lat 37.09683339, lon −8.38628732, h 5.13872 m,
yaw 1.6544 and pitch 0.05, with the same date, time and preset.

```powershell
node test/landmarks-sul/w311-frame.mjs
node --test test/landmarks-sul/w311-rocha.test.js
node tools/qa/capture.mjs <v10-server-url> test/landmarks-sul/w311-cameras.json <output-dir> --png
```

The Southern suite passed 222 of 222 checks in 45.47 s. Both isolated
v7 waterfront runs passed 7 of 7 checks. Measurements were taken on
Node 24.19.0 under shared desktop load.

| Isolated run | Duration | Wall p50 ratios across five sites | Ribeira CPU batch p50/p95 per build | Ribeira wall p50/p95 per build |
|---|---:|---|---|---|
| 1 | 127.89 s | 0.973–1.041 | 31.17/36.50 ms | 33.16/68.01 ms |
| 2 | 119.43 s | 0.913–1.031 | 28.67/36.50 ms | 30.58/45.78 ms |

The full serial suite took 1,415.74 s, with 3,069 passes, two failures
and two skips across 3,073 checks. All six W311 checks passed. The two
failures were the Ribeira waterfront timing subtest and its parent.
Ribeira returned paired wall and CPU ratios of 1.075 and 1.081 against
limits of 1.055 and 1.02. Its candidate CPU batch p50/p95 was
31.33/41.67 ms and wall p50/p95 was 34.61/59.46 ms. The four other
waterfront timing sites passed in the full suite.

### Round 2 integration requests

Capture the four exact fly views and the three W300 controls from the
host, using High and checking the landed positions. The Ground and
Landscape source files need no patch or tile rebake. The North shoulder
render finish and the aerial pixel comparison await that host capture.

### Round 2 enum requests

None.

### Round 3 — Batch 50 portal lighting

The first hit of the exact East 12 m centre ray is the inner vault
at 12.44 m. The widened, straight passage exposes the lining
to the lighting used by the W300 exterior rock material. In the
Batch 50 comparison, the centre pixel is RGB (58, 50, 46) in the
base and (111, 91, 70) in Round 2. At normalized screen (0.481,
0.579), it changes from (51, 44, 42) to (90, 75, 59).

The model now marks the existing floor and vault triangles with
`aRochaLining = 1`. The two threshold seams use separate flags on
coincident vertices so the exterior rock retains its original
lighting and normals. The shader substitutes a dark warm linear
RGB output (0.0296, 0.0242, 0.0212) after local illumination and
before the existing atmospheric fog. The shade is approximately
sRGB `#302b28` prior to atmosphere and exposure, close to the base
portal samples. The bore, floor and approach positions remain those
of Round 2. Each tier retains the original triangle, material and
draw counts. The model exposes `boreIndexStart` and `boreIndexEnd`
as the half-open range of passage indices.

The terrain replay confirms that both mouths still expose the bore
at 12 and 40 m, including the two probed pixels inside the East
12 m portal. The tests verify the mask value on every rendered
triangle in all three tiers, the shader replacement and the
through-ray at standing height. Host WebGL colour and exposure
remain to be checked with the exact camera file.

The Southern suite passed 223 tests in 31.24 s. The two isolated
waterfront runs passed all seven tests in about 100 and 102 s,
respectively. The first run's five paired wall p50 ratios were
0.987–1.015. Its Ribeira wall and CPU
ratios were 1.011 and 1.034, respectively, and the candidate CPU
batch p50/p95 were 20.83/28.67 ms per build.

The full serial suite finished in 1,066.77 s with 3,073 passes,
zero failures and two skips across 3,075 checks. All seven W311
checks and all seven waterfront benchmark checks passed.

### Round 3 Ocean integration request

The blue patterned strip and grey wet finish are visible in both
Batch 50 East 12 m halves. Round 2 presents more of the flat apron
around them. In the CPU replay, normalized image points (0.44, 0.81)
and (0.58, 0.78) first hit `gnd.sand` at **1.158 m ASL** on the
v10 tile `0/0/-44/-558`. Their approximate zone EN coordinates are
(−22519.23, −285421.69) and (−22520.48, −285420.82). The mean
visual tide at that capture time is 0.88949 m ASL.

Ocean enables its swash finish on that sand batch. In
`client/ocean/swash.js`, `sandShading` multiplies the beach term
by `1.0 - smoothstep(oTide + 0.6, oTide + 4.5, vSwashPosition.y)`.
The altitude multiplier is still 1.0 at the apron because the
fade starts at 1.48949 m ASL in this view. The same beach term
feeds both the wet darkening and the `oFoamPattern` lace. The bed
tint starts below 0.38949 m, which is below the apron.

In the Ocean swash pass, gate the shared beach term on this
managed dry apron with an elevation fade centred on 1.0 m ASL.
For example, multiply by `1.0 - smoothstep(0.95, 1.05, height)`
within the East portal apron on beach way 1249999772. Use the
Southern east-mouth approach and toe in `rocha-beach.js` as its
footprint. Keep the existing height and shoreline treatment on
adjacent ordinary beaches and retain the actual water surface.
Verify both cited pixels in the exact East 12 m camera at 15:00
WEST on 21 June 2026 in `clear_nortada`, with the sand elevation
held at 1.158 m. The W311 change leaves the Ocean finish for that
integration.

### Round 3 enum requests

None.

## Wave 40 (W327)

### Diagnosis

The two models already loaded at sea level. The engine mounts by the tile of the
registry anchor. The geometry tests below use the original anchors and 0 rotation.
The three supplied contact sheets show the stepped Piedade spur, the Benagil
coast and the lighthouse. They do not identify individual draw calls.

* Piedade anchors at 37.08002, -8.66744 (0/0/-93/-561). The existing rock
  axes are 31.48 x 7.8 and 31.81 x 21.27 m. The 13 and 9.4 m openings are
  centred near 37.07987222, -8.66796157 and 37.08012400, -8.66719500.
  From k-piedade-arches they are about 61 and 74 degrees right of centre,
  beyond the approximately 50 degree horizontal half-angle at 67 degrees
  vertical and 16:9. The eye is instead beside coastline way 1075199868
  in 0/0/-94/-562. The local v10 replay hits the terrain and cliff faces
  there. The pale upright on the left cannot be a displaced piece of either
  old arch. Its individual source mesh remains unconfirmed.
* Benagil anchors on OSM 5099252948 at 37.08720299, -8.42371786
  (0/0/-51/-560). The k-benagil-algar eye is 114.55 m west and 181.69 m
  south of it. The old shell already had a clear skylight and an open western
  ray. Its stepped angular cut left the eastern sightline hitting the outer
  buttress 20.06 m before the target. There is also cliff overlap at the
  western survey edge. The sea view is oblique and the far side is partly
  hidden by the headland. No evidence of a misplaced anchor or a missing
  landmark registration was found. The w-benagil camera is west of the eye
  and faces west. The w-ponta-piedade camera looks west towards the lighthouse.
  Neither W66 heading centres its requested opening.

### Changes

Kept the two surveyed Piedade arches and two surveyed stacks. The outer
spur now has a third inferred 31 x 13 m arch, 19.8 m high, spanning 13.4 m
near 37.07904798, -8.66918755. A 15.6 m pinnacle follows the rounded local
outline of the cape tip near 37.07897712, -8.66891715. These are procedural
interpretations of the coastline and nearby tidal hollow 157865058, not
independently surveyed cavities. The original east stack carries less scrub
to keep Ultra within 5,392 triangles. The model radius grows from 110 to 215 m.

Benagil retains its approximately 17 x 14 m oculus, 27.8 m crown and interior
beach. Explicit jamb samples follow elliptical lintels at each preset, with
a 15.9 m western and 12.6 m eastern apex. The vault uses welded normals and
depth shading. Its radius grows from 55 to 70 m to enclose the southern lip.
Both sites add deterministic pockets and bedding to their own existing
128 x 128 calcarenite maps at creation time. The wet band uses the existing
vertex tint. No per-frame work, shader variant, new texture lookup, terrain
edit, collision change or rebake was added.

The public API remains `createLandmark(id, ctx, tier)`, `countTriangles(object)`
and `disposeLandmark(object)`. Internal helpers are
`weatherLimestone(material)`, `coastalSurface(g, label, positions, smooth = false, exposure)`
and `erodedStack(g, part, height, cover, label = 'OSM stack ' + part.osm[1])`.
Sources are the project's OSM features-v4, Wave 8 survey, existing Benagil
rim and the Wave 9 and Wave 17 geology references above.

### Measurements

Against 22bf7ed, Node 24.19.0, instance-expanded geometry for the two
landmarks at the supplied sea views. These are model counts, not frame totals.

| Landmark | Low | Medium | High | Ultra | High mesh batches |
| --- | ---: | ---: | ---: | ---: | ---: |
| Piedade | 3160 to 3000 | 3324 to 3256 | 4460 to 4480 | 5052 to 5348 | 5 to 7 |
| Benagil | 1640 to 1796 | 1936 to 2144 | 2420 to 2710 | 3004 to 3328 | 3 to 3 |

The High CPU replay uses v10 terrain, Ocean floor lowering, ground areas and
Landscape cliff patches from the camera tile and its neighbours. It traces
two-sided triangles including named rock meshes. It excludes the water
surface, instances, lighting, post-processing and GPU culling. Relative
targets below use local east, up and south in metres. Positive clearance
means the first hit lies beyond the target along the ray.

| Camera and target | Before | After |
| --- | ---: | ---: |
| k-piedade-arches (-156, 6, 107) | terrain +11.24 m | terrain +11.24 m |
| same, height 18 | cliff +74.82 m | arch -4.83 m |
| k-benagil-algar (-31, 6, 31) | terrain +67.97 m | terrain +67.97 m |
| k-benagil-algar (28, 6, 36) | shell -20.06 m | cliff +9.93 m |

The western and eastern clear targets lie 9.46 and 5.28 m from OSM
11137240794 and 4462013535 respectively. Vertical probes at the eye and
4 m either side pass the roof. Both 12 m offsets hit limestone. The new
arch, pinnacle and chamber each had two faces per undirected edge at all
four presets, with minimum triangle area above 0.11 square metres.
Combined SHA-256 prefixes of typed geometry attributes across the four
presets matched the baseline for Marinha (d38953827bfa9a8d), Albandeira
(aec2412f0e28c309) and Camilo (7feea4fca5d344a2).

### Validation

```powershell
$env:NODE_OPTIONS='--max-old-space-size=4096'
node --test --test-concurrency=1 "test/landmarks-sul/*.test.js" test/landmarks-sul/index.js client/landmarks/sul/wave7.test.js
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

Southern tests passed 226/226 in 143.84 s. Isolated waterfront runs passed
7/7 in 209.88 s and 7/7 in 205.85 s. Each used 396 builds per variant per
site against a7d71b8 under concurrent load. Paired wall p50 ratios in
Ribeira, Ribeira das Naus, Cais do Sodre, Gaia and Aveiro order were
1.045, 1.045, 1.015, 0.893, 1.037 and 1.029, 0.986, 0.914, 1.006, 1.073.
Candidate CPU p50 ranged from 13.00 to 33.83 ms per build. These checks
measure the ground pipeline, not GPU frame cost.

The full suite ran once in 2563.72 s and exited 1. Of 3113 checks,
3106 passed, 5 failed and 2 skipped. The failures were outside Sul.

* Gaia failed its paired wall p50 ratio (1.063 over 1.055 with CPU
  ratio 1.066 over 1.02), also failing the waterfront parent. The two
  isolated Gaia wall ratios were 0.893 and 1.006.
* Cabo Girao High L0 cliff preparation p95 reached 69.48 ms against 55 ms.
* Two fake-browser QA tests missed their expected messages for exit zero
  before CDP and the unresponsive DevToolsActivePort startup deadline.

### Integration requests

Use the original k-piedade-arches and k-benagil-algar W68 views plus
w-ponta-piedade and w-benagil W66 as controls. For visibility checks in
High, 16:9, 67 degrees vertical, clear_nortada, 21 June 2026 at 16:00
WEST, use exact fly poses with heights above mean sea level.

| View | Latitude | Longitude | Height | Yaw | Pitch |
| --- | ---: | ---: | ---: | ---: | ---: |
| Piedade from viewpoint 790970296 vicinity | 37.07978881 | -8.66875417 | 36 | 2.698 | -0.217 |
| Same location towards the first mapped islet | 37.07978881 | -8.66875417 | 36 | -1.445 | -0.324 |
| Benagil both mouths from 160 m south | 37.08576130 | -8.42371236 | 15 | 0 | -0.07 |
| Benagil roof looking through the eye | 37.08729310 | -8.42371820 | 48 | 3.14159 | -1.361 |

The two Piedade clifftop centre probes first hit the outer spur at 85.36 m
and the surveyed arch at 63.42 m. The overhead Benagil probe reaches the
lowered bed 50.45 m away without hitting the roof. The indicated camera
checks and the +0.5 ms p95 frame limit at 1440p High headless ANGLE still
need the architect's captures. W327 ran no browser. Compare the pale upright
with the landscape cliff batch isolated on 0/0/-94/-562 if it persists.
No terrain mask or rebake is required for the tested rays. Collision still
uses the baked heights. No changes were made to Landscape, Ocean or QA.

### Enum requests

None.

### Round 2 (W327) — Piedade pillars and arch piers

The right panel in `logs/w67-evidence/k-piedade-arches.png` showed the
15.6 m tidal pinnacle tapering into a bulb. The round 1 section shrank
from full radius at 34% height to 15% at 98.6% height. Both older islets
used that same loft. Benagil has a continuous cave shell and no separate
landmark stack. Its geometry and materials are unchanged.

The three Piedade stacks now follow the jointed bed approach in W326
(`client/landscape/rock-geometry.js`, da57ccb). The Sul variant keeps the
closed triangulated sole and shared normals required by the existing tests.
Submerged corners are preserved at -1.6 m, with extra samples on the same
edges. Above the skirt, a blockier section follows the existing working
axes. Vertical joints persist across dipping beds. A wave notch at 0.86 m
opens out to a lip at 1.75 m. Two further ledges break up the walls and
the cap steps back over the last 10% of height. Joint and recess shading
use the existing vertex colours. Heights remain 15.6, 22 and 11.4 m.

All six Piedade piers use a similar notch and a second lip below the spring.
The original arc sections, submerged feet and openings are retained. The
two older arches give up their scrub instances to pay for the extra rock
sections. The stacks still carry scrub. The outer arch was already bare.
These bed heights and joint shapes are inferred. No terrain, registry,
collision, material, shader or per-frame changes were made.

Public signatures are unchanged. Internally,
`seaArch(g, label, frame, options)` accepts `options.bedded = false` by
default. Only Piedade opts in. `erodedStack(g, part, height, cover, label)`
is still used only for the three Piedade rocks.

[Before and after silhouettes](../../../test/landmarks-sul/evidence/w327-silhouettes.svg)
show 5 cm horizontal sections of the High triangle meshes against 554b10e,
with the sea camera yaw for stacks and the outer arch face-on. These are
orthographic mesh projections, without perspective, terrain or lighting.

| High, yaw 30 degrees | Lip / notch | Width at 49% / 42% | Width at 79% / 73% | Width at 88% / 49% | Crown curvature |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pinnacle | 1.032 to 1.270 | 0.964 to 1.122 | 0.871 to 1.055 | 0.475 to 0.841 | 0.0873 to 0.0407 |
| 157865085 | 0.997 to 1.273 | 0.988 to 1.110 | 0.862 to 1.069 | 0.436 to 0.845 | 0.0916 to 0.0474 |
| 1253692181 | 1.058 to 1.267 | 0.954 to 1.100 | 0.858 to 1.044 | 0.424 to 0.851 | 0.1000 to 0.0481 |

`node --test test/landmarks-sul/w327-silhouette.test.js` intersects mesh
edges in three directions at every quality. The crown measure is the
absolute second difference of the roof heights at the centre and at
+/-30% of the 88%-height section width, divided by total height.
It must stay below 0.085 with a shoulder ratio above 0.66. Each pier is
checked separately for both lips. Existing mesh closure, survey, normal,
sea ray, skylight and triangle checks still apply.

| Model triangles, instance-expanded | Low | Medium | High | Ultra |
| --- | ---: | ---: | ---: | ---: |
| Piedade | 3000 to 3558 | 3256 to 3774 | 4480 to 4428 | 5348 to 5238 |
| Benagil | 1796 unchanged | 2144 unchanged | 2710 unchanged | 3328 unchanged |

Piedade remains at seven mesh batches. SHA-256 prefixes of typed geometry
attributes across all four presets match 554b10e for Benagil
(50683738821a3e84), Marinha (d38953827bfa9a8d), Albandeira
(aec2412f0e28c309) and Camilo (7feea4fca5d344a2).

### Round 2 validation

The same serial commands as round 1 ran on Node 24.19.0. The Sul paths
were clean at the start. Other workers had changes elsewhere in the
shared checkout. The module passed 230/230 in 69.32 s.
Both isolated waterfront benchmarks passed 7/7 in 158.89 and 169.06 s.
The paired wall p50 ratios against a7d71b8 in Ribeira, Ribeira das Naus,
Cais do Sodre, Gaia and Aveiro order were 1.019, 1.022, 1.002, 0.994,
1.009 and 1.019, 1.041, 1.003, 0.892, 1.029. Candidate CPU p50 ranged
from 13.00 to 33.83 ms per build under concurrent load. Waterfront also
passed during the full suite.

The serial full suite ran once in 1417.27 s and exited 1. Of 3156 checks,
3150 passed, 4 failed and 2 skipped. The engine test at
`test/engine/wave2.js:45` ran twice (directly and via index.js). Its
isolated rerun confirmed 16 plugins versus 15 expected. The shared checkout
already included an energy plugin registration. The two fake-browser QA
checks again missed the expected exit-zero and startup-deadline diagnostics.
All failures were outside Sul.

### Round 2 integration requests

No terrain changes or rebake. Recheck `k-piedade-arches` against the
round 1 right panel, plus the round 1 cliff views above. Confirm the
notched pillar, stepped top and uninterrupted opening. No browser was
launched for this task. Integrated appearance and the +0.5 ms p95
1440p High ANGLE limit remain for the architect to measure.

### Round 2 enum requests

None.

## Wave 40 (W345)

### Baseline survey

The [complete ranked inventory](../../../test/landmarks-sul/w345-baseline.json)
covers 124 Sul entries. Run `node test/landmarks-sul/w345-audit.mjs` to print
the original scores. The script replays the Wave 8 settings for the seven
shared templates and uses the unchanged Paderne far model. I checked the
areas and triangle counts against the first run before changing those
builders. Other entries use the current checkout (baseline c4f1b40).

High, first level only. T counts triangles including instances. A is the
occupied plan area sampled by `audit/geometry.mjs:modelFootprint` with
the elevation adapter expanding indexed shapes. Samples are at least
0.75 m apart, so narrow objects can be undersampled. Two invalid extrusion
profiles in the adapter required the outer survey area instead (Vila
Viçosa palace and São Brás). M counts distinct material names. Features
are a manual reading of the original builders. O means openings including
modelled dark recesses, R a shaped roof, M projecting trim and T towers.
G is a qualitative genericity grade, 1 for an entirely shared template,
0.5 for shared massing with local additions and 0 for site-specific work.
It is not a measured percentage of mesh reuse.

Score out of 100 = 35 × (1 − G) + 20 × min(1, log(1 + T/A) / log(11))
+ 5 × min(4, M) + 6.25 per feature. This measures architectural detail.
Open landscapes, ruins and long curtain walls naturally score low.
Use the inventory alongside the viewing distance and the site's function.

| Rank | ID | Score | T/m² | Materials | Features | G |
| ---: | --- | ---: | ---: | ---: | --- | ---: |
| 1 | castelo-de-paderne | 40.98 | 1.378 | 2 | T | .5 |
| 2 | teatro-pax-julia | 41.03 | .315 | 4 | ORM | 1 |
| 3 | arribas-das-belharucas | 41.66 | .220 | 1 | — | 0 |
| 4 | castelo-de-aljezur | 42.71 | 1.926 | 2 | T | .5 |
| 5 | teatro-garcia-de-resende | 43.51 | .769 | 4 | ORM | 1 |
| 6 | arribas-da-falesia-acoteias | 44.81 | .781 | 1 | — | 0 |
| 7 | arribas-da-praia-da-falesia | 46.15 | 1.091 | 1 | — | 0 |
| 8 | castelo-de-santiago-do-cacem | 47.40 | 4.138 | 2 | T | .5 |
| 9 | castelo-de-tavira | 47.58 | 4.250 | 2 | T | .5 |
| 10 | igreja-da-misericordia-evora | 48.28 | 2.134 | 4 | ORM | 1 |

I chose the lowest-ranked site and all seven completely generic buildings
on town and visitor routes. The three cliff expanses read primarily by
profile from offshore. Aljezur, Santiago and Tavira still have basic
curtains, but their tower silhouettes are adequate for a distant hill or
town overview. Close inspection of their masonry remains a separate task.
These are visual priorities inferred from geometry, without a browser run.

### Models and evidence

All plans use the existing signed OSM features from the Wave 4 and Wave 8
surveys, © OpenStreetMap contributors. The following references guide the
shape and placement of details. Decorative dimensions, weathering, small
openings and the depths of the porches are interpretations.

- Paderne uses the [municipal field guide, p. 11](https://www.cm-albufeira.pt/sites/default/files/RepositorioDocumentos/2022/roteirocastelopaderne.pdf#page=11)
  and the [municipal restoration account, p. 39](https://www.cm-albufeira.pt/sites/default/files/RepositorioPublicacoes/2025/boletim-informativo-especial-obras.pdf#page=39).
  A broken earthen crest follows the old wall stations. Pale lift joints,
  staggered plank divisions and paired dark timber sockets follow the
  centreline and the exterior of [the albarrana](https://www.openstreetmap.org/way/449383723).
  The sockets are surface detail. All original curtain, tower and ruin
  geometry survives in every tier.
- [Pax Julia](https://www.openstreetmap.org/way/75252732) uses the
  [Carlos Ramos front photograph in BOL News](https://bolimg.blob.core.windows.net/producao/ficheirosdownload/bolnews14.pdf#page=14).
  Arched central doors and windows, supported balcony, stepped parapet
  and raised CINE TEATRO PAX JULIA strokes replace the blank attic.
- [Garcia de Resende](https://www.openstreetmap.org/way/154409866) uses
  [Évora's architectural history and drawing](https://www.cm-evora.pt/wp-content/uploads/2020/07/caderno-06-teatro-garcia-de-resende-evolu%C3%A7%C3%A3o-hist%C3%B3rica.pdf#page=7)
  and the [front photograph](https://cdnc.heyzine.com/files/uploaded/4e907a94ee1e3a4cbe510b9616d1c0c1c3a1bab1.pdf#page=54).
  The three arches now sit under a railed balcony. The pediment has
  sloping mouldings and the two recessed wings carry separate window bays.
- [Misericórdia, Évora](https://www.openstreetmap.org/way/162376211) uses
  the [heritage register and portal photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73889)
  and [portal description](https://www.e-cultura.pt/patrimonio_item/6460).
  The broken curved crown frames a shield below the rectangular choir
  window. The ends have stepped buttresses.
- [São Mamede](https://www.openstreetmap.org/way/162380246) follows the
  [municipal archive](https://portal.arquivos.pt/record?id=oai%3Aarqm.cm-evora.pt%3Acmevora_8399&s=HDdoX)
  and [exterior photograph and description](https://commons.wikimedia.org/wiki/File:Igreja_de_S%C3%A3o_Mamede_-_%C3%89vora_-_Portugal_(52194368081).jpg).
  A curved stone head, porch and steps separate the entrance from the
  pilasters and tall round-headed side lights.
- [Santa Maria, Beja](https://www.openstreetmap.org/way/386015149) uses
  [the municipal listing](https://beja.digital/pt/514-igreja-de-santa-maria)
  and [the Gothic narthex description](https://www.infopedia.pt/artigos/%24igreja-de-santa-maria-%28beja%29).
  Three pointed arches, cylindrical supports, conical caps and a short
  crenellated parapet give depth to the galilee.
- [São Lourenço, Almancil](https://www.openstreetmap.org/way/630776874)
  uses [RTP's exterior record](https://arquivos.rtp.pt/conteudos/igreja-de-sao-lourenco-em-almancil/)
  and [the photographic essay](https://vitruvius.com.br/revistas/read/arquiteturismo/15.171/8175).
  The chancel dome stays visible at all distances. Trim surrounds the
  square door. The celebrated tilework is inside and does not cover the
  white exterior.
- [São Clemente, Loulé](https://www.openstreetmap.org/way/295935570)
  follows [the municipal geopark inventory](https://geoparquealgarvensis.pt/en/patrimonio-cultura/56-patrimonio-arquitetonico/982-igreja-matriz-de-s-clemente-ou-igreja-de-s-clemente)
  and [the architectural study and plans](https://projetos.dhlab.fcsh.unl.pt/files/original/f563f0a9fdaf41b84bebd29f68a9593297b57ae2.pdf#page=50).
  The Gothic portal has three orders with stepped imposts. Flanking
  lancets and projecting buttresses divide the front. The inherited
  tower marker 9108031918 is 118.25 m from the origin. Its association
  with this church needs review. No marker or portal was moved.

### API and cost

`createLandmark(id, ctx, tier?)` returns the existing THREE.LOD form for
these eight IDs or an individual group for explicit tier 0, 1 or 2.
`countTriangles(object)` and `disposeLandmark(object)` are unchanged.
High switches at 90/235 m for churches, 105/265 m for theatres and
105/290 m at Paderne, with existing quality scale and hysteresis. The
optional bellStage callback in the shared church helper leaves the
islands' default intact. Four belfries now have open arches, a yoke,
bell and clapper at near and middle range. At distance the original
flat recesses return. The porches are shallow façade relief. No interior
or collision was added. Existing material families and night uniforms
remain in use. No new shader, light or per-frame callback.

| Model | Baseline score | Old High | Near | Middle | Far | Near draws |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Paderne | 40.98 | 648 | 7052 | 1646 | 648 | 6 |
| Pax Julia | 41.03 | 474 | 3642 | 2142 | 474 | 7 |
| Garcia de Resende | 43.51 | 1246 | 2950 | 1666 | 898 | 6 |
| Misericórdia | 48.28 | 796 | 1184 | 648 | 332 | 12 |
| Santa Maria | 54.28 | 2055 | 3551 | 2203 | 1207 | 21 |
| São Clemente | 55.44 | 2047 | 3171 | 1883 | 1199 | 15 |
| São Mamede | 58.09 | 1980 | 3468 | 1968 | 1132 | 17 |
| São Lourenço | 61.63 | 1891 | 2527 | 1319 | 1155 | 17 |

Counts include instances. The package limit is 60,000 triangles summed
across tiers and four materials for these IDs. The largest High total
is 9,346. Near growth exceeds 30% but stays within the package budget.
Far never exceeds the old model.

### W345 validation

Node 24.19.0. The first serial Sul run passed 238/238 in 75.018 s.
The final run, including Paderne, passed 239/239 in 60.381 s with
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`.
The nine new checks cover inventory completeness, deterministic parts,
bounds, unchanged survey shells and distinguishing geometry. Regeneration
of the audit matched all 124 saved records.

Two isolated runs of
`node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
each reported 5 passed and 2 failed (Ribeira and its enclosing test).
Elapsed times were 149.591 and 158.560 s. Against a7d71b8 the paired
Ribeira wall ratios were 1.071 and 1.096, above 1.055, and CPU ratios
1.060 and 1.059, above 1.02. Candidate CPU p50 was 31.33 and 36.33 ms
under load. The other four site checks passed both times.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
reported 3229 tests, 3227 passed, 0 failed, 2 skipped in 1851.078 s.
Ribeira passed there with wall ratio 1.041, CPU ratio 1.052 and candidate
CPU p50 28.67 ms. The full run was already in progress during final
Paderne work and reached Sul after that work. No ground code changed.

`node test/landmarks-sul/w345-angle.mjs` uses the project's W344 native
ANGLE runner and the camera poses below. The default measures the most
triangles, --draws the most batches, --pax the greatest relative growth.
High at 1920 × 1080 on RTX 5080 D3D11, 100 alternating pairs of 16 draws
after 10 warm-up pairs. Results in ms after the serial suite finished.

| Camera | Baseline p50 / p95 | New p50 / p95 | Paired delta p95 |
| --- | ---: | ---: | ---: |
| Paderne | .02223 / .09051 | .02588 / .09028 | +.07336 |
| Santa Maria | .07773 / .18084 | .07954 / .22359 | +.10832 |
| Pax Julia | .17296 / .37039 | .17099 / .30879 | +.12871 |

During the full suite Pax Julia exceeded the paired +.2 ms limit at
+.28995 ms. Santa Maria also exited 1, but the diagnostic was truncated.
The
isolated repeats passed. These controls expand instances and use a
simple fragment shader. The adapter expands some primitive caps
differently from the package counter (Santa Maria 2063 to 3655 triangles
in the timing stream). No surrounding tiles, full lighting or shadows
are measured. No browser launched.

### Integration requests

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w345.json` passed
8/8 on tiles-v10. W341's file already existed with other work. Following
the one-camera-file-per-worker convention, use the separate W345 file
for before/after captures. Check the faces at 16:00 (Paderne 10:00),
then night lighting and the two transitions. The Misericórdia eye is
15 m above the datum to clear the opposite frontage. Confirm the full
High scene p95 delta at Paderne and Santa Maria. Review the Loulé tower
association before any survey correction. No rebake or enum changes.

### Round 2

Baseline 5554ef9. I took six previously untouched architectural sites
from the low end of the W345 inventory. The first five are the next
five buildings in rank order after excluding rocks and cliffs. I chose
the inhabited convent at Alcácer over archaeological foundations and
distant bastions for the sixth because of the detached window row.
No registry, survey, terrain, collision, shader or night-binding changes.
All survey plans use © OpenStreetMap contributors, ODbL.

| Site | Rank | Score | Old High | Near / Middle / Far | High switches (m) | Visible replacement pixels |
| --- | ---: | ---: | ---: | --- | --- | ---: |
| Aljezur | 4 | 42.71 | 1168 | 9648 / 5220 / 1168 | 100 / 245 | 5224 |
| Santiago do Cacém | 8 | 47.40 | 9344 | 10720 / 10380 / 9344 | 148 / 315 | 3421 |
| Tavira | 9 | 47.58 | 2424 | 3892 / 3552 / 2424 | 95 / 235 | 3334 |
| Cacela Velha | 11 | 51.08 | 644 | 1810 / 1470 / 644 | 85 / 180 | 4044 |
| Moura | 15 | 51.97 | 2024 | 5701 / 4009 / 2024 | 195 / 380 | 1490 keep, 1564 clock |
| Alcácer do Sal | 19 | 52.84 | 1595 | 22220 / 7979 / 1511 | 115 / 300 | 3423 |

The last column counts first visible samples belonging to replacement
meshes in a 160 × 90 CPU depth buffer of the site alone. It includes
reconstructed wall surfaces and is not an image difference. The headless
adapter expands instances. All tiers combined stay under 60,000 triangles
and four materials per model. The largest sum is 31,710 at Alcácer.
Near counts increase by more than 30% on five sites within the package
budget. Far costs at most the original. Existing LOD scaling and
hysteresis apply to `createLandmark(id, ctx, tier?)`. Pass 0, 1 or 2
for an individual group or omit tier for THREE.LOD. The internal wall
and court helpers accept optional span callbacks. Other callers retain
the original builders.

#### Construction and references

- [Aljezur inventory](https://patrimonioislamico.ulusofona.pt/detalhe.php?id=753)
  and [surviving fabric](https://www.e-cultura.pt/patrimonio_item/5375).
  The eroded courses follow the individual survey segments, including
  the inner line. The tapered tower retains the original base and
  maximum elevation, with a stepped rim and recessed top. No added
  crenellations. The pre-existing round tower position is preserved
  despite the angular footprint of way 449069870.
- [Santiago do Cacém municipal description](https://turismo.cm-santiagocacem.pt/patrimonio-arquitectonico-militar/)
  and [municipal illustrated guide](https://www.cm-santiagocacem.pt/wp-content/uploads/%C3%80-Descoberta-do-Patrim%C3%B3nio-Edificado.pdf#page=5).
  At passage node 3867489130 the two spans carry a recessed gate,
  stepped jambs, jointed arch, simplified cross and five shields.
- [Tavira municipal photography, p. 32](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Fichas_do_Patrimonio_Arquitetonico_Vol.-I.pdf#page=32).
  The metal grille and arched surround meet at the bend by gate
  4699015846. The grille has a shaded back. There is no new traversal.
- [Cacela plan and photographs](https://projetos.dhlab.fcsh.unl.pt/files/original/cb4e9c8ce63ec333b3362ac19c7b5e0ac874a150.pdf#page=34)
  and [local interpretation centre plan](https://ciipcacela.wordpress.com/wp-content/uploads/2012/05/folheto-cacela.pdf#page=2).
  White pilasters, a pediment, a recessed door and coping define
  the village front facing pedestrian way 132676396. The central
  location on the front and simplified trim are inferred.
- [Moura tourism inventory](https://www.visitportugal.com/pt-pt/NR/exeres/91EAFB7A-5E0E-4276-BD24-976024EAE784)
  and [municipal keep tour](https://www.cm-moura.pt/virtual-tour-nucleo-de-armaria/).
  The keep has alternating quoins, narrow reveals and a raised entry.
  The clock tower carries recessed stone dials, fixed hands, framed
  openings and belt courses. Dial placement and openings are approximate.
- [Aracoeli convent history](https://cm-alcacerdosal.pt/locais/convento-e-igreja-de-nossa-senhora-de-aracoelli/)
  and [LNEG exterior photos](https://www.lneg.pt/wp-content/uploads/2021/11/Rota-3-ALENTEJO.pdf#page=5).
  The seven old windows followed a bounding box beyond the returns of
  the building. New bays use the actual outer and courtyard edges.
  The lower arches, upper shutter rebates, mullions and ochre bands are
  cut inward. Bay counts and shutter spacing are inferred. White tower
  caps share the render batch so the recesses can use the fourth
  material. The detached original row is absent even in the far tier.

#### Round 2 checks

`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 245/245 in 50.406 s on Node 24.19.0. The six new tests compare
repeat geometry and matrix digests across all presets and tiers. They
match unchanged geometry to its prior positions and test each replacement
triangle's vertices and centroid against the particular original solid,
including the tapered polygon, rotated wall boxes and courtyard hole.
They preserve the original bounds to 0.00003 m. The test does not
certify any pre-existing geometry outside those solids. The original
124-row audit reproduced exactly. No digest fixtures needed edits.

`node test/landmarks-sul/w345-angle.mjs --round2` and the same command
with `--draws` use the W344 native ANGLE harness with homogeneous
clipping for walls behind the eye. High, RTX 5080 D3D11, 1920 × 1080,
100 alternating pairs of 16 draws after ten warm-up pairs.

| Control | Draws | Before p50 / p95 ms | After p50 / p95 ms | Paired delta p95 ms |
| --- | --- | --- | --- | ---: |
| Alcácer, most near triangles | 7 → 9 | .01384 / .01542 | .01774 / .01968 | +.00614 |
| Santiago, most near batches | 11 → 14 | .01709 / .02589 | .01658 / .02336 | +.00373 |

Both geometry controls passed +0.2 ms. The full scene, lighting,
shadows and neighbouring tiles still require integrated capture.

#### Round 2 suite results

Both isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
passed 7/7, in 112.243 and 143.930 s. Ribeira wall/CPU ratios against
a7d71b8 were 1.031/1.034 and 1.016/1.011. Candidate CPU p50/p95
was 28.67/34.00 and 31.17/41.67 ms per build under load.

The single full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
took 1664.229 s and exited 1. Of 3298 tests, 3294 passed, 2 failed
and 2 skipped. The failures were Ribeira and its enclosing waterfront
test. Wall ratio 1.058 exceeded 1.055 and CPU ratio 1.035 exceeded
1.02. The measured path in `test/ground/waterfront-budget.mjs`
builds terrain, roads and areas and merges them. It does not construct
landmarks. No threshold or ground files were changed.

#### Round 2 integration requests

Use [the seven poses](../../../tools/qa/cameras/polish-w345-r2.json)
at 15:00 on June 21. Check the Aljezur rim, three gate approaches,
Moura keep and clock, and Alcácer courtyard wing. For a fresh candidate
run `node test/landmarks-sul/w345-r2-cameras.mjs input.json` with an
unused input path in the test directory, then
`node tools/qa/pose-check.mjs input.json --fix --out checked.json`
with a distinct unused output path. The validator accepted 7/7 without
displacement and the saved file passed again. No browser, rebake,
enum request or commit. Check dusk and the High transitions in the
integrated captures.

### Round 3

The next six conspicuous unmodified masonry sites in the original
124-site ranking are below. The gaps include coastal scenery, bridges,
squares, settlements and ruins already detailed by W240. The targets
are the prominent buildings inside these large envelopes. Plan, root,
wall runs, roof ridges, caps and height limits stay fixed. No fixture
updates, tile or registry changes.

| Rank | Landmark | Original score | Old High triangles | High near / middle / far | Near draws | Visible new pixels / accent |
| ---: | --- | ---: | ---: | --- | ---: | --- |
| 16 | Milreu | 52.48 | 740 | 2300 / 916 / 740 | 6 | 1170 / 103 |
| 18 | Gra?a | 52.62 | 3912 | 7072 / 3872 / 2364 | 10 | 1210 / 128 |
| 20 | Santa Luzia | 53.22 | 2852 | 6758 / 3571 / 2348 | 5 | 2035 / 394 |
| 30 | Juromenha | 60.27 | 3216 | 4634 / 4060 / 3216 | 7 | 1692 / 9 |
| 32 | Arraiolos | 60.67 | 3710 | 7056 / 4981 / 3698 | 8 | 3548 / 300 |
| 33 | Viana do Alentejo | 61.21 | 3475 | 9279 / 5247 / 3119 | 9 | 5614 / 400 and 4444 / 298 |

#### Round 3 sources and interpretation

- [Milreu archaeological guide, p. 3](https://irp.cdn-website.com/b03306e5/files/uploaded/GUIA%20NOVO%20MILREU_2020_27-8%20%282%29.pdf#page=3)
  and [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/_drcalgarve/ruinas-romanas-de-milreu/).
  The cella has continuous brickwork up to the springing. Thin courses
  break up its long flanks. A blue-edged band of terracotta and blue
  fish interprets the aquatic mosaics at the podium. The repeated fish
  are schematic. They do not reconstruct individual surviving panels.
- [Elvas municipality](https://cm-elvas.pt/descobrir/forte-da-graca/)
  and [conservation account](https://comum.rcaap.pt/server/api/core/bitstreams/bcc169d4-946d-450c-9418-1eea0d94321b/content#page=81).
  The governor's residence is the focal point above the redoubt.
  Replace the straight window row with paired round heads on each of
  the existing eight facets, with warm dressings, rails, coloured
  strings, pilasters and a deep cornice below the roof.
- [Elvas military museum](https://cm-elvas.pt/descobrir/cultura/museus/museu-militar-forte-de-santa-luzia/).
  Keep the square redoubt and four bastions. The rendered entrance
  arch, upper light, low vaulted bays and separate upper openings
  distinguish the centre from the surrounding earthworks.
- [REVIVE](https://revive.turismodeportugal.pt/pt-pt/node/729)
  and [Juromenha conservation study, p. 14](https://projetos.dhlab.fcsh.unl.pt/files/original/985b3ab5577ea22ba9055dc190806197dfcf85c3.pdf#page=14).
  Alternate stone returns, putlog sockets and recessed slits on the
  western high tower distinguish the earlier earthen enclosure from
  the lower bastions. The two perimeter lines are unchanged.
- [Arraiolos sacred art inventory, p. 7](https://www.fea.pt/fileadmin/Recursos/Mediateca/Catalogos/publicacoes_digitais_patrimonio/IAAE-Arraiolos.pdf#page=7).
  The Salvador church has a principal pilastered entrance, round
  lateral doorway and heavy buttressing. Use the west and south
  surveyed edges, with chamfered portals and stepped buttress faces.
  Retire the detached white box at the castle clock.
- [Viana heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70378),
  [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/282F20B2-CEAE-4969-9BDD-90AD3C265DA7)
  and [municipal Miseric?rdia inventory](https://www.cm-vianadoalentejo.pt/locais/igreja-da-misericordia/).
  Set the Matriz portal into the actual west wall. Simplified spheres,
  five shields and a cross replace the former free-standing ornament.
  The Miseric?rdia has its own arched entrance and high light. Smaller
  openings distinguish the chapel. Retain all five conical towers.

These are readings at game scale. Opening counts, relief depths and
colour accents are interpretive. The existing envelope limits external
buttresses and projecting sculpture. All new relief starts at a recessed
backing. The middle tier retains the major openings and trims. The far
tier uses the original solids without the four obsolete ornaments.
High switches at 90 and 225 m at Milreu and 135 and 320 m elsewhere,
with package scaling and hysteresis. Existing material and night paths
are reused.

#### Round 3 checks

Node package command as in Round 2 passed 251/251 in 82.840 s.
The audit matched all 124 baseline records exactly. Round 2 and 3
share the repeat-build hash, solid containment and 160 ? 90 visibility
checks. For these six, the reference restores the removed decorations
for the original bounds and triangle counts. The undecorated far solids
supply the host polygons. Each added triangle must have its vertices
and centroid in the same original volume within 0.00003 m at every
quality and tier. Gra?a's original hip roof triangles are separated
from the shared tile batch. Accent pixels count visible blue at Milreu,
granite at the two churches and dark recesses elsewhere. These tests
cover changed geometry and self-occlusion, not the surrounding scene.

[Seven camera poses](../../../tools/qa/cameras/polish-w345-r3.json)
cover all six sites and the Miseric?rdia separately. Generated with
`node test/landmarks-sul/w345-r3-cameras.mjs test/landmarks-sul/w345-r3-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r3-input.json --fix --out tools/qa/cameras/polish-w345-r3.json`.
All seven passed again on the saved file.

Native High controls used `node test/landmarks-sul/w345-angle.mjs --round3`
and the same command with `--draws`. Same W344 geometry-only harness as
Round 2, RTX 5080 D3D11. The reconstructed reference groups sandstone
boxes into the same instanced draw. Viana's headless cone adapter
emitted 140 extra collapsed triangles on both sides. The reported run
omits them to match the renderer. The preliminary paired p95 including
them was +.00465 ms.

| Control | Draws | Before p50 / p95 ms | After p50 / p95 ms | Paired delta p95 ms |
| --- | --- | --- | --- | ---: |
| Viana, most triangles | 12 ? 9 | .02593 / .25096 | .02664 / .15158 | +.05253 |
| Gra?a, most draws | 10 ? 10 | .12671 / .50208 | .12766 / .47714 | +.13184 |

Both paired controls passed the +0.2 ms limit. Absolute timings varied
under load. This is not a measurement of full scene frame time.

#### Round 3 suite results

Two isolated `v7 waterfront terrain` runs on the same checkout took
163.834 s and 147.753 s. The first passed 5/7. Ribeira exceeded both
thresholds and failed its parent benchmark. The second passed 7/7.
Paired wall/CPU ratios against a7d71b8 were 1.071/1.037 and
1.029/1.058. Candidate CPU p50/p95 was 33.83/41.67 and 31.33/41.67 ms.
The waterfront benchmark constructs ground, roads and areas without
these landmark builders. No benchmark or threshold changes.

The single full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
took 2098.878 s and exited 1. Of 3338 tests, 3334 passed, 2 failed
and 2 skipped. The failures were Ribeira and its enclosing waterfront
benchmark. Paired wall p50 ratio 1.065 exceeded 1.055 with CPU ratio
1.077 above 1.02.

#### Round 3 integration requests

Check the seven saved poses at 15:00 on June 21 and at dusk, including
the shallow Milreu band, Juromenha slits and both Viana approaches.
Check the High handoffs with nearby scenery present. No browser,
tile rebake, enum changes or commit.

### Round 4

Selected the next seven prominent buildings in the original ranking
with simple walls at the visitor approaches. The gaps include the
previously rebuilt Almancil church, settlements, archaeological sites,
landscape and infrastructure, and the longer Serpa ensemble. The three
lighthouse stations are especially visible against the coast. Survey
rings, root transforms, caps, roof profiles and height limits stay
unchanged. No digest fixtures required updates.

| Rank | Site | Original score | Old High triangles | High near / middle / far | Near draws | Openings | New pixels / glass or shadow |
| ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| 39 | Alfanzina | 63.56 | 834 | 4921 / 2393 / 798 | 11 | 43 | 1843 / 63 |
| 42 | M?rtola | 64.16 | 2904 | 7680 / 3872 / 2832 | 9 | 13 | 2518 / 28 |
| 45 | Castelo de Vide | 64.53 | 4084 | 6412 / 4986 / 3508 | 5 | 18 | 3090 / 74 |
| 46 | Noudar | 64.73 | 5628 | 8053 / 6502 / 5532 | 17 | 9 | 3175 / 82 |
| 50 | Cabo de Santa Maria | 65.24 | 1766 | 6127 / 3557 / 1766 | 12 | 55 | 838 / 24 and 3305 / 89 |
| 52 | S?o Sebasti?o | 65.99 | 3508 | 5788 / 4360 / 3508 | 10 | 20 | 1807 / 96 |
| 54 | Ponta da Piedade | 67.95 | 762 | 3039 / 1524 / 762 | 12 | 18 | 2480 / 99 |

#### Round 4 references and design

- [Marinha, Revista da Armada](https://www.marinha.pt/conteudos_externos/Revista_Armada/PDF/2005/RA2005.pdf#page=217)
  and [Dire??o de Far?is, Alfanzina](https://www.amn.pt/DF/Paginas/FaroldeAlfanzina.aspx).
  The square white tiled tower rises between the single-storey keeper
  wings. The tower now has framed lights on the rotated masonry,
  recessed sills, vertical strips and a dentilled course under the
  lantern. The two long wings have their own window rhythm and the
  central return contains the entrance.
- [Regional conservation plan](https://cultura-alentejo.pt/multimedia/File/PDF/patrimonio_construido/monumentos_e_sitios/castelo_mertola.pdf#page=1)
  and [Museu de M?rtola](https://www.museudemertola.pt/nucleos-exposicao/castelo-de-mertola/).
  The high schist keep has a single raised doorway and a commemorative
  inscription. Model the tablet with three incised lines, a pointed
  stepped surround, descending series of slits and corner dressings.
- [Castelo de Vide heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70446).
  The inventory illustrates the terrace access and the gate. Cut
  paired narrow lights around a high portal on the lower, broad
  granite keep. Fit the gate entrance and upper slits directly into
  the original ten-sided gate tower.
- [Noudar heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70654)
  and [Barrancos municipality](https://cm-barrancos.pt/conhecer/concelho/castelo-de-noudar).
  Recess the round entrance, twin upper slits and sockets in the
  elevated schist keep. The surveyed ring has six edges. Quoins stop
  at its four actual corners and skip the straight subdivisions.
- [Dire??o de Far?is, Santa Maria](https://www.amn.pt/DF/Paginas/FaroldeSMaria.aspx).
  Retain the reinforced tower and its eight ribs. The high-detail
  shaft has 32 openings between ribs and horizontal strengthening
  rings. Both sides of each reveal and the sash follow the linear
  taper. The detached keeper building has a central doorway, paired
  shutters and a continuous plinth.
- [Castro Marim municipality](https://cm-castromarim.pt/info/conteudo/forte-de-sao-sebastiao)
  and [municipal archaeological catalogue](https://cm-castromarim.pt/site/sites/cm-castromarim.pt/files/catalogo_-_castro_marim_baluarte_defensivo_do_algarve.pdf#page=72).
  The service range inside the bastions has seven bays per long
  elevation, barred windows, sandstone piers, framed doors and inset
  tablets. The bastions, monumental gate and hipped roof remain intact.
- [Lagos parish bulletin, p. 23](https://jfsgoncalolagos.pt/wp-content/uploads/2022/07/Boletim-Sao-Goncalo-No002-Fevereiro-2021.pdf#page=23)
  and [Dire??o de Far?is, Ponta da Piedade](https://www.amn.pt/DF/Paginas/FaroldaPontadaPiedade.aspx).
  Keep the ochre station and red roof. White reveals, sills, shutters
  and framed entrances follow the irregular side recess and the main
  five-bay elevation.

Bay counts, carving, lettering strokes, colours and exact placement
are game-scale interpretations. The near level includes sash bars,
panels and fine stonework. The middle level retains the openings and
simplifies trim. Far solids omit old window boxes and the projecting
Vide portal. High switches at 96 and 245 m for the stations and 130
and 315 m for the fortifications. Low and Medium use the original
12-sided Santa Maria shaft with detailed quarters. Its facets do not
align with the eight rib gaps. Existing night and material paths apply.

#### Round 4 checks

The original 124 audit rows reproduced exactly. The shared tests
compare repeated geometry hashes and bounds at all four presets and
three tiers. Every changed triangle must have its vertices and centroid
within a single removed solid, including the gate decagon and Santa
Maria shaft at the sampled elevation. Tolerance is 0.00003 m. Unchanged
parts are matched to original geometry. The High near and middle tests
also count connected opening backs and check every backing vertex
against the masonry of the reveal. This caught a missing shaft batch
during development. The final table includes that batch. The pixel
counts use the 160 ? 90 self-occlusion check.

Noudar leads both the triangle and batch counts. The native geometry
control `node test/landmarks-sul/w345-angle.mjs --round4` used High
on RTX 5080 D3D11 with the W344 harness, 1920 ? 1080. Before, 5628
triangles and 16 draws measured .02341 / .38858 ms p50 / p95.
After, 8053 triangles and 17 draws measured .02540 / .25535 ms.
The paired p95 increase was **+.07053 ms**, within +.2 ms. This
control excludes full scene shading, shadows and neighbouring tiles.

#### Round 4 suite results

`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 258/258 in 144.403 s. The two isolated `v7 waterfront terrain`
runs took 234.172 s and 211.276 s. The first passed 5/7. Cais do
Sodr? exceeded both thresholds and failed its parent benchmark.
The second passed 7/7. Wall/CPU ratios for Cais do Sodr? were
1.089/1.044 then 1.006/1.025 against limits of 1.055/1.02.
The measured pipeline builds ground, roads and areas without the
landmark builders. No thresholds or ground code were changed.

The single full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
exited 0 in 2245.014 s. Of 3378 tests, 3376 passed, 0 failed
and 2 skipped.

#### Round 4 integration requests

[Eight saved views](../../../tools/qa/cameras/polish-w345-r4.json)
cover all seven sites, with separate shaft and quarters approaches
at Santa Maria. Generated using
`node test/landmarks-sul/w345-r4-cameras.mjs test/landmarks-sul/w345-r4-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r4-input.json --fix --out tools/qa/cameras/polish-w345-r4.json`.
The saved poses passed the second check. Compare June 21 at 15:00
and dusk, especially the rib gaps, portal shadows and High distance
transitions. No browser, rebake, registry request or commit.

### Round 5

The next six eligible buildings are ranks 53 and 55?59. Rank 54
(Ponta da Piedade) was completed in Round 4. The focus is the raised
masses at Arade, the keep at Marv?o, the governors' palace inside the
Lagos circuit, the Beja and Estremoz towers and both the keep and
museum at Sines. All retain their earlier structural solids, caps,
roofs and survey frames. Projecting window boxes and portal outlines
have been replaced with openings cut into the corresponding faces.

| Rank | Site | Original score | Old High triangles | High near / middle / far | Near draws | Openings | New pixels / shadow |
| ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| 53 | S?o Jo?o do Arade | 66.50 | 2196 | 5698 / 3048 / 2052 | 5 | 18 | 1321 / 36 |
| 55 | Marv?o | 68.08 | 8716 | 11066 / 9511 / 8644 | 7 | 12 | 1557 / 48 |
| 56 | Lagos | 68.36 | 6648 | 10309 / 8491 / 6600 | 8 | 43 | 2561 / 87 |
| 57 | Beja | 68.80 | 1540 | 7645 / 3118 / 964 | 7 | 18 | 2058 / 63 |
| 58 | Sines | 69.09 | 3664 | 6773 / 4470 / 2584 | 5 | 39 | 2931 / 119 and 4310 / 235 |
| 59 | Estremoz | 69.23 | 1392 | 4747 / 2079 / 816 | 6 | 12 | 2474 / 65 |

#### Round 5 references and design

- [Arade heritage assessment, p. 181](https://siaia.apambiente.pt/AIADOC/AIA3316/reavproj_canalportimao_0020211013142414.pdf#page=181)
  and [Lagoa municipal study, p. 30](https://www.cm-lagoa.pt/cmlagoaalgarve/uploads/document/file/787/volume_iv__do_patrimonio_aos_fenomenos_perigosos_junho_2021.pdf#page=30).
  The stepped residential volumes have pointed windows facing the sea.
  Individual lancets, recessed sills, corner strips and a dentilled
  cornice now follow both rotated towers above the ochre curtain.
- [Marv?o heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70363).
  The elevated tower entrance is reached from the southern wall walk.
  Recess a stepped pointed postern on its approach, with paired upper
  slits, socket shadows and a darker course below the parapet.
- [Lagos municipal photo archive](https://fototeca.cm-lagos.pt/antigas/janela-de-d-sebastiao)
  and [municipal inventory](https://cm-lagos.pt/en/descobrir-lagos/visitar/patrimonio-e-monumentos).
  Interpret the Manueline window associated with D. Sebasti?o on
  seaward edge 25 with two cusps, stepped stone orders, a central
  mullion and banded jambs. The other openings, entrance and cornices
  follow the actual palace edges. Retain the complete outer circuit.
- [Beja municipal plan, p. 21](https://geoportal.cm-beja.pt/MuniSIG/documentos/IGT/Conteudos_PortalCMBeja/PDMBeja/02_EltosAcompanham/Vol1_DemografiaCaracterizacao.pdf#page=21).
  Retain the original landing and four projecting turrets on the tall
  quadrangular keep. Model a high pointed entrance, paired lights at
  the upper levels, narrow side slits, corner blocks and a moulded
  band below the corbels.
- [Sines heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74109)
  and [architectural description](https://castelosdeportugal.pt/castelos/Castelos%28pos%29SECXIII/sines.html).
  The upper mullioned pair sits above two lower openings. The museum
  range has a separate two-storey rhythm fitted to its long straight
  edges. Pilasters stop either side of the intermediate string course.
- [Estremoz heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70461).
  Long narrow openings, a high doorway and upper openings below the
  machicolations distinguish the marble tower from Beja. Keep the
  three original corner turrets.

These are game-scale readings. Exact profiles, counts and placement
are interpretive. The near tier adds jambs, sills, trim and masonry
joints. The middle tier keeps all openings, with fewer arch segments
and fewer trim courses. The far tier preserves the bodies without
the obsolete attached boxes. High transitions are 105/240 m at Arade,
180/395 m at Marv?o and Lagos, and 118/300 m elsewhere, with package
scaling and hysteresis. Existing material and night paths are reused.

#### Round 5 checks

The historical audit reproduced all 124 entries. No digest fixtures
changed. The tests compare repeated geometry and instance hashes at
all four presets and three tiers, original bounds and individual host
solids. Each added triangle's three vertices and centroid must fit
the same removed solid within 0.00003 m. At High the near and middle
tiers also check the number of connected opening backs and matching
reveal vertices. Sines and Gra?a share roof and trim batches. Splitting
these before comparison retains the unchanged roof in the visibility
test and includes all new trim in the 160 ? 90 pixel counts. This
also corrects the Gra?a diagnostic to 1341 / 128 without changing its
geometry.

Native High tests used `node test/landmarks-sul/w345-angle.mjs --round5`
and the same command with `--draws`. W344 geometry harness, 1920 ? 1080,
RTX 5080 D3D11.

| Control | Draws | Before p50 / p95 ms | After p50 / p95 ms | Paired delta p95 ms |
| --- | --- | --- | --- | ---: |
| Marv?o, most triangles | 4 ? 7 | .02036 / .03170 | .02220 / .02998 | +.00576 |
| Lagos, most batches | 7 ? 8 | .02107 / .02666 | .02306 / .02986 | +.00911 |

Both geometry controls passed +.2 ms. The full scene, neighbouring
tiles and shadow passes remain outside this measurement.

#### Round 5 suite results

`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 264/264 in 95.793 s. The two isolated `v7 waterfront terrain`
runs passed 7/7 each in 139.204 s and 153.186 s.

The one full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
exited 1 in 2497.982 s. Of 3412 tests, 3409 passed, 1 failed and 2
skipped. Cabo Gir?o High L0 cliff preparation at
`test/landscape/wave19.test.js:155` measured 270.85 ms p95 against
55 ms. The same test alone passed with 16.53 / 18.49 ms p50 / p95
on seven tiles. The failure did not reproduce in isolation. Its cause
is undetermined. No landscape code or thresholds were changed.

#### Round 5 integration requests

[Seven saved views](../../../tools/qa/cameras/polish-w345-r5.json)
include both Sines buildings. Generated with
`node test/landmarks-sul/w345-r5-cameras.mjs test/landmarks-sul/w345-r5-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r5-input.json --fix --out tools/qa/cameras/polish-w345-r5.json`.
All seven passed the separate validation of the saved file. Compare
June 21 at 15:00 and dusk, especially the Lagos window, marble tower
contrast and High handoffs. No browser, tile rebake, registry request
or commit.

### Round 6

Selected six more visible building models in the original ranking.
The gaps include geological formations, aqueducts, street monuments,
the Tavira bridge and recent W234/W240 buildings. These six still
had plain extrusions, box windows or bare wall spans. Survey data,
heights, structural envelopes, registry and roof forms are unchanged.
All 124 original audit rows reproduced exactly. No digest fixtures
required updates.

| Rank | Site | Original score | Old High triangles | High near / middle / far | Near draws | New openings | New pixels / accent |
| ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| 60 | Mina de S?o Domingos | 69.66 | 494 | 3549 / 1834 / 494 | 8 | 26 | 2525 / 233 and 822 / 16 |
| 62 | Porta Nova de Faro | 69.90 | 104 | 1643 / 840 / 92 | 3 | Original through arch | 3846 / 1190 |
| 70 | Alcoutim | 72.61 | 1624 | 4332 / 2353 / 1552 | 7 | 21 | 1821 / 165 |
| 73 | Monsaraz | 75.94 | 4820 | 9058 / 5627 / 4028 | 12 | 30 | 2412 / 291 and 2138 / 57 |
| 74 | Loul? | 76.07 | 1644 | 6523 / 3843 / 1608 | 5 | 52 | 3243 / 110 |
| 79 | S?o Clemente | 77.69 | 1102 | 3696 / 2346 / 1090 | 7 | 29 | 1421 / 98 |

#### Round 6 references and interpretation

- [M?rtola municipal guide](https://www.visitmertola.pt/experiencias/cultura-em-mertola/mina-de-s-domingos-patrimonio-mineiro/)
  and [Cardeira, 2024, note 21](https://ojs.letras.up.pt/index.php/CITCEM/article/download/14538/13004/59376#page=10).
  The roofless power house gains segmental brick openings, stone bands,
  sills and piers on selected intact stretches. The separate tower has
  arched louvres and a framed entrance. Local recollections describe
  the removal of its clock and bell, so there is no invented dial.
  The original sill sets the site's north limit and remains in place.
- [Turismo Militar, Porta Nova](https://www.turismomilitar.gov.pt/pt-pt/patrimoniodetails/120).
  Retain the plain seventeenth-century waterfront passage. Stone wedges
  follow each original arch chord, including the odd Medium segment
  count. Add coursed jambs, impost blocks, low stone courses and a
  recessed tablet on the former plaque side. Both faces meet the same
  intrados. The passage remains open across its full original width.
- [Alcoutim municipality](https://cm-alcoutim.pt/fortalezas)
  and [municipal museum](https://museudealcoutim.pt/localizacao/).
  The low archaeological range has a framed entrance, recessed windows,
  pilasters and sills below the existing tiled roof. Retain the compact
  keep, with dark stone sockets and contrasting corner blocks.
- [Reguengos de Monsaraz municipal guide](https://www.cm-reguengos-monsaraz.pt/wp-content/uploads/2024/03/Folheto-Monsaraz-210x297_PT_novembro26_web.pdf#page=2).
  Replace the offset church portal with one in the surveyed white
  entrance wall. A pediment with inset cross, pilasters and paired
  upper lights fit below the roof. The keep above the bullring has a
  high pointed door. Three smaller towers have single slits and short
  corner dressings. Retain the original stepped ring and curtains.
- [Visit Portugal, Algarve routes, p. 72](https://www.visitportugal.com/sites/default/files/RotaseCaminhos_Algarve_PT_Nov2015.pdf#page=72)
  and [castle inventory](https://www.visitportugal.com/pt-pt/content/castelo-e-cerca-urbana-de-loul%C3%A9).
  Keep all three masonry towers and articulate their upper faces.
  The alcaidaria has a deep arched entrance with vertical boarding,
  moulded surround, framed openings and stone sills on the actual
  edges of the irregular building.
- [S?o Clemente heritage inventory and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74030).
  Retain the three capped turrets and outer work. Cut a framed portal
  and regularly spaced windows into the white elevations. The inner
  courtyard has its own reveals on the opposite winding.

Counts, exact profiles, masonry colours and placement are game-scale
interpretations. Middle tiers keep major openings and omit fine trim.
Far bodies omit displaced surface decorations. High transitions are
244/420 m at the mine to cover its remote tower, 68/165 m in Faro,
98/225 m in Alcoutim, 187/380 m at Monsaraz, 112/262 m in Loul? and
95/235 m at S?o Clemente. The mine uses one detailed industrial span
on Low and Medium, four on High and Ultra. The existing night material
path and package distance scaling remain in use.

#### Round 6 checks

All six tests compare repeated builds, initial bounds and triangle
containment in original host solids at every quality and tier. Each
added triangle's vertices and centroid must fit one original solid
within 0.00003 m. The checks include the courtyard hole at S?o
Clemente. Faro tests the original extruded cross section in its own
coordinates, including the void, and checks all original jamb and arch
vertices on both elevations. The other five models check connected
opening backs and their shared reveal vertices at High. The 160 ? 90
self-occlusion check counts new pixels and visible dark backs, or
pale stone at the open gate.

Monsaraz leads the final near triangle and batch counts. Native High
control `node test/landmarks-sul/w345-angle.mjs --round6`, RTX 5080
D3D11, W344 geometry harness at 1920 ? 1080. The first design with
10414 triangles exceeded the +.2 ms limit at +.21029 ms paired p95.
Reducing the narrow secondary towers to a single slit per elevation
and shortening their corner runs saved 1356 triangles. The unchanged
reference has 4820 triangles in 13 draws. The final candidate has
9058 in 12 draws. All three final controls passed.

| Run | Before p50 / p95 ms | After p50 / p95 ms | Paired delta p95 ms |
| --- | --- | --- | ---: |
| 1 | .01494 / .01715 | .01528 / .02683 | +.01041 |
| 2 | .01643 / .03236 | .01714 / .04914 | +.03537 |
| 3 | .01475 / .01996 | .01538 / .01906 | +.00396 |

Absolute timings varied between runs. This geometry control excludes
scene shading, shadow passes and neighbouring tiles.

#### Round 6 suite results

The first package pass exposed a test helper regression. Passing
extra host data to the existing detail callback displaced the expected
opening counts in rounds 4 and 5. The arch check now lives in the
solid comparison and the original callback signature is preserved.
After the process interruption the fresh package run
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 270/270 in 110.546 s.

Two isolated `v7 waterfront terrain` runs took 175.653 and 193.249 s.
The first passed 7/7. The second passed 5/7. Ribeira exceeded both
limits with wall/CPU ratios of 1.061/1.021 against 1.055/1.02 and
failed the enclosing benchmark. The failure did not recur in the full
run. No ground code or benchmark limits changed.

The single full run after resuming used NODE_OPTIONS=--max-old-space-size=4096
and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
It exited 0 in 2460.365 s. Of 3466 tests, 3464 passed, 0 failed
and 2 skipped.

#### Round 6 integration requests

[Eight saved views](../../../tools/qa/cameras/polish-w345-r6.json)
cover all six sites with extra approaches to the separate mine tower
and the keep above the Monsaraz bullring. Generated with
`node test/landmarks-sul/w345-r6-cameras.mjs test/landmarks-sul/w345-r6-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r6-input.json --fix --out tools/qa/cameras/polish-w345-r6.json`.
Fresh generation and validation after resuming reproduced the same
file byte for byte. All eight passed the saved-file check. The S?o
Clemente fly view is over water. Compare June 21 at 15:00 and dusk,
including Faro passage clearance, the distant mine tower and the
High transitions. No browser, tile rebake, registry request or commit.


### Round 7

Selected six older high-visibility models from ranks 78–85. The palace
at rank 77 already has a three-storey articulated front with 63 windows.
São Clemente was completed in Round 6. The small Guadalupe chapel has
a displaced arch defining its outermost extent. Correcting it would
move that limit or require new support beyond the original wall.
The six selected sites keep the existing footprints, heights, survey
frames, roofs and registry entries.

| Rank | Site | Original score | Old High triangles | High near / middle / far | Near draws | Checked backs | New pixels / accent |
| ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| 78 | Mãe Soberana | 77.49 | 1464 | 4216 / 2792 / 1176 | 5 | 56 | 851 / 162 |
| 81 | Ponta do Altar | 79.10 | 174 | 2238 / 952 / 174 | 8 | 20 | 1218 / 75 |
| 82 | Sagres | 79.52 | 4536 | 9544 / 7246 / 4536 | 12 | 25 plus through gate | 1693 / 14 and 2204 / 170 |
| 83 | Praça Marquês de Pombal | 79.77 | 5873 | 10710 / 6746 / 989 | 10 | 184 | 3352 / 235 and 2907 / 199 |
| 84 | Évoramonte | 80.49 | 11132 | 14631 / 12154 / 11084 | 8 | 21 | 5679 / 94 |
| 85 | Ponta da Bandeira | 80.71 | 1140 | 4078 / 2289 / 588 | 9 | 48 | 3602 / 204 |

#### Round 7 references and interpretation

- [Património Cultural, Mãe Soberana](https://matrizpci.patrimoniocultural.gov.pt/InventarioNacional/DetalheFicha/462?dirPesq=1)
  and [Universidade de Évora](https://dspace.uevora.pt/rdpc/bitstream/10174/40387/1/O%20TEMPO%20NO%20TEMPO_miolo%E2%80%94PRE-PROD.pdf#page=9).
  Keep the dome and cross of the modern sanctuary. Recessed entrance
  panels, fine ribs, a concrete lip and framed ribbon glazing follow
  the changing radius of the lower shell. Remove the old box mullions.
- [Direção de Faróis, Ponta do Altar](https://www.amn.pt/DF/Paginas/FaroldaPontadoAltar.aspx).
  Keep the 10 m station, lantern and pitched roof. Articulate the
  square shaft with four framed lights and a red cap course. The
  separate quarters have shuttered windows and a central doorway.
- [Sagres heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70550)
  and [monument map](https://fortalezadesagres.pt/es/sobre-el-promontorio/mapa-interactivo/).
  Retain the open Porta da Praça. Wedge stones follow the original
  chords, with paired pilasters and an inset pediment and shield.
  The museum has its own round entrance bays, recessed lights and piers.
  The wind rose and original wall circuit are unchanged.
- [Vila Real de Santo António heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72810)
  and [Visit Portugal](https://www.visitportugal.com/pt-pt/content/vila-real-de-santo-antonio).
  Refit the square's five buildings to their surveyed edges. The
  town hall has three central arched bays and inset upper rails.
  The church has a framed door, high light, pilasters and openings on
  the four tower faces. The flanking houses have two storeys of
  openings. Keep the obelisk, paving and existing roofs.
- [Estremoz municipality](https://www.cm-estremoz.pt/pagina/turismo/castelo-e-cerca-medieval-de-evoramonte)
  and [Visit Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/0EB645E7-A219-4ADE-B00D-A51C0E91658B).
  Preserve the four tapered corner towers and Manueline rope bands.
  Place the main arch, upper paired lights, sills, lintels and diamond
  accents on the straight sections between the curved corners.
- [Museu de Lagos, Forte da Ponta da Bandeira](https://museu.cm-lagos.pt/polos/forte-ponta-da-bandeira/).
  Seat the gate in the drawbridge elevation. Replace surface boxes
  with narrow recessed lights on four twelve-sided sentry boxes. The
  outer walls have splayed openings and the courtyard has framed
  round-headed windows. Keep the original moat approach and caps.

Exact profiles, bay counts, rail patterns, heraldic simplification
and colours are interpretations at game scale. Middle tiers simplify
the mouldings and omit fine bars. Far tiers retain the structural
bodies without the old displaced window rows. High transitions are
110/255 m at the sanctuary, 85/205 m at the lighthouse, 172/350 m
at Sagres, 130/300 m at the square, 126/315 m at Évoramonte and
98/245 m at the Lagos fort. Material and night paths are unchanged.

#### Round 7 checks

The historical audit reproduced all 124 rows. No digest fixtures
changed. The six tests check repeated geometry hashes at all four
quality presets and three tiers, original bounds and individual host
solids. Every added triangle must have its vertices and centroid in
the same original solid within 0.00003 m. The sanctuary test
interpolates polygon chords at each height. The Sagres gate check
uses the actual extruded cross section and verifies both original
arch profiles. The Lagos test excludes the courtyard void and checks
the sentry cylinders separately. At High the two nearer tiers also
check connected aperture backs and shared reveal vertices. The
160 × 90 self-occlusion check counts visible additions and accent
pixels in each pose. The accent is glass at the first two sites,
granite at Sagres and dark recesses elsewhere.

#### Round 7 timing

Native ANGLE D3D11 on RTX 5080, High geometry at 1920 × 1080.
Run `node test/landmarks-sul/w345-angle.mjs --round7` for the
largest triangle count, add `--draws` for the largest draw count or
`--square` for the busiest street elevation. This is a geometry
replay with a simple shader, not a full scene measurement.

The initial square and Sagres paired p95 deltas were +0.67532 and
+0.75881 ms. Simplifying secondary window trim removed 4784 and 670
triangles respectively. The final measurements below show before /
after / paired delta p95 in ms. The limit is +0.2 ms on the last
number in each cell.

| Run | Évoramonte | Sagres | Square |
| --- | --- | --- | --- |
| Normal 1 | 0.67696 / 0.59560 / 0.34975 | 0.24250 / 0.16497 / 0.05666 | 2.02441 / 1.38914 / 0.85266 |
| Normal 2 | 0.72954 / 0.74181 / 0.41439 | 1.93159 / 1.93504 / 1.32957 | 0.11887 / 0.18462 / 0.12831 |
| Normal 3 | 0.71342 / 1.01791 / 0.52259 | 2.47186 / 2.03546 / 0.40013 | 0.55389 / 0.24233 / 0.04289 |
| AboveNormal 1 | 0.16558 / 0.20928 / 0.16092 | 0.04580 / 0.05604 / 0.03527 | 0.20428 / 0.32003 / 0.25205 |
| AboveNormal 2 | 0.12483 / 0.11427 / 0.05350 | 0.06120 / 0.06392 / 0.03936 | 0.12307 / 0.08899 / 0.05604 |
| AboveNormal 3 | 0.15999 / 0.17161 / 0.11219 | 0.17048 / 0.19027 / 0.12819 | 0.21048 / 0.24385 / 0.17655 |

The normal runs failed six of nine checks. The host reported no
idle CPU time over ten minutes before the third run. For diagnosis
only, three further series used AboveNormal on the native replay
process for both variants. The benchmark, shader, sample counts and
threshold were unchanged. Eight of nine checks passed, including
all three for the heaviest geometry. No priority change is shipped.
The standard budget remains unconfirmed. Repeat at normal priority
without concurrent load before signing off.

#### Round 7 suite results

With `NODE_OPTIONS=--max-old-space-size=4096`, the first package
run reported a file-level failure in `test/landmarks-sul/index.js`
after the OSM bucket check (270 passed, one failed). The cause is
unknown. The file passed during the full suite. Repeating
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 276/276 in 327.790 s.

The two isolated v7 waterfront terrain runs passed 7/7 in 278.021 s
and 5/7 in 254.474 s. Cais do Sodre failed the second run and its
parent benchmark with wall/CPU ratios 1.080/1.039 against 1.055/1.02.

The single `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
run exited 1 in 5088.526 s with 3524 passed, seven failed and two
skipped. Failures were dense ground CPU p95 (31.25 vs 30 ms), Gaia
(wall/CPU 1.061/1.088) and its parent waterfront benchmark, Cabo
Girão p95 (56.88 vs 55 ms), dense props median (52.49 vs 10 ms)
and two QA fake process diagnostics (early exit and startup deadline).
No thresholds or files in those modules changed.

#### Round 7 integration requests

Generate the [eight saved poses](../../../tools/qa/cameras/polish-w345-r7.json)
with `node test/landmarks-sul/w345-r7-cameras.mjs test/landmarks-sul/w345-r7-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r7-input.json --fix --out tools/qa/cameras/polish-w345-r7.json`.
Independent pose-check accepted 8/8. Compare daylight and dusk
captures, especially the open gate at Sagres, the square's rails,
the tapered sanctuary facade and all High transitions. No browser,
tile rebake, registry request or commit.

### Round 8

Six sites from the next part of the original ranking. The springs,
pier and cove at 87, 89 and 94 are primarily landscape or infrastructure.
The surveyed Rocha chapel at 91 already has a detailed replacement
and Elvas at 95 has articulated bells, buttresses and three tiers.
This pass keeps each selected site's registration, survey, roof,
outer limits and height. The historical audit reproduced all 124 rows.
No digest fixture changed.

| Rank | Site | Original score | Old High triangles | High near / middle / far | High transitions (m) | Recess backs | New pixels / accent |
| ---: | --- | ---: | ---: | --- | --- | ---: | --- |
| 86 | Graça, Évora | 80.92 | 2269 | 5501 / 3893 / 1977 | 105 / 250 | 43 | 3985 / 180 |
| 88 | Castro Marim | 81.58 | 5016 | 7340 / 5480 / 5016 | 118 / 285 | 20 | 3607 / 9 |
| 90 | Albufeira clock | 83.77 | 1803 | 3499 / 2011 / 1131 | 95 / 225 | 8 | 1103 / 10 |
| 92 | Espírito Santo, Évora | 84.40 | 7000 | 13816 / 7160 / 1560 | 155 / 340 | 240 | 8425 / 2181 |
| 93 | Misericórdia, Tavira | 85.42 | 1328 | 4032 / 2711 / 1328 | 95 / 240 | 15 | 933 / 38 and 4418 / 209 |
| 96 | Conceição, Beja | 86.76 | 1712 | 4319 / 1971 / 1200 | 112 / 265 | 42 | 5016 / 200 |

#### Round 8 references and interpretation

- [Graça church](https://www.visitportugal.com/pt-pt/content/igreja-da-graca-evora).
  The old church marker is behind the surveyed street edge. Cut the
  entrance into that edge and retain the four figures above. Two
  recessed triangular fields, paired pilasters, an attic light and
  side windows distinguish the heavy front from the convent wings.
- [Castro Marim municipal guide](https://cm-castromarim.pt/site/sites/cm-castromarim.pt/files/conteudos/ficheiros/booklet_pt_a4_web_pag_individuais.pdf#page=6).
  Retain the four round towers, original crenels and inner and outer
  walls. Splayed slits, lintels and courses follow the outward-facing
  chords of the eight or twelve sided tower bodies.
- [Albufeira municipal guide](https://www.cm-albufeira.pt/sites/default/files/RepositorioDocumentos/2022/manualmunicipe2008parte1.pdf#page=72).
  Keep the iron crown and bell. Replace the detached disc assemblies
  with recessed dials, metal bezels, hands and hour marks on all four
  shaft faces. The lower stages have framed lights.
- [University of Évora](https://www.visitportugal.com/pt-pt/content/universidade-de-evora)
  and [archive photograph](https://dspace.uevora.pt/rdpc/bitstream/10174/33796/1/estrela_faria_um_terco_vida.pdf#page=23).
  Remove the axis-aligned rows that crossed the courts. Both storeys
  of the Pátio dos Gerais follow the four actual courtyard edges.
  The upper rails sit inside the reveals. Keep the fountains and all
  four open courts. Fit two storeys of lights to the longer outer walls.
- [Tavira architectural inventory](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Fichas_do_Patrimonio_Arquitetonico_Vol.-I.pdf#page=19)
  and [portal description](https://www.visitportugal.com/pt-pt/NR/exeres/357425D2-5CFB-4D7C-88C9-3BCF12C978F2).
  Preserve the open arch and its original intrados. Articulate the
  jambs, voussoirs and frieze. Three inset panels and two diamonds
  abstract the sculptural group and shields. Five upper lights per
  side, pilasters and sills follow the nave walls. Blue recesses
  reuse the interior tile palette.
- [Conceição convent](https://www.visitportugal.com/pt-pt/NR/exeres/23E508C5-5EA7-4859-A3FA-F9F5B1E78241).
  Replace the offset entry with a pointed multi-layer portal in the
  corresponding model edge. Retain the pinnacles. The diamond frieze
  below the existing roof suggests the pierced parapet without
  extending the silhouette. The inner court has separate lights.

Bay counts, relief patterns, colours and clock hands are interpretive.
Middle tiers omit the fine rails, dial ticks and most smaller profiles.
Far tiers keep structural shells and omit displaced ornaments. Beja
also reduces its windows at lower presets to respect the cumulative
Wave 7 triangle limits. Night uniforms and material shaders are unchanged.

#### Round 8 verification

The six tests compare deterministic geometry hashes across four
quality presets and three tiers. The original host must contain the
three corners and centroid of every added triangle to 0.00003 m.
Checks include the four college voids, the other convent courts,
the polygonal tower sections and both original Tavira arch profiles.
At High the two closer tiers also check shared reveal vertices and
connected backs. The 160 × 90 self-visibility test counts new surfaces
and visible accent pixels (tile at Tavira, dark recesses elsewhere).

#### Round 8 timing

Run `node test/landmarks-sul/w345-angle.mjs --round8` for the
college (7000 triangles / 16 draws to 13816 / 12). Add `--draws`
for Tavira (1328 / 13 to 4032 / 15). These are native ANGLE D3D11
High geometry replays at 1920 × 1080 on RTX 5080, using the same
simple shader and normal priority throughout. Values are before /
after / paired delta p95 in milliseconds.

| Run | College | Tavira |
| --- | --- | --- |
| 1 | 0.15192 / 0.18725 / 0.14737 | 1.04674 / 1.67194 / 0.89357 |
| 2 | 1.28686 / 1.37553 / 0.41896 | 0.38766 / 0.36524 / 0.28684 |
| 3 | 0.07236 / 0.07314 / 0.05063 | 0.03423 / 0.02984 / 0.00965 |
| 4 | 0.17712 / 0.12246 / 0.07914 | 0.04454 / 0.03599 / 0.01668 |
| 5 | 0.07388 / 0.07019 / 0.03319 | 0.68291 / 0.36068 / 0.13919 |

Seven of ten passed the +0.2 ms paired budget. Both models passed
the last three consecutive series. The first two series include
three failures and considerable baseline variation. Repeat on an
idle host for sign-off. These timings do not cover the whole scene.

#### Round 8 suite results

With `NODE_OPTIONS=--max-old-space-size=4096`, the first package
run passed 281/282. Tavira used five materials against a limit of
four. Reusing the existing blue tile finish for the recess backs
and lioz for the returns restored the original palette.
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
then passed 282/282 in 171.876 s.

Two isolated `v7 waterfront terrain` runs passed 4/7 in 223.604 s
and 5/7 in 257.443 s. Ribeira (1.097/1.060) and Cais do Sodre
(1.071/1.038) exceeded wall/CPU ratios of 1.055/1.02 in the first
run, Ribeira (1.108/1.080) in the second. Both parent benchmarks failed.

The single `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
run exited 1 in 2963.424 s. Of 3589 tests, 3582 passed, five failed
and two were skipped. All failures were in the waterfront benchmark,
including the parent, Ribeira (1.118/1.115), Ribeira das Naus
(1.078/1.037), Cais do Sodre (1.092/1.124) and Aveiro (1.063/1.064).
No ground files or thresholds changed.

#### Round 8 integration requests

Generate the [seven saved poses](../../../tools/qa/cameras/polish-w345-r8.json)
with `node test/landmarks-sul/w345-r8-cameras.mjs test/landmarks-sul/w345-r8-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r8-input.json --fix --out tools/qa/cameras/polish-w345-r8.json`
using fresh paths. Independent pose-check accepted 7/7. Compare
daylight and dusk views, especially the clock hands, the court rails,
both sides of the Tavira arch and High transitions. No browser,
tile rebake, registry request or commit.

### Round 9

This pass covers six previously untouched models, including both
churches in the Tavira group and both market halls in Olhão. Ranks
refer to the original 124-row audit. The palace at 100 already has
two arched storeys, a colonnade and balustrade. Montemor at 103 is
primarily a ruin and Gil Eanes at 104 has a dedicated later treatment.
The two churches at 105 had closed survey shells with displaced
entrances, making them the next priority for street views.

| Rank | Site | Score | Old High triangles | High near / middle / far | High transitions (m) | Recess backs | New pixels / dark |
| ---: | --- | ---: | ---: | --- | --- | ---: | --- |
| 97 | Portalegre cathedral | 87.37 | 3506 | 7749 / 5297 / 2618 | 132 / 310 | 32 | 4741 / 369 |
| 98 | Faro cathedral | 87.40 | 2184 | 4063 / 2148 / 1300 | 115 / 280 | 10 | 2020 / 34 |
| 99 | Olhão markets | 87.53 | 15668 | 19952 / 17936 / 15668 | 150 / 335 | 42 | 4061 / 1090 and 4357 / 1132 |
| 101 | Lagos former slave market | 87.81 | 623 | 1914 / 1214 / 623 | 85 / 205 | 12 | 947 / 62 |
| 102 | São Francisco, Évora | 87.94 | 4804 | 10435 / 6921 / 3920 | 142 / 325 | 51 | 5100 / 615 |
| 105 | Tavira castle churches | 88.92 | 3544 | 8812 / 6060 / 2536 | 125 / 290 | 39 | 8400 / 470 and 6501 / 396 |

#### Round 9 references and interpretation

- [Portalegre cathedral inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70707).
  The former entrance slab was behind the surveyed west wall. Move
  the three openings onto that edge and give the central one a deeper
  profile. Pilasters, sills and cornices frame three high lights.
  Preserve the twin towers, existing pediment and cross.
- [Faro cathedral](https://www.visitportugal.com/pt-pt/content/se-catedral-de-faro).
  Keep the through arch and the projecting front pair that defines
  the tower's extent. Replace the offset rose with a recessed radial
  light. Add twin arched bell recesses on each other face, with
  headstocks, bell profiles and clappers on their stone returns.
- [Olhão restoration architects](https://ral.pt/projeto/mercados-de-olhao/).
  Retain the brick shells, roof volumes, tiled corner caps and the
  original 13-bay rows defining the outer limit. Glazed arches,
  transoms, sills, door keystones and pale courses follow the individual
  surveyed returns and opposite long elevations of the two halls.
- [Lagos heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70931)
  and [Lagos museum](https://museu.cm-lagos.pt/polos/rota-da-escravatura/).
  Retain the open lower arcade, upper surrounds and sills. Fit the
  new grilles and recesses inside the original 90 mm pane depth.
  Inset shields, corner trim and a stone course articulate the upper
  walls. Keep the two and four window rhythms on the street fronts.
- [São Francisco, Évora](https://www.visitportugal.com/pt-pt/content/igreja-de-sao-francisco-evora).
  The survey shell encloses the earlier narthex. Place three recessed
  bays on its exposed street edge. Replace the displaced rose with an
  inset wheel on the tall nave and add clerestory openings between the
  existing buttresses. The chapel and belfry retain their own volumes.
- [Santa Maria do Castelo](https://www.visitportugal.com/en/content/igreja-de-santa-maria-do-castelo-tavira)
  and [Santiago municipal record](https://museumunicipaldetavira.cm-tavira.pt/sites/default/files/170311%20folha%20de%20sala_0.pdf#page=1).
  Fit the pointed portal and radial light at Santa Maria to its own
  front segment. Santiago has a round entrance with an oval medallion
  and cross. Preserve both bell towers and original roof heights.

Exact counts, colours, mouldings, heraldry and bell details are
interpretations. Middle tiers simplify tracery, arches and glazing
and omit small relief. Far tiers retain the structural bodies and
omit the retired offset openings. No registry, lighting, roof,
material palette or tile changes.

#### Round 9 verification

The six tests compare deterministic geometry hashes at all four
presets and three tiers, original bounds and the High triangle counts
of the reconstructed originals. Every new triangle must have its
three corners and centroid inside the same original host within
0.00003 m. The Portalegre check also excludes its courtyard. The two
nearer High tiers check connected opening backs against shared reveal
vertices. The 160 × 90 self-visibility test counts new surfaces and
dark accents separately in all eight views. The historical audit
reproduced the 124 original rows exactly. No digest fixtures changed.

#### Round 9 timing

Olhão is the busiest model by triangles and draws. Reducing the
subdivision of its arches and reserving keystones for the doors
brought the near tier down from 20900 to 19952 triangles. This adds
27.34% and one draw to the original 15668 triangles and 18 draws.
All three tiers together cost 53556 triangles on High.

Run `node test/landmarks-sul/w345-angle.mjs --round9` for the
1920 × 1080 native High geometry replay with the simple shader.
ANGLE D3D11 on RTX 5080, all values in milliseconds.

| Run | Before p95 | After p95 | Paired delta p95 |
| --- | ---: | ---: | ---: |
| Normal 1 | 0.50778 | 0.34739 | 0.25730 |
| Normal 2 | 1.51079 | 1.66938 | 1.09981 |
| Normal 3 | 1.33266 | 1.20211 | 0.71375 |
| AboveNormal 1 | 0.07270 | 0.09106 | 0.06328 |
| AboveNormal 2 | 0.07054 | 0.07117 | 0.03798 |
| AboveNormal 3 | 0.27975 | 0.23442 | 0.12526 |
| Normal 4 | 1.44691 | 1.40864 | 0.77861 |
| Normal 5 | 2.00777 | 1.97348 | 0.81192 |
| Normal 6 | 1.99018 | 1.93638 | 1.04479 |
| Original twice 1 | 1.14526 | 1.37771 | 0.62003 |
| Original twice 2 | 2.82204 | 2.97549 | 1.37689 |

All six normal runs exceeded +0.2 ms. Host monitoring reported no
idle CPU time during one-minute and five-minute samples. Two normal
priority controls using identical original geometry for both streams
also exceeded the threshold. For diagnosis only, setting the native
replay process to AboveNormal for both variants passed three of
three runs. Neither the priority change nor the control is shipped.
The standard budget remains unconfirmed. Repeat without competing
load before sign-off. The controls demonstrate measurement noise
but cannot establish a full-scene timing bound.

#### Round 9 suite results

With `NODE_OPTIONS=--max-old-space-size=4096`,
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 288/288 in 405.534 s.

Two isolated `v7 waterfront terrain` runs each passed 4/7 in
355.091 and 334.984 s. Ribeira (wall/CPU 1.069/1.066 then
1.183/1.031) and Aveiro (1.125/1.036 then 1.114/1.042) exceeded
1.055/1.02 in both runs and failed the enclosing benchmark.

The single `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
run exited 1 in 6834.429 s. Of 3658 tests, 3644 passed, 11 failed,
one was cancelled and two were skipped. The reported cases were:

- Two Funchal reference buffer mismatches (Sé and Avenida Arriaga)
  and two PowerShell timeouts in the GLES facade tests.
- Ribeira (1.137/1.081), Cais do Sodre (1.097/1.083) and the parent
  waterfront benchmark. Cabo Girão reached 201.24 ms p95 against 55 ms.
- The QA early exit diagnostic and a Lisbon shadow replay timeout.
- The server appearance handshake and idle WebSocket tests.

No other modules, baselines or thresholds were edited.

#### Round 9 integration requests

Generate the [eight saved poses](../../../tools/qa/cameras/polish-w345-r9.json)
with `node test/landmarks-sul/w345-r9-cameras.mjs test/landmarks-sul/w345-r9-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r9-input.json --fix --out tools/qa/cameras/polish-w345-r9.json`
using fresh paths. Independent pose-check accepted 8/8. Compare
daylight and dusk views and the High transitions, especially both
market elevations, the grilles in Lagos, the upper nave in Évora
and the two entrances in Tavira. No browser, tile rebake, registry
request or commit.

### Round 10

The continuation request repeated the Round 9 filename and heading.
Keep the reviewed Round 9 poses and their regression tests intact.
This set uses the next unused suffix, r10.

Selected seven older Wave 4 buildings and groups from the remaining
audit ranks. Silves, Lóios, Tavira square, Flor da Rosa and the Beja
loggia already have dedicated W240, W263 or W287 models. The São Brás
nave has an extrusion profile the elevation adapter rejects. The
Évora cathedral and Arco da Vila already have distance tiers. The
focus here is on visible Algarve church fronts with missing or
misaligned openings, plus the two public buildings in Querença.

| Rank | Site | Original score | Old High triangles | High near / middle / far | High transitions (m) | Recess backs | New pixels / dark |
| ---: | --- | ---: | ---: | --- | --- | ---: | --- |
| 107 | Portimão | 89.30 | 1852 | 4691 / 3069 / 1232 | 110 / 260 | 21 | 4539 / 317 |
| 113 | Capela dos Ossos, Faro | 91.59 | 358 | 588 / 256 / 90 | 55 / 140 | 1 | 2168 / 110 |
| 114 | Cacela Velha | 91.61 | 1625 | 3687 / 2563 / 1261 | 95 / 235 | 14 | 4676 / 267 |
| 115 | Querença | 91.73 | 2258 | 6973 / 3891 / 1534 | 125 / 295 | 44 | 2575 / 149 and 3659 / 206 |
| 116 | Alvor | 91.83 | 1905 | 4859 / 3139 / 1433 | 105 / 250 | 18 | 4845 / 276 |
| 120 | Carmo, Faro | 93.53 | 2491 | 6101 / 4277 / 2491 | 125 / 305 | 24 | 3317 / 98 |
| 124 | Santo António, Lagos | 97.04 | 1466 | 1969 / 1557 / 1174 | 90 / 225 | 2 | 4206 / 304 |

#### Round 10 references and interpretation

- [Portimão parish church](https://www.visitportugal.com/pt-pt/NR/exeres/6B703E43-E6FC-45CF-80E9-E49E2D5B0DE1).
  Replace the two overlapping profiles behind the street wall with
  one recessed Gothic entrance. Moulded capitals, side lights and a
  framed high window follow the actual eastern wall.
- [Faro chapel entrance and inscription](https://www.faroportugaltourism.com/turismo/guia/igreja-do-carmo-capela-dos-ossos.html).
  Fit the small arch and inscription slab on the courtyard elevation.
  The two lines of relief suggest the inscription at game scale.
- [Cacela parish church](https://www.visitportugal.com/pt-pt/NR/exeres/BB4A2A33-D83E-4802-A90A-2D1F19FBFBBB).
  The old Renaissance doorway was buried behind the surveyed west wall.
  Seat the arch, paired jambs, cornice and upper window on the same
  straight section of the stepped front.
- [Querença municipal plan and photograph](https://geoloule.cm-loule.pt/docs/regulamentos/PLANOS_ELAB/PP_Querenca_Regulamento.pdf#page=1).
  Retain the bell tower, curved pediment and square cross. The church
  has a moulded portal with an upper light. Replace the projected rows
  on the parish building and tourist office with edge-specific doors,
  shutters and framed openings. The office has an inset sign panel.
- [Alvor heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72959).
  Detail the main and side portals separately. The main surround has
  stone bosses, diamond motifs and a radial light above. Place the
  flanking windows on their own offset wall planes.
- [Carmo church](https://www.visitportugal.com/pt-pt/NR/exeres/4EDD24AA-3424-40CC-9D11-7E999B0D656B).
  Preserve the central entrance across the survey vertex. Both towers
  gain recessed openings on the other three faces with bells and
  headstocks. Paired high windows and panelled piers flank the centre.
- [Santo António inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69860)
  and [Lagos museum](https://museu.cm-lagos.pt/polos/dr-jose-formosinho/).
  Retain the asymmetric towers. Recess the arch and upper light into
  the existing rotated front slab between them. Add capitals, piers
  and a stone course below the pediment.

Exact profiles, decorative patterns and window counts are interpretive.
Middle tiers simplify the arches and omit fine relief. Far tiers retain
the structural volumes and omit retired surface decorations. Roofs,
registry, survey frames, material palettes and lighting are unchanged.

#### Round 10 verification

The seven tests compare geometry hashes across four quality presets
and three distance tiers, check original bounds and verify the original
High triangle counts. The vertices and centroid of every new triangle
must fit the same original solid within 0.00003 m. The two nearer High
tiers check connected opening backs and shared reveal vertices. The
160 × 90 self-visibility test counts new surfaces and dark accents
per pose. The historical audit reproduced all 124 original rows.
No digest fixtures changed.

#### Round 10 timing

Run `node test/landmarks-sul/w345-angle.mjs --round10` for the
largest triangle count, Querença (2258 triangles / 15 draws to
6973 / 13). Add `--draws` for Carmo (2491 / 15 to 6101 / 16).
These are normal-priority native ANGLE High geometry replays at
1920 × 1080 on RTX 5080 D3D11 with a simple shader. Values are
before / after / paired delta p95 in milliseconds.

| Run | Querença | Carmo |
| --- | --- | --- |
| Preliminary 1 | 0.99156 / 0.97536 / 0.24559 | 0.05203 / 0.08733 / 0.04210 |
| Preliminary 2 | 0.13257 / 0.04931 / 0.00959 | 0.14660 / 0.11682 / 0.08421 |
| Preliminary 3 | 0.51808 / 0.59118 / 0.50563 | 0.09758 / 0.07184 / 0.04633 |
| Final 1 | 0.86394 / 0.61833 / 0.25102 | 0.70833 / 0.36418 / 0.07694 |
| Final 2 | 0.11861 / 0.16721 / 0.12883 | 0.07616 / 0.18069 / 0.15827 |
| Final 3 | 0.10873 / 0.07634 / 0.05761 | 0.24953 / 0.29374 / 0.18295 |
| Final 4 | 2.77136 / 3.01004 / 1.77836 | 0.13509 / 0.20770 / 0.09268 |
| Final 5 | 0.06281 / 0.04020 / 0.02282 | 0.18326 / 0.16428 / 0.14059 |

The preliminary reconstruction of Querença submitted the retired
lioz boxes separately, adding one draw to the reference. The final
replay rejoins them in the original instance batch. Carmo was
unaffected. All five final Carmo runs and three of five Querença
runs passed the +0.2 ms paired budget. The Querença baseline p95
ranged from 0.06281 to 2.77136 ms in that set. Three additional
normal-priority Querença checks passed with the same geometry:

| Follow-up | Before p95 | After p95 | Paired delta p95 |
| --- | ---: | ---: | ---: |
| 1 | 0.13165 | 0.10113 | 0.05881 |
| 2 | 0.04673 | 0.04241 | 0.01955 |
| 3 | 0.13485 | 0.10853 | 0.07693 |

This gives six of eight corrected passes in Querença, including
the last four. Repeat on an idle host before sign-off. The replays
do not measure a complete scene.

#### Round 10 suite results

With `NODE_OPTIONS=--max-old-space-size=4096`,
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 295/295 in 329.965 s.

Both isolated `v7 waterfront terrain` runs passed 5/7. In the first
(212.090 s), Ribeira exceeded wall/CPU ratios of 1.055/1.02 with
1.143/1.117. In the second (218.146 s), Ribeira das Naus reached
1.118/1.067. The parent benchmark failed in each run.

The single `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
run exited 1 in 4634.165 s. Of 3728 tests, 3721 passed, five failed
and two were skipped. Failures were the Guimarães street-height
colour and eaves check, Ribeira (1.095/1.044), Cais do Sodre
(1.135/1.049), their parent waterfront benchmark and Cabo Girão
(85.48 ms p95 vs 55 ms). No code, fixtures or thresholds in those
modules changed.

#### Round 10 integration requests

Generate the [eight saved poses](../../../tools/qa/cameras/polish-w345-r10.json)
with `node test/landmarks-sul/w345-r10-cameras.mjs test/landmarks-sul/w345-r10-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r10-input.json --fix --out tools/qa/cameras/polish-w345-r10.json`
using fresh paths. Independent pose-check accepted 8/8. Compare
daylight and dusk views and the High transitions, especially both
Querença views, the offset windows in Alvor, the entrance in Cacela
and the two Carmo towers. No browser, tile rebake, registry request
or commit.

### Round 11

The request repeated the Round 9 filename and section label. The
reviewed Round 9 file is still used by its tests, so these new poses
and notes use r11 and Round 11. The selection returns to previously
deferred buildings in the original 124-row ranking. It prioritises
groups visible across water, squares and long approaches. The two
island settlements, two city gates, clock tower, former mosque and
covered market all had broad walls with little contrast or displaced
openings. Coastal landforms and the later dedicated fort models were
left alone.

| Rank | Site | Original score | Old High triangles | High near / middle / far | High transitions (m) | Recess backs |
| ---: | --- | ---: | ---: | --- | --- | ---: |
| 31 | Armona | 60.46 | 1652 | 3777 / 2042 / 968 | 105 / 265 | 48 |
| 36 | Culatra | 62.28 | 2013 | 4207 / 2479 / 1109 | 105 / 265 | 61 |
| 43 | Serpa walls and aqueduct | 64.28 | 4632 | 6552 / 5928 / 4632 | 155 / 355 | 21 |
| 103 | Montemor-o-Novo | 88.04 | 688 | 1307 / 1087 / 628 | 135 / 320 | 9 |
| 119 | Mértola mosque and church | 93.00 | 1378 | 1548 / 1462 / 834 | 125 / 285 | 9 |
| 123 | Loulé market | 95.84 | 20112 | 7379 / 4869 / 1008 | 160 / 380 | 55 |

#### Round 11 references and interpretation

- [Armona parish guide](https://jf-quelfes.pt/o-que-visitar/ilha-da-armona/)
  and [Faro municipal plan for Culatra](https://mapas.cm-faro.pt/geoportal/docs/pdm_2024/Regulamento.pdf#page=112).
  Refit the white houses to their individual surveyed edges. Blue
  surrounds, shutters, deep openings and painted eaves distinguish
  the rows from the quay. The Culatra church has a broad arch with
  two flanking lights. Small polygonal buildings use narrow panes.
  Low and Medium use fewer openings to respect the cumulative Wave 7
  budgets. The High middle tier keeps the blue bands and dark backs.
- [Serpa walls](https://www.visitportugal.com/pt-pt/NR/exeres/6FF54B10-0803-4183-90F7-8E2F9AE03EE0).
  The mapped enceinte already follows the two gate towers. An early
  attempt to detail the embedded cylinders was almost invisible.
  The final stonework, arrow slits and twin leaves follow the exposed
  survey chords at Beja and Moura. The centre of each entrance lies
  on a survey vertex. Both halves follow their own wall slopes.
  Keep the original cap, open city centre and aqueduct spans.
- [Montemor-o-Novo municipality](https://www.cm-montemornovo.pt/visitante/patrimonio/).
  Retain the through gate, battlements and adjacent ruins. Fit the
  pale clock and broad dark ring on the longer of the two front
  segments. Splayed openings and a horizontal stone band articulate
  the upper tower.
- [Mértola parish church](https://www.visitportugal.com/pt-pt/NR/exeres/BAA56AC8-45EC-4FCB-BAD5-04ABB6288A2F).
  Four horseshoe openings contrast with the round church entrance.
  Keep the white buttresses, pinnacles and separate bell tower.
- [Loulé municipal market](https://www.e-cultura.pt/artigo/20273).
  Keep the four red domes and roof volumes. Substitute inset ochre
  arcades for two straight rows of projected arches. The four corner
  bodies have paired lights and the central block has a large gate
  under a contrasting grille. Simplified arch profiles retain the
  main colour divisions in the middle tier.

Colours, profiles, dial hands, exact bay counts and opening placement
are interpretations. No changes to registration, survey coordinates,
heights, night lighting or tile data. The far tier omits the retired
projected rows. The original audit reproduced all 124 entries.
No digest fixtures changed.

#### Round 11 geometry and distance checks

Six tests compare deterministic geometry hashes at four presets and
three tiers, original bounds and original High triangle counts.
Each added triangle's corners and centroid must fit one original solid
within 0.00003 m. At Serpa the test also checks the actual sloping
edge, depth and all inner rings. The existing city-centre regression
now locates the wall inside the near LOD. Connected recess backs
share vertices with their reveals at both nearer High tiers.

The first raster counts visible additions and dark accents at the
saved pose (160 × 90). The second extends the same sightline to
200 m horizontal range using the High middle tier (640 × 360).
Both are self-occlusion checks. Surrounding buildings and terrain
are checked separately by pose-check at the saved poses only.

| View | Horizontal range (m) | Absolute h (m) | Saved new / dark pixels | 200 m new / dark pixels |
| --- | ---: | ---: | ---: | ---: |
| Armona | 52 | 11.75 | 344 / 27 | 406 / 37 |
| Culatra church | 51 | 12.53 | 223 / 21 | 370 / 30 |
| Culatra houses | 50 | 12.03 | 253 / 16 | 369 / 32 |
| Serpa | 50 | 220.78 | 242 / 19 | 205 / 28 |
| Montemor | 52 | 297.27 | 105 / 6 | 126 / 3 |
| Mértola | 52 | 76.23 | 202 / 18 | 230 / 19 |
| Loulé | 74 | 192.71 | 633 / 132 | 1391 / 339 |
| Loulé north | 58 | 188.91 | 835 / 124 | 1318 / 241 |


#### Round 11 timing

`node test/landmarks-sul/w345-angle.mjs --round11` exercises Loulé,
the heaviest mesh (20112 triangles and 15 draws to 7379 and 13).
Adding `--draws` selects Serpa (4632 and 10 to 6552 and 13).
Native ANGLE D3D11 on RTX 5080, 1920 × 1080, High geometry and
a simple shader. This measures isolated geometry. Each cell gives
before p95 / after p95 / paired difference p95 in ms. The limit
of +0.2 ms applies to the last value.

| Run | Loulé | Serpa |
| --- | --- | --- |
| Normal 1 | 1.25570 / 1.63844 / 0.84604 | 2.82423 / 2.84065 / 1.43664 |
| Normal 2 | 1.49236 / 1.44271 / 0.90249 | 0.75183 / 0.98103 / 0.52872 |
| Normal 3 | 1.37781 / 1.74579 / 0.95805 | 1.45364 / 1.52701 / 0.60135 |
| Original twice | 1.34369 / 1.63562 / 0.95769 | 0.37027 / 0.35461 / 0.13742 |
| AboveNormal 1 | 0.40058 / 0.39111 / 0.22518 | 0.35669 / 0.50992 / 0.38667 |
| AboveNormal 2 | 0.06062 / 0.05890 / 0.02985 | 0.46396 / 0.50611 / 0.47500 |
| AboveNormal 3 | 0.42092 / 0.49223 / 0.34028 | 0.59852 / 0.17084 / 0.14141 |
| Normal 4 | 0.91591 / 0.53051 / 0.19706 | 0.04686 / 0.02877 / 0.01191 |
| Normal 5 | 0.51116 / 0.55677 / 0.33729 | 0.87535 / 0.93576 / 0.67467 |

Only normal run 4 passed for both. Replaying identical original
geometry exceeded the limit at Loulé. The AboveNormal diagnostic
changed only the temporary replay process priority for both streams.
Neither diagnostic is part of the shipped runner. Timing variation
prevents sign-off. Repeat both normal runs on an idle machine before
accepting the performance budget.

#### Round 11 test results

With NODE_OPTIONS=--max-old-space-size=4096, the package command
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 301/301 in 642.071 s.

The single full run of
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
took 7486.525 s. Of 3798 tests, 3781 passed, 15 failed outside Sul
and two were skipped. Failures included three PowerShell timeouts in
GLES facade tests (Porto, Évora and closed rollers), five waterfront
sites and their parent benchmark (Ribeira, Ribeira das Naus, Cais do
Sodré, Gaia and Aveiro), Cabo Girão p95 (112.31 ms), dense props
median (29.64 ms), island Pasture L0, two QA process diagnostics
(early exit and startup timeout) and dense tile decode p95 (18.377 ms).
Two isolated waterfront runs passed 4/7 and 3/7. Both missed the
limits at Ribeira das Naus and Cais do Sodré. The second also missed
at Ribeira. No other module or threshold was adjusted.

#### Round 11 integration

Recreate the [eight saved poses](../../../tools/qa/cameras/polish-w345-r11.json)
with `node test/landmarks-sul/w345-r11-cameras.mjs test/landmarks-sul/w345-r11-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r11-input.json --fix --out tools/qa/cameras/polish-w345-r11.json`
using fresh paths. An independent pose-check accepted all eight.
The h field is absolute altitude. Armona and the Culatra houses use
fly views over water. Review daylight and dusk at 50–200 m, including
the transitions, the two halves of the Serpa gates and the market
arcades. No browser, tile rebake or commit.

### Round 12

#### Alvor and Cacela Velha

The two reported Round 10 poses project to the same L0 cells as their
churches, Alvor `0/0/-81/-550` and Cacela Velha `0/0/101/-545`.
Cacela also mounts the fort. Both original working-tree scenes built
successfully from v10 on Node before the mitigation, including High
worker output and the engine's mount and show calls. All 99 pre-existing
mount cells passed. No exception was reproduced. The adapter reports a
model creation failure through `problem` and normally continues to the
next landmark. A disappearing town therefore needs separate evidence
from the live scene.

Restored only these two churches to the single-root builders used in
the architect's successful HEAD captures (c3e7d60). Loaded the HEAD
builders independently for comparison. The High geometry hashes match
for both churches. The two new hash checks replace their Round 10
multi-tier assertions. The approved portals, Querença views, Carmo
and Lagos retain their Round 10 geometry. Keep the two original camera
positions for the architect's repeat captures. This is a conservative
rollback of two models. The cause of the reported missing terrain and
the visible result after rollback remain unconfirmed.

[Tile regression](../../../test/landmarks-sul/w345-tiles.test.js)
enumerates the engine's Sul mount keys and both camera keys. It builds
freshly decoded v10 payloads with Ground, Buildings, Props, Landscape,
Ocean and Heritage, then mounts and shows through createTileAdapter.
The test fails on adapter problems, missing terrain, missing landmark
roots, non-finite vertex data or missing building meshes in the two
towns. It uses CPU test doubles for Three.js and does not exercise GPU
compilation, streaming deadlines or the browser plugin lifecycle.

#### Six dedicated additions

All six primary IDs, names and Wikidata IDs match the local features-v4
OSM extract. Negative IDs denote relations. The plans preserve the
original point order and the Alvito courtyard. Coordinates are local
east and negative north in metres at zero rotation. Surveyed source
geometry © OpenStreetMap contributors, ODbL. Reproduce the plans with
`node test/landmarks-sul/w345-r12-survey.mjs`.

| Site | OSM | Ground MSL (m) | Model top above datum (m) | High triangles near / middle / far | High handoffs (m) |
| --- | ---: | ---: | ---: | --- | --- |
| Palácio de Dom Manuel | 155021356 | 277.28 | 15.2 | 7955 / 4795 / 129 | 125 / 310 |
| Castelo de Alvito | -13360873 | 231.41 | 18 | 13981 / 8184 / 1208 | 150 / 360 |
| Forte de Santo António de Belixe | -6667511 | 42.31 | 17 | 4283 / 2483 / 349 | 175 / 400 |
| Santuário do Senhor Jesus da Piedade | 189308035 | 295.82 | 21 | 4701 / 2773 / 268 | 145 / 340 |
| Teatro das Figuras | 95278991 | 6.28 | 21 | 1932 / 888 / 36 | 165 / 380 |
| Museu da Tapeçaria de Portalegre | 245129756 | 466.36 | 10 | 2159 / 908 / 38 | 110 / 255 |

The ground column is sampled from v10. None of the six OSM primaries
has a measured height tag. Exterior heights are estimates from storeys,
proportions, published descriptions and local relief. Exact roof heights,
opening counts, gate positions and colours require photo review.

- [Évora municipality](https://www.cm-evora.pt/locais/palacio-de-d-manuel/)
  and [the gallery inventory](https://patrimonioislamico.ulusofona.pt/detalhe.php?id=375)
  informed the paired wings, groups of three horseshoe arches, faceted
  stair turret and higher central pavilion.
- [Alvito parish](https://freguesias.pt/portal/patrimonios.php?cod=020301)
  and [castle inventory](https://patrimonioislamico.ulusofona.pt/detalhe.php?id=610)
  informed the open court, arcades, four projecting corner towers and
  square keep. The four corners follow the actual outer ring.
- [Belixe heritage record](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73829)
  informed the entrance, barracks, eastern chapel, small battery
  buildings and northern range. The five subsidiary building IDs are
  466766608, 1239517055, 1239517056, 1239517057 and 1239517061.
  Their individual functions are interpretations. The eastern end
  crosses a steep v10 terrain drop to sea level. The masonry base
  extends down to the sampled cliff toe. Inspect the east elevation
  and approach in the integrated terrain, especially the exposed base.
- [Elvas classification](https://files.dre.pt/gratuitos/2s/2014/07/2S142A0000S00.pdf#page=12)
  records the oblique towers. The model mirrors the canted belfries
  around an oculus, portal and contrasting cornices.
- [Faro auditorium](https://teatrodasfiguras.pt/teatro/espacos/grande-auditorio)
  and [technical rider](https://id.scribd.com/document/634493299/Untitled)
  informed the stage house, rising auditorium and glazed foyer. The
  18 m grid above the stage informs the 21 m exterior estimate.
- [Portalegre heritage walk](https://projetos.dhlab.fcsh.unl.pt/files/original/91884c3d888a4a191e5a57ced7f4e35b25263cc0.pdf#page=42)
  informed the armorial entrance and framed upper windows. The tiled
  roof follows the bend along Rua da Figueira.

#### Checks and integration requests

The package command `node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
with `NODE_OPTIONS=--max-old-space-size=4096` passed 418/418 in 265.176 s.
All 104 L0 mount tiles passed, with 130 Sul entries. A final run of the
Round 1, 10 and 12 files including the independent control check passed
23/23. Tests compare hashes at all four presets and three levels. The
geometry is preset-independent. High checks each triangle's vertices,
centroid and edge samples at most 25 cm apart against the surveyed
polygons and holes. Near and middle raster checks found dark openings
at all eight saved sightlines and at 200 m. These checks cover model
self-occlusion only. The six new audit rows leave the previous 124
scores unchanged. No older batch was added beyond the two priority
areas. No full suite, performance benchmarks, browser, rebake or commit.

The request reused the Round 9 filename and heading. The earlier views
and tests still depend on that file. [Eight new fly poses](../../../tools/qa/cameras/polish-w345-r12.json)
use absolute h and the Round 12 suffix. Generated with
`node test/landmarks-sul/w345-r12-cameras.mjs test/landmarks-sul/w345-r12-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r12-input.json --fix --out tools/qa/cameras/polish-w345-r12.json`
using separate paths. Independent pose-check accepted 8/8.

1. Repeat the two Round 10 captures with the restored churches. If the
   hole persists, inspect the exact camera key, mounted meshes, worker
   failures and renderer diagnostics. The capture readiness condition
   can be met by another visible land tile.
2. Merge `await collectW345Controls(featuresDirectory)` from
   [w345-survey.mjs](w345-survey.mjs) into the national survey generator
   and refresh the shared placement fixture. The six independent controls
   use area centroids and offsets to the exterior vertex means. At
   Belixe the offset is (-10.84, +0.92) m. All six residuals are below
   8 cm. In-memory merge with the existing Sul fixture accepted 130/130.
   The shared generator and fixture are outside this worker's ownership.
3. Publish the eleven exact building replacements in v10 L2 cells
   `0/2/-15`, `0/1/-20`, `0/-10/-36`, `0/10/-11`, `0/2/-36` and
   `0/7/-6` in table order. Tests set replacement flags only on fresh
   decoded copies. The existing tiles can draw duplicate generic buildings
   until publication. Review the eight views after publication and measure
   ANGLE High on the quieter integration machine. The +0.2 ms p95 budget
   remains unverified.

### Round 13

#### Inscription and tile follow-up

A search for stroke tables, character indexing, literal dates and text
drawing in Sul found one model inscription, CINE TEATRO PAX JULIA.
All of its letters were present. The space is now explicit, the string
is registered once and the [inscription test](../../../test/landmarks-sul/w345-inscriptions.test.js)
checks every glyph and coordinate pair, draws the actual chains and
compares finite instance matrices and segment counts. The two churches
have no lettering dependency. There was no missing digit to add.

Restored the surveyed Round 10 apertures, pilasters, mouldings, side
door, rose window and distance tiers for Alvor and Cacela Velha.
The original aperture tests again cover all four presets and the two
nearer High levels. High triangles near / middle / far after
restoration are 4859 / 3139 / 1433 at Alvor and 3687 / 2563 / 1261 at
Cacela. The rollback-only hash checks have been retired.

The reported exception did not reproduce on the two original v10 L0
cells, Alvor `0/0/-81/-550` and Cacela `0/0/101/-545`. The test builds
the worker payload, mounts and shows it, fails on adapter problems and
checks the terrain, neighbouring buildings and initial LOD visibility.
It also covers the new view cells, including `0/0/-80/-550` in Alvor
and `0/0/45/-359` in Beja. This is a CPU replay. The reported capture
problem remains open pending an integrated visual check. If it recurs,
the useful evidence is the precise visible key, worker error, renderer
diagnostics and whether the church root reached the scene.

#### Regional survey

[Ranked audit and method](../../../briefs/missing-sul-2.md) and
[scanner](../../../test/landmarks-sul/w345-gaps.mjs). Of 7,799 named
buildings, 685 passed all filters including a same-ID positive-height
v10 building with an empty landmark key. The highest six of the twelve
ranked sites were modelled. They have exact signed IDs, OSM names and
Wikidata QIDs checked against features-v4. The registry now contains
136 Sul entries. Only the six new entries were added to the audit
baseline. No further batch of older buildings was undertaken.

| Site | OSM | Top (m) | High triangles near / middle / far | Handoffs (m) | v10 L2 cell |
| --- | ---: | ---: | --- | --- | --- |
| Farol do Cabo de Sines | -10647908 | 28 | 3454 / 2302 / 388 | 145 / 365 | 0/-9/-24 |
| Matriz de Reguengos | 162540178 | 34 | 5328 / 3456 / 248 | 165 / 385 | 0/6/-17 |
| Sé Catedral de Beja | 61885157 | 20 | 5372 / 2887 / 54 | 135 / 315 | 0/2/-23 |
| Estação de Évora | 162512503 | 10.8 | 4929 / 2663 / 74 | 120 / 290 | 0/2/-16 |
| Torre do Esporão | 955658613 | 15 | 4068 / 1661 / 492 | 120 / 295 | 0/6/-18 |
| Convento das Bernardas | -7393048 | 11 | 6083 / 3137 / 80 | 165 / 390 | 0/5/-35 |

Heights are relative to the local v10 ground datum. Sines and Esporão
have published heights. The other four tops are estimates from the
available descriptions, storeys and footprint dimensions. Bay counts,
tower positions, roof profiles and colour choices are interpretations.

- [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldeSines.aspx)
  documents the 1995 increase to 28 m. The [building description](https://www.municipiosefreguesias.pt/ponto-de-interesse/20332/farol-do-cabo-de-sines)
  informed the cylindrical white shaft and six east bays. The lantern
  sits over the west range near the geodetic mark. The gallery clears
  both the inner courtyard and outer wall.
- [Reguengos municipality](https://www.cm-reguengos-monsaraz.pt/locais/igreja-matriz-de-santo-antonio/)
  and [heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=20893713)
  informed the central belfry, pointed openings and projecting transept.
- [Beja heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=327210)
  informed the three-part nave, square tower, raised centre and distinct
  portal surrounds facing the square.
- [Infraestruturas de Portugal](https://ippatrimonio.pt/pt-pt/estacoes/estacao-de-evora)
  documents the limewashed station and blue tile panels. The model
  separates the raised centre from the lower wings. Existing platform
  roofs have separate OSM IDs and remain outside the claim.
- [Esporão architectural study](https://projetos.dhlab.fcsh.unl.pt/files/original/a10ab3d5b9f039271cd6fd8ca43a6784045629c5.pdf#page=69)
  and [municipal inventory](https://www.cm-reguengos-monsaraz.pt/locais/torre-do-esporao-museu-arqueologico-do-complexo-dos-perdigoes/)
  informed the 15 m height, three floors, deep lower slits and centred
  upper windows.
- [Tavira heritage record](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Fichas_do_Patrimonio_Arqueologico.pdf#page=64)
  and [historic route](https://cm-tavira.pt/site/wp-content/uploads/2022/05/roteiro-historico-en.pdf#page=17)
  informed the long tiled ranges and north portal. The four hips preserve
  the full OSM inner ring.

#### Integration and validation

The requested Round 9 filename and heading were already occupied by
reviewed work. [Eight new cameras](../../../tools/qa/cameras/polish-w345-r13.json)
and this section use Round 13. Reproduce with
`node test/landmarks-sul/w345-r13-cameras.mjs test/landmarks-sul/w345-r13-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r13-input.json --fix --out tools/qa/cameras/polish-w345-r13.json`
using separate fresh paths. All eight use absolute altitude. Independent
pose-check passed 8/8. The six additions passed self-occlusion checks
at the saved poses and at 200 m. The shared dedicated-model tests check
determinism at all presets, heights, triangle counts, vertices, centroids
and edge samples every 25 cm or less against the surveyed rings.

Publish the six exact claims in the L2 cells listed above to remove
generic duplicates. The test only applies flags to freshly decoded
in-memory buildings. The existing `collectW345Controls(featuresDirectory)`
now supplies both Round 12 and 13 from independent OSM data. Merge its
controls once in the national generator and refresh the shared survey
fixture. The in-memory Sul merge accepted 136/136. The vertex-mean
offsets from area centroids matter especially at Reguengos and Tavira.
No national files, baked tiles or other regions were changed.

The serial package command
`node --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
with a 4096 MiB old-space limit passed 330 tests before completion
with two file failures in 348.115 s. V8 reported fatal allocation
failures in w345-tiles and wave8. The isolated retry
`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 test/landmarks-sul/w345-tiles.test.js test/landmarks-sul/wave8.test.js`
passed 116/116 in 26.443 s, including all 111 L0 keys. Eight of these
had passed before the interruption. All 438 distinct module tests
therefore passed across the two runs. These process failures do not
establish the cause of the earlier browser captures.

No browser, rebake, commit, full suite, waterfront or dense benchmark.
The architect owns the integrated scene review and the +0.2 ms p95
ANGLE High measurement.

### Round 14

Completed ranks 7–12 in [the regional survey](../../../briefs/missing-sul-2.md).
The six new builders use ten building IDs. Source geometry, names and
Wikidata IDs come from features-v4. Base altitudes use v10 terrain.
The heights below are silhouette estimates above each anchor, not
surveyed dimensions. The sources informed the volumes and facade
rhythms. Details such as window counts and ruin profiles are interpretive.

| Site and reference | OSM claims | L2 publication cell | Height m | High transitions m | Triangles near / middle / far |
| --- | --- | --- | ---: | --- | --- |
| [Convento do Espinheiro](https://www.conventodoespinheiro.com/cdn/files/brochura-reunioes_PT.pdf#page=3) | -19580427 | 0/2/-15 | 16 | 180 / 410 | 6813 / 3475 / 202 |
| [Santa Maria da Devesa](https://pontosdevistas.net/pv/index.php?showimage=1517) | 378350956, 1144539338, 1144539339 | 0/7/-4 | 23 | 160 / 365 | 5985 / 3409 / 122 |
| [Forte de Santo António da Pedra da Galé](https://www.e-cultura.pt/patrimonio_item/6020) | -6667686, 141000608, 449381543 | 0/-3/-35 | 8.4 | 140 / 315 | 2304 / 1258 / 110 |
| [Casino de Monte Gordo](https://bajattacp.pt/documentos/doc330.pdf#page=18) | 225677954 | 0/7/-34 | 10.5 | 140 / 320 | 2737 / 965 / 96 |
| [Teatro Bernardim Ribeiro](https://www.e-cultura.pt/patrimonio_item/13909) | 191946696 | 0/5/-12 | 14 | 120 / 275 | 3878 / 1723 / 70 |
| [Forte de Almádena](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72858) | 61918049 | 0/-8/-36 | 4.5 | 115 / 270 | 832 / 388 / 142 |

- The convent retains the [open cloister](https://run.unl.pt/server/api/core/bitstreams/6ba5b6ce-d2b3-4c82-85d7-81734205b11e/content#page=115)
  between the tiled ranges. Devesa uses the two separate tower polygons
  on either side of the gabled front facing the square.
- The [seafront fort](https://www.jf-armacaodepera.pt/freguesia/caracterizacao)
  has a sloping curtain and open court. Its chapel and range occupy
  the two matching interior rings. Almádena retains the broken plan,
  lower returns and raised masonry on either side of the gate.
- The casino uses a glazed base and stepped upper volumes. The sign
  shares the Pax Julia stroke renderer and adds S, M, G and D to its
  tested alphabet. The theatre has a tall arched central light,
  stepped parapet and raised stage house.

#### Integration and QA

Publish all ten claims together in the six cells above to suppress
the corresponding generic buildings. Only in-memory decoded copies
were marked during testing. The architect should merge the 18 controls
from `collectW345Controls(featuresDirectory)` for rounds 12–14 once in
the national survey generator and refresh the shared fixture.
The in-memory merge of 124 existing rows and 18 controls covered
142/142 Sul registrations. No shared fixture was edited.

The reviewed Round 9 paths were occupied. This section and the
[six absolute-altitude cameras](../../../tools/qa/cameras/polish-w345-r14.json)
use the Round 14 suffix. Reproduce with fresh input and output paths
using `node test/landmarks-sul/w345-r14-cameras.mjs test/landmarks-sul/w345-r14-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r14-input.json --fix --out tools/qa/cameras/polish-w345-r14.json`.
Both passes succeeded for all six poses. The Galé approach is offshore.
The dedicated tests verify all presets, repeatable geometry, height,
decreasing LOD costs and containment of High triangles at vertices,
centroids and edge samples at most 25 cm apart. All six models retained
visible dark openings at the saved views and at 200 m. Only the six new
audit rows were added.

Before modelling, five focused Alvor and Cacela Velha checks passed,
including the original camera tiles and adjacent tile 0/0/-80/-550.
Neither church uses lettering. No throw was reproduced. The earlier
capture anomaly remains unexplained. Keep both camera sites in
integrated review. No browser, tile rebake, commit, full suite or
performance benchmarks. The architect owns ANGLE High p95 verification
against the +0.2 ms budget.

The serial module run
`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 457/457 in 176.107 s with no skips, including all 117 L0
builds and both inscription stroke tests. This round covers the
six priority additions only. No older batch was reworked.

### Round 15

The [third gap pass](../../../briefs/missing-sul-3.md) ranks twelve
sites after excluding the current registries, including all 142 earlier
Sul models. The pre-build scan found 664 eligible buildings. This round
covers ranks 1–6. Names and Wikidata IDs were checked against features-v4
and each signed building ID against the empty landmark key in v10 L0.
The model datum is the surveyed vertex mean on v10 terrain. The two
documented tower heights are used as model heights relative to that
datum. Other heights and subdivision of the main volumes are estimates.

| Site | OSM building | L2 cell | Height m | High LOD m | Near triangles |
| --- | ---: | --- | ---: | --- | ---: |
| Matriz de Olhão | 100988877 | 0/3/-36 | 25 | 155 / 360 | 5034 |
| Igreja Matriz de Albufeira | 1357090690 | 0/-2/-35 | 28 | 160 / 370 | 4994 |
| Estação Ferroviária de Faro | 178471103 | 0/2/-36 | 10.8 | 130 / 300 | 5981 |
| Praça de Touros de Beja | -4229083 | 0/2/-23 | 10 | 165 / 380 | 6870 |
| Torre das Águias | 543902560 | 0/0/-11 | 22 | 155 / 370 | 4969 |
| Cine-teatro Curvo Semedo | 554262224 | 0/-1/-14 | 15.5 | 145 / 340 | 3019 |

#### References and interpretation

- [Olhão heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=156513)
  and [architectural description](https://www.infopedia.pt/artigos/%24igreja-matriz-de-olhao)
  informed the scroll profile, stone corners and little lantern.
  Bell tower node 8316625214 locates the tower on the short projection.
- [Albufeira municipality](https://www.cm-albufeira.pt/monumentos/torre-sineira)
  gives the 28 m height. The neoclassical front faces the eastern approach
  by Rua da Igreja Nova, with the tall belfry towards Rua dos Sinos.
  The ground falls over 7 m across this plan. The lower masonry extends
  below the lowest sampled vertex.
- [IP Património](https://www.ippatrimonio.pt/pt-pt/estacoes/estacao-de-faro)
  documents the two-storey centre, lower wings and tiled station name.
  FARO uses the shared stroke renderer with a new tested F glyph.
  The separate platform canopy remains outside the replacement.
- [Beja photographic record](https://matrizpci.patrimoniocultural.gov.pt/InventarioNacional/DetalheFicha/766?dirPesq=0).
  The 28-sided exterior and 19-sided inner edge come directly from the
  relation. The stands rise outwards in 11, 6 or 2 steps. The number of
  bays, gate positions and ochre accents are interpretive.
- [Heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70383)
  and [architectural study](https://projetos.dhlab.fcsh.unl.pt/files/original/a10ab3d5b9f039271cd6fd8ca43a6784045629c5.pdf#page=65)
  informed the 22 m tower, four conical caps, merlons and ten chimneys.
  The silhouette represents the historic roofline. It does not attempt
  to reproduce individual losses in the surviving masonry.
- [Montemor municipal programme](https://www.cm-montemornovo.pt/wp-content/uploads/2024/10/agenda_jan_abr_24_web.pdf#page=42)
  shows the three arches, upper window groups, triangular pediment and
  white and ochre treatment. The stage house uses the rear projection.

#### Integration requests

Publish the six signed IDs in the L2 cells above to remove their
generic counterparts. The headless tests apply flags only to fresh
in-memory copies. Merge the 24 controls from rounds 12–15 returned by
`collectW345Controls(featuresDirectory)` once in the national generator
and refresh the shared survey fixture. Merging them with the existing
124 controls in memory covered all 148 Sul entries. Only the six new
audit rows were added. No national fixture or baked tiles were edited.

The reviewed Round 9 paths remain intact. This section and the
[six absolute-altitude cameras](../../../tools/qa/cameras/polish-w345-r15.json)
use the current round number. Reproduce with separate fresh paths via
`node test/landmarks-sul/w345-r15-cameras.mjs test/landmarks-sul/w345-r15-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r15-input.json --fix --out tools/qa/cameras/polish-w345-r15.json`.
All six passed with zero adjustment and passed a second independent check.

Before the audit, five focused tests covering Alvor, Cacela Velha and the
adjacent camera tile passed in 4.323 s. No exception was reproduced.
Keep both sites in integrated review. Headless checks cannot establish
the cause of the earlier missing terrain in the captures.

The serial module command
`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 331 tests including all 121 L0 builds in 168.819 s. Another
19 files failed to load while the national registry imported the
then-missing Norte module `w343-r21.js`. Once available, the same
command restricted to those files passed 143/143 in 121.811 s.
All 474 module tests passed across both runs. The dedicated tests
cover repeatability across presets, height, decreasing LOD counts,
High triangle vertices, centroids and edge samples at intervals up to
25 cm against the surveyed rings, plus opening visibility at the saved
poses and 200 m. All three inscription tests passed.

No separate older batch, browser run, rebake, commit, full suite or
benchmark. The architect owns capture review and ANGLE High p95
verification against the +0.2 ms budget.

### Round 16

Completed ranks 7–12 in [the third regional audit](../../../briefs/missing-sul-3.md).
The six new builders claim eight OSM buildings. All eight IDs had
empty v10 L0 landmark keys. The generator verifies each main name and
Wikidata ID against features-v4 and samples terrain at the anchor and
ring vertices. No OSM height tag was present for the six main buildings.
Heights are estimates above the anchor ground, including the tower or
roof. The casino retains the rounded v10 height. No new lettering,
brand graphics or trademarks were used.

| Site | OSM claims | L2 cell | Height m | High transitions m | Triangles near / middle / far |
| --- | --- | --- | ---: | --- | --- |
| São Sebastião, Lagos | 92690498, 1564511524, 1564511525 | 0/-6/-35 | 22.5 | 145 / 355 | 4319 / 2225 / 346 |
| Casino de Tróia | 290687144 | 0/-9/-16 | 12 | 190 / 430 | 4530 / 2400 / 52 |
| Câmara Municipal de Évora | 162379811 | 0/2/-15 | 15.2 | 135 / 310 | 2848 / 1702 / 42 |
| Câmara Municipal de Silves | 222787786 | 0/-4/-34 | 12.7 | 130 / 300 | 5903 / 2811 / 26 |
| Palácio Fialho | 100130541 | 0/2/-36 | 17.4 | 155 / 360 | 8401 / 4189 / 112 |
| Matriz de Santa Bárbara de Nexe | 1378407244 | 0/1/-35 | 23 | 145 / 345 | 3650 / 2304 / 468 |

#### Architectural references

- [Lagos heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69861)
  informed the portal, upper gable and Baroque bell tower. The tower
  and adjoining Capela dos Ossos occupy separate surveyed footprints.
  Two unnamed buildings north of the nave remain unclaimed. The plinth
  follows the full west trace. Above it a chord just under 5 mm inside
  the intermediate vertex keeps the portal on one continuous wall.
- [Architects' project](https://www.laguardalow.com/troia-hotel-and-casino/)
  and [Visit Portugal](https://www.visitportugal.com/pt-pt/content/casino-de-troia)
  informed the contemporary marina frontage. The screens, glazing and
  stepped upper blocks are an interpretation. The adjoining hotel
  145038757 remains separate. No animated lighting or sign.
- [Évora municipal archive](https://arqm.cm-evora.pt/index.php/fachada?listLimit=10&places=16471&sort=alphabetic&sortDir=asc)
  documents the balcony on Praça do Sertório. The rail, slab and
  columns sit in a recessed bay to stay within the surveyed frontage.
- [Silves municipal archive](https://www.terraruiva.pt/wp-content/uploads/2019/09/Expo_DM_Agosto_2019.pdf#page=9)
  informed the arched entrance bays, upper window caps and cornice.
  The base follows the change of grade between the square and rear.
- [Palácio Fialho inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=335697)
  describes the four levels including basement and mansard. Three
  pitched volumes leave the U-shaped rear recess clear.
- [Nexe heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=335962)
  and [architectural description](https://www.municipiosefreguesias.pt/ponto-de-interesse/5591/igreja-paroquial-de-santa-barbara-de-nexe)
  informed the paired pediments, curved gable, four clock faces,
  arched belfry and domed cap with pinnacles.

#### Integration requests and checks

Publish all eight claims in the six L2 cells above to avoid generic
duplicates. The tile tests mark freshly decoded copies in memory only.
The shared national generator should merge the 30 controls from
`collectW345Controls(featuresDirectory)` for rounds 12–16 once and
refresh the shared fixture. The in-memory merge of 124 existing rows
and 30 controls covered 154/154 Sul entries. Only the six new audit
rows were added. No national fixture or baked tiles were edited.

The reviewed Round 9 paths remain intact. This section and the
[six absolute-altitude cameras](../../../tools/qa/cameras/polish-w345-r16.json)
use the Round 16 suffix. Generate with separate fresh paths via
`node test/landmarks-sul/w345-r16-cameras.mjs test/landmarks-sul/w345-r16-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r16-input.json --fix --out tools/qa/cameras/polish-w345-r16.json`.
Both the initial check and the independent second pass succeeded
for all six poses with no adjustments.

The focused Alvor and Cacela Velha run passed 5/5 before modelling,
including the original L0 camera cells and adjacent 0/0/-80/-550.
No throw was reproduced. Integrated captures remain necessary to
investigate the earlier terrain anomaly. The dedicated tests check
repeatability at every preset, height, LOD costs and visibility
at the saved views and 200 m. High triangles are sampled at vertices,
centroids and at most 25 cm apart along edges. In Lagos each triangle
must fit one building independently, even at shared boundaries.

The serial module command
`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 490/490 with no skips in 352.465 s, including 125 L0 builds.
No separate older batch, browser run, rebake, commit, full suite or
benchmark. Integrated review and the +0.2 ms ANGLE High p95 check
remain with the architect.

### Round 17

[Quality review](../../../briefs/quality-sul.md) ranks the full original
124-site inventory before this rebuild. It uses live High geometry rather
than the historic near counts in the first audit. The 30 new sites
from rounds 12–16 are outside the older cohort. Selection also accounts
for public visibility and geometric defects that counts miss, especially
roof spans across courtyards. The eight rebuilt sites had no prior W345
pass. No lettering, trademarks or logos were added.

| Site and reference | Old High near | New High near / middle / far | Crown above anchor m |
| --- | ---: | --- | ---: |
| [Paço Ducal](https://www.cm-vilavicosa.pt/locais/palacio/) | 4028 | 10484 / 6914 / 528 | 22 |
| [Guadalupe](https://www.e-cultura.pt/patrimonio_item/5896) | 473 | 1728 / 1078 / 118 | 8.48 |
| [São Brás](https://islamicart.museumwnf.org/database_item.php?id=monuments%3BISL%3Bpt%3BMon01%3B20%3Bpt) | 1972 | 3690 / 2254 / 1344 | 11.85 |
| [Estoi](https://fical.org/wp-content/uploads/2020/04/VI-JORNADAS-FICAL.pdf#page=166) | 3814 | 5903 / 1635 / 130 | 13.85 |
| [Santa Catarina](https://www.jf-portimao.pt/fortaleza-de-santa-catarina/) | 1102 | 3088 / 1950 / 310 | 4.78 |
| [Sé de Elvas](https://cm-elvas.pt/descobrir/patrimonio/religioso/igreja-de-nossa-senhora-da-assuncao-se-catedral/) | 1546 | 4776 / 2471 / 404 | 20.6916 |
| [Misericórdia de Beja](https://digigov.cepese.pt/portal/pt/publicacoes/obras/a-misericordia-de-vila-real-e-as-misericordias-no-mundo-de-expressao-portuguesa/a-igreja-da-misericordia-de-beja-uma-hallenkirche-a-moda-espanhola-importada-de-italia-em-meados-de-quinhentos/a-igreja-da-misericordia-de-beja-uma-hallenkirche-a-moda-espanhola-importada-de-italia-em-meados-de-quinhentos/%40%40download/file/A%20Igreja%20da%20Miseric%C3%B3rdia%20de%20Beja%20uma%20Hallenkirche%20%C3%A0%20moda%20espanhola%2C%20importada%20de%20It%C3%A1lia%20em%20meados%20de%20Quinhentos.pdf#page=5) | 2340 | 4264 / 1854 / 564 | 10.05 |
| [Arco da Vila](https://www.municipiosefreguesias.pt/ponto-de-interesse/3361/arco-da-vila) | 1708 | 1844 / 1500 / 972 | 16 |

- Vila Viçosa now follows the long forecourt edge with three bands of
  openings, marble pilasters, two portals and a hipped upper range.
  The relation has eight inner rings and seven more outer polygons.
  They are handled separately. The principal decorated span follows
  the uninterrupted 99 m survey edge within the longer palace front.
  The footing reaches the low end of the range. The general height test
  uses the ground datum here because the foundation extends down 6.02 m.
  The dedicated test checks the unchanged 22 m crown directly.
- Guadalupe has a pointed portal, radial rose, stepped buttress recesses
  and separate nave, chancel and side roofs. São Brás retains an open
  three-bay porch with side arches, conical turrets, merlons and a
  recessed inner portal.
- Estoi follows the stepped garden elevation with contrasting frames,
  a raised central roof and separate side roofs around the light well.
  Low and Medium use simpler glazing. High and Ultra retain the arched
  reveals. All three distance levels together cost 3859 / 3859 / 7668 /
  7668 triangles across the four presets.
- At Santa Catarina only the chapel and east range were rebuilt. Each
  has recessed openings and roof sections aligned to its own polygon.
  The existing cliff footing, parade terrace, entry and curtain remain
  separate features with their original line and area surveys.
- Elvas retains both open bell bays, suspended bells and the triangular
  crown. The rebuilt nave has an articulated side elevation and a
  separate roof over the return. Beja keeps the three deep open arches,
  side returns and inner arcade. The rear wall has recessed openings and
  the entablature now supports the roof.
- Faro keeps its through passage, figure niche, clock, bell opening
  and urns. The side walls turn with the skewed surveyed edges. The
  figure uses simplified stone volumes at the two nearer levels.

#### Integration and verification

No registry, anchor, claim, rotation or tile changes. No rebake or
survey merge is needed for this round. The existing Round 9 paths
are reviewed work. The [eight new cameras](../../../tools/qa/cameras/polish-w345-r17.json)
and this section use the Round 17 suffix. Generate with separate paths
using `node test/landmarks-sul/w345-r17-cameras.mjs test/landmarks-sul/w345-r17-input.json`
then `node tools/qa/pose-check.mjs test/landmarks-sul/w345-r17-input.json --fix --out tools/qa/cameras/polish-w345-r17.json`.
All eight use absolute altitude and passed the independent second
check. The Beja camera looks down the arcade rather than across a pier.

Five focused tests passed before modelling, including the two original
Alvor and Cacela Velha L0 keys and adjacent 0/0/-80/-550. No exception
was reproduced. The historical capture issue remains unconfirmed.
New tests compare deterministic geometry and original crown heights
at all four presets and three distance tiers. The High support check
samples vertices, centroids and edges every 25 cm or less, including
the palace voids. The two Santa Catarina buildings are checked separately.
Visibility checks use the saved approaches and 200 m. The historical
baseline is unchanged. No digest fixtures required replacement.

The serial module run
`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 477 tests in 139.688 s including all eight rebuilds and 125
L0 builds. Three test files could not import the national registry
while Norte's w343-r22.js was missing. Once present, the same command
restricted to w345-r8.test.js, w345-r9.test.js and w345.test.js passed
21/21 in 11.544 s. All 498 tests passed across the two runs, no skips.
No browser, rebake, commit, full suite or benchmark. The architect
owns capture review and the +0.2 ms ANGLE High p95 measurement.

### Round 18

The R18 labels in `briefs/quality-sul.md` preserve the original ordering
and scores. The next eight architectural sites had no earlier W345
rebuild. The open ruins and paired springs were included ahead of
sculpture, natural landforms and infrastructure. No logos or lettering.

| Site | Rebuilt work | High triangles near / middle / far |
| --- | --- | --- |
| [Queimada](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=74610) | Court-facing recessed casemates, battery, hipped chapel and supported far bridge rails | 1736 / 990 / 432 |
| [Castelo de Silves](https://www.castelosdeportugal.pt/castelos/Castelos%28pre%29SECXII/silves.html) | Six surveyed red sandstone towers, splayed lights, stepped coping and individually capped merlons | 7422 / 4806 / 1403 |
| [Santo Alberto](https://dspace.uevora.pt/rdpc/bitstream/10174/12330/18/Ficha%20de%20S%C3%ADtio_TESE%20-%2016%20Fortim%20da%20Ilha%20do%20Pessegueiro.pdf) | Broken cells with arched reveals and low adjoining returns, open centre | 1404 / 474 / 342 |
| [Sé de Silves](https://www.infopedia.pt/artigos/%24antiga-se-de-silves) | Clerestory, lateral openings, transept and stepped tiled aisles around retained west front and bell tower | 2884 / 2672 / 1570 |
| [Flor da Rosa](https://www.infopedia.pt/artigos/%24mosteiro-da-flor-da-rosa) | Recessed pointed entrance, fortified upper church, roof behind crenels, cloister and tower lights | 7202 / 3418 / 939 |
| [Lóios and Cadaval](https://www.cm-evora.pt/locais/igreja-e-convento-dos-loios/) | Hipped ranges around two courts, palace gate, framed windows and two distinct tower plans | 7547 / 4727 / 1317 |
| [Tróia](https://redepatrimoniofids.amrs.pt/ruinas-romanas-de-troia/) | Broken perimeter with a graded base, open salting tanks, exposed columbarium niches | 1948 / 1348 / 630 |
| [Alte](https://pt.wearealgarve.com/alte/) | Recessed spring niches, seated spouts, basin returns and stepped coping at both controls | 772 / 444 / 312 |

The references informed architectural character. Aperture counts,
broken wall profiles, internal partitions and ridge heights are visual
estimates. The spring controls are points, so the two existing local
wall and basin envelopes define their support. The castle curtains,
cliff, ditch, cathedral west front, apse, bell tower and Lóios church
retain their earlier independent geometry. The new tests isolate the
rebuilt ranges in shared batches. They do not certify every existing
ornament outside these ranges.

Integration needs no new keys, registry changes, survey updates or tile
bake. Keep `w345-r18.js` with its callers. Tróia and Alte now have
three tiers at High thresholds 130/330 and 110/285 m respectively.
Original near crowns and registered heights are unchanged. The castle
now keeps the near merlon height in the far silhouette. All openings
use existing regional materials. No digest fixtures changed.

The Round 9 file and heading were already occupied. This pass uses
`test/landmarks-sul/w345-r18-cameras.mjs` and
`tools/qa/cameras/polish-w345-r18.json`. All eight absolute-altitude
views passed `tools/qa/pose-check.mjs` with a separate output path and
an independent recheck. The Alte view faces the large spring.
Five focused checks including both original Alvor and Cacela Velha L0
keys and the adjacent Cacela tile passed before modelling. The earlier
failure did not recur and the historical cause remains unconfirmed.

`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 506/506 in 168.932 s with no skips. A final focused W287 and
round 18 rerun passed 18/18. Tests compare deterministic meshes and
crowns at four presets and three tiers, sample High triangle vertices,
centroids and edges every 25 cm or less against local supports and
court voids, and check self-visibility at the saved views and 200 m.
No browser, rebake, commit, full suite or benchmark. Capture review
and the +0.2 ms ANGLE High p95 check remain with the architect.

### Round 19

Eight R19 labels in `briefs/quality-sul.md` preserve the pre-rebuild
measurements. This pass takes the next untreated public structures
and monuments. It skips natural formations, repetitive fields of
objects and the already complex cathedral and aqueducts ahead of the
single-tier Giraldo fountain. No signs, brands or new lettering.

| Model and design reference | Rebuilt work | High near / middle / far triangles |
| --- | --- | --- |
| [Anta Grande do Zambujeiro](https://www.cm-evora.pt/locais/anta-grande-do-zambujeiro/?mp=2260) | Seven irregular tapering orthostats, lintelled passage on the long side of the surveyed shelter and braced eaves | 660 / 564 / 436 |
| [Portimão](https://www.jf-portimao.pt/jardim-bivar/) | Bivar memorial plinth, inset quay rails and mooring fittings, outlined reflecting pool and jets | 3282 / 1954 / 1054 |
| [Guadiana](https://www.infraestruturasdeportugal.pt/pt-pt/restabelecimento-da-circulacao-na-ponte-internacional-do-guadiana) | Inverted Y towers, anchorage panels, fan stays, transverse supports and stepped soffit | 5112 / 1440 / 1008 |
| [Vila Formosa](https://www.municipiosefreguesias.pt/ponto-de-interesse/6194/ponte-de-vila-formosa) | Contrasting voussoirs and recessed vault edges at all six arches and five flood openings | 2586 / 1634 / 1158 |
| [Fóia](https://danasvistas.com/pt/atracao/marco-geodesico-49c-foia) | Stepped summit marker, five tapered lattice towers, horizontal stages and antenna panels | 3232 / 2032 / 1156 |
| [Gil Eanes](https://fototeca.cm-lagos.pt/monumentos-e-patrimonio/estatua-gil-eanes) | Bronze figure with hat, bent arms, fitted tunic, hooped barrel and plant on a stepped plinth | 1152 / 850 / 400 |
| [Praça da República, Elvas](https://sumfinity.com/pt-pt/fotos/portugal-pt/elvas-pt-pt/catedral-e-centro-da-cidade-de-elvas/) | Two stair approaches with solid treads and sloping handrails, inset bollards and grounded central artwork | 2292 / 864 / 552 |
| [Fonte do Giraldo](https://www.visitportugal.com/pt-pt/NR/exeres/7418146A-A56D-466D-9113-D7064232BF7C) | Surveyed perimeter, stepped marble basin, eight bronze masks, falling water and open bronze crown | 4542 / 2982 / 2150 |

Integration needs the new `w345-r19.js` and the existing module
re-exports, the Vila Formosa arch changes and five new distance pairs
in `index.js`. No new registration, controls, tile publication or digest
updates. Vila Formosa's fixed deck, cutwaters and road mask are unchanged
and excluded from its arch counts. The Guadiana keeps the 666 m span
and road datum. The outer deck details and pylon feet now fit inside
the OSM deck trace. No survey, anchor or registered height changed.

The former anta passage ran out of the west end of the shelter.
Its orientation is inferred from the chamber point and the available
length to the east. The stair widths and west stair setback follow the
irregular square edge. Small fittings, sculpture, mast bracing and
counts of secondary details are visual estimates. The saved views and
200 m checks measure unobstructed pixels within the models themselves.
The statue and stair details are mainly legible at street distance.

Round 9 already exists. The new views use
`test/landmarks-sul/w345-r19-cameras.mjs` and
`tools/qa/cameras/polish-w345-r19.json`. Both bridge heights use sea
level. All eight absolute-altitude cameras passed `pose-check.mjs`
with a separate output path and a second independent check. Portimão
and the Guadiana look in from over water.

Five initial checks passed, including the two original Alvor and
Cacela Velha L0 tiles and adjacent 0/0/-80/-550. The historical failure
did not recur. The new tests compare crowns, registration, deterministic
geometry and triangle supports across all presets and tiers. On High
they also sample centroids and edges every 25 cm or less. Point controls
use local bases and the Roman bridge uses its existing axis and deck
dimensions. The Elvas paving and Vila Formosa permanent components
retain their dedicated tests.

`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 517/517 in 165.723 s, including 128 L0 builds, without skips.
The strengthened round 19 support and visibility tests passed 8/8
in isolation. No browser, rebake, commit, full suite or benchmark.
The architect retains capture review and the +0.2 ms High ANGLE p95 check.

### Round 20

R20 flags eight further structures or identifiable parts of complexes
in `briefs/quality-sul.md`. The ranking retains its original measurements.
I skipped rock and cliff sites where a small palette alone did not
indicate a weak silhouette, and already detailed work such as Beja's
pillory and the gates and layered earthworks of Elvas. The selected
single-tier sites had specific modelling gaps as well as missing LODs.

| Site and reference | Rebuilt work | High near / middle / far triangles |
| --- | --- | --- |
| [Algar Seco](https://algarve.org/listing/algar-seco/) | Two through-openings in one continuous rock face, irregular returns, flanking rock and a separate surveyed lookout | 664 / 435 / 310 |
| [Barril](https://cm-tavira.pt/site/descobrir/praias/praia-do-barril-praia-acessivel/) | Rusted anchors with shaped flukes, varied orientation and simplified profiles across the existing eastern display field | 3312 / 1656 / 1104 |
| [Água da Prata](https://www.cm-evora.pt/locais/aqueduto-da-agua-da-prata/) | Jointed dressed arches, springing courses and open channel on the approach to Évora | 18742 / 10282 / 5770 |
| [Sé de Évora](https://www.municipiosefreguesias.pt/ponto-de-interesse/3239/se-de-Evora) | Ten recessed clerestory lights, stone mullions and returns on the long blank nave walls | 10128 / 6540 / 2124 |
| [Amoreira](https://www.allaboutportugal.pt/pt/elvas/monumentos/aqueduto-da-amoreira) | Stepped piers, horizontal courses separating stacked arches and a legible channel silhouette | 29934 / 16014 / 7440 |
| [Almendres](https://www.cm-evora.pt/locais/cromeleque-dos-almendres/) | 95 individual asymmetrical granite profiles replacing ball-and-cylinder pairs, with tapered shoulders and inclined crowns | 5985 / 3325 / 1425 |
| [Carrasqueira](https://cm-alcacerdosal.pt/locais/cais-palafitico-da-carrasqueira-2/) | Piled walkways with bracing and contrasting boards, four mapped huts with recessed doors and tiled hips | 5634 / 1710 / 1142 |
| [Alqueva](https://edp.com/sites/default/files/document/2025-07/EDP_Decl-Amb-2024_DTM_vF_2731255.pdf#page=22) | Recessed industrial bays, large access door and roof upstand on the actual powerhouse polygon | 5220 / 1964 / 607 |

The site references guide the overall forms. The number and spacing of
bays, anchor rows, deck bracing and small profiles are interpretations.
The Boneca control is a point, so its two windows use the old local rock
envelope. The lookout has its own area. Linear features use measured
segments and the original deck or coping widths. Almendres retains
the enclosure and seeded groups, with edge stones inset to fit. Individual
stones and anchors are not individually surveyed. No signs or logos.

Integration needs `w345-r20.js` with its callers and new tier pairs for
the six former single-tier models. No registry, tile, road, water-mask,
survey or digest update. Both aqueducts use two material draws per
level. The cathedral reuses the nave wall batch for the existing lower
and sanctuary outlines, retaining the cloister void, towers and roses.
The dam crest and spillways are unchanged. The support tests isolate
the new nave and powerhouse within those two larger complexes.

Round 9 was already occupied. The eight Round 20 views are generated by
`test/landmarks-sul/w345-r20-cameras.mjs` with absolute altitudes,
including sea-level coordinates at the pier and dam. All eight passed
`tools/qa/pose-check.mjs` with a separate output file
`tools/qa/cameras/polish-w345-r20.json` and an independent recheck.
The Carrasqueira and Alqueva views are intentionally above water.

Five initial tests passed on the two original Alvor and Cacela Velha
L0 keys, the adjacent Cacela tile and both churches. The historical
exception remains unreproduced. R20 checks all four presets and three
tiers for deterministic geometry, original crowns and local support,
including edge samples at most 25 cm apart on High area supports.
It checks visible surfaces and material contrast in the saved views
and at 200 m. Two rays check that the Boneca openings stay clear.
The Almendres test now counts 95 connected volumes in each tier
independently of how they are batched.

`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 527/527 in 205.209 s including 130 L0 builds with no skips.
The final R20-only run with the additional aperture tests passed 8/8.
No browser, rebake, commit, full suite or benchmark. The architect
retains capture review and the +0.2 ms ANGLE High p95 measurement.

### Round 21

Two untreated architectural models in `briefs/quality-sul.md` still had
clear weaknesses in massing or placement. The R21 labels mark them.
The other five sites have +R21 labels for surroundings only. Selection
favoured prominent visitor approaches where a square, terrace or
compass was already inside the landmark. The remaining untreated
caves, rock formations, pillory, walls, crossing and bandstands did
not warrant replacement solely on a density or palette score.

| Site and reference | Changes | High triangles near / middle / far |
| --- | --- | --- |
| [Peneco](https://recil.ulusofona.pt/server/api/core/bitstreams/297c4424-0f73-41c6-8863-fdf9ff56f9c0/content#page=27) | Rebuilt the lift on the surveyed five-vertex trace with deep glazing, landing doors, mullions and a two-course parapet. Rail post spacing now varies with distance. | 2682 / 2002 / 1540 |
| [Carvoeiro](https://portal.oa.pt/media/124556/folheto-turistico-da-regiao-de-lagoa_algarve-i.pdf#page=8) | Replaced the facades of 17 houses with cut openings, inset balconies and arched doors. The tiled pitches split at the ridge and fit stepped edges. Chimneys sit inside the respective house plans. The High near tier uses four draws, down from 22. | 9430 / 6364 / 965 |
| [Fortaleza de Sagres](https://cultalg.gov.pt/downloads/magallanes/10#page=6) | Corrected the wind rose from 32 to 48 radial stone courses on the existing disk, with a central collar. Its geometry is shared in design across distances. | 9544 / 7246 / 4536 |
| [Praça Gil Eanes, Lagos](https://fototeca.cm-lagos.pt/monumentos-e-patrimonio/praca-gil-eanes) | Paired seating and lanterns along the edges, keeping the statue and patterned paving clear. | 4688 / 3720 / 1444 |
| [Praça da República, Elvas](https://sumfinity.com/pt-pt/fotos/portugal-pt/elvas-pt-pt/praca-da-republica-em-elvas/) | Lower perimeter lighting and seats away from the hillside stair approaches and central checkerboard. | 2892 / 1224 / 552 |
| [Praça da República, Tavira](https://visittavira.cm-tavira.pt/app/uploads/2024/06/Vila-a-dentro.pdf#page=2) | Stepped stone seating and perimeter lanterns along the approach to the memorial. | 4686 / 2954 / 1386 |
| [Fortaleza de Santa Catarina](https://vivaportimao.pt/noticias/noticia?idNoticia=2888) | Low seating walls with stone coping on the existing parade terrace, clear of the two rebuilt ranges. | 3328 / 2070 / 310 |

The references informed the character of each site. Individual bays,
seats, lights and tread positions are interpretations, not a furniture
survey. Lanterns use existing material contrast, with no new dynamic
lights. Feet follow interpolated survey or terrace grades. The streamed
ground can differ slightly from this interpolation. The original Peneco
cliff and tunnel are retained. The footprint checks isolate the lift
from these features and the new site batches from inherited structures.
The tests also check each Carvoeiro house before material batching.
No signs or brand imagery.

Integration needs `w345-r21.js`, its callers and the internal
`splitRidge` export from `wave4-geometry.js`. Peneco and Carvoeiro now
have three tiers with High thresholds 150/360 and 165/380 m. No registry,
height, survey, tile publication or digest changes. The original
Round 9 poses and notes were retained. All seven absolute-altitude
views from `test/landmarks-sul/w345-r21-cameras.mjs` passed
`tools/qa/pose-check.mjs` with the distinct output path
`tools/qa/cameras/polish-w345-r21.json` and an independent recheck.
The Carvoeiro approach looks inland from above the water.

The initial five checks passed, including Alvor and Cacela Velha at
the original L0 keys and adjacent 0/0/-80/-550. The earlier capture
failure did not recur. All eight focused tests passed for the seven
sites and individual Carvoeiro supports. They cover deterministic
geometry, crowns, registered heights, tier order, footprint containment
and material visibility at the saved viewpoints and at 200 m.

`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 535/535 in 310.183 s including 130 L0 builds with no skips.
No browser, rebake, commit, full suite or benchmark. The architect
retains capture review and the +0.2 ms ANGLE High p95 measurement.

### Round 22

#### Third gap list and publication

The six requested sites already have dedicated builders in
`w345-r16.js` and registered plans. The [third gap list](../../../briefs/missing-sul-3.md)
now records the build round and client key for each of its twelve rows.
The R16 section above documents the architectural references and height
estimates. No duplicate geometry, new signs, changes to heights, origins,
footprints, digest fixtures or registry entries were needed. The R21
review found no further comparably weak untreated architecture.

All 30 serialized rows from `collectW345Controls('data/features-v4')`
already match the shared survey-centres fixture exactly once, including
origin offsets. The local v10 L0 files still have empty landmark keys for
all 14 buildings in the list. At publication, the architect should check
the following eight assignments for ranks 7–12 against the R16 keys.
The six R15 assignments are also pending in this local snapshot.

| Client key | OSM building IDs | L2 zone/x/y |
| --- | --- | --- |
| sao-sebastiao-de-lagos | 92690498, 1564511524, 1564511525 | 0/-6/-35 |
| casino-de-troia | 290687144 | 0/-9/-16 |
| camara-municipal-de-evora | 162379811 | 0/2/-15 |
| camara-municipal-de-silves | 222787786 | 0/-4/-34 |
| palacio-fialho | 100130541 | 0/2/-36 |
| matriz-de-santa-barbara-de-nexe | 1378407244 | 0/1/-35 |

#### Checks and handoff

The L0 test simulates missing assignments on freshly decoded copies.
It now rejects inconsistent published keys or flags before simulation
and checks initial visibility of all three levels for all survey plans.
Five initial checks passed at Alvor, Cacela Velha and the adjacent tile.
The historic terrain failure did not recur, so its cause remains uncertain.

Round 9 files stay intact. The [six new R22 poses](../../../tools/qa/cameras/polish-w345-r22.json)
use absolute heights and complement the R16 approaches. To regenerate
with fresh paths, run `node test/landmarks-sul/w345-r22-cameras.mjs input.json`
then `node tools/qa/pose-check.mjs input.json --fix --out output.json`.
Both passes reported six clear views with no corrections. All 13 focused
checks passed, covering OSM surveys, repeatable builds, registered heights,
footprint sampling, three decreasing triangle counts, visible openings at
the new viewpoints and 200 m, and six mounted L0 tiles.

`node --max-old-space-size=640 --max-semi-space-size=4 --test --test-concurrency=1 "test/landmarks-sul/*.js" client/landmarks/sul/wave7.test.js`
passed 536/536 in 316.492 s including 131 L0 builds with no skips.
No browser, rebake, commit, full suite or benchmark. Integrated visual
review and the +0.2 ms ANGLE High p95 check remain with the architect.


### Round 23

Audited 61 Sul registry entries, including castles, forts, defensive towers,
walled towns and churches with defensive elements. The 46 revised models
use deterministic regional masonry and taipa textures. Metric wall tangent
and elevation preserve the bed joints across instances and skewed faces.
Original-position gradients drive mip selection. The fifteen retained
models already had suitable metric ashlar, limewash or dressed surrounds.

Silves uses red sandstone, while Aljezur, Alcoutim, Monsaraz, Noudar and
Mértola use schist on the appropriate exposures. Paderne uses rammed-earth
lifts. Marvão, Castelo de Vide, Arraiolos and the Montemor keep use broad
granite courses. Limestone, sandstone and warm rubble distinguish other
exposures. The legacy stepped curtains seat their merlons on the outer
lip, leaving a usable interior wall walk. Bare bastioned ramparts and
ruins retain their existing profiles. See [RESEARCH.md](RESEARCH.md) for
construction references. Stone colours and block dimensions are visual
estimates.

These are the measured High near / middle / far triangle and opaque mesh
submission counts. Values were equal before and after Round 23. The
table records Round 23 independently of the geometry changes in Round 24.

| Landmark | Result | Triangles before and after | Draw calls before and after |
| --- | --- | --- | --- |
| monsaraz | Coursed | 9058 / 5627 / 4028 | 12 / 12 / 10 |
| castelo-de-marvao | Coursed | 11066 / 9511 / 8644 | 7 / 7 / 3 |
| castelo-de-vide | Coursed | 6412 / 4986 / 3508 | 5 / 5 / 3 |
| forte-da-graca | Coursed | 7072 / 3872 / 2364 | 10 / 10 / 8 |
| forte-de-santa-luzia | Coursed | 6758 / 3571 / 2348 | 5 / 5 / 2 |
| torre-de-estremoz | Coursed | 4747 / 2079 / 816 | 6 / 6 / 3 |
| torre-de-beja | Coursed | 7645 / 3118 / 964 | 7 / 7 / 3 |
| castelo-de-mertola | Coursed | 7680 / 3872 / 2832 | 9 / 9 / 6 |
| castelo-de-sines | Coursed | 6773 / 4470 / 2584 | 5 / 5 / 4 |
| castelo-de-silves | Coursed | 7422 / 4806 / 1403 | 4 / 4 / 2 |
| se-de-silves | Coursed | 2884 / 2672 / 1570 | 18 / 18 / 14 |
| forte-da-ponta-da-bandeira | Coursed | 4078 / 2289 / 588 | 9 / 9 / 8 |
| fortaleza-de-sagres | Coursed | 9544 / 7246 / 4536 | 12 / 12 / 11 |
| se-de-faro | Retained | 4063 / 2148 / 1300 | 9 / 9 / 6 |
| castelo-de-castro-marim | Coursed | 7340 / 5480 / 5016 | 8 / 7 / 6 |
| castelo-de-alcoutim | Coursed | 4332 / 2353 / 1552 | 7 / 7 / 4 |
| forte-de-sao-sebastiao | Coursed | 5788 / 4360 / 3508 | 10 / 10 / 8 |
| castelo-de-evoramonte | Coursed | 14631 / 12154 / 11084 | 8 / 8 / 6 |
| castelo-de-arraiolos | Coursed | 7056 / 4981 / 3698 | 8 / 8 / 6 |
| castelo-de-moura | Coursed | 5701 / 4009 / 2024 | 7 / 7 / 6 |
| muralhas-e-aqueduto-de-serpa | Coursed | 6552 / 5928 / 4632 | 13 / 13 / 10 |
| castelo-de-santiago-do-cacem | Coursed | 10720 / 10380 / 9344 | 14 / 14 / 11 |
| castelo-de-alcacer-do-sal | Coursed | 22220 / 7979 / 1511 | 9 / 9 / 7 |
| fortaleza-de-juromenha | Coursed | 4634 / 4060 / 3216 | 7 / 7 / 3 |
| forte-de-sao-clemente | Coursed | 3696 / 2346 / 1090 | 7 / 7 / 5 |
| muralhas-de-lagos | Coursed | 10309 / 8491 / 6600 | 8 / 8 / 6 |
| porta-nova-faro | Coursed | 1643 / 840 / 92 | 3 / 3 / 2 |
| forte-de-cacela-velha | Coursed | 1810 / 1470 / 644 | 8 / 8 / 5 |
| castelo-de-noudar | Coursed | 8053 / 6502 / 5532 | 17 / 17 / 15 |
| castelo-de-viana-do-alentejo | Coursed | 9279 / 5247 / 3119 | 9 / 9 / 9 |
| castelo-de-paderne | Coursed | 7052 / 1646 / 648 | 6 / 5 / 3 |
| castelo-de-loule | Coursed | 6523 / 3843 / 1608 | 5 / 5 / 3 |
| castelo-de-tavira | Coursed | 3892 / 3552 / 2424 | 9 / 9 / 6 |
| castelo-de-montemor-o-novo | Coursed | 1307 / 1087 / 628 | 7 / 7 / 4 |
| castelo-de-sao-joao-do-arade | Coursed | 5698 / 3048 / 2052 | 5 / 5 / 2 |
| castelo-de-aljezur | Coursed | 9648 / 5220 / 1168 | 7 / 7 / 6 |
| muralhas-seiscentistas-de-elvas | Coursed | 8544 / 5276 / 3084 | 11 / 10 / 6 |
| fortaleza-de-santa-catarina | Coursed | 3328 / 2070 / 310 | 20 / 19 / 9 |
| forte-de-santo-alberto-do-pessegueiro | Coursed | 1404 / 474 / 342 | 4 / 4 / 3 |
| forte-de-nossa-senhora-da-queimada | Coursed | 1736 / 990 / 432 | 5 / 5 / 4 |
| capela-de-nossa-senhora-da-rocha | Coursed | 9014 / 5759 / 3340 | 13 / 13 / 12 |
| castelo-de-alvito | Coursed | 13981 / 8184 / 1208 | 4 / 4 / 2 |
| forte-de-santo-antonio-de-belixe | Coursed | 4283 / 2483 / 349 | 10 / 10 / 5 |
| torre-do-esporao | Coursed | 4068 / 1661 / 492 | 4 / 4 / 2 |
| forte-de-santo-antonio-da-pedra-da-gale | Coursed | 2304 / 1258 / 110 | 4 / 4 / 3 |
| forte-de-almadena | Coursed | 832 / 388 / 142 | 2 / 2 / 1 |
| torre-das-aguias | Coursed | 4969 / 3177 / 872 | 7 / 7 / 6 |
| se-de-evora | Retained | 10128 / 6540 / 2124 | 38 / 33 / 16 |
| mesquita-igreja-de-mertola | Retained | 1548 / 1462 / 834 | 10 / 10 / 8 |
| igrejas-do-castelo-de-tavira | Retained | 8812 / 6060 / 2536 | 15 / 15 / 14 |
| arco-da-vila | Retained | 1844 / 1500 / 972 | 13 / 13 / 10 |
| ermida-de-sao-bras-evora | Retained | 3690 / 2254 / 1344 | 12 / 12 / 11 |
| torre-do-relogio-albufeira | Retained | 3499 / 2011 / 1131 | 11 / 11 / 8 |
| loios-e-palacio-cadaval | Retained | 7547 / 4727 / 1317 | 14 / 14 / 11 |
| mosteiro-de-flor-da-rosa | Retained | 7202 / 3418 / 939 | 4 / 4 / 4 |
| igreja-matriz-de-cacela-velha | Retained | 3687 / 2563 / 1261 | 10 / 10 / 8 |
| se-de-elvas | Retained | 4776 / 2471 / 404 | 8 / 8 / 7 |
| se-catedral-de-beja | Retained | 5372 / 2887 / 54 | 4 / 4 / 3 |
| igreja-matriz-de-alvor | Retained | 4859 / 3139 / 1433 | 12 / 12 / 10 |
| igreja-matriz-de-albufeira | Retained | 4994 / 2628 / 74 | 4 / 4 / 3 |
| ermida-de-nossa-senhora-de-guadalupe | Retained | 1728 / 1078 / 118 | 5 / 5 / 3 |

The 46 absolute-altitude cameras passed pose-check. See Round 24 for
two approach revisions following the architect capture review.
The serial Sul suite passed 536/536 and the final targeted pass passed
104/104, including 64 new tests. The figures describe headless mesh
counts. GPU performance and visual review require separate measurement.

### Round 24

#### Round 23 review

Santa Luzia uses straight bed joints and staggered head joints. The
Beja keep uses light grey granite with pale marble dressing. The
Graça and Santa Luzia R23 cameras were moved to 15–30 m from the
rendered footprint. The other R23 views are unchanged.

#### Geometry audit and repairs

The audit builds all 154 registered Sul models at High and inspects
455 levels and permanent components. It applies the client's local
ground or sea datum and yaw, then samples the v10 four-metre terrain
triangle boundaries along annotated footing spans. These span records
cover shared curtains and arch jambs, draped, surveyed, ruined and
court walls, coastal plinths and battered scarps. Raised openings and
parapets supported by model geometry keep that support. All vertices
and triangles, including instances, are checked for heights and slivers.

The raw footing run yielded 4,462 hits across tiers, including 897
unsupported spans over 4 m. The final audit examined 12,270 footing
lines. It found no unsupported spans and retained 1,618 explicitly
bounded cases of intentional burial.

- Elvas has 1,490 buried scarp and counterscarp feet, up to 6.34 m.
- Santa Catarina has 98 buried coastal skirt spans, up to 7.42 m.
- Belixe has 30 cliff-keyed retaining wall and low spur spans, up to
  22.58 m inside the v10 headland.

Alqueva and Vila Formosa have absolute crest and deck envelopes.
The audit compares each model with its respective datum. There were
no above-height outliers. The initial sliver check found 11 at the
Ducal Palace and 10 at Casino de Tróia. Convex diagonal flips and
local subdivision remove the slivers without changing their outlines.
Covered caps were removed between adjoining solids at the palace.
A sliver here is a triangle over 80 m long and below 2 cm in altitude
to its longest edge.

The repaired walls fit the surveyed traces to terrain using static v10
profiles. Wall crowns remain at their prior elevations where they clear
the terrain. The Graça and Mértola gate jambs now reach their own feet.
São Clemente reduces the segments on its small turret caps to maintain
its triangle budget. High geometry fell by 5,460 triangles across
the 455 inspected levels and components. No changed site increased
its triangle count in any level or quality preset. A revised wall may
use one additional batch per affected finish.

#### Changes by landmark

Footing hits count tier occurrences. The largest initial bridge
clearances included Marvão at 19.58 m, São Sebastião at 17.75 m,
Mértola at 12.71 m and São Clemente at 9.03 m.

| Landmark | Finding or review change | Near / middle / far before | Near / middle / far after |
| --- | --- | --- | --- |
| monsaraz | 273 footing hits, 81 spans | 9058 / 5627 / 4028 | 8870 / 5439 / 3840 |
| castelo-de-marvao | 486 footing hits, 183 spans | 11066 / 9511 / 8644 | 10736 / 9181 / 8314 |
| castelo-de-vide | 51 footing hits, 27 spans | 6412 / 4986 / 3508 | 6378 / 4952 / 3474 |
| forte-da-graca | 414 footing hits, 3 spans | 7072 / 3872 / 2364 | 6844 / 3644 / 2136 |
| forte-de-santa-luzia | 252 footing hits, 39 spans | 6758 / 3571 / 2348 | 6586 / 3399 / 2176 |
| castelo-de-mertola | 108 footing hits, 81 spans | 7680 / 3872 / 2832 | 7610 / 3802 / 2762 |
| castelo-de-sines | 150 footing hits, 75 spans | 6773 / 4470 / 2584 | 6663 / 4360 / 2474 |
| fortaleza-de-sagres | 135 footing hits, 27 spans | 9544 / 7246 / 4536 | 9462 / 7164 / 4454 |
| castelo-de-castro-marim | 129 footing hits, 60 spans | 7340 / 5480 / 5016 | 7258 / 5398 / 4934 |
| castelo-de-alcoutim | Marginal footing correction within the 1.94 m fitting margin | 4332 / 2353 / 1552 | 4330 / 2351 / 1550 |
| forte-de-sao-sebastiao | 414 footing hits, 300 spans | 5788 / 4360 / 3508 | 5512 / 4084 / 3232 |
| castelo-de-evoramonte | 51 footing hits | 14631 / 12154 / 11084 | 14589 / 12112 / 11042 |
| castelo-de-moura | 3 footing hits | 5701 / 4009 / 2024 | 5699 / 4007 / 2022 |
| castelo-de-santiago-do-cacem | 36 footing hits | 10720 / 10380 / 9344 | 10694 / 10354 / 9318 |
| castelo-de-alcacer-do-sal | 15 footing hits | 22220 / 7979 / 1511 | 22210 / 7969 / 1501 |
| fortaleza-de-juromenha | 39 footing hits | 4634 / 4060 / 3216 | 4604 / 4030 / 3186 |
| forte-de-sao-clemente | 30 footing hits, 9 spans | 3696 / 2346 / 1090 | 3694 / 2344 / 1088 |
| forte-de-cacela-velha | 18 footing hits | 1810 / 1470 / 644 | 1798 / 1458 / 632 |
| castelo-de-noudar | 42 footing hits, 12 spans | 8053 / 6502 / 5532 | 8025 / 6474 / 5504 |
| castelo-de-paderne | 12 footing hits | 7052 / 1646 / 648 | 7044 / 1638 / 640 |
| ruinas-romanas-de-milreu | 3 footing hits | 2300 / 916 / 740 | 2298 / 914 / 738 |
| castelo-de-montemor-o-novo | 15 footing hits | 1307 / 1087 / 628 | 1299 / 1079 / 620 |
| mina-de-sao-domingos | 13 footing hits | 3549 / 1834 / 494 | 3541 / 1826 / 484 |
| castelo-de-sao-joao-do-arade | 12 footing hits | 5698 / 3048 / 2052 | 5690 / 3040 / 2044 |
| castelo-de-aljezur | 89 footing hits | 9648 / 5220 / 1168 | 9614 / 5186 / 1062 |
| torre-de-beja | Light grey granite and marble trim | 7645 / 3118 / 964 | 7645 / 3118 / 964 |
| paco-ducal-vila-vicosa | 11 stretched triangles | 10484 / 6914 / 528 | 10484 / 6914 / 524 |
| casino-de-troia | 10 stretched triangles | 4530 / 2400 / 52 | 4530 / 2400 / 52 |
| forte-da-ponta-da-bandeira | 9 footing hits | 4078 / 2289 / 588 | 4078 / 2289 / 588 |
| castelo-de-loule | 45 footing hits | 6523 / 3843 / 1608 | 6523 / 3843 / 1608 |

Run the deterministic audit from the repository root with
`node test/landmarks-sul/w345-r24-audit.mjs report.json`. Append
`--raw-foundations` to recheck original wall footings.
The report includes the coordinates and clearances of remaining flagged feet.
`w345-r24-foundations.mjs` reproduced all 952 profiles byte for byte.

All 30 R24 approaches passed pose-check without movement. Their camera
altitudes are absolute, 1.65 m above local terrain and 15-40 m from the
revised geometry in plan. `w345-r24-cameras.mjs` reproduces the views.
The two revised R23 cameras passed the 15-30 m model clearance check.

Across the serial validation and its continuation, 604 Sul tests
passed without skips, including the 131 L0 tile mounts. The four R24 tests
were rerun after the restart and are counted once. Each file ran in a
separate Node process with --test-concurrency=1, a 512 MiB old-space limit
and a 4 MiB semi-space limit. No browser, rebake, commit, national suite
or performance benchmark was run.

The reboot left NOTES.md filled with null bytes. The tracked text through
Round 22 was recovered byte for byte from HEAD. The two round sections
were reconstructed from the measured budgets and audit records.

### Round 25

#### Ranking and references

The fresh scan ran on all 154 registered Sul models at High. Density uses
the near-tier triangle count divided by projected model coverage. The
scan rasterises the union of projected triangles on a grid with 0.75 m
minimum pitch, coarsened for the largest sites. The denominator is a
repeatable estimate of occupied footprint including modelled roofs.
Untextured share counts triangles whose materials have no colour map.
Glass and limewash can legitimately be untextured, so this is a screening
measure. The texture adapter records whether a map is assigned without
requiring a browser. Re-run with
`node test/landmarks-sul/w345-r25-scan.mjs`.

The selected buildings are ranked by density, with documented frontage
features used to judge which gains warrant work. Low-density cliffs,
fortifications and infrastructure were screened out where sparse faces
belong to their silhouette or recent work. Teatro das Figuras and both
casinos have especially low density or high untextured share. The remaining
buildings each have a major entrance or frontage that was modelled with
generic massing or shallow applied trim. The 30 R24 repairs remain in place.

| Rank | Landmark | Footprint m² | Triangles/m² | Materials | Untextured triangles | Reference and intervention |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 1 | teatro-das-figuras | 2193.75 | 0.881 | 4 | 37.0% | Siena-coloured stone mass and set-back glazed foyer against the dark podium. Larger pressed-panel bays and structural mullions replace thin façade marks. [Reference](https://www.goncalobyrnearquitectos.com/municipal-theatre-of-faro-index) |
| 2 | casino-de-troia | 5089.50 | 0.890 | 3 | 100.0% | Deep and shallow slots in the raised screen over the glazed marina wing. A restrained pale frame and muted bronze shadows make the three stepped bays legible. [Reference](https://promontorio.net/work/project/troia-design-hotel/) |
| 3 | colegio-do-espirito-santo | 10177.88 | 1.357 | 4 | 25.7% | The Mannerist church galilee gains three deep arch bays, upper windows and stone bands on the narrow end. The earlier courtyard arcades are retained. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69788) |
| 4 | casino-de-monte-gordo | 1570.50 | 1.743 | 4 | 66.8% | Deepens the main access bays, thickens the pale fascia and breaks the blank upper range with shallow horizontal openings. The long low promenade silhouette remains. [Reference](https://media.gruposolverde.pt/2024/02/CALEND%C3%81RIO-2024.pdf#page=15) |
| 5 | teatro-garcia-de-resende | 1632.38 | 1.807 | 4 | 22.9% | Three aligned entrance reveals and stone window surrounds sit under the central pediment. The triangular heads mark the piano nobile while the limestone balcony and roof retain the existing envelope. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=333712) |
| 6 | mercado-de-loule | 3530.25 | 2.090 | 4 | 27.9% | The main horseshoe entrance gains alternating pale and terracotta-coloured voussoirs, a deep reveal and heavier red trim. The pavilion roofs and corner cupolas stay in place. [Reference](https://www3.paratytech.com/hoteles/portugal/baia/GuiaPatrimonio_Algarve_ES_Web_Mar2015.pdf#page=80) |
| 7 | convento-do-espinheiro | 2836.69 | 2.402 | 4 | 40.7% | A deep porch opening, a lunette and the recessed stonework of a broken pediment distinguish the church front from the surrounding white ranges. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69783) |
| 8 | teatro-pax-julia | 1516.50 | 2.402 | 4 | 48.1% | Three arched entrance bays align with three upper arched balcony openings. The pale Deco trim and stepped crown frame the existing plain lettering. [Reference](https://bolimg.blob.core.windows.net/producao/ficheirosdownload/bolnews14.pdf#page=14) |

#### Geometry budgets

High near / middle / far. The previous budgets are stored in the R25
test fixture. The largest increase is 12.8% at the near tier of Casino
de Tróia. The updated screens replace repeated single-depth fins with
alternating widths and visible setbacks. Draw submissions were measured
before culling at each tier, and none increased.

| Landmark | Triangles before → after | Draw submissions before → after |
| --- | --- | --- |
| teatro-das-figuras | 1932 / 888 / 36 → 1941 / 947 / 36 | 4 / 4 / 2 → 4 / 4 / 2 |
| casino-de-troia | 4530 / 2400 / 52 → 5110 / 2400 / 52 | 3 / 3 / 2 → 3 / 3 / 2 |
| colegio-do-espirito-santo | 13816 / 7160 / 1560 → 13655 / 6926 / 1560 | 12 / 12 / 10 → 10 / 10 / 10 |
| casino-de-monte-gordo | 2737 / 965 / 96 → 2744 / 1092 / 96 | 5 / 4 / 2 → 5 / 4 / 2 |
| teatro-garcia-de-resende | 2950 / 1666 / 898 → 2259 / 1153 / 385 | 6 / 6 / 6 → 6 / 6 / 5 |
| mercado-de-loule | 7379 / 4869 / 1008 → 7411 / 4905 / 1008 | 13 / 13 / 12 → 13 / 13 / 12 |
| convento-do-espinheiro | 6813 / 3475 / 202 → 6675 / 3499 / 202 | 4 / 4 / 2 → 4 / 4 / 2 |
| teatro-pax-julia | 3642 / 2142 / 474 → 2212 / 1136 / 374 | 7 / 7 / 4 → 7 / 7 / 4 |

Approaches in [polish-w345-r25.json](../../../tools/qa/cameras/polish-w345-r25.json)
are 15–40 m from model geometry in plan. They use absolute altitude and
target the revised façades. `pose-check --fix --out` moved none of the
eight poses. The CPU camera test checks the actual view direction and
visible triangles as well as terrain and building clearance. The R24
terrain checks continue to cover the full registry. R25-specific caps
only apply to these eight buildings.

The final serial checks covered 364 cases across the affected Sul files
with no skips. This includes the R8 and R11 opening checks, dedicated
survey geometry, the full R24 terrain audit, the new R25 repeatability
and camera tests, and 131 L0 tile mounts. Each file ran in a separate
Node process with test concurrency one and a 512 MiB old-space limit.
The scope excludes the nationwide suite and benchmarks. No browser,
rebake or commit. Visual review in the client remains pending.

### Round 26

The Round 25 table recorded its eight selected buildings only. This pass
applies the same density scan to the remaining candidates, using the same
screen for natural features, infrastructure and previously rebuilt
fortifications. The Roman ruins at Tróia, the Flor da Rosa monastery and
the Évora and Elvas cathedrals also retain their recent geometry rebuilds.
The entries below are ordered by their pre-R26 density. Older incremental
frontage treatments remain where the new work does not replace them.

#### Ranking and references

Area, material count and untextured share refer to the pre-R26 near tier.
Density is near triangles per square metre of projected mesh coverage.
Ranks count from the lowest density in the full 154-site scan.

| Rank in pass | Landmark | Area m² | Materials | Untextured triangles | Density before → after | Regional rank before → after | Documented feature and change |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | convento-das-bernardas | 2467.69 | 4 | 22.6% | 2.465 → 2.451 | 38 → 37 | The north entrance gains nested stone mouldings, the upper plaque and the two terminal ornaments. Its limewashed ranges and court roof openings retain the mapped plan. [Reference](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Fichas_do_Patrimonio_Arquitetonico_Vol.-I.pdf#page=37) |
| 2 | camara-municipal-de-evora | 1140.75 | 4 | 13.8% | 2.497 → 2.813 | 39 → 41 | Three arched balcony bays, each with a recessed stone sill and rail, replace the single flat rectangular void. The roof and sill stay in the surveyed envelope. [Reference](https://arqm.cm-evora.pt/index.php/pt-afcme-pvo-3179-400) |
| 3 | se-de-faro | 1527.75 | 4 | 46.3% | 2.659 → 2.832 | 41 → 42 | Two arch orders and their continuous jambs articulate the medieval west tower entrance. The upper openings and tower profile are retained. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74873) |
| 4 | igreja-da-misericordia-evora | 385.88 | 4 | 11.5% | 3.068 → 2.488 | 42 → 39 | The west door and tall rectangular choir light now have jambs, deep returns and a stone crossbar. The gable, roof and moulded portal surround retain the existing crown. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73889) |
| 5 | se-de-portalegre | 2491.88 | 4 | 16.8% | 3.110 → 3.096 | 46 → 45 | A deeper central portal separates the dressed centre from the strong horizontal courses on the paired towers. The cornice lines continue around the end bays. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70707) |
| 6 | convento-da-conceicao-beja | 1369.13 | 4 | 21.1% | 3.155 → 2.965 | 48 → 43 | Carved layers frame the north portal. The surviving lace-like parapet reads as stacked stone and lobed tracery along the public face. [Reference](https://www.visitportugal.com/pt-pt/NR/exeres/23E508C5-5EA7-4859-A3FA-F9F5B1E78241) |
| 7 | convento-da-graca-evora | 1665.00 | 4 | 12.6% | 3.304 → 3.563 | 51 → 55 | The four acroteria retain their stone globes. The old stacked forms become seated figures with silhouettes defined by bent limbs, shoulders and spears. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71380) |
| 8 | sao-francisco-evora | 3006.00 | 4 | 14.9% | 3.471 → 3.241 | 54 → 50 | Five unequal recesses and the intervening piers now follow the mapped front of the galilee. The interior arcade proxy and its buried roof are removed. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70228) |

The complete post-pass run of `node test/landmarks-sul/w345-r25-scan.mjs`
changed only the eight selected rows. The number of regional rows below
3 triangles/m² moved from 41 to 43. The 39th of 154 rows shifted from
2.497 to 2.488 triangles/m², and the 77th stayed at 5.299. The selected
group's median fell from 3.089 to 2.899. This metric describes mesh
density. The drop is consistent with replacing applied trim and hidden
geometry with a smaller number of surfaces and deeper openings.
Five selected sites reduced their near-tier triangle counts.

#### Budgets and capture handoff

The figures are High near / middle / far. The largest increase is 21.9%
for the far silhouettes at Graça. The seated figures keep their heads,
globes and outlines at all distances. The largest submission reduction
is two draws on São Francisco's near and middle tiers.

| Landmark | Triangles before → after | Draw submissions before → after |
| --- | --- | --- |
| convento-das-bernardas | 6083 / 3137 / 80 → 6049 / 3223 / 80 | 4 / 4 / 2 → 4 / 4 / 2 |
| camara-municipal-de-evora | 2848 / 1702 / 42 → 3209 / 1775 / 42 | 4 / 4 / 2 → 4 / 4 / 2 |
| se-de-faro | 4063 / 2148 / 1300 → 4327 / 2412 / 1564 | 9 / 9 / 6 → 9 / 9 / 6 |
| igreja-da-misericordia-evora | 1184 / 648 / 332 → 960 / 510 / 332 | 12 / 9 / 7 → 12 / 9 / 7 |
| se-de-portalegre | 7749 / 5297 / 2618 → 7714 / 5382 / 2738 | 11 / 11 / 9 → 11 / 11 / 9 |
| convento-da-conceicao-beja | 4319 / 1971 / 1200 → 4059 / 2227 / 1200 | 8 / 8 / 6 → 8 / 8 / 6 |
| convento-da-graca-evora | 5501 / 3893 / 1977 → 5933 / 4325 / 2409 | 7 / 7 / 5 → 7 / 7 / 5 |
| sao-francisco-evora | 10435 / 6921 / 3920 → 9743 / 6496 / 3866 | 14 / 14 / 12 → 12 / 12 / 12 |

Preserve the R24 foundation data and R25 models with this pass. Registry
placement and heights remain unchanged. The R24 checks retain their
support and sliver rules. The older façade comparisons account for
the documented changes to the live far tiers used as their reference.

The [eight approach poses](../../../tools/qa/cameras/polish-w345-r26.json)
are 15–40 m from the revised geometry in plan with absolute altitude.
`pose-check --fix --out` moved none. The CPU check counts visible stone
and opening surfaces in the saved directions. The visual review in
the client is pending.

The final serial run passed 432 cases across ten affected Sul test files
with no skips. It includes both polish rounds, the R24 terrain audit
and 131 L0 tile mounts. Files ran one at a time with a 512 MiB Node
old-space limit. No browser, rebake, commit, full suite or benchmark.

### Round 27

#### Ranking and references

Screened the full 154-site High scan again with the Round 25 density
method. The ranking below selects the next eight public-facing urban
buildings without a dedicated polish round. Initial dedicated models from
rounds 12–16 are eligible. Earlier façade or geometry polish in rounds
1–11 and 17–26, infrastructure, outlying natural features and fortifications
were screened out. This leaves urban facades and public approaches as the
comparison set. The eight Round 25 and eight Round 26 builds are preserved.

| Rank in pass | Landmark | Initial regional rank | Area m² | Near triangles/m² | Near materials | Untextured triangles | Reference and intervention |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | cine-teatro-curvo-semedo | 32 | 1356.19 | 2.226 | 4 | 27.7% | Raul Lino frontage. Three deeper foyer arches, upper window groups with guards and a framed light in the triangular pediment. The auditorium and stage heights remain separate. [Reference](https://arquitecturaaqui.eu/pt/obras/22024/cineteatro-curvo-semedo-montemor-o-novo) |
| 2 | praca-de-touros-de-beja | 63 | 1697.63 | 4.047 | 4 | 34.9% | Whitewashed ring, ochre plinth and red gates. The public gate gains a deeper, broad arch and an upper crest panel. The timber-coloured gates and four modelled access positions are interpretive. The arena and its tiered seating remain open. [Reference](https://matrizpci.patrimoniocultural.gov.pt/InventarioNacional/DetalheFicha/766?dirPesq=0) |
| 3 | santa-maria-da-devesa | 66 | 1424.81 | 4.201 | 4 | 22.0% | Granite portal over the square, a deep balcony opening and the paired bell stages. The white pyramidal crowns retain their peaks and gain a lower flare at the cornice. [Reference](https://castvide.blogs.sapo.pt/igreja-matriz-de-santa-maria-da-devesa-15103) |
| 4 | museu-da-tapecaria-de-portalegre | 67 | 511.88 | 4.218 | 4 | 17.1% | Baroque granite portal and recessed cartouche on the older range. The adjoining glazed entry is deeper and trimmed by the granite side panels of the contemporary addition, on the mapped dogleg. [Reference](https://www.municipiosefreguesias.pt/ponto-de-interesse/2048/museu-da-tapecaria-guy-fino) |
| 5 | se-catedral-de-beja | 69 | 1207.13 | 4.450 | 4 | 19.8% | Three doorways with triangular headings, side niches with stone figures and the central upper balcony opening distinguish the Mannerist entrance. The flared bell cap retains the registered 20 m height. [Reference](https://arp.org.pt/revista_antiga/pdf/2017025.pdf#page=4) |
| 6 | matriz-de-santa-barbara-de-nexe | 86 | 642.94 | 5.677 | 4 | 37.5% | A deeper stone entrance and choir window under the curved gable. The clock stage, bell shapes within their arches and the existing domed crown remain distinct at street level. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=335962) |
| 7 | sao-sebastiao-de-lagos | 89 | 729.00 | 5.925 | 4 | 24.1% | The earlier south-side Renaissance portal gains layered moulding, piers, capitals and an entablature. The more restrained axial entrance uses a rectangular choir opening. The three separately mapped buildings preserve their seats and the belfry retains its cap. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69861) |
| 8 | matriz-de-olhao | 90 | 834.75 | 6.031 | 4 | 22.5% | Grey stone portal with flanking pilasters and splayed reveals, three upper lights and a bell framed by the raised tower stages. The scroll silhouette and terracotta nave roof remain on the surveyed plan. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=156513) |

#### Budgets and regression coverage

High near / middle / far before and after. The largest increase is 16.4%
at the far tier of Santa Maria da Devesa, where the stepped crown replaces
the plain pyramid. There are no additional draw submissions. The full
repeat of `node test/landmarks-sul/w345-r25-scan.mjs` changed exactly these
eight rows. The number of sites below 3 triangles/m² is still 43. The
39th row remains at 2.488 and the 77th moves from 5.299 to 5.224.
Density tracks geometry costs and does not grade the visibility of the
documented features.

| Landmark | Triangles before → after | Draw submissions before → after |
| --- | --- | --- |
| cine-teatro-curvo-semedo | 3019 / 1574 / 84 → 3220 / 1785 / 84 | 4 / 4 / 2 → 4 / 4 / 2 |
| praca-de-touros-de-beja | 6870 / 4564 / 684 → 7734 / 5196 / 684 | 4 / 4 / 3 → 4 / 4 / 3 |
| santa-maria-da-devesa | 5985 / 3409 / 122 → 5637 / 3474 / 142 | 4 / 4 / 3 → 4 / 4 / 2 |
| museu-da-tapecaria-de-portalegre | 2159 / 908 / 38 → 2263 / 1003 / 38 | 4 / 4 / 2 → 4 / 4 / 2 |
| se-catedral-de-beja | 5372 / 2887 / 54 → 4790 / 2820 / 62 | 4 / 4 / 3 → 4 / 4 / 3 |
| matriz-de-santa-barbara-de-nexe | 3650 / 2304 / 468 → 3730 / 2436 / 468 | 9 / 9 / 8 → 9 / 9 / 8 |
| sao-sebastiao-de-lagos | 4319 / 2225 / 346 → 3808 / 2192 / 346 | 7 / 7 / 6 → 7 / 7 / 6 |
| matriz-de-olhao | 5034 / 2674 / 402 → 4666 / 2630 / 402 | 8 / 8 / 6 → 8 / 8 / 6 |

OSM registry entries, survey polygons and terrain-profile data remain
unchanged. The dedicated tests check every selected outline at High and
all registered heights. The R24 checks retain their footing, height and
sliver assertions. Separate budget fixtures preserve the previous round
measurements and apply the 25% ceiling only to the selected models.

The [eight approach poses](../../../tools/qa/cameras/polish-w345-r27.json)
use absolute altitudes. Each eye is 1.65 m above local terrain. The
Tapestry Museum is viewed from its narrow street at about 10 m, looking
at the glazed entry and granite panels. The other seven views are about
34 m from their own model. All passed `pose-check --fix --out` without
adjustments. The headless camera test checks two additional rays across
the street elevation and verifies visible subject and trim pixels.
The final captures still require visual review in the client.

The final serial checks covered 420 cases with no skips, including
131 L0 tile mounts and the R24 terrain audit. Each test file ran in a
separate Node process with the 512 MiB old-space limit. The final museum
view crosses into the adjacent tile, so the R27 and tile tests were
repeated against the revised camera file. No browser, rebake, commit,
national suite or benchmark.

### Round 28

The deterministic R25 scan measured 154 registered Sul landmarks before
and after this pass. Selection followed the current density ranking for
street-facing architecture without a dedicated polish pass. Earlier
polish rounds, isolated engineering works, natural forms, and the R23–24
fortification scope were excluded from this street-priority selection.
The scan changed exactly eight rows. Density is near triangles per square
metre of sampled plan. The last column gives the near material count and
number of triangles without a material map. Tier budgets are High
near/middle/far.

| Scan rank | Model | Density | Triangles | Draws | Near materials/untextured tris |
| --- | --- | --- | --- | --- | --- |
| 99 → 100 | teatro-bernardim-ribeiro | 6.833 → 7.108 | 3878/1723/70 → 4034/1828/78 | 4/4/3 → 4/4/3 | 4/812 → 4/931 |
| 100 → 102 | camara-municipal-de-silves | 6.868 → 7.398 | 5903/2811/26 → 6359/3280/26 | 4/4/2 → 4/4/2 | 4/1041 → 4/2113 |
| 102 → 99 | igreja-matriz-de-albufeira | 7.283 → 6.955 | 4994/2628/74 → 4769/2643/82 | 4/4/3 → 4/4/3 | 4/1120 → 4/1311 |
| 106 → 105 | matriz-de-reguengos-de-monsaraz | 8.014 → 7.902 | 5328/3456/248 → 5254/3678/248 | 8/8/6 → 8/8/6 | 4/1360 → 4/1740 |
| 108 → 108 | palacio-fialho | 8.166 → 8.195 | 8401/4189/112 → 8431/4171/112 | 4/4/3 → 4/4/3 | 4/2693 → 4/1325 |
| 113 → 109 | santuario-do-senhor-jesus-da-piedade | 8.834 → 8.199 | 4701/2773/268 → 4363/2701/332 | 8/8/6 → 6/6/5 | 5/987 → 4/906 |
| 123 → 122 | palacio-de-dom-manuel | 11.057 → 10.126 | 7955/4795/129 → 7285/4545/129 | 4/4/2 → 4/4/2 | 4/1684 → 4/2514 |
| 136 → 112 | estacao-ferroviaria-de-evora | 13.931 → 8.468 | 4929/2663/74 → 2996/1596/74 | 4/4/2 → 4/4/2 | 4/4911 → 4/2655 |

- `teatro-bernardim-ribeiro`. Recessed and divided Art Deco window, three entrance bays, theatrical masks and a segmented crown. [Reference](https://www.e-cultura.pt/patrimonio_item/13909)
- `camara-municipal-de-silves`. Pink render, pale limestone arches, dark green joinery, inset upper windows and a deeper portal. [Reference](https://commons.wikimedia.org/wiki/File:Camara_Municipal_de_Silves_(11952566854).jpg)
- `igreja-matriz-de-albufeira`. Dressed entrance, inset bell openings and stepped tower crown. [Reference](https://www.cm-albufeira.pt/monumentos/igreja-matriz)
- `matriz-de-reguengos-de-monsaraz`. Pointed portal, twin bell openings and roof-seated flying buttresses. [Reference](https://www.cm-reguengos-monsaraz.pt/locais/igreja-matriz-de-santo-antonio/)
- `palacio-fialho`. Slate mansards with supported pediment dormers, stone quoins and a carved entry. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=335697)
- `santuario-do-senhor-jesus-da-piedade`. Ochre portal and dressed upper opening, twin bulbous tower roofs. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72297)
- `palacio-de-dom-manuel`. Brick horseshoe archivolts in the galilee, limestone courses and inset upper windows. [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70226)
- `estacao-ferroviaria-de-evora`. Tiled dado, deeper doorways and a turret cartouche. The station uses a regional geometric azulejo texture. [Reference](https://www.ippatrimonio.pt/pt-pt/estacoes/estacao-de-evora)

All eight retain their OSM survey rings, registered height, placement and
sampled plan area. The largest tier increase is 23.88% in the distant
Piedade silhouette. Piedade uses fewer draws at every distance. The
existing terrain and footprint tests apply to the revised geometry.

The [eight approach poses](../../../tools/qa/cameras/polish-w345-r28.json)
use absolute elevations and sit 31.17 to 32.78 metres from their respective
models. All passed `pose-check --fix --out` with zero movement. The
test projects the full silhouette and generated L0 tree bounds at the
capture script's 67-degree vertical field of view, and checks nine
rays across each principal facade for buildings or terrain. The trees
around the east-facing entrance to the Galeria das Damas led to a
side-gallery approach instead. The longest projected dimension occupies
31% to 62% of the frame at the fixed capture lens. The architect's
client captures remain the visual acceptance check. No asset registration
or tile integration is needed.

Serial verification passed 429 cases across nine Sul test files, with no
failures or skips. This included the revised budgets and camera checks,
the dedicated survey and footprint tests, the R23 masonry and R24
terrain audits, the L0 tile mounts, the R25–27 cases and the Sul module
entry point. Browser capture, rebake, benchmarks and the national suite
were outside this run.

### Ember round 1

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models and screened out, following Rounds 25–28: natural
cliffs and rocks whose sparse faces are their silhouette
(arribas, Dona Ana, Praia da Rocha, Três Irmãos, Arrifes), large
ensembles already rebuilt (Elvas walls, Benagil, Piedade, Marinha,
Camilo, Alqueva, Guadiana, Almendres), every model with a geometry
polish in Rounds 1–22 or 25–28 above (R23 coursing and R24 footings
alone do not count as a frontage/detail polish), and sub-10 m²
monuments whose density is a footprint artefact (Pelourinho de Beja,
Cemitério das Âncoras do Barril). The eight lowest-density survivors,
in scan order, are below; the next in line are
`estacao-ferroviaria-de-faro` (15.082) and `torre-do-esporao` (31.443).

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 53 | ponte-antiga-de-tavira | 3.356 |
| 59 | forte-de-almadena | 3.773 |
| 82 | forte-de-santo-antonio-da-pedra-da-gale | 5.411 |
| 84 | forte-de-santo-antonio-de-belixe | 5.522 |
| 124 | jardim-do-coreto-tavira | 10.536 |
| 125 | farol-do-cabo-de-sines | 11.246 |
| 131 | castelo-de-alvito | 12.390 |
| 136 | torre-das-aguias | 13.911 |

Changes (all inside the surveyed traces; far tiers unchanged):

- `ponte-antiga-de-tavira`: tapered cutwater caps continuing the
  triangular piers to deck level, a lioz string course below the deck,
  alternating sandstone parapet coping blocks, and corbelled refuge
  seats over the piers (ultra near tier). Seven arches and grades are
  the existing W240-verified crossing.
- `forte-de-almadena`: musket-slit recesses on the long seaward faces,
  arched gunport recesses in the ruined tower, and dark jamb panels at
  the south gate recess.
- `forte-de-santo-antonio-da-pedra-da-gale`: the seaward rampart face
  rebuilt around a recessed gunport with a white frame, a modelled
  range door on the long front, a layered bell-gable arch and lioz
  coping bands below the gable peak.
- `forte-de-santo-antonio-de-belixe`: curtain faces rebuilt around
  recessed gunports with lioz frames, gate pier panels, doors for the
  north range and quarters, embrasure slots for magazine and battery,
  and a lioz lantern drum on the eastern chapel dome (below its cone).
- `jardim-do-coreto-tavira`: lioz benches with iron legs at the six
  beds (garden side), lioz valance blocks under the bandstand eaves,
  and lamp heads on the quay posts (near tier).
- `farol-do-cabo-de-sines`: instanced red string courses dividing the
  white shaft with a heavier gallery-cornice band, and dark recessed
  pier panels framing the two base-range doors.
- `castelo-de-alvito`: sandstone gate piers and lioz lintel, corner
  quoins on the long white faces, lioz machicolation corbels under the
  keep parapet, and flush lioz coping bands on every merlon (near tier).
- `torre-das-aguias`: white corner quoins, segmented tile string
  courses clear of the openings, door pier panels, and white
  machicolation corbels under the parapet course.

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the R12–R16 readings above. No registry,
survey ring, placement, registered height or tile changes.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| ponte-antiga-de-tavira | 2148/1028/664 → 2616/1268/664 | 4/4/4 → 4/4/4 |
| forte-de-almadena | 832/388/142 → 996/476/142 | 2/2/1 → 2/2/1 |
| forte-de-santo-antonio-da-pedra-da-gale | 2304/1258/110 → 2420/1390/110 | 4/4/3 → 4/4/3 |
| forte-de-santo-antonio-de-belixe | 4283/2483/349 → 5071/2766/349 | 10/10/5 → 10/10/5 |
| jardim-do-coreto-tavira | 6756/3206/1204 → 7692/3518/1204 | 13/13/12 → 13/13/12 |
| farol-do-cabo-de-sines | 3454/2302/388 → 4237/2734/388 | 9/9/6 → 9/9/6 |
| castelo-de-alvito | 13981/8184/1208 → 15550/8184/1208 | 4/4/2 → 4/4/2 |
| torre-das-aguias | 4969/3177/872 → 5960/3825/872 | 7/7/6 → 7/7/6 |

The largest increase is 24.2% (Almádena middle tier); all tiers stay
within the +25% ceiling at every preset, draws are unchanged, and the
far silhouette is byte-identical in count. Pre-round budgets are
recorded in `test/landmarks-sul/ember-r1-before.json` and wired into
the R24 caps like the R25–R28 fixtures.

The [eight poses](../../../tools/qa/cameras/ember-sul-r1.json) use
absolute altitudes, time 15 on 2026-06-21, and sit 30.6–78.2 m from
their models (test-measured clearances: ponte 57.9 m, Almádena 30.6 m,
Galé 31.2 m, Belixe 78.2 m, jardim 30.9 m, Sines 31.0 m, Alvito 30.8 m,
Águias 30.6 m). `pose-check` passes 8/8. Belixe uses the main-curtain
fallback view; riverside trees overhang the bridge and castle views
(framing fits, partial tree occlusion remains). The garden ensemble
spans about 290 m of quays, so its pose is framed on the bandstand
with the quays panning beyond the frame. Regenerate with
`node test/landmarks-sul/ember-r1-cameras.mjs tools/qa/cameras/ember-sul-r1.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r1.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w263.test.js       # 9/9
node --test test/landmarks-sul/w240.test.js       # 9/9
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/w345-r12.test.js   # 31/31
node --test test/landmarks-sul/w345-r24.test.js   # 4/4
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r1.json  # 8/8 clean
```

The R12 containment check found the first gunport drafts proud of the
surveyed traces; curtain and rampart faces were rebuilt around true
recesses so every sample stays inside the OSM plans. No browser,
rebake, commit, full suite or benchmark. Integrated visual review
remains with the architect.

### Integration requests

None. No registry, survey, tile or digest changes; the R24 budget
fixture addition is test-only.

### Enum requests

None.

### Architect review of Ember round 1 (capture ember2, sampled 4 views, 2026-12-15)
- No regressions. Visible gains are small: only some models read differently from the street (Gorreana pilasters and framed windows, Monte Palace entrance). Several cameras do not frame the model.

### Ember round 3

Selection continues the Ember round 1 scan order (Round 25 density,
High near triangles/m², screened as in Rounds 25–28 and Ember round
1: natural cliffs/rocks, large ensembles already rebuilt including
the Elvas walls and the Nossa Senhora da Rocha coastal ensemble,
infrastructure, sub-10 m² monuments, and every model with a
façade/geometry polish in Rounds 1–11 or 17–28 or Ember round 1;
initial dedicated builds from Rounds 12–16 and R23/R24-only
treatment remained eligible). Ember round 1 named
`estacao-ferroviaria-de-faro` and `torre-do-esporao` next in line;
continuing the scan after them (skipping the polished towers,
fountain, mountain and cromlech in between) leaves exactly three
survivors, so this round treats those three rather than eight:

- `estacao-ferroviaria-de-faro`: blue corner pilasters on the long
  wings and raised centre, dressed door surrounds and window
  lintels in blue azulejo/white, a sill course under the upper
  lights, and four tiled chimney stacks with white caps breaking
  the wing roofs (below the central ridge). Passenger building
  only; no track, platform or canopy work. [IP Património](https://www.ippatrimonio.pt/pt-pt/estacoes/estacao-de-faro)
- `torre-do-esporao`: granite corbels carrying the parapet course
  on every face, an inter-floor string course, lioz sills and
  lintel bars dressing the upper lights, slit sills, and a granite
  threshold with lioz jamb bars at the raised entrance. [Architectural study](https://projetos.dhlab.fcsh.unl.pt/files/original/a10ab3d5b9f039271cd6fd8ca43a6784045629c5.pdf#page=69)
- `coreto-manuel-bivar`: white valance blocks under the bandstand
  eaves, iron lamp heads with white caps on the posts, and iron
  handrails down the stair front. Added in the `faroBandstand`
  wrapper only, reusing the existing white cylinder and iron box
  batches; the shared helper and the Tavira bandstand are
  untouched.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| estacao-ferroviaria-de-faro | 5981/3091/66 → 7361/3737/66 | 5/4/2 → 5/4/2 |
| torre-do-esporao | 4068/1661/492 → 4750/1997/492 | 4/4/2 → 4/4/2 |
| coreto-manuel-bivar | 2384/1572/724 → 2752/1744/724 | 13/12/11 → 13/12/11 |

The largest increase is 23.1% (Faro station near tier); every tier
at every preset stays within +25%, draws are unchanged, far tiers
are identical, and plan bounds grow by at most 0.076 m (coreto
valance). No registry, survey ring, placement or registered height
changes. Pre-round budgets are frozen in
`test/landmarks-sul/ember-r3-before.json`.

The [three poses](../../../tools/qa/cameras/ember-sul-r3.json) use
absolute altitudes, time 15 on 2026-06-21, flank their models at
31.1–31.5 m test-measured clearance, and pass `pose-check` 3/3.
Regenerate with
`node test/landmarks-sul/ember-r3-cameras.mjs tools/qa/cameras/ember-sul-r3.json`.
The 6.5 m bandstand cannot reach the framing size threshold at
30 m, so its pose is accepted on pose + clearance and asserted
centred/visible in the test, as with the Tavira bandstand in
Ember round 1.

Verification (one file per process):

```powershell
node --test test/landmarks-sul/ember-r3.test.js   # 4/4
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w263.test.js       # 9/9
```

No browser, rebake, commit, full suite or benchmark. Integrated
visual review remains with the architect.

### Integration requests

Wire `ember-r3-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
R23 cap check applies the +25% ceiling to these three models;
until then that one audit reports their counts against the exact
R23 baseline. This round adds no test edits of its own beyond the
new `ember-r3*` files. No registry, survey, tile or digest changes.

### Enum requests

None.

### Ember round 5

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Ember round 3 exhausted the pool of models with no
earlier façade polish, so this round follows the round 5 brief
literally: the lowest-density street-facing buildings that are not
bridges, viaducts, dams, rail or road structures, natural sites,
sub-10 m² monuments, or changed in Ember rounds 1 or 3. Natural
cliffs and arches, the Elvas/Lagos/Serpa walls and aqueducts, the
Guadiana bridge and Alqueva dam, fortification ensembles and
campus-scale ensembles (Colégio do Espírito Santo, Paço Ducal, Lóios
e Palácio Cadaval, the Portimão waterfront and the Vila Real plaza)
were screened out as in Rounds 25–28; their plan extents cannot fill
the frame from a 30–60 m pose. The eight survivors, in scan order,
add a second detail layer on top of the preserved Round 25/27 work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 9 | teatro-das-figuras | 0.885 |
| 13 | casino-de-troia | 1.004 |
| 18 | teatro-garcia-de-resende | 1.384 |
| 19 | teatro-pax-julia | 1.459 |
| 23 | casino-de-monte-gordo | 1.747 |
| 31 | mercado-de-loule | 2.099 |
| 33 | convento-do-espinheiro | 2.353 |
| 34 | cine-teatro-curvo-semedo | 2.374 |

Changes (far tiers unchanged; canopy bands sit inside the surveyed
faces so the R12 plan containment check still passes):

- `teatro-das-figuras`: granite-framed entrance doors in the foyer
  glass (two per face in the middle tier), granite pilasters at the
  bay joints of one long side, and white pilaster strips dividing
  the stage-house bays.
- `casino-de-troia`: a pale entrance canopy band and posts over the
  central door bays on the marina face, and a white horizontal fin
  across every front solar-screen panel (near and middle tiers).
- `teatro-garcia-de-resende`: entrance canopy slab, step and dark
  door lanterns; two lioz chimney stacks with caps breaking the roof
  slope (tops below the registered height); balcony corbels continued
  to the outer bays and a dentil row under the eaves cornice
  (near tier).
- `teatro-pax-julia`: the same canopy, step, lanterns and chimneys in
  ochre trim, plus framed windows on the long side faces, which were
  blank shell.
- `casino-de-monte-gordo`: lioz entrance canopy over the central door
  bays, sill slabs under the front and rear glass bays, pale panels
  on the upper block faces, and dark posts under the roof terrace
  crown.
- `mercado-de-loule`: ochre pilasters between the hall arcades, ochre
  quoin strips on the four corner towers, and capped white chimney
  stacks on both hall ridges (reusing the drums' white cylinder
  batch, so no new draw).
- `convento-do-espinheiro`: lioz lintels over the ground-floor
  recesses, lioz buttress strips between the nave windows, and a lit
  slit with corner quoins on each tower face.
- `cine-teatro-curvo-semedo`: a canopy band and brackets over the
  three foyer doors, ground-floor lights under the side windows,
  and ochre corner pilasters on the plain side faces.

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 25/27 readings above. No registry,
survey ring, placement or registered height changes; the R25/R27
detail is retained underneath every addition.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| teatro-das-figuras | 1941/947/36 → 2381/1007/36 | 4/4/2 → 4/4/2 |
| casino-de-troia | 5110/2400/52 → 5530/2790/52 | 3/3/2 → 3/3/2 |
| teatro-garcia-de-resende | 2259/1153/385 → 2475/1249/385 | 6/6/5 → 6/6/5 |
| teatro-pax-julia | 2212/1136/374 → 2524/1232/374 | 7/7/4 → 7/7/4 |
| casino-de-monte-gordo | 2744/1092/96 → 3134/1202/96 | 5/4/2 → 5/4/2 |
| mercado-de-loule | 7411/4905/1008 → 8329/5225/1008 | 13/13/12 → 13/13/12 |
| convento-do-espinheiro | 6675/3499/202 → 8246/3796/202 | 4/4/2 → 4/4/2 |
| cine-teatro-curvo-semedo | 3220/1785/84 → 3698/1925/84 | 4/4/2 → 4/4/2 |

The largest increase against the pre-round base is 23.5% (Espinheiro
near tier); every tier at every preset stays within +25% (the Pax
Julia low-preset near tier rises 22.9%), draws are unchanged, far
tiers are identical, and plan bounds are unchanged (the Troia,
Monte Gordo and Semedo canopy bands sit inside the door recesses).
The R25/R27 caps against their own pre-polish baselines
also still pass. Pre-round budgets are frozen in
`test/landmarks-sul/ember-r5-before.json`.

The [eight poses](../../../tools/qa/cameras/ember-sul-r5.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.4–50.0 m from their
models (test-measured clearances), pass `pose-check` 8/8 and frame
the full model in the test. Troia's first-choice view found no clear
approach, so its door-face fallback pose is used. Regenerate with
`node test/landmarks-sul/ember-r5-cameras.mjs tools/qa/cameras/ember-sul-r5.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r5.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345-r25.test.js   # 9/9
node --test test/landmarks-sul/w345-r27.test.js   # 9/9
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/wave8.test.js      # 5/5
node --test test/landmarks-sul/w263.test.js       # 9/9
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r5.json  # 8/8 clean
```

The R24 audit filtered to these eight models passes their R25/R27
caps with no sliver, footing or top failures; the full
`w345-r24.test.js` still stops at `coreto-manuel-bivar` (the Ember
round 3 caps wiring requested above, not part of this round), and
R12 still fails only `torre-do-esporao`, whose Ember round 3 corbels
in `w345-regional.js` (untouched here) sit proud of the surveyed
trace. No browser, rebake, commit, full suite or benchmark.
Integrated visual review remains with the architect.

### Integration requests

None for this round's models: they remain inside the existing
Round 25/27/R24 caps, so `ember-r5-before.json` is a record only and
needs no `polishCaps` wiring. The outstanding Ember round 3 items
above (R24 caps for `coreto-manuel-bivar`, `estacao-ferroviaria-de-faro`
and `torre-do-esporao`, and the Esporão R12 containment failure)
remain for the integrator.

### Enum requests

None.

### Ember round 6

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3 and 5: bridges, viaducts, dams, aqueducts, rail and road
structures, natural cliffs, rocks, arches and beaches, wall circuits
and fortification or campus ensembles whose plan extents cannot fill
the frame from a 30–60 m pose (Elvas walls, Graça, São Sebastião,
Juromenha, Paço Ducal, Santa Luzia, Colégio do Espírito Santo, the
Portimão waterfront, the Vila Real plaza, Sagres, Lagos and Serpa
walls), recent dedicated rebuilds screened in Round 26 (Sé de Silves
W240/W250, with only 116 triangles of headroom under its 3000 cap;
Capela da Rocha W287 ensemble; Ruínas de Tróia), sub-10 m² monuments,
and every model changed in Ember rounds 1, 3 or 5. The eight
survivors, in scan order, add a second detail layer on top of the
preserved earlier polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 29 | forte-de-sao-clemente | 2.023 |
| 35 | convento-das-bernardas | 2.451 |
| 37 | igreja-da-misericordia-evora | 2.488 |
| 40 | camara-municipal-de-evora | 2.813 |
| 41 | se-de-faro | 2.832 |
| 43 | convento-da-conceicao-beja | 2.965 |
| 45 | se-de-portalegre | 3.096 |
| 46 | forte-de-cacela-velha | 3.106 |

Changes (far tiers unchanged; face panels sit inside the surveyed
faces, so the R12 plan containment check still passes):

- `forte-de-sao-clemente`: sandstone plinth and inter-floor string
  courses on the outer white faces (the mid course stops at the door
  face, whose side panels rise into that band), pilaster strips
  between the windows, and sandstone corbels under the three turret
  caps (near tier).
- `convento-das-bernardas`: lioz plinth and inter-floor courses (the
  mid course stops at the gate face), pilaster strips between the
  outer windows (lower segments at every bay, upper alternating on
  the long faces, near tier), and capped lioz chimney stacks on the
  four range ridges with tops held below the 11 m peak.
- `igreja-da-misericordia-evora`: lioz plinth course on the side and
  back faces, which were blank shell, and lioz-framed windows at the
  front window's level on those faces (high-detail near tier).
- `camara-municipal-de-evora`: lioz plinth course, inter-floor string
  course on the side faces, pilasters between the side windows and
  between the loggia bays (near tier), and a capped tile chimney
  stack on the roof ridge held below the 15.2 m peak.
- `se-de-faro`: lioz string bands framing the bell stage, corner
  pilasters on the tower front, nave eave cornices and ridge crest,
  capped chimneys breaking the nave roof slope, and corbels under the
  upper tower band (near tier).
- `convento-da-conceicao-beja`: lioz plinth and inter-floor courses,
  ground-floor casements under the upper windows filling the
  previously blank lower storey (high-detail near tier), and capped
  lioz chimney stacks on the main roof ridge.
- `se-de-portalegre`: lioz plinth course and rectangular ground-floor
  lights under the arched upper windows on the long side faces (near
  tier), a dentil row on the front between the window heads and the
  crown course skipping the pier panels (near tier), and corbels
  under the towers' upper bands.
- `forte-de-cacela-velha`: sandstone corbels under the sentry-box
  caps, white-framed dark gunports in the long curtain faces (the
  gate segment is left clear; masonry quads flowing into the gate
  wall's existing batches, so no new draw), and dark windows and a
  door on the inner range's courtyard face (near tier).

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 26 readings above. No registry,
survey ring, placement or registered height changes; the earlier
detail is retained underneath every addition.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| forte-de-sao-clemente | 3694/2344/1088 → 4359/2700/1088 | 7/7/5 → 7/7/5 |
| convento-das-bernardas | 6049/3223/80 → 7435/3625/80 | 4/4/2 → 4/4/2 |
| igreja-da-misericordia-evora | 960/510/332 → 1187/574/332 | 12/9/7 → 12/9/7 |
| camara-municipal-de-evora | 3209/1775/42 → 3535/1871/42 | 4/4/2 → 4/4/2 |
| se-de-faro | 4327/2412/1564 → 4687/2544/1564 | 9/9/6 → 9/9/6 |
| convento-da-conceicao-beja | 4059/2227/1200 → 4927/2451/1200 | 8/8/6 → 8/8/6 |
| se-de-portalegre | 7714/5382/2738 → 9366/5726/2738 | 11/11/9 → 11/11/9 |
| forte-de-cacela-velha | 1798/1458/632 → 1988/1602/632 | 9/9/6 → 9/9/6 |

The largest increase against the pre-round base is 23.6% (Misericórdia
high near tier); every tier at every preset stays within +25%, draws
are unchanged, far tiers are identical, and plan bounds are unchanged
(the Cacela gunport quads grow the bounds by 0.04 m). The six Round 26
models also stay inside their R26 caps. Pre-round budgets are frozen
in `test/landmarks-sul/ember-r6-before.json`; a repeat of the scan
changed exactly these eight rows.

The [eight poses](../../../tools/qa/cameras/ember-sul-r6.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.8–40.9 m from their
models (test-measured clearances), pass `pose-check` 8/8 and frame
the full model in the test. Regenerate with
`node test/landmarks-sul/ember-r6-cameras.mjs tools/qa/cameras/ember-sul-r6.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r6.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345-r26.test.js   # 9/9
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node --test test/landmarks-sul/wave8.test.js      # 5/5
node --test client/landmarks/sul/wave7.test.js    # 27/27
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/w345-r24.test.js   # 3/4, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r6.json  # 8/8 clean
```

The R24 audit filtered to these eight models passes their caps with
no sliver, footing or top failures; the full `w345-r24.test.js` now
stops at `forte-de-sao-clemente` (its exact R23 baseline cap, pending
the wiring below, instead of the pre-existing `coreto-manuel-bivar`
stop). R12 still fails only `torre-do-esporao`, whose Ember round 3
corbels sit proud of the surveyed trace (untouched here). No browser,
rebake, commit, full suite or benchmark. Integrated visual review
remains with the architect.

### Integration requests

Wire `ember-r6-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
R23 cap check applies the +25% ceiling to `forte-de-sao-clemente`
and `forte-de-cacela-velha`; the other six models already sit inside
their Round 26 caps. The outstanding Ember round 3 items above
(R24 caps for `coreto-manuel-bivar`, `estacao-ferroviaria-de-faro`
and `torre-do-esporao`, and the Esporão R12 containment failure)
remain for the integrator. No registry, survey, tile or digest
changes.

### Enum requests

None.

### Ember round 7

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3, 5 and 6: bridges, viaducts, dams, aqueducts, rail and road
structures, natural cliffs, rocks, arches and beaches, the Zambujeiro
megalith, wall circuits and fortification or campus ensembles whose
plan extents cannot fill the frame from a 30–60 m pose (Elvas walls,
Graça, São Sebastião, Juromenha, Paço Ducal, Santa Luzia, Colégio do
Espírito Santo, the Portimão waterfront, the Vila Real plaza, Sagres,
Lagos and Serpa walls, Monsaraz, Marvão, Évora Monte and Moura — Moura
and Marvão were also probed and have no clear 30–60 m full-model
approach), dedicated rebuilds (Sé de Évora W228, Sé de Elvas R17,
Flor da Rosa, Queimada, Pessegueiro, Sé de Silves R18, Capela da Rocha
ensemble, the Tróia ruins), sub-10 m² monuments, and every model
changed in Ember rounds 1, 3, 5 or 6. The eight survivors, in scan
order, add a second detail layer on top of the preserved earlier
polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 47 | sao-francisco-evora | 3.241 |
| 51 | igreja-de-santa-maria-beja | 3.496 |
| 52 | convento-da-graca-evora | 3.563 |
| 53 | forte-da-ponta-da-bandeira | 3.566 |
| 58 | igreja-de-sao-clemente-loule | 3.866 |
| 60 | santa-maria-da-devesa | 3.956 |
| 61 | se-catedral-de-beja | 3.968 |
| 64 | mesquita-igreja-de-mertola | 4.126 |

Changes (far tiers unchanged; recessed panels sit inside the surveyed
faces, so the R12 plan containment check still passes; no new dark
recesses on the R7/R8/R9/R11 opening-count models):

- `sao-francisco-evora`: lioz pilaster strips between the galilee
  lights with a plinth course and near-tier dentils under the eave
  course; on the nave block a recessed plinth course on every face,
  near-tier corner quoins and dentils under the top course.
- `igreja-de-santa-maria-beja` and `igreja-de-sao-clemente-loule`
  (new `emberR7` parish option): lioz plinth and eave courses,
  flanking pilasters, ground lights and upper windows on the long
  side faces that were blank shell (ground lights at detail>=1,
  upper windows at detail>=2, so the low preset stays in budget),
  corbels and a string course on the bell tower, and two capped lioz
  chimney stacks breaking the nave roof below the crest.
- `convento-da-graca-evora`: lioz plinth course on the plain range
  faces, near-tier pilaster strips between the upper lights, and
  near-tier dentils in the gaps between the front pilaster caps.
- `forte-da-ponta-da-bandeira`: granite plinth course on the plain
  outer faces, pilaster strips between the gunports, outer front
  pilasters flanking the door panels, and near-tier dentils under
  the top granite course on the long faces.
- `santa-maria-da-devesa`: recessed ground-floor lights under the
  upper windows on the long side faces, a sill course between the
  levels, near-tier pilasters between the bays, near-tier front
  dentils, and near-tier dentils under the tower crown courses. The
  front ground lights are also corrected to their intended ±2.4 m
  positions (they were previously duplicated at the centre, which
  the current face triangulator rejects); the correction alone
  leaves the triangle counts unchanged.
- `se-catedral-de-beja`: recessed ground-floor lights, a sill
  course and near-tier ground-floor pilasters on the long side
  faces, and near-tier lantern corner quoins with dentils under the
  crown course.
- `mesquita-igreja-de-mertola`: lioz pilasters between the horseshoe
  opening and the church door, a door-side corner quoin, corner
  quoins clear of the side recesses on the horseshoe faces, and a
  plinth course with near-tier pilasters and quoins on the blank
  east face. No new dark openings, so the Round 11 recess count is
  unchanged.

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 26/27 readings above. No registry,
survey ring, placement or registered height changes; the earlier
detail is retained underneath every addition. Plan bounds grow by at
most 0.063 m (Santa Maria de Beja window sills).

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| sao-francisco-evora | 9743/6496/3866 → 11758/7159/3866 | 12/12/12 → 12/12/12 |
| igreja-de-santa-maria-beja | 3551/2203/1207 → 4067/2611/1207 | 21/18/10 → 21/18/10 |
| convento-da-graca-evora | 5933/4325/2409 → 6650/4485/2409 | 7/7/5 → 7/7/5 |
| forte-da-ponta-da-bandeira | 4078/2289/588 → 4838/2682/588 | 10/10/9 → 10/10/9 |
| igreja-de-sao-clemente-loule | 3171/1883/1199 → 3567/2207/1199 | 15/12/9 → 15/12/9 |
| santa-maria-da-devesa | 5637/3474/142 → 6450/3769/142 | 4/4/2 → 4/4/2 |
| se-catedral-de-beja | 4790/2820/62 → 5700/3186/62 | 4/4/3 → 4/4/3 |
| mesquita-igreja-de-mertola | 1548/1462/834 → 1766/1619/834 | 10/10/8 → 10/10/8 |

The largest increase against the pre-round base is 21.8% (São
Francisco low-preset near tier); every tier at every preset stays
within +25%, draws are unchanged, far tiers are identical, and the
four Round 26/27 models also stay inside their R26/R27 caps.
Pre-round budgets are frozen in
`test/landmarks-sul/ember-r7-before.json`.

The [eight poses](../../../tools/qa/cameras/ember-sul-r7.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.1–38.9 m from their
models (test-measured clearances), pass `pose-check` 8/8 and frame
the full model in the test. Regenerate with
`node test/landmarks-sul/ember-r7-cameras.mjs tools/qa/cameras/ember-sul-r7.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r7.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/w345-r26.test.js   # 9/9
node --test test/landmarks-sul/w345-r27.test.js   # 9/9
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r7.json  # 8/8 clean
```

The opening-count rounds for these eight models pass (R7 Bandeira
6/6, R8 Graça case, R9 São Francisco case, R11 Mértola case). Their
full files still report the pre-existing Ember round 5/6 stops
outside this round (`convento-da-conceicao-beja` in R8,
`mercado-de-loule` in R11, `se-de-faro` and `se-de-portalegre` in
R9), untouched here. R12 still fails only `torre-do-esporao`, whose
Ember round 3 corbels sit proud of the surveyed trace (untouched
here). The full `w345-r24.test.js` now stops first at
`mesquita-igreja-de-mertola` (its exact R23 baseline cap, pending
the wiring below); the four Round 26/27 models sit inside their
existing caps. No browser, rebake, commit, full suite or benchmark.
Integrated visual review remains with the architect.

### Integration requests

Wire `ember-r7-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
R23 cap check applies the +25% ceiling to
`igreja-de-santa-maria-beja`, `igreja-de-sao-clemente-loule`,
`forte-da-ponta-da-bandeira` and `mesquita-igreja-de-mertola`; the
other four models already sit inside their Round 26/27 caps. The
outstanding Ember round 3 items above (R24 caps for
`coreto-manuel-bivar`, `estacao-ferroviaria-de-faro` and
`torre-do-esporao`, and the Esporão R12 containment failure) and the
R8/R9/R11 opening-model stops from Ember rounds 5/6 remain for the
integrator. No registry, survey, tile or digest changes.

### Enum requests

None.

### Ember round 8

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3, 5, 6 and 7: bridges, viaducts, dams, aqueducts, rail and
road structures, natural cliffs, rocks, arches and beaches, the
Zambujeiro megalith, the Milreu ruins (standing ruin walls are the
monument, screened as the Tróia ruins), wall circuits and
fortification, campus, square or village ensembles whose plan
extents cannot fill the frame from a 30–60 m pose (Elvas/Graça/São
Sebastião/Juromenha/Santa Luzia/Santa Catarina/Sagres/Lagos/Serpa
walls and forts, Paço Ducal, Colégio do Espírito Santo, Lóios e
Palácio Cadaval, the Portimão waterfront, the Vila Real and Tavira
squares, Monsaraz, Marvão, Évora Monte, Moura, the Olhão markets and
the Armona/Culatra villages), dedicated rebuilds (Sé de Évora, Sé de
Elvas, Flor da Rosa, Queimada, Pessegueiro, Sé de Silves, Capela da
Rocha ensemble, Tróia ruins), sub-10 m² monuments, and every model
changed in Ember rounds 1, 3, 5, 6 or 7. The eight survivors, in scan
order, add a second detail layer on top of the preserved earlier
polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 64 | museu-da-tapecaria-de-portalegre | 4.421 |
| 69 | praca-de-touros-de-beja | 4.556 |
| 76 | igreja-matriz-de-portimao | 5.180 |
| 77 | sao-sebastiao-de-lagos | 5.224 |
| 79 | mae-soberana-loule | 5.338 |
| 83 | matriz-de-olhao | 5.590 |
| 89 | matriz-de-santa-barbara-de-nexe | 5.801 |
| 94 | igreja-de-sao-mamede-evora | 6.389 |

Changes (far tiers unchanged; recessed panels sit inside the surveyed
faces and no new dark openings were added on the R7/R10
opening-count models):

- `museu-da-tapecaria-de-portalegre`: granite plinth course below
  the ground-floor openings (middle tier only on faces over 9 m),
  granite pilaster strips at the bay boundaries (the front face
  also in the middle tier, skipping the two boundaries that flank
  the door bay and its piers, and flanking pilasters on the sash
  face), and granite sill bars under the front upper lights
  (near tier).
- `praca-de-touros-de-beja`: dark service slits on the lower ring
  between the perimeter gates (skipped where the surveyed wall
  head is close to the rising ground), intermediate ochre
  pilasters dividing the longer upper bays (both sides near tier,
  one side in the middle tier), and dark lantern panels flanking
  the principal gate (near tier).
- `igreja-matriz-de-portimao`: intermediate lioz piers and a
  dentil row under the eave course on the front (near tier, clear
  of the pier capitals, jambs and centre light), and lioz plinth
  courses with bay pilasters on the plain side and rear faces
  (near tier; alternating in the middle tier). Trim only — no new
  dark openings, so the Round 10 recess count of 21 is unchanged.
- `sao-sebastiao-de-lagos`: ground-floor lights, plinth course
  and pilasters under the upper lights on the two long side faces
  that were blank below (alternating bays in the middle tier),
  dentil rows under the eave course on the front and the
  Renaissance portal face, a mid-tower string course with corbels
  under the top course clear of the corner piers and bell recess,
  and pilasters between the chapel lights.
- `mae-soberana-loule`: concrete rib pilasters recessed into the
  sloped drum facets between the glazed doors (every second facet
  near tier, every fourth in the middle tier, door facets
  excluded), in the sanctuary builder's existing concrete batch.
  No new glass openings, so the Round 7 count of 56 is unchanged.
- `matriz-de-olhao`: ground-floor lights and plinth courses under
  the upper lights on the plain side faces (alternating bays,
  even-boundary pilasters near tier), a dentil row under the front
  eave course clear of the segmented corner quoins, lioz pinnacle
  finials at the four bell-tower corners (near tier, reusing the
  existing lioz cylinder batch), and capped lioz chimney stacks
  on both nave roof slopes with tops below the ridge.
- `matriz-de-santa-barbara-de-nexe`: lioz plinth courses on the
  lit side faces, ground-floor lights under the upper windows on
  the two long faces (alternating bays) with a boundary pilaster
  on the rear long face, front dentils under the eave course
  clear of the pier capitals and pediment, tower corbels between
  the bell opening and the top course (near tier), and capped
  chimneys on the main roof slopes below the ridge.
- `igreja-de-sao-mamede-evora` (new `emberR8` parish option):
  dressed rear and end faces that were blank shell — plinth and
  eave courses, pilasters at the thirds, paired ground windows
  and an upper centre light at detail ≥ 2, capped chimneys
  breaking the rear roof slope, and tower corbels with a mid
  string course clear of the bell openings.

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 25–28 readings above. No registry,
survey ring, placement or registered height changes; the earlier
detail is retained underneath every addition. Plan bounds are
unchanged except São Mamede's side courses, which sit at most
0.17 m proud of the surveyed faces.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| museu-da-tapecaria-de-portalegre | 2263/1003/38 → 2662/1108/38 | 4/4/2 → 4/4/2 |
| praca-de-touros-de-beja | 7734/5196/684 → 8472/5692/684 | 4/4/3 → 4/4/3 |
| igreja-matriz-de-portimao | 4691/3069/1232 → 5269/3322/1232 | 11/11/9 → 11/11/9 |
| sao-sebastiao-de-lagos | 3808/2192/346 → 4742/2649/346 | 7/7/6 → 7/7/6 |
| mae-soberana-loule | 4216/2792/1176 → 4920/3112/1176 | 5/5/4 → 5/5/4 |
| matriz-de-olhao | 4666/2630/402 → 5593/3014/402 | 8/8/6 → 8/8/6 |
| matriz-de-santa-barbara-de-nexe | 3730/2436/468 → 4453/2760/468 | 9/9/8 → 9/9/8 |
| igreja-de-sao-mamede-evora | 3468/1968/1132 → 3960/2244/1132 | 17/14/9 → 17/14/9 |

The largest increase against the pre-round base is 24.5% (São
Sebastião near tier); every tier at every preset stays within +25%,
draws are unchanged, far tiers are identical, and the five Round 27
models also stay inside their R27 caps. Pre-round budgets are frozen
in `test/landmarks-sul/ember-r8-before.json`.

The [eight poses](../../../tools/qa/cameras/ember-sul-r8.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.9–32.6 m from their
models (test-measured clearances), pass `pose-check` 8/8 and frame
the full model in the test. Regenerate with
`node test/landmarks-sul/ember-r8-cameras.mjs tools/qa/cameras/ember-sul-r8.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r8.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345-r27.test.js   # 9/9
node --test test/landmarks-sul/w345-r10.test.js   # 7/7
node --test test/landmarks-sul/w345-r7.test.js    # 6/6
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/wave8.test.js      # 5/5
node --test test/landmarks-sul/w345-r26.test.js   # 9/9
node --test test/landmarks-sul/w345-r25.test.js   # 9/9
node --test test/landmarks-sul/w345-r28.test.js   # 9/9
node --test test/landmarks-sul/ember-r7.test.js   # 9/9
node --test test/landmarks-sul/ember-r6.test.js   # 9/9
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node --test test/landmarks-sul/w345-r24.test.js   # 3/4, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r8.json  # 8/8 clean
```

The opening-count rounds for these eight models pass (R10 Portimão
21 recesses, R7 Mãe Soberana 56 glass openings). R12 still fails
only `torre-do-esporao`, whose Ember round 3 corbels sit proud of
the surveyed trace (untouched here). The full `w345-r24.test.js`
still stops first at `mesquita-igreja-de-mertola` (its exact R23
baseline cap, pending the wiring below); the five Round 27 models
sit inside their existing caps. No browser, rebake, commit, full
suite or benchmark. Integrated visual review remains with the
architect.

### Integration requests

Wire `ember-r8-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
R23 cap check applies the +25% ceiling to `igreja-matriz-de-portimao`,
`mae-soberana-loule` and `igreja-de-sao-mamede-evora`; the other five
models already sit inside their Round 27 caps. The outstanding
Ember round 3 items above (R24 caps for `coreto-manuel-bivar`,
`estacao-ferroviaria-de-faro` and `torre-do-esporao`, and the
Esporão R12 containment failure), the Ember round 6/7 R24 wiring
and the R8/R9/R11 opening-model stops from Ember rounds 5/6 remain
for the integrator. No registry, survey, tile or digest changes.

### Enum requests

None.

### Ember round 9

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3, 5, 6, 7 and 8: bridges, viaducts, dams, aqueducts, rail
and road structures, natural cliffs, rocks, arches and beaches, the
Zambujeiro megalith, the Milreu ruins, wall circuits and
fortification, castle, campus, square or village ensembles whose
plan extents cannot fill the frame from a 30–60 m pose
(Elvas/Graça/São Sebastião/Juromenha/Santa Luzia/Santa
Catarina/Sagres/Lagos/Serpa walls and forts, the Santiago, Arraiolos,
Castro Marim, Sines, Loulé, Alcácer, Noudar, Vide, Alcoutim and
Tavira castles, Paço Ducal, Colégio do Espírito Santo, Lóios e
Palácio Cadaval, the Portimão waterfront, the Vila Real and Tavira
squares, Monsaraz, Marvão, Évora Monte, Moura, the Olhão markets and
the Armona/Culatra villages), dedicated rebuilds (Sé de Évora, Sé de
Elvas, Flor da Rosa, Queimada, Pessegueiro, Sé de Silves, Capela da
Rocha ensemble, Tróia ruins), sub-10 m² monuments, and every model
changed in Ember rounds 1, 3, 5, 6, 7 or 8. The eight survivors, in
scan order, add a third detail layer on top of the preserved earlier
polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 96 | igreja-matriz-de-cacela-velha | 6.771 |
| 98 | igreja-matriz-de-albufeira | 6.955 |
| 99 | teatro-bernardim-ribeiro | 7.108 |
| 102 | camara-municipal-de-silves | 7.398 |
| 103 | palacio-de-estoi | 7.443 |
| 105 | matriz-de-reguengos-de-monsaraz | 7.902 |
| 106 | igreja-matriz-de-alvor | 7.976 |
| 107 | ermida-de-nossa-senhora-de-guadalupe | 8.127 |

Changes (far tiers unchanged; recessed panels sit inside the surveyed
faces and no new dark openings were added on the Round 10
opening-count models):

- `igreja-matriz-de-cacela-velha` and `igreja-matriz-de-alvor`
  (in `parishNave`): lioz plinth courses, bay pilasters, corner
  quoins on the long faces and sill panels under the generic upper
  lights, plus near-tier dentils under the front eave course. The
  Alvor plinth stops at its side-entrance face. Trim only, so the
  Round 10 recess counts (Cacela 14, Alvor 18) are unchanged.
- `igreja-matriz-de-albufeira`: plinth course, bay pilasters and
  sill panels under the side lights, rear-face plinth and quoins,
  near-tier front dentils clear of the pier caps, and capped lioz
  chimney stacks breaking the side roof slope (tops below the
  13.89 m ridge).
- `teatro-bernardim-ribeiro`: front sill panels and dentils (near
  tier), plinth and inter-floor string courses with segmented
  pilasters on the side faces, plinth and pilasters on the blank
  stage-house faces, and capped lioz chimneys on the main roof
  (tops below the 13 m ridge).
- `camara-municipal-de-silves`: near-tier plinth course, upper
  pilasters between the hooded bays and dentils under the top
  course clear of the window caps, plus capped lioz chimneys on
  the roof slope in the near and middle tiers (tops below the
  12.7 m ridge), sized to stay inside the Round 28 caps.
- `palacio-de-estoi`: fine-gated white plinth courses on the long
  faces, segmented pilasters between the side bays, front corbels
  under the mid course and dentils under the eave course (faces
  5 and 7, clear of the existing pilasters), plus capped tile
  chimney stacks on the central and side roofs in the near and
  middle tiers (tops below the 13.85 m and 12.08 m ridges). The
  fine gating keeps the low/medium presets inside the Wave 7
  low-preset total budget.
- `matriz-de-reguengos-de-monsaraz`: plinth courses on every face,
  near-tier corner quoins and dentils clear of the pier caps, a
  mid-tower string course with near-tier corbels under the top
  course, and capped lioz chimneys breaking the main roof slope
  (tops below the 16.42 m ridge).
- `ermida-de-nossa-senhora-de-guadalupe`: front pilaster strips
  between the door piers and the central opening, corner quoins
  on the long faces, near-tier dentils under the eave course
  clear of the buttress strips, and lioz pinnacle solids at the
  east gable corners (tops below the ridge cross), in the
  existing lioz masonry batch.

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 25–28 readings above. No registry,
survey ring, placement or registered height changes; the earlier
detail is retained underneath every addition. Plan bounds and tops
are unchanged for all eight models (measured delta 0.000 m).

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| igreja-matriz-de-cacela-velha | 3687/2563/1261 → 4324/2843/1261 | 10/10/8 → 10/10/8 |
| igreja-matriz-de-albufeira | 4769/2643/82 → 5610/2916/82 | 4/4/3 → 4/4/3 |
| teatro-bernardim-ribeiro | 4034/1828/78 → 4583/2132/78 | 4/4/3 → 4/4/3 |
| camara-municipal-de-silves | 6359/3280/26 → 7200/3320/26 | 4/4/2 → 4/4/2 |
| palacio-de-estoi | 5903/1635/130 → 6749/1675/130 | 7/4/3 → 7/4/3 |
| matriz-de-reguengos-de-monsaraz | 5254/3678/248 → 6440/3946/248 | 8/8/6 → 8/8/6 |
| igreja-matriz-de-alvor | 4859/3139/1433 → 5397/3367/1433 | 12/12/10 → 12/12/10 |
| ermida-de-nossa-senhora-de-guadalupe | 1728/1078/118 → 2108/1258/118 | 5/5/3 → 5/5/3 |

The largest increase against the pre-round base is 22.6% (Reguengos
near tier); every tier at every preset stays within +25%, draws are
unchanged, far tiers are identical, and the four Round 28 models
(Bernardim Ribeiro, Silves, Albufeira, Reguengos) also stay inside
their R28 caps. Pre-round budgets are frozen in
`test/landmarks-sul/ember-r9-before.json`.

The [eight poses](../../../tools/qa/cameras/ember-sul-r9.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.2–37.9 m from their
models (test-measured clearances), pass `pose-check` 8/8 and frame
the full model in the test. Regenerate with
`node test/landmarks-sul/ember-r9-cameras.mjs tools/qa/cameras/ember-sul-r9.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r9.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345-r10.test.js   # 7/7
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node --test test/landmarks-sul/w345-r17.test.js   # 8/8
node --test test/landmarks-sul/w345-r25.test.js   # 9/9
node --test test/landmarks-sul/w345-r26.test.js   # 9/9
node --test test/landmarks-sul/w345-r27.test.js   # 9/9
node --test test/landmarks-sul/w345-r28.test.js   # 9/9
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/w345-tiles.test.js # 131/131
node --test test/landmarks-sul/wave8.test.js      # 5/5
node --test client/landmarks/sul/wave7.test.js    # 27/27
node --test test/landmarks-sul/w345-r23.test.js   # 51/64, see below
node --test test/landmarks-sul/w345-r24.test.js   # 3/4, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r9.json  # 8/8 clean
```

The opening-count round for Cacela Velha and Alvor passes (R10
recess counts 14 and 18 unchanged). R12 still fails only
`torre-do-esporao`, whose Ember round 3 corbels sit proud of the
surveyed trace (untouched here). R23 reports the ten pre-existing
Ember stops plus the three exact-cap models below; R24 still stops
first at `mesquita-igreja-de-mertola`. No browser, rebake, commit,
full suite or benchmark. Integrated visual review remains with the
architect.

### Integration requests

Wire `ember-r9-before.json` into the `polishCaps` lists in
`test/landmarks-sul/w345-r23.test.js` and
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the list, keeping the Round 28
caps for `teatro-bernardim-ribeiro`, `camara-municipal-de-silves`,
`igreja-matriz-de-albufeira` and `matriz-de-reguengos-de-monsaraz`,
which already sit inside them), so the +25% ceiling applies to
`igreja-matriz-de-cacela-velha`, `igreja-matriz-de-alvor` and
`ermida-de-nossa-senhora-de-guadalupe` in both audits and to
`palacio-de-estoi` in the R24 baseline audit. The outstanding
Ember round 3 items above (R24 caps for `coreto-manuel-bivar`,
`estacao-ferroviaria-de-faro` and `torre-do-esporao`, and the
Esporão R12 containment failure), the Ember round 6/7/8 wiring
and the R8/R9/R11 opening-model stops from Ember rounds 5/6 remain
for the integrator. No registry, survey, tile or digest changes.

### Enum requests

None.

### Ember round 10

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3, 5, 6, 7, 8 and 9: bridges, viaducts, dams, aqueducts,
rail and road structures (including `estacao-ferroviaria-de-evora`,
rank 108), natural cliffs, rocks, arches and beaches, the Zambujeiro
megalith, the Milreu ruins, wall circuits and fortification, castle,
campus, square or village ensembles whose plan extents cannot fill
the frame from a 30–60 m pose (including `castelo-de-montemor-o-novo`,
rank 111, probed with no clear 30–60 m full-model approach,
`largo-da-igreja-de-querenca`, rank 115, `castelo-de-mertola`, rank
116, and the industrial `mina-de-sao-domingos` ensemble, rank 119),
dedicated rebuilds, sub-10 m² monuments, and every model changed in
Ember rounds 1, 3, 5, 6, 7, 8 or 9. The eight survivors, in scan
order, add a further detail layer on top of the preserved earlier
polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 103 | palacio-fialho | 8.195 |
| 104 | santuario-do-senhor-jesus-da-piedade | 8.199 |
| 105 | farol-de-alfanzina | 8.261 |
| 110 | igreja-de-sao-lourenco-almancil | 8.525 |
| 113 | igreja-de-santo-antonio-lagos | 9.045 |
| 114 | igreja-da-misericordia-de-tavira | 9.419 |
| 117 | igreja-do-carmo-faro | 9.675 |
| 120 | torre-do-relogio-albufeira | 9.905 |

Changes (far tiers unchanged; recessed panels sit inside the
surveyed faces and no new dark/glass openings were added on the
Round 4/8/10 opening-count models):

- `palacio-fialho`: segmented lioz pilasters at the bay boundaries
  (front door bay skipped), corner quoins on the plain faces and
  sill panels under the upper lights (near tier), plus capped lioz
  chimney stacks on the long front mansard (tops below the peak).
  [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=335697)
- `santuario-do-senhor-jesus-da-piedade`: ochre plinth courses on
  the plain faces, pilasters and sill panels on the long faces
  (near tier), front dentils under the eave course clear of the
  pier panels, and capped ochre chimneys breaking the main roof
  slope (tops below the ridge).
  [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=72297)
- `farol-de-alfanzina`: segmented granite string courses between
  the shaft lights and a granite plinth course with bay pilasters
  on the keepers' quarters (near tier, trim only, so the Round 4
  glass count of 43 is unchanged).
  [AMN](https://www.amn.pt/DF/Paginas/FaroldeAlfanzina.aspx)
- `igreja-de-sao-lourenco-almancil` (new `emberR10` parish option,
  near tier only): plinth courses, pilasters and detail≥2 ground
  lights on the blank side faces, a dressed rear face with paired
  ground lights and an upper centre light, capped chimneys below
  the ridge, and tower corbels with a mid string course.
  [Reference](https://www.visitportugal.com/pt-pt/NR/exeres/8F06E5CC-2851-4C20-A204-9136FA0726F2)
- `igreja-de-santo-antonio-lagos`: lioz plinth course on every nave
  face, bay pilasters (near tier) and a dentil row under the eaves
  (near tier at detail≥2) on the blank shell nave, recessed into
  the surveyed faces with caps in their own white batch. Trim
  only, so the Round 10 dark count of 2 is unchanged; the merged
  white batch removes one draw (12 → 11, no extra draws).
  [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=69860)
- `igreja-da-misericordia-de-tavira`: dressed rear wall block —
  plinth and eave courses, pilasters and blind framed panels
  recessed into the back face — and dentils between the pilaster
  caps on the outer nave faces (near tier). Lioz trim only, so
  the Round 8 azulejo count of 15 is unchanged.
  [Reference](https://museumunicipaldetavira.cm-tavira.pt/?q=content%2Fnoticias-jovens%2F958)
- `igreja-do-carmo-faro`: lioz plinth courses, bay pilasters,
  corner quoins and sill panels on the plain faces and dentils
  under the eave course on the east front faces (trim only, so
  the Round 10 recess count of 24 is unchanged), plus string
  course and corbel panels on the bell towers recessed into the
  tower faces. [Reference](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=73245)
- `torre-do-relogio-albufeira`: iron corner pilasters below the
  dial band, segmented string courses between the shaft lights
  and dentils under the crown band on the clock stage (near
  tier; no new dark openings, so the Round 8 dark count of 8 is
  unchanged). [Reference](https://www.cm-albufeira.pt/monumentos/torre-do-relogio)

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 25–28 readings above. No registry,
survey ring, placement or registered height changes; the earlier
detail is retained underneath every addition. Plan bounds and tops
are unchanged for seven models; São Lourenço's side window sills
grow the bounds by at most 0.22 m.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| palacio-fialho | 8431/4171/112 → 10335/4251/112 | 4/4/3 → 4/4/3 |
| santuario-do-senhor-jesus-da-piedade | 4363/2701/332 → 4873/2853/332 | 6/6/5 → 6/6/5 |
| farol-de-alfanzina | 4921/2393/798 → 5802/2393/798 | 11/11/10 → 11/11/10 |
| igreja-de-sao-lourenco-almancil | 2527/1319/1155 → 3127/1319/1155 | 17/14/10 → 17/14/10 |
| igreja-de-santo-antonio-lagos | 1969/1557/1174 → 2355/1621/1174 | 12/12/9 → 11/11/9 |
| igreja-da-misericordia-de-tavira | 4032/2711/1328 → 4295/2804/1328 | 15/15/13 → 15/15/13 |
| igreja-do-carmo-faro | 6101/4277/2491 → 7037/4569/2491 | 16/16/15 → 16/16/15 |
| torre-do-relogio-albufeira | 3499/2011/1131 → 4029/2011/1131 | 11/11/8 → 11/11/8 |

The largest increase against the pre-round base is 23.7% (São
Lourenço high near tier); every tier at every preset stays within
+25%, far tiers are identical, and the two Round 28 models
(Fialho, Piedade) also stay inside their R28 caps. Pre-round
budgets are frozen in `test/landmarks-sul/ember-r10-before.json`;
a repeat of the scan changed exactly these eight rows.

The [eight poses](../../../tools/qa/cameras/ember-sul-r10.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.3–34.9 m from
their models (test-measured clearances), pass `pose-check` 8/8 and
frame the full model in the test. Regenerate with
`node test/landmarks-sul/ember-r10-cameras.mjs tools/qa/cameras/ember-sul-r10.json`.

Verification (each file in its own process, no skips):

```powershell
node --test test/landmarks-sul/ember-r10.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345.test.js       # 9/9
node --test test/landmarks-sul/w345-r4.test.js    # 7/7
node --test test/landmarks-sul/w345-r10.test.js   # 7/7
node --test test/landmarks-sul/w345-r28.test.js   # 9/9
node --test test/landmarks-sul/ember-r9.test.js   # 9/9
node --test test/landmarks-sul/w345-r8.test.js    # 5/6, see below
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node --test test/landmarks-sul/w345-r24.test.js   # 3/4, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r10.json  # 8/8 clean
```

The opening-count rounds pass for these models (R4 Alfanzina 43
glass, R10 Carmo 24 and Santo António 2 dark, R8 Misericórdia 15
azulejo and Torre do Relógio 8 dark in a filtered 2/2 run). The
full R8 file still stops at the pre-existing Ember round 6
`convento-da-conceicao-beja` stop, untouched here. R12 still
fails only `torre-do-esporao`. The R24 audit filtered to these
eight models is clean (no slivers, footing or top failures); the
full `w345-r24.test.js` still stops first at
`mesquita-igreja-de-mertola`. No browser, rebake, commit, full
suite or benchmark. Integrated visual review remains with the
architect.

### Integration requests

Wire `ember-r10-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
R23 cap check applies the +25% ceiling to `farol-de-alfanzina`,
`igreja-de-sao-lourenco-almancil`, `igreja-de-santo-antonio-lagos`,
`igreja-da-misericordia-de-tavira`, `igreja-do-carmo-faro` and
`torre-do-relogio-albufeira`; `palacio-fialho` and
`santuario-do-senhor-jesus-da-piedade` already sit inside their
Round 28 caps. The outstanding Ember round 3 items above (R24
caps for `coreto-manuel-bivar`, `estacao-ferroviaria-de-faro` and
`torre-do-esporao`, and the Esporão R12 containment failure), the
Ember round 6/7/8/9 wiring and the R8/R9/R11 opening-model stops
from Ember rounds 5/6 remain for the integrator. No registry,
survey, tile or digest changes.

### Enum requests

None.

### Ember round 11

Selection reran the Round 25 density scan (`w345-r25-scan.mjs`, High,
near triangles per square metre of projected coverage) over all 154
registered models. Screened out, following Rounds 25–28 and Ember
rounds 1, 3, 5, 6, 7, 8, 9 and 10: bridges, viaducts, dams,
aqueducts, rail, road and pier structures (including
`estacao-ferroviaria-de-evora`), natural cliffs, rocks, arches,
beaches and springs (including `fontes-de-alte`, whose surveyed
extent is 419 m), wall circuits and fortification, castle, campus,
square or village ensembles whose plan extents cannot fill the
frame from a 30–60 m pose, dedicated rebuilds, sub-10 m² monuments,
and every model changed in Ember rounds 1, 3, 5, 6, 7, 8, 9 or 10.
Models already at an exact recorded cap were also passed over:
`igrejas-do-castelo-de-tavira`, `arco-da-vila` (also a street gate),
`ermida-de-sao-bras-evora`, `torre-de-estremoz`, `torre-de-beja`
and `porta-nova-faro` sit at their R23 exact budgets (and their R24
baselines), so adding triangles would break those tests with no
wiring path short of a new cap. The eight survivors, in scan
order, add a further detail layer on top of the preserved earlier
polish work:

| Scan rank | Model | Density before |
| ---: | --- | ---: |
| 118 | palacio-de-dom-manuel | 10.126 |
| 125 | farol-da-ponta-do-altar | 11.433 |
| 128 | misericordia-de-beja | 12.148 |
| 129 | farol-da-ponta-da-piedade | 12.223 |
| 130 | capela-dos-ossos-faro | 12.748 |
| 132 | mercado-de-escravos-lagos | 13.503 |
| 138 | farol-do-cabo-de-santa-maria | 14.880 |
| 146 | fonte-do-giraldo | 45.110 |

Changes (far tiers unchanged; recessed panels sit inside the
surveyed faces and no new dark/glass openings were added on the
Round 4/7/9/10 opening-count models):

- `palacio-de-dom-manuel`: lioz plinth course under the ground
  gallery, segmented pilasters between the upper sash bays and
  corner quoins on the long faces, sill panels under the short-face
  lights, a dentil row under the top course on the long faces, and
  string courses at the turret and lantern bases (all trim recessed
  into the white faces, sized to stay inside the Round 28 caps).
  [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70226)
- `farol-da-ponta-do-altar`: red plinth and string courses, a sill
  panel and flanking dentils on the tower shaft, and a plinth
  course with sill panels under the keepers' windows on the long
  quarters faces (trim only, so the Round 7 glass count of 20 is
  unchanged). [AMN](https://www.amn.pt/DF/Paginas/FaroldaPontadoAltar.aspx)
- `misericordia-de-beja`: ground-floor lights under the upper bays
  on the blank side and rear faces, with plinth courses, sill
  panels and bay pilasters; segmented plinth panels, door-flanking
  pilasters and front-light sills on the loggia front.
  [Reference](https://www.visitportugal.com/pt-pt/NR/exeres/7418146A-A56D-466D-9113-D7064232BF7C)
- `farol-da-ponta-da-piedade`: sill panels under every keepers'
  window and a dentil row clear of the window lips on the ochre
  quarters; the plain tower box rebuilt as recessed ochre faces
  (white blind panel per face) in one masonry batch with the
  existing white gallery band, dropping two draws. Trim only, so
  the Round 4 glass count of 18 is unchanged.
  [AMN](https://www.amn.pt/DF/Paginas/FaroldaPontadaPiedade.aspx)
- `capela-dos-ossos-faro`: lioz plinth courses on the plain faces,
  bay pilasters on the long side faces and dentils on the chapel
  front clear of the plaque and lozenges. Trim only, so the
  Round 10 recess count of 1 is unchanged.
  [Reference](https://www.faroportugaltourism.com/turismo/guia/igreja-do-carmo-capela-dos-ossos.html)
- `mercado-de-escravos-lagos`: lioz plinth course on every upper
  face, sill panels under the lit bays, bay pilasters and dentils
  under the top course on the lit faces. Trim only, so the
  Round 9 dark count of 12 is unchanged.
  [Reference](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70931)
- `farol-do-cabo-de-santa-maria`: granite sill panels under every
  quarters window and every shaft light, and a dentil row under
  the quarters eave course clear of the window lips. Trim only,
  so the Round 4 glass count of 55 is unchanged.
  [AMN](https://www.amn.pt/DF/Paginas/FaroldeSMaria.aspx)
- `fonte-do-giraldo`: marble dentil blocks under the basin rim
  lip, bronze struts under the eight spout masks and bronze studs
  on the rim above the dentils (existing marble/bronze batches;
  far tier unchanged).
  [Reference](https://www.visitportugal.com/pt-pt/NR/exeres/7418146A-A56D-466D-9113-D7064232BF7C)

Counts, spacing and depths are interpretations at street scale from
the surveyed plans and the Round 4/7/9/10/17/19/28 readings above.
No registry, survey ring, placement or registered height changes;
the earlier detail is retained underneath every addition. Plan
bounds and tops are unchanged for all eight models.

| Model | Triangles High near/middle/far before → after | Draws before → after |
| --- | --- | --- |
| palacio-de-dom-manuel | 7285/4545/129 → 9018/5434/129 | 4/4/2 → 4/4/2 |
| farol-da-ponta-do-altar | 2238/952/174 → 2768/1080/174 | 8/8/7 → 8/8/7 |
| misericordia-de-beja | 4264/1854/564 → 4928/2260/564 | 8/8/6 → 8/8/6 |
| farol-da-ponta-da-piedade | 3039/1524/762 → 3714/1842/762 | 12/12/10 → 10/10/10 |
| capela-dos-ossos-faro | 588/256/90 → 725/304/90 | 5/5/3 → 5/5/3 |
| mercado-de-escravos-lagos | 1914/1214/623 → 2343/1390/623 | 8/8/7 → 8/8/7 |
| farol-do-cabo-de-santa-maria | 6127/3557/1766 → 7290/3909/1766 | 12/12/11 → 12/12/11 |
| fonte-do-giraldo | 4542/2982/2150 → 4990/3206/2150 | 9/9/8 → 9/9/8 |

The largest increase against the recorded pre-round bases in
`ember-r11-before.json` is 23.8% (Palácio de Dom Manuel near tier,
also inside its Round 28 cap of 9943); every tier at every preset
stays within +25% of its recorded base, far tiers are identical,
and no model gains a draw (Piedade drops two). None of the eight
models is in the R23 fortification list, so the R23 audit is
unaffected.

The [eight poses](../../../tools/qa/cameras/ember-sul-r11.json) use
absolute altitudes, time 15 on 2026-06-21, sit 30.0–33.6 m from
their models (test-measured clearances), pass `pose-check` 8/8 and
frame the full model in the test, except the ossuary chapel,
the Lagos slave market and the Giraldo fountain, which cannot
reach the framing size threshold at 30 m and are asserted centred
and visible, as with the earlier bandstands. Ground trees overlap
the Piedade subject bounds from every clear approach; that pose
is accepted on its clean pose-check. Regenerate with
`node test/landmarks-sul/ember-r11-cameras.mjs tools/qa/cameras/ember-sul-r11.json`.

Verification (each file in its own process, no skips; the full
suite was not run, per the architect's batching instruction):

```powershell
node --test test/landmarks-sul/ember-r11.test.js   # 9/9
node --test test/landmarks-sul/index.js           # 163/163
node --test test/landmarks-sul/w345-r28.test.js   # 9/9
node --test test/landmarks-sul/w345-r7.test.js    # 6/6
node --test test/landmarks-sul/w345-r4.test.js    # 7/7
node --test test/landmarks-sul/w345-r9.test.js    # 4/6, see below
node --test test/landmarks-sul/w345-r10.test.js   # 7/7
node --test test/landmarks-sul/w345-r17.test.js   # 8/8
node --test test/landmarks-sul/w345-r19.test.js   # 8/8
node --test test/landmarks-sul/w263.test.js       # 9/9
node --test test/landmarks-sul/wave8.test.js      # 5/5
node --test test/landmarks-sul/w345-r12.test.js   # 30/31, see below
node --test test/landmarks-sul/w345-r23.test.js   # 50/64, see below
node --test test/landmarks-sul/w345-r24.test.js   # 3/4, see below
node tools/qa/pose-check.mjs tools/qa/cameras/ember-sul-r11.json  # 8/8 clean
```

Before these edits `w345-r24.test.js` already failed 3/4, stopping
at `mesquita-igreja-de-mertola` against its exact baseline; it
still fails 3/4, now stopping first at `fonte-do-giraldo` (early
in the baseline order), pending the wiring below. The opening
rounds for these eight models pass (R4 Santa Maria 55 glass and
Piedade 18, R7 Altar 20, R9 Escravos 12 dark, R10 Ossos 1 dark);
the R9 file still fails only the pre-existing Ember round 6 stops
at `se-de-portalegre` and `se-de-faro` (counts unchanged here).
R23 still fails only the fourteen pre-existing Ember stops from
rounds 1, 3, 6, 7, 9 and 10; none of this round's models is in its
list. R12 still fails only `torre-do-esporao`. No browser, rebake,
commit, full suite or benchmark. Integrated visual review remains
with the architect.

### Integration requests

Wire `ember-r11-before.json` into the R24 caps in
`test/landmarks-sul/w345-r24.test.js` exactly as Ember round 1
(import the fixture and add it to the `polishCaps` list), so the
exact-baseline audit applies the +25% ceiling to
`farol-da-ponta-do-altar`, `misericordia-de-beja`,
`farol-da-ponta-da-piedade`, `capela-dos-ossos-faro`,
`mercado-de-escravos-lagos`, `farol-do-cabo-de-santa-maria` and
`fonte-do-giraldo`; `palacio-de-dom-manuel` already sits inside
its Round 28 cap. The outstanding Ember round 3 items above (R24
caps for `coreto-manuel-bivar`, `estacao-ferroviaria-de-faro` and
`torre-do-esporao`, and the Esporão R12 containment failure), the
Ember round 6/7/8/9/10 wiring and the R8/R9/R11 opening-model
stops from Ember rounds 5/6 remain for the integrator. No
registry, survey, tile or digest changes.

### Enum requests

None.
