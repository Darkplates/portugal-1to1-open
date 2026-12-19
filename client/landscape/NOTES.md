# W21 — Landscape and biomes

The worker reads PTT1 terrain, landcover, areas and lines. The renderer adds biome-specific ground
detail and 17 families of procedural scatter. It follows mapped parcel boundaries, skips holes, and
reserves mapped road, building and tree locations. The source geometry remains in zone metres.

| Region | Landscape treatment |
|---|---|
| Douro | Vine rows on gentle ground, schist retaining faces and planted terrace treads on steep vineyards, and warm limewash for eligible mapped quintas. |
| Minho | Granite field walls, high ramadas and lower bardos, sparse galaico-minhoto granaries on suitable field corners, maize, pine and eucalyptus. |
| Trás-os-Montes | Chestnut and almond groves, February–March almond blossom, schist field walls and short upland scrub. |
| Beiras | Aligned pine and eucalyptus blocks, subtle dark woodland variation, stronger treatment for labelled burns, heather and broom near Serra da Estrela, and larger granite boulders around Monsanto. The glacial valley profile comes from the DEM. |
| Ribatejo and Oeste | Lezíria fields and seasonal flooded rice shading, aligned pear orchards and vineyards, tunnel greenhouses where indicated, and retention of W05 greenhouse footprints. |
| Alentejo | Spaced cork and holm oaks, green winter and golden summer grass, grain harvest, traditional and Alqueva hedgerow olives, stone walls and limewashed mapped montes. |
| Algarve | Carob, almond, fig and orange orchards, sandy and ochre cliff strata, dunes, and Ria Formosa marsh and reflective salt-pan shading over mapped areas. |
| Atlantic coast | Marram on low stabilised sand, maritime pine behind dunes, and layered exposed coastal rock. |
| Madeira | Contour-led poios, banana plants, dark humid laurel stands and narrow open levadas along mapped canal lines. |
| Azores | Summer-flowering hydrangea hedges, basalt walls and small cross-partitioned vineyard currais on low Pico. Baked lake and terrain geometry supply the real crater lakes. |

## Public interfaces

```js
// build.js, worker-safe
build(tile, opts = {}) // {} or { data: LandscapeTile }
styleRuralBuildings(tile, biome = biomeAtTileCentre) // tile or shallow copy with eligible building finishes
// opts accepts level and a named BIOME override (used by the synthetic preview).
// Optional tile.landscape.byId[id] is a record supporting crop, trees, produce, species and name strings.

// plugin.js
createLandscapePlugin() // { id: 'landscape', order: 30, init, onTileAdded, onTileRemoved, update, selftest, dispose }
planScatter(entries, observer, qualityName, catalogue) // { groups, triangles, count, draws }
// entries is an Iterable<LandscapeTile>; observer is { zone, e, n, h }; catalogue is modelData().
// The default export is an instance for the W26 loader.

// Services installed by init(ctx)
ctx.services.landscapeMaterial.apply(material, data) // () => void, releases the mask and restores the compile hook
ctx.services.landscapeMaterial.isApplied(material) // boolean
ctx.services.landscape.stats() // { count, draws, triangles }

// biomes.js
biomeAt(zone, e, n, coastal = false) // { biome, lon, lat, estrela, monsanto, alqueva, leziria, pico, border }
coverFor(lc, region, height, slope, id, hint = '') // COVER id; slope is rise/run, hint is lower-case and accent-folded
seasonState(season) // { dry, leaves, autumn, almond, hydrangea, harvest }, normalized intensities
```

`LandscapeTile` is the worker value passed as `payload.plugins.landscape`. It contains
`{ zone, level, originX, originY, size, biome, side, mask, groups }`. The south-first `Uint8Array`
`mask` stores the baked LC, W21 surface type, row-axis angle in units of π/255,
and row phase in units of the row spacing divided by 255 in one byte each. It is empty when there is no ground
treatment. Mask widths are 128 at L0, 64 at L1 and 32 at L2/L3.

`groups` contains `{ model, values: Float32Array }` batches. Each ten-float entry carries
`[x, h, z, yaw, sx, sy, sz, variant, variation, grade]`. X and Z are tile-local Three.js
coordinates. H is absolute. Yaw measures the rotation of the model X axis towards north, and
grade is rise/run along that axis. L0 supplies instance candidates with a cap of 4,608 per tile.
L1–L3 supply the surface treatment. The plugin joins L0 instances from visible tiles into a
single scene-wide draw per active model family, updates selection after 16 m of camera motion or
a tile or quality change, and places the shared scene group through the floating origin.

| Preset | Triangle cap | Distance multiplier |
|---|---:|---:|
| Low | 28,000 | 0.62 |
| Medium | 75,000 | 0.83 |
| High | 150,000 | 1.00 |
| Ultra | 265,000 | 1.30 |

The renderer applies distance thinning and counts triangles from the actual model topology.
Seventeen batches bound the main-pass scatter draw count. Scatter receives shadows and omits the
shadow-caster pass. W12's sky material service supplies aerial perspective, fog and cloud shadows
when loaded. W06 continues to provide the baked colour map, terrain triangles and UVs. W21's patch
adds sampled row and soil variations, aspect-sensitive drying, slope rock, strata, wet fields and
filtered normal relief. Season and wetness use shared uniform references.

## Run

```powershell
node --test test/landscape/
node client/landscape/audit.mjs
node client/landscape/audit.mjs --bake
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/landscape/preview.html`. The basic preview starts in the Douro and
provides a biome switcher, season slider, quality selector and orbit controls. Append `?tiles=1`
for a baked Lisbon tile. Optional `x` and `y` select mainland L0 tile coordinates. Append
`?selftest=1` for render checks over the ten synthetic scenes. Combine both flags to include the
baked tile before the synthetic scenes. The application logs `SELFTEST OK` after the passes and
reports shader/link errors through the r170 WebGL debug callback.

The audit streams one local OSM L2 bucket per research location and reads the colocated DEM.
With `--bake` it bakes nearby L0 tiles through the regular pipeline in memory, round-trips PTT1
and counts emitted scatter. It writes no files. The two optional positional arguments are the
feature and terrain directories.

## Validation

- Node 24.19.0. All 10 landscape tests pass. They cover the actual W26 worker payload and
  transferables, W06 and W12 shader hook composition, terrain resource lifetime, rebasing,
  determinism, exact row bearings and phase, holes, signed tile coordinates, matched contour
  endpoints, seasonal transitions, safe empty and invalid inputs, and the scatter budget.
- The high-quality nine-tile Minho ring admitted **3,560 instances, 7 scatter draws, and
  149,990 triangles**. Individual model topologies range from 4 to 190 triangles. The fixture
  counts are based on geometry submitted for rendering, including foliage that the vertex shader
  collapses seasonally. Frustum culling can reduce actual submitted batches further.
- The engine, ground and landscape suites passed **51 of 51** when run with
  `--test-concurrency=1`. The W06 p95 timing assertion was sensitive to concurrent test load.
  One parallel run measured **34.60 ms** and failed the 30 ms limit. The sequential run
  measured **10.45 ms** at p95.
- The source audit processed **48,974 unique records within the ten sampled buckets** and
  **71 baked L0 tiles**. The six Douro tiles produced 10,456 retaining sections and 6,981 vine
  instances before runtime LOD. In Madeira six tiles produced 1,011 retaining sections and
  68 levada sections. The Azores upland sample omitted the coastal currais covered by the
  synthetic test.
- W09 served both preview URL modes, four sampled modules and the baked Lisbon L0 binary on
  loopback with HTTP 200. The decompressed tile at `(0, -180, -202)` was **74,524 bytes** with
  **85 buildings, 16 areas and one scatter batch**. This verifies HTTP and the binary consumer.
- The shader changes were checked against the pinned r170 chunks and exercised through the
  compile hooks under Node. Live WebGL compilation, the visual pass and the 1440p GPU frame-rate
  target remain to be verified in the browser.

Worker CPU measurement used 12 warm-ups and 35 timed builds per synthetic L0 case. Bytes
measure the mask and packed instance arrays. The selection measurement covers ranking and
triangle admission and excludes GPU upload.

| Case | Candidates | Bytes | Median ms | p95 ms |
|---|---:|---:|---:|---:|
| Douro | 4,603 | 249,656 | 5.999 | 7.339 |
| Madeira | 3,839 | 219,096 | 8.150 | 9.590 |
| Minho | 3,722 | 214,416 | 3.225 | 3.834 |
| Azores | 2,143 | 151,256 | 2.203 | 3.626 |
| High-quality selection, nine Minho tiles | 3,560 admitted | — | 0.943 | 1.303 |

## Limits and integration requests

- The PTT1 codec lacks most crop, species, burn history and cultivation tags, and coarse levels
  carry raster landcover only. Representative crops, sparse unclassified rural cover and
  dry-season palettes are inferred where necessary. Weathering and Beiras forest darkening are
  appearance treatments. The engine can pass surviving raw field hints as
  `tile.landscape.byId` before invoking the worker for more precise attribution.
- Terrace cross sections add a narrow level tread and retaining face to the existing terrain.
  The ground underneath, collision and water network use the baked DEM. Coarse contour effects
  use the absolute 4 m elevation increment. Row direction can change between fragments whose
  longest surviving parcel edges differ. For a strict seam through such parcels, W04 would need
  to carry the original pre-clipping bearing. Provisional small field walls and granaries are
  scenic inferences in eligible parcels. Existing mapped buildings remain under W05.
- **W26** already passes `payload.plugins.landscape` to the main plugin. The plugin wraps visible
  terrain materials, including those already patched by W12, and restores them on removal.
  A ground factory can use the service directly on a tile-owned material by calling
  `ctx.services.landscapeMaterial.apply(material, payload.plugins.landscape)` and calling the
  returned release function before retiring it. Sea and urban-only masks can be skipped.
- **W26** can opt into the additional limewash by passing the result of
  `styleRuralBuildings(renderTile)` to `buildBuildings` for loaded W21 sessions. The helper
  preserves explicit colours, mapped footprints and elevations, and affects only eligible
  rural buildings named Quinta or Monte in the corresponding regions. The preview exercises
  this path. The current engine worker invokes W05 directly.
- **W08/W26** can coordinate the mapped plantation and grove scatter. W21 avoids explicit tree
  point cells. W08's generic background populations can still overlap the instanced groves.
- **W06** `WATER_FRAGMENT` in `client/ground/materials.js` uses `sky` in its Fresnel mix with
  no declaration in the GLSL string. Define the reflected sky colour before the mix or take it
  from the sky service. The standalone preview uses W06's water geometry with a standard
  material. This shader is outside W21 ownership.
- Surface and model ids are private to the W21 payload. No shared enum changes are needed.

## Research and provenance

- Douro — the mapped valley paired with UNESCO's account of schist retaining walls and
  historical one- and two-row socalcos informed the contour treatment. [Alto Douro Wine Region](https://whc.unesco.org/en/list/1046/)
- Minho — Vinho Verde's commission documents granite-supported ramadas and distinct bardos.
  The heritage inventory describes the raised, ventilated granite granary at Soajo. [Vinho Verde training systems](https://portal.vinhoverde.pt/pt/a-vinha/implantacao/sistemas-de-conducao/) · [Espigueiros do Soajo](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74703)
- Trás-os-Montes — the regional university and polytechnic document chestnut groves and
  the February–March bloom window. [Regional landscape and groves](https://bibliotecadigital.ipb.pt/server/api/core/bitstreams/38fe9e9d-685f-4bd1-9c78-afc05461511f/content) · [Almond phenology](https://bibliotecadigital.ipb.pt/server/api/core/bitstreams/290443ee-78f6-4f02-abc1-5a1f07fddfa4/content)
- Beiras — mountain broom, heath and exposed granite follow habitat descriptions. The near
  glacial U-profile is DEM-derived. [Serra da Estrela habitats](https://www.icnf.pt/api/file/doc/dac89634fa18a388) · [Zêzere glacial valley](https://www.visiteserradaestrela.pt/pt/pois/vale-glaciar-do-zezere) · [Monsanto granite inselberg](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/)
- Ribatejo and Oeste — regional agriculture describes the importance of rice and horticulture in
  the Tagus plain, and EU documentation places Pera Rocha in the western orchards. [CCDR regional plan](https://www.ccdr-lvt.pt/wp-content/uploads/2023/10/PRA_LVT_V2019_2030-FogosRurais.pdf#page=11) · [Pera Rocha do Oeste PDO](https://agriculture.ec.europa.eu/farming/geographical-indications-and-quality-schemes/geographical-indications-food-and-drink/pera-rocha-do-oeste-pdo_pt)
- Alentejo — Serpa's open montado and EDIA's distinction between vase and hedgerow olive
  systems informed tree spacing and the Alqueva contrast. [FAO Montado da Serra de Serpa](https://www.fao.org/giahs/giahs-around-the-world/portugal-montado-serpa) · [EDIA Alqueva agriculture yearbook](https://www.edia.pt/wp-content/uploads/2023/03/Anuario_Agricola_Alqueva_2022.pdf#page=121)
- Algarve and the coast — dry orchards, citrus, salt pans, salt marsh, sandy strata and the
  planted maritime-pine belt drive separate surface choices. [Algarve agricultural landscapes](https://www.drapalgarve.gov.pt/images/AG47_dossier_agro-eficiente.pdf) · [Ria Formosa habitats](https://www.icnf.pt/api/file/doc/52b45964168047e8) · [Falésia strata](https://geoparquealgarvensis.pt/explorar-e-conhecer/sitios-geologicos/item/1130-praia-da-falesia) · [Pinhal de Leiria and marram](https://www.icnf.pt/api/file/doc/1856f0e030a17479)
- Madeira — the official production regulation connects banana parcels with poios and irrigation;
  mapped canal geometry follows the Levadas described in the forest listing. [Madeira banana production regulation](https://joram.madeira.gov.pt/joram/2serie/Ano%20de%202020/IISerie-230-2020-12-09.pdf#page=16) · [Laurisilva of Madeira](https://whc.unesco.org/en/list/0934/)
- Azores — rough black basalt and low enclosed parcels identify Pico vineyard country. Hydrangea
  boundaries and the water-filled volcanic depressions follow island and geopark descriptions.
  [Pico vineyard landscape](https://whc.unesco.org/en/list/1117) · [Faial field boundaries](https://mi.visitazores.com/en/content/faial) · [Sete Cidades caldera](https://dev.azoresgeopark.com/geossitio/caldeira-do-vulcao-das-sete-cidades/)
- Shader integration references. [Three.js r170 normal chunk](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderChunk/normal_fragment_begin.glsl.js) · [Three.js r170 program diagnostics](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLProgram.js)

## Wave 5

- Refined the Douro vineyard contours and aligned the vine placement to the uphill treads.
  Beira schist vineyards use the same DEM contours. Upland Beiras and Trás-os-Montes have field
  walls, chestnut groves and heath. The Algarve uses light limestone edges around dryland and
  irrigated orchards. Named quintas continue through the existing building pipeline.
- Open montado uses a 22 m world-aligned jittered lattice. The understorey turns gold in summer.
  Cork oaks have red-brown lower trunks and a seeded, off-white harvest-year digit. Holm oaks
  share the broad silhouette and use plain bark. A named harvest date is unavailable in PTT1.
- Minho maize parcels can carry granite wall sections, vineyard pergolas and vines trained up
  trees along their edges. Eucalyptus and cryptomeria use separate meshes from maritime pines.
  Eucalyptus has a pale trunk with peeling strips, and cryptomeria uses layered tapered crowns.
- The Tagus and Mondego plains use a flat-field test for seasonal rice paddies. The salinas
  mask shades rectangular brine compartments and dykes, with salt mounds instanced at selected
  dyke intersections. Existing water classes, holes and built surfaces retain priority.
- Madeira has tighter poio contours and infers bananas on Madeira Island below 300 m. Named
  crops take priority. Laurel forest uses altitude and cover. Open levadas use mapped canal
  geometry, plus named stream and drain features, even alongside a footpath.
- Azorean pasture retains basalt walls and summer hydrangeas. Cryptomeria uses baked conifer
  classes and a regional upland mixed-forest fallback. Pico's currais use the existing landmark
  model. The landscape worker contributes a dark ground treatment and keeps mapped walls
  outside the landmark's source parcel.

The inputs and modelled forms are documented in [RESEARCH.md](RESEARCH.md).

### Interfaces and verification

`build(tile, opts = {})`, `createLandscapePlugin()` and `planScatter(entries, observer, qualityName,
catalogue)` keep their existing signatures. `seasonState(season)` also returns `riceFlood`,
`orangeBlossom` and `saltHarvest` in the range 0–1. Both shaders derive their curves from
`SEASON_WINDOWS` and read the engine's existing `uSeason` uniform. The packed instance
stride and four-byte mask layout are unchanged. The new families use private payload IDs
and at most one main-pass draw per active family across visible tiles.

```powershell
node --test --test-concurrency=1 test/landscape/
node --test --test-concurrency=1 test/landscape/ test/engine/ test/ground/ test/shared/
node client/landscape/shader-smoke.mjs
node client/landscape/measure.mjs
node server/server.mjs --port 0 --tiles data/tiles-v2
```

The preview accepts `?selftest=1`. To inspect a baked island tile, use
`/landscape/preview.html?tiles=1&zone=3&x=-120&y=-13` on the selected server port.
The benchmark accepts an alternate tiles directory as its first argument.

- Node 24.19.0 passed 14 landscape tests and 91 combined landscape, engine, ground and
  shared tests. The nine-tile Minho ring admitted 3,506 instances in 8 scatter draws for
  149,988 triangles under the 150,000 High cap.
- The two material hooks compiled and linked as GLES 3 shader pairs in ANGLE D3D11 on an
  RTX 5080 using a minimal standard-material fixture. The harness uses installed DLLs and
  starts no browser. The browser check used the isolated QA launcher for both Edge and
  Chrome. Windows denied their GPU processes with `0xC0000022`, and the launcher cleaned
  both profiles. Full Three.js rendering, visual comparison and GPU frame time remain open.
- An ephemeral loopback game server returned 200 for the preview and both selected L0
  binaries. The Faial and Aveiro binaries decoded to 54,912 and 53,740 bytes respectively and
  produced cryptomeria and salt mound batches through the worker builder.

### L0 measurements

Measured on 4 December 2026 at approximately 15:15 WET with Node 24.19.0 while Wave 4
and Wave 5 work was in progress. Both code versions used the same `data/tiles-v2` and
synthetic fixtures. The baseline uses the six relevant landscape modules from `0b8c4ab`.
CPU p95 uses 25 worker-builder calls per tile following 10 warm-ups. The High camera is
at tile centre, 35 m above terrain. Triangles and draws count only the landscape scatter
plan before frustum culling. The shader modifies the existing terrain draw. The game date
changes appearance and plant geometry in the shader. The submitted topology and these
counts are independent of game date or light, including for the preview's 7 July case.

| Baked L0 site (zone/x/y) | Triangles before → after | Draws before → after | Worker p95 ms before → after |
|---|---:|---:|---:|
| Douro (0/95/331) | 50,740 → 50,372 | 2 → 2 | 23.21 → 18.16 |
| Minho (0/-22/478) | 41,572 → 41,539 | 4 → 6 | 19.49 → 14.89 |
| Trás-os-Montes (0/215/452) | 76,140 → 79,506 | 2 → 3 | 3.56 → 3.41 |
| Beiras (0/70/138) | 76,752 → 76,752 | 1 → 1 | 2.40 → 1.84 |
| Centro litoral (0/-124/14) | 149,976 → 149,976 | 1 → 1 | 11.15 → 3.94 |
| Alentejo (0/61/-307) | 95,928 → 43,956 | 1 → 1 | 2.30 → 2.01 |
| Algarve barrocal (0/-8/-529) | 149,940 → 149,985 | 2 → 3 | 5.50 → 4.23 |
| Ribatejo (0/-99/-142) | 36,180 → 36,720 | 1 → 1 | 7.98 → 8.16 |
| Baixo Mondego (0/-88/109) | 38,682 → 38,682 | 1 → 1 | 11.95 → 9.34 |
| Aveiro salinas (0/-90/214) | 0 → 840 | 0 → 1 | 2.21 → 1.26 |
| Ria Formosa salinas (0/23/-573) | 0 → 1,560 | 0 → 1 | 2.13 → 2.04 |
| Castro Marim salinas (0/119/-532) | 40 → 160 | 1 → 2 | 4.91 → 3.28 |
| Madeira poios (1/-61/-34) | 3,951 → 8,325 | 2 → 2 | 3.95 → 2.75 |
| Madeira Laurisilva (1/-59/-20) | 74,004 → 74,466 | 3 → 3 | 11.55 → 4.60 |
| Faial pasture (3/-124/-14) | 44,660 → 71,902 | 2 → 3 | 8.77 → 6.48 |
| Faial forest (3/-120/-13) | 149,976 → 149,973 | 2 → 2 | 13.29 → 7.22 |
| Pico currais (3/-91/-30) | 149,994 → 126 | 2 → 1 | 12.68 → 2.70 |

Ribatejo's sample has 6,447 rice cells, up from 2,926. The Baixo Mondego sample has
3,680, up from zero. The three salina tiles emitted 28, 52 and 4 salt mound candidates.
Mapped levada sections at the Laurisilva site rose from 18 to 42. The Pico figures exclude
the separately rendered landmark. The synthetic Centro litoral scene, which includes
eucalyptus alongside pines, measured 74,362 → 80,582 triangles in 4 → 4 draws.
The synthetic Beiras scene with mixed terrain and fields measured 86,364 → 92,939
triangles in 4 → 5 draws.

### Limits

- Pond compartments, retaining faces, field walls and crop marks represent plausible
  layouts. The DEM and baked boundaries govern their placement. Ponds are terrain shading
  and do not change collision, hydrology or measured water depth.
- Rice, holm oak, chestnut, banana and cryptomeria may be inferred when PTT1 carries
  a general landcover class. An explicit name or optional `tile.landscape.byId` hint
  improves attribution. Ordinary forests retain their existing render path.
- A clipped parcel can present a different longest surviving edge on the next tile.
  The original bearing would improve continuity where both tiles render the same salt pans
  or planted rows. Steep terraces visually sit over the terrain and use its collision.

### Integration requests

Preserve original parcel bearing and crop or species hints in a future bake if the source
provides them. Existing tiles and the current worker and plugin interfaces are supported.

### Enum requests

Add dedicated rice, holm oak and irrigated arable landcover classes when the crosswalk can
carry these labels end to end. Pending those classes, the renderer uses the existing
farmland and forest classes with regional heuristics. The renderer's own IDs remain private.

## Wave 7

The worker uses `area.angleByte ?? field.angleByte` for both the terrain mask and planted
instances. The existing phase still comes from the signed parcel ID. A regression test
round-trips an east–west bearing of zero through PTT1 on two fragments with different
longest edges across a negative tile seam. Both sides use the same world-space grid.
Older tiles use the original geometric inference.

Audited legacy dry-stone ways travel in separate worker groups with a signed
`lineId`. The landscape plug-in refreshes scatter when the heritage service or its
revision changes, and reads one zone mask per plan. It still draws one batch per
selected model family. Mapped walls reserve their cells even when a model masks their
instances. City curtains recognised by the native marker or the legacy height index
reserve their cells and render through heritage. Silves uses this path on v3.

### Interfaces and verification

```js
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
// heritage is the optional main-thread service with maskedLineIds(zone) -> Set<number>.
// LandscapeTile.groups entries are now { model, values: Float32Array, lineId?: number }.
styleRuralBuildings(tile, biome = biomeAtTileCentre) // tile or render-only shallow copy
```

The building preparation hook also calls the heritage renderer's Muro da Ribeira
footprint preparation. It applies before the base worker emits the building meshes,
including staged loads. See [Heritage NOTES](../heritage/NOTES.md#layered-ribeira-wall).

```powershell
node --test test/landscape/ test/heritage/
```

Node v24.19.0 passed all 34 focused tests in 1.007 s. The stationary-camera lifecycle
test observed two legacy wall instances before the model mounted, one while mounted,
and two after removal. A signed ID with the opposite sign remained visible, and the
masked field edge stayed reserved. The nine-tile synthetic Minho High plan remained
at 3,506 instances, eight draws and 149,988 triangles. Legacy Lisbon tiles still
decode and build. Browser startup was blocked before launch by Win32_Process access
in the isolated QA helper. The visual pass and GPU times remain pending.

The 54 repository test entry points produced 1,266 passes, 18 failures outside W64
and one skip. See [Heritage NOTES](../heritage/NOTES.md#wave-7) for failure details.

### Integration requests

The parcel-bearing and heritage masking requests are implemented. The engine's
existing landscape preparation hook supplies the Ribeira render geometry. If that
hook changes, keep the wall preparation in the base-building path so it applies
before staged extensions. Standalone runs that disable landscape use the underlying
baked building mesh. Crop and species source hints remain an optional bake extension.

### Enum requests

None for Wave 7.

## Wave 9

The rounded Piedade headland came from the terrain mesh. The Wave 8 landmark
contains four detached formations. The landscape scatter added individual
boulders, including 277 candidates in the three affected Piedade control tiles,
but did not produce the headland silhouette. At the close camera, terrain-only
rays hit within 1.2–4.9 m of mapped upper cliff breaks and 29–66 m inland of
the OSM coastline. A waterline-only pass left those slopes in view.
A terrain-only replay cast 42 rays from each W86 camera. At 260 m,
18 of the 41 ground-facing rays landed on the new upper cliff faces.
At 560 m, one of the seven ground-facing rays landed on a new face.

The L0 replacement splits the existing ground triangles at selected directed
OSM coastlines and at six surveyed Piedade cliff ways above the shore platform.
The cap follows locally sampled plateau elevations and blends back into the
original terrain inland. The sea-facing cuts reach submerged toes. The higher
cliff breaks meet local rock shelves on the lower side. Relief within the faces
uses irregular fissures and wave-cut recesses. The shared calcarenite texture
adds thin strata and vertical joints. Boulder, scrub and grass scatter yield
inside the treated break corridor. Across the same three Piedade tiles the
worker now emits 210 boulder candidates. The bench and dry cliff controls are
shown in [the coastal documentation](../landmarks/sul/NOTES.md#wave-9).

The landscape plug-in prepares the cut on the base tile, before scatter
arrives. The existing terrain material still paints the cap and the original
mesh returns when the tile is hidden. Repeated visibility events and the
extension stage reuse the prepared typed arrays for the same base buffers and
quality. Cliff faces use one opaque material and at most one additional draw
per tile. Low and Medium use two and three strips respectively on marine
faces, while High and Ultra use four. The shorter shelf faces use two strips.
The original bake supplies collision, surf, and height queries. The Benagil
cut opens the render surface under the shell and leaves the collision heightfield
in place.

```js
// cliffs.js, isomorphic
hasCliffSurvey({ zone, level, originX, originY, size }) // boolean
cliffProfileAt(easting, northing) // { id, distance, crest, toe, shelf, weight, nx, nz } | undefined
buildCliffPatch(mesh, tile, quality = 'high') // { ground, face } | undefined
// ground = { positions: Float32Array, uv: Uint16Array, indices: Uint16Array | Uint32Array }
// face = { positions: Float32Array, uv: Float32Array, colors: Float32Array }
```

Coordinates are PT-TM06 metres. Profile distance is positive inland and
`nx, nz` is the horizontal landward unit normal in the rendering frame.
`buildCliffPatch` takes the existing `gnd.terrain` buffers and returns tile-local
positions. The plugin and worker entry points keep their signatures.

```powershell
node client/landscape/survey-cliffs.mjs --write
node --test --test-concurrency=1 test/landscape/ test/landscape/cliffs.test.js
```

Omit `--write` to print the survey. It uses features-v4, the terrain-v5 cut
sidecar and the local tiles-v7 L0 meshes. All ten control tiles were readable
before the national manifest was published. The completed v7 manifest records
701,007 tiles. The render path also accepts v5 and v6 tiles. Ground and water
data were read in place.

| Site | Native v7 terrain area above 70° in the coastal control corridor | New face area above 70° | High face triangles |
|---|---:|---:|---:|
| Piedade | 61.9% | 92.5% | 4,696 |
| Camilo | 77.0% | 93.4% | 808 |
| Benagil | 76.8% | 94.6% | 736 |
| Marinha | 71.3% | 91.3% | 944 |
| Albandeira | 66.4% | 90.4% | 1,072 |

The largest High tile added 3,056 triangles including ground splits and the
face. Ten independent local plateau controls had at most 0.61 m of crest
deviation and each found a face with a submerged toe. The test samples the
ordinary 4 m terrain mesh for the original slope column and the submitted
cliff triangles for the new slope column. The stream replay also checks
negative tile coordinates, 131 shared ground positions across a seam, and
the lowered visible terrain under the Benagil skylight. The new cuts are
local controls. Tapered ends and poorly surveyed shelves still use the
surrounding raster.

On Node 24.19.0, four v7 tiles at Piedade, Benagil and Albandeira took
6.61–7.80 ms median and 8.63–10.35 ms p95 to prepare in CPU memory. Each tile
had eight warmups and 25 timed High builds. These counts exclude GPU upload
and vertex-normal construction by Three.js. The landscape worker's existing
scatter keeps its preset triangle caps.

The unqualified run produced no test output during 512.6 seconds of discovery.
The same repository suites were then run with 94 explicit file arguments and
two concurrent test files. All 1,691 runnable tests passed in 157.616 seconds.
The raw Copernicus TIFF test skipped because its data was unavailable.

```powershell
$suite = @(
  rg --files test -g '*.js' -g '*.mjs'
  rg --files client pipeline shared tools server -g '*.test.js' -g '*.test.mjs'
)
node --test --test-concurrency=2 @suite
```

### Integration requests

Replay the exact coastal cameras in the southern landmark notes against
tiles-v7. The approved isolated browser stopped at the Windows
`Win32_Process` preflight with access denied. Full WebGL appearance and GPU
frame cost therefore remain integration checks. Keep the existing setup
for collision until a separate pass can supply walkable cave geometry.

### Enum requests

None.

## Wave 12

### Defect 23

The v7 High replay at the brief's Sintra camera selected 16 L0 tiles within 940 m.
Mixed forest occupied 2.408 km², and parks occupied 0.961 km². The OSM Mata de
Sintra relation `-11855897` carries `natural=wood` and `leaf_type=mixed`.
The separate Parque da Pena way `455683568` carries `leisure=park`. The latter
overpainted some forest with the higher-priority baked park class. The landscape
worker classified the mixed forest as generic `FOREST`, a class with no scatter
or Sintra ground treatment. The visible trees came almost entirely from the
independently sampled oak and park props. The 22 m montado lattice was inactive
in Sintra. Biome, land-cover precedence and missing forest geometry each had a
distinct role in this case.

The renderer now has a closed humid-forest class for mixed and broadleaf woods
around Sintra, Buçaco, Gerês and Lousã. In L0, the named Pena park footprint recovers
0.765 km² of masked woodland in the Sintra replay. Outside that footprint, park
pixels keep their normal behaviour. The region rules retain mapped rock, water,
roads, and glades. Larger granite boulders are seeded only on eligible
Sintra rock cells. Madeira's laurisilva uses suitable baked forest cover between
280 and 1,450 m. São Miguel conifer parcels and the mapped middle-elevation
production band of the Serra da Tronqueira infer cryptomeria. Pine, eucalyptus
and cryptomeria use denser single-species rows near the camera. The open
Alentejo cork and holm oak controls still use the original 22 m scatter lattice.

Near woodland uses broadleaf, conifer and eucalyptus models with a varied
arboretum mix and a tree-fern understorey around Pena and Buçaco. The aerial
layer uses 16-triangle crowns on a 16 m world-aligned jittered grid, with smaller
silhouettes along clearings. At L1–L3 and beyond the geometry range, the terrain
shader carries the class, dark canopy hue and a distance-filtered crown pattern.
Terrain coverage uses the existing mask and material draw. The same scatter
triangle caps apply, and the two new model families fit within the 25-draw
regression limit. All scene-wide landscape batches receive shadows.

The landscape plug-in removes only procedural tree props covered by its
canopy. It preserves mapped tree points and retains the original prop buffers
for removal and staged reattachment. Its filter handles both near and far
prop model keys, and foliage replacement does not require a bake or a worker
protocol update.

### Interfaces and reproduction

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
coverFor(lc, region, height, slope, id, hint = '', leafType = '') // COVER
forestRegionAt(region, zone, e, n) // region with local forest flags
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
forestPropFilter(data) // undefined or (matrices: Float32Array) => Float32Array
```

The worker's existing RGBA mask now carries the additional private
`COVER.HUMID_FOREST` ID. For closed terrain it also emits `hasClosedCanopy: true`
and `mappedTrees: Float32Array` of tile-local `[x,z]` pairs. Both go through the
existing plug-in payload. A caller that has raw OSM hints may pass `species`,
`genus` or `leaf_type` under `tile.landscape.byId[id]`. On v7 the bake already
maps `natural=wood` and `landuse=forest` to `AREA.FOREST` and records broadleaf,
needleleaved and mixed cover in the raster. The codec does not preserve original
stand tags separately.

```powershell
node --test --test-concurrency=1 test/landscape/ test/landscape/forests.test.js test/landscape/cliffs.test.js
node client/landscape/forest-audit.mjs data/tiles-v7 high
node client/landscape/shader-smoke.mjs
```

Use the integrated client on v7 in High quality on 4 December 2026 at 13:00 local
civil time. Set the date in Settings, call `__game.setTime(13)` and
`__game.teleport(lat, lon, {exact: true})` for the chosen site. Set
`player.mode = 'fly'` and the listed `h`, `yaw` and `pitch` in radians. In manual
mode, step until the nearby tile extensions are visible.

| Site | Latitude | Longitude | h (m ASL) | Yaw | Pitch |
|---|---:|---:|---:|---:|---:|
| Sintra, brief camera | 38.7860 | -9.3880 | 600 | 0.75π | -0.25 |
| Buçaco | 40.3770 | -8.3680 | 560 | π | -0.42 |
| Gerês | 41.7300 | -8.1500 | 1050 | 0 | -0.44 |
| Lousã | 40.0800 | -8.2300 | 910 | 0.75π | -0.44 |
| Fanal woods | 32.8150 | -17.1440 | 1250 | 0 | -0.43 |
| Ribeiro Frio | 32.7370 | -16.8890 | 1170 | 0 | -0.43 |
| São Miguel, Tronqueira | 37.79657 | -25.17038 | 830 | -π/2 | -0.46 |
| Serpa montado control | 38.3100 | -7.5300 | 395 | π/2 | -0.45 |

The exact Madeira brief point at `(32.76, -16.92)` is mapped scrub at 1,244 m.
The two Madeira cameras target checked, decoded laurisilva cells. Fanal's mapped
clearings stay open. The Tronqueira production-band heuristic is only for
untyped mixed forest, as the v7 OSM polygons there lack species tags. The source
likewise does not distinguish all open oak pasture from closed oak woodland.
Outside surveyed districts the renderer estimates stand composition from the
existing raster and leaves the original montado defaults in place.

### Measurements

Measured with Node 24.19.0 using the same decoded tiles and High LOD selection
in Sintra before and after the patch (baseline `7607d24`). These are CPU replay
counts of landscape submissions and eligible tree props with their engine LOD
triangle counts, prior to view-frustum and shadow passes. They exclude terrain,
buildings, other props and GPU timings. Worker build timings cover one call per
loaded tile. Scatter planning uses 25 timed runs after five warm-ups.

| Metric | Before | After |
|---|---:|---:|
| Landscape draws | 4 | 7 |
| Landscape triangles | 5,170 | 79,733 |
| Generic and mapped tree prop draws | 37 | 16 |
| Generic and mapped tree prop triangles | 5,238,812 | 96,896 |
| Combined landscape and tree prop triangles | 5,243,982 | 176,629 |
| Worker build median / p95 | 4.35 / 14.10 ms | 7.43 / 19.12 ms |
| Scatter planning median / p95 | 0.07 / 0.09 ms | 1.40 / 2.21 ms |

The isolated landscape suite passed all 29 tests in 1.59 s. It classifies eight
real v7 tiles and tests the regional mask through L0–L3. Rasterising submitted
foliage triangles onto a 2 m top-down grid over homogeneous control tiles
measured 94.75–97.57% coverage for the closed classes and 7.57% for Serpa montado.
This measures projected model geometry, excluding terrain tint. A dense 25-tile
synthetic forest measured 27,995 / 75,000 / 143,212 / 239,783 scatter triangles
for Low through Ultra at ground level, with six draws each. The corresponding
aerial plans had one draw each and 14,176 / 48,160 / 102,048 / 177,056 triangles.
The same Sintra replay read all 16 L0 tiles from both v5 and v6, with seven
landscape draws and 79,733 landscape triangles in each bake.

The full repository suite used 102 explicit test entry points with
`node --test --test-concurrency=2` to avoid walking the national data tree.
It finished in 153.90 s with 1,762 passes, one skip and two failures counted
for one failing subtest and its parent. The Ribeira das Naus waterfront timing
reached 36.50 ms CPU p95 per build against 30 ms in the full run. Its isolated
file passed all 18 tests in 35.22 s, with 26.17 ms CPU p95 at Ribeira das Naus.

ANGLE compiled and linked the terrain and scatter shaders on the RTX 5080.
The browser launcher stopped at the `Win32_Process` preflight with access denied.
The live appearance, frustum counts, and GPU frame rate remain unmeasured.

### Research

- The documented mix of native deciduous and exotic conifers and the tree-fern
  understorey informs Pena and Buçaco. [Parques de Sintra](https://www.parquesdesintra.pt/pt/sobre-nos/noticias/projeto-de-reflorestacao-do-parque-da-pena-plantacao-de-cerca-de-7000-arvores-na-ultima-decada/) · [Fundação Mata do Bussaco](https://fmb.pt/a-mata/sobre-a-mata/patrimonio-natural/flora/)
- The Gerês oakwoods and the Lousã oak, pine and chestnut stands inform the
  regional mixed-forest bounds. [ICNF Terras de Bouro forest plan](https://fogos.icnf.pt/pmdfci/03_Braga/0310/2G/Caderno_I/Texto/PMDFCI_TerrasBouro_Caderno_I.pdf#page=28) · [Lousã municipal atlas](https://cm-lousa.pt/wp-content/uploads/2022/04/Atlas-Desportivo-Municipal-Lous%C3%A3.pdf#page=194)
- The dark evergreen Madeira palette and the São Miguel production band follow
  the protected forest description and regional land management. [UNESCO](https://whc.unesco.org/en/list/934/) · [Azores land management](https://ot.azores.gov.pt/up/14)

### Integration requests

Replay the listed cameras in WebGL with v7 and record the canopy appearance,
the visible triangles and GPU frame time. Exact native woodland, plantation
species and open oak-pasture boundaries could use source stand data in a future
bake.

### Enum requests

None.

## Wave 12 (W97)

The W94 aerial model used one irregular rim and a single point on each side.
It supplied triangle positions without vertex normals, so Three.js calculated
one normal per face. The near trees also used tapered, flat-shaded foliage.
The 16 m grid now carries 28-triangle rounded, irregular ellipsoids. In the
near LOD, overlapping lobes form broadleaf, pine, eucalyptus and cryptomeria
crowns, with open space around the trunk and between foliage clusters.
The instanced meshes use shared ellipsoid normals at face boundaries and
the existing directional light and shadow maps for sun-facing highlights.
Each lobe is shaded more heavily at its base and where adjacent lobes
intersect. The aerial crown base darkens with surrounding forest cover on
four sides. This approximates contact shadow within a stand. The crowns
receive scene shadows and do not add a crown shadow-map pass. Distance-filtered
procedural foliage detail uses metre-scale mottling and finer leaf clusters.

Instance seeds vary hue, value, size and aspect ratio. Six palette profiles
cover mixed broadleaf, laurisilva, pine, cryptomeria, eucalyptus and arboretum
conifers. The broadleaf forest around Pena and Buçaco includes occasional
20–26 m emergent conifers with narrower crowns and blue-grey eucalyptus.
Gerês uses broadleaf and pine. The profiles are appearance estimates derived
from cover and region. Parques de Sintra describes the park's dense mix of
conifers and deciduous trees including cedars, cryptomerias, sequoias and oaks.
The IFCN describes Madeira's laurisilva as predominantly dark-leaved
evergreen forest. [Parques de Sintra](https://www.parquesdesintra.pt/pt/sobre-nos/noticias/projeto-de-reflorestacao-do-parque-da-pena-plantacao-de-cerca-de-7000-arvores-na-ultima-decada/) · [IFCN](https://ifcn.madeira.gov.pt/pt/areas-protegidas/laurissilva-da-madeira-patrimonio-mundial/laurissilva-da-madeira.html)

### Interfaces and reproduction

`build(tile, opts = {})`, `planScatter(entries, observer, qualityName, catalogue,
heritage?)`, and the ten-float record keep their signatures. Only for
`MODEL.CANOPY`, slot 7 is a private `CROWN` species ID, and slot 9 is the
fraction of four nearby samples with canopy (`0`–`1`). The sampler uses the
existing 7 m cross and treats unknown cover outside the tile as continuous.
Other models use slot 7 for their existing variant and slot 9 for grade.
`modelData()` adds an optional `normals: Float32Array` matching `positions` for
the five forest crown models. The plug-in attaches this as `normal`, along
with an `aLandscapeCrownColor` instance attribute containing linear RGB and
aerial contact shade. The tile codec and existing v7 tile bytes are shared
with earlier clients.

```powershell
node --test --test-concurrency=1 test/landscape/ test/landscape/forests.test.js test/landscape/cliffs.test.js
node client/landscape/forest-audit.mjs data/tiles-v7 high sintra 600
node client/landscape/shader-smoke.mjs
```

For integrated visual checks use v7, the High preset and clear weather on
4 December 2026 at 13:00 local time. At each site call
`__game.teleport(lat, lon, {exact: true})` and `__game.setTime(13)`. Set
`player.mode = 'fly'` and the height, yaw and pitch below. In `?manual=1`, step
until the surrounding L0 tile extensions are visible.

| Site | Latitude | Longitude | h (m ASL) | Yaw | Pitch |
|---|---:|---:|---:|---:|---:|
| Sintra, aerial | 38.7860 | -9.3880 | 600 | 0.75π | -0.25 |
| Sintra, about 30 m above crown tops | 38.7860 | -9.3880 | 540 | 0.75π | -0.25 |
| Sintra, 150 m above ground | 38.7860 | -9.3880 | 635 | 0.75π | -0.25 |
| Buçaco | 40.3770 | -8.3680 | 560 | π | -0.42 |
| Gerês | 41.7300 | -8.1500 | 1050 | 0 | -0.44 |
| Fanal | 32.8150 | -17.1440 | 1250 | 0 | -0.43 |
| Ribeiro Frio | 32.7370 | -16.8890 | 1170 | 0 | -0.43 |
| São Miguel, Tronqueira | 37.79657 | -25.17038 | 830 | -π/2 | -0.46 |
| Serpa montado control | 38.3100 | -7.5300 | 395 | π/2 | -0.45 |

The exact Sintra point is at 484.81 m ASL in v7. The requested `h = 150` is
underground there. Its CPU plan was checked at that height, and `h = 635`
is the above-ground camera for the 150 m pass. Within 25 m of the point,
the 21 generated crown candidates reached a maximum of 507.82 m ASL.

### Measurements

Node 24.19.0 replayed the same v7 tiles and High LOD selection before
(`b6e6eca`) and after the patch. Counts are CPU submissions before frustum
culling and exclude terrain, buildings, non-tree props and shadow passes.

| Site and h (m ASL) | Landscape + tree prop draws before → after | Landscape triangles before → after | Aerial crowns before → after |
|---|---:|---:|---:|
| Sintra 600 | 23 → 23 | 79,733 → 135,941 | 4,664 → 4,664 |
| Sintra 540 | 25 → 25 | 99,562 → 149,998 | 4,809 → 4,265 |
| Sintra 635 | 20 → 20 | 76,692 → 130,932 | 4,520 → 4,520 |
| Sintra 150 | 20 → 20 | 80,710 → 138,022 | 4,776 → 4,776 |
| Buçaco 560 | 14 → 14 | 88,106 → 149,974 | 5,501 → 5,353 |
| Gerês 1050 | 9 → 9 | 84,112 → 145,816 | 5,142 → 5,142 |
| Fanal 1250 | 7 → 7 | 63,830 → 105,938 | 3,509 → 3,509 |
| Ribeiro Frio 1170 | 6 → 6 | 92,446 → 149,998 | 5,447 → 5,168 |
| Tronqueira 830 | 4 → 4 | 89,848 → 149,996 | 5,458 → 5,267 |
| Serpa 395 | 20 → 20 | 149,913 → 149,913 | 0 → 0 |

At Sintra 600 the 23 draws combine seven landscape and sixteen tree prop
draws. The replay admitted 471 emergent conifers and 409 eucalyptus crowns.
The 16 tile builds measured median/p95 8.45/19.25 ms before and 7.96/19.28 ms
after. Across 25 plans after five warm-ups, CPU median/p95 moved from
1.76/2.34 ms to 1.49/2.06 ms. The plan timing excludes instance uploads.
At Sintra 540 the nearest tree mix remains and the fixed cap drops some of
the more distant crown geometry. The existing terrain shading covers the
stand beyond the admitted instances. Serpa retains the same 1,491 admitted
oaks, 32 scrub clumps and 3,427,912 submitted tree prop triangles.

The 33 isolated landscape tests passed. Each forest crown model has 16–50
distinct normals; duplicate corners share exact normals, and adjacent
model-space face normals differ by at most 75.92° against the 78° test limit.
Foliage footprint on homogeneous fixture tiles was 96.77–98.51% for closed
forest and 7.57% for Serpa, identical to the montado baseline. The synthetic
dense 25-tile plan stayed within all four caps. A single aerial batch used
24,808 / 74,984 / 149,996 / 264,992 triangles from Low through Ultra.
Both older v5 and v6 bakes loaded 16 Sintra L0 tiles and produced the same
23 combined draws, 4,664 aerial crowns and 135,941 landscape triangles as v7.

The full repository suite used 103 explicit file arguments as in Wave 9
to avoid discovery through the national bake. It ran for 151.41 s with
1,776 passes, one skip for missing Copernicus TIFFs, and two failures for
the Ribeira das Naus timing subtest and its parent. The subtest measured
31.33 ms CPU batch p95 per build against a 30 ms limit. The isolated run of
`test/ground/waterfront.test.js` passed all 18 tests in 34.65 s, with
26.17 ms CPU batch p95 per build at Ribeira das Naus. The Sintra regression
test reproduced the same 23 draws and 135,941 triangles in the full suite.

The terrain and scatter shader hooks compiled and linked via ANGLE D3D11 on
the RTX 5080. The WAVE5 headless launcher stopped at the Windows preflight
with `Win32_Process: Access denied`. WebGL appearance, actual visible draw
counts and GPU frame times remain unmeasured.

### Integration requests

Replay the integrated cameras to verify foliage separation, shadow contrast
and GPU frame time. The static contact shade approximates interactions
between crowns and does not track the sun as a geometric tree shadow would.

### Enum requests

None.

## Wave 13 (W103)

The aerial crowns were offset by at most 3.2 m about each 16 m cell centre.
The separate 10 m near-tree grid had a 2.8 m maximum offset. These narrow
strips around both grid axes explained the aligned rows and diagonals. The
replacement uses independent full-cell coordinates and seeded thinning with
a smooth, 71 m zone-space intensity field. Its mean intensities match the
original 16 m and 10 m layers. World-space generation and half-open tile
ownership preserve the distribution across seams. Mapped forest boundaries,
holes, road and mapped-tree exclusions, plantation rows and montado still
use their existing paths.

Each crown profile has a bounded log-normal width and correlated height.
Independent yaw and aspect ratio vary the outlines, and the long size tail
includes taller arboretum conifers. In the Fanal upland, a tapered local
profile thins laurel candidates and favours broad, low, spreading crowns.
A bent trunk and overlapping lobes depict nearby til trees, using the same
stems as the aerial layer. The terrain blends toward pasture under the open
stands without changing the baked landcover or planting in mapped clearings.
Five local `natural=wood` polygons in features-v4 carry `Ocotea foetens`
(`1267371894`–`1267371898`). The profile is an appearance approximation,
since the baked tiles do not carry a complete tree survey. The official
sources document Fanal's old til groves and the persistence of grazing in
its forest mosaic. [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/exploradores-da-natureza/floresta-laurissilva/fanal/) · [IFCN forest management plan](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Florestas/PGF2019/PGF2.pdf#page=132)

The 28-triangle distant canopy now staggers the two rings to offset the
outline vertices. Larger projected crowns can use a 128-triangle mesh with
four staggered rings of 16 segments. The premium takes at most 12% of the
existing triangle cap. The nearby forest meshes use 12 segments per lobe ring,
and the original smooth-normal and contact-shade pipeline applies to both
aerial meshes. The detail tier adds one scene-wide instance batch when active.

### Interfaces and reproduction

`build(tile, opts = {})`, `planScatter(entries, observer, qualityName, catalogue,
heritage?)`, `aerialCrown(cover, mix, arboretum)`, `crownColor(species, variation,
target)` and `CROWN` keep their existing contracts. The worker emits the original
`MODEL.CANOPY` records, plus `MODEL.TIL` records with `COVER.LAUREL` in slot 7.
The planner assigns `MODEL.CANOPY_DETAIL` without changing the record. For
`COVER.LAUREL` only, mask byte 3 now holds the Fanal pasture blend from 0 to 255.
The worker and main-thread payload remain compatible with existing baked tiles.

```js
fanalParkWeight(zone, e, n) // 0..1, local open-laurel appearance weight
visitForestCandidates(zone, originX, originY, size, aerial, visit) // void
// visit(x, y, seed) receives tile-local metres and a deterministic uint32 seed.
forestDimensions(species, seed, aerial, park = 0) // [widthMetres, heightMetres, depthToWidth]
```

```powershell
node --test --test-concurrency=1 test/landscape/index.js test/landscape/forests.test.js test/landscape/cliffs.test.js
node client/landscape/forest-audit.mjs data/tiles-v7 high sintra 540
node client/landscape/forest-audit.mjs data/tiles-v7 high fanal 1250
node client/landscape/forest-audit.mjs data/tiles-v7 high serpa 395
node client/landscape/shader-smoke.mjs
```

Use the integrated client on v7 with `/?manual=1`, High quality, a 1280 × 720
viewport and clear weather on 21 June 2026 at 13:00 local time. At each pose,
call `__game.teleport(lat, lon, {exact: true})` and `__game.setTime(13)`, then set
`__game.player.mode = 'fly'` and the height, yaw and pitch below. Advance with
`__game.step(1, 1 / 30)` until the nearby L0 extensions settle.

| Site | Latitude | Longitude | h (m ASL) | Yaw | Pitch |
|---|---:|---:|---:|---:|---:|
| Fanal | 32.8150 | -17.1440 | 1250 | 0 | -0.43 |
| Sintra | 38.7860 | -9.3880 | 540 | 0.75π | -0.25 |
| Sintra, aerial comparison | 38.7860 | -9.3880 | 600 | 0.75π | -0.25 |
| Serpa montado control | 38.3100 | -7.5300 | 395 | π/2 | -0.45 |

### Measurements

Node 24.19.0 replayed decoded v7 tiles and High LOD selection before
(`6416ea1`) and after the patch. Counts are CPU submissions before frustum
culling. They exclude terrain, buildings, non-tree props and shadow passes.
Aerial counts include both mesh tiers. Worker build timing samples one build
per loaded tile. Plan timing uses 25 iterations after five warm-ups.

| Site and h (m ASL) | Landscape + tree prop draws before → after | Landscape triangles before → after | Aerial crowns before → after (detail subset) |
|---|---:|---:|---:|
| Sintra 540 | 25 → 26 | 149,998 → 149,997 | 4,265 → 3,285 (180) |
| Sintra 600 | 23 → 23 | 135,941 → 149,991 | 4,664 → 4,605 (159) |
| Fanal 1250 | 7 → 8 | 105,938 → 42,622 | 3,509 → 1,137 (31) |
| Ribeiro Frio 1170 | 6 → 7 | 149,998 → 149,978 | 5,168 → 5,003 (46) |
| Serpa 395 | 20 → 20 | 149,913 → 149,913 | 0 → 0 |

Sintra 540 remains below the 29-draw combined regression allowance. The
geometry cap admits fewer distant crowns as it spends more triangles on the
foreground. V5 and v6 load the same 16 Sintra L0 tiles and produce the same
540 m plan. The v7 Serpa replay retains 1,491 oaks, 32 scrub clumps and
3,427,912 tree prop triangles. The fixture's 450 oak transforms match the
baseline SHA-256 exactly.

Worker build median/p95 at Sintra 540 moved from 7.80/20.02 ms to
9.70/23.31 ms, and plan median/p95 moved from 1.59/2.11 ms to 2.47/3.53 ms.
At Fanal they moved from 4.57/18.20 ms to 6.20/21.38 ms and from
1.42/2.34 ms to 0.85/1.18 ms respectively. These samples include
per-process warm-up effects in tile compilation and exclude GPU uploads.

The isolated landscape suite passed 38 tests. On a homogeneous 1,920 m
square, aerial candidates numbered 14,380 against the 14,400 target and
near candidates numbered 36,659 against 36,864. Maximum normalised Fourier
power at the tested axis and diagonal frequencies fell from 8,260.69 to 1.50
for aerial and from 11,504.32 to 1.86 for near. The test scans both the old
pitch and the proposal-cell pitch at the fundamental and first harmonic.
An independent seam check found identical sample coordinates before and
after partitioning a negative-coordinate window into four tiles.

Width p10/median/p90 was 15.61/24.15/34.73 m for Sintra broadleaf and
16.61/26.95/42.17 m at Fanal. Synthetic orthographic crown coverage was
85.02–91.05% for the closed classes, 47.71% at Fanal and 7.57% at Serpa.
The 25-tile test measured aerial submissions of 27,996 / 74,984 / 149,996 /
264,992 triangles from Low through Ultra, with two draws at each preset.

The full suite ran 106 explicit entry points with `--test-concurrency=2`
in 200.88 s. It reported 1,770 passes, two skips and 16 failures outside
Landscape. The failures were the Pinhão and Alqueva water colour expectations
(five tests discovered twice), an absent `shadeLakeLandmark` export in the
ocean lake suite, the Régua river-reach level and three waterfront timing
subtests with their parent. Waterfront CPU batch p95 in the full suite was
39.17 ms/build at Ribeira, 36.50 at Ribeira das Naus and 31.33 at Cais do Sodré,
against 30 ms. The isolated file had 15 passes and three failures in 42.55 s.
Its respective p95 timings were 28.67, 31.33 and 31.17 ms/build; the last two
subtests and their parent still failed.

ANGLE linked the terrain and scatter shaders using D3D11 on an RTX 5080.
The isolated browser helper stopped before launch with `Win32_Process:
Access denied`. Live Three.js rendering and GPU frame times remain unmeasured.

### Integration requests

Replay the Fanal and Sintra poses at 1280 × 720 to verify the outline appearance
and compare GPU frame times. Fanal's weights can be refined if a georeferenced
survey becomes available. The placement limits apply to inferred trees and
leave the authoritative mapped specimens to the prop system.

### Enum requests

None.

## Wave 14 (W106)

The Praia da Marinha cut now assigns steep terrain triangles within the
surveyed coastal and upper-cliff corridors to the same calcarenite draw as
the vertical cliff strips. The move preserves the triangle's positions and
adds world-metre strata UVs and tidal vertex colours. Coastal crests have
up to 0.9 m of relief and marine faces have irregular wave-cut recesses.
Beach and sand fragments use their existing polygon triangles at 0.62 m
ASL. The render terrain under their footprint is lowered to at most 0.56 m
ASL, using one grid diagonal of support beyond the edge. This keeps the
steep transition in the adjacent rock and both sides of the tile seam on
the same surface. Marine water and the tile's collision and height queries
continue to use the bake.

The fixed source is features-v4. The survey uses directed coastline way
1254570615, tagged cliff ways and full OSM beach and sand polygons, including
the adjacent Praia da Mesquita, Praia do Pau and smaller coves. Two mapped
rock islets (160455812 and 160455806) share the cliff material. Their 8.5 m
and 7 m heights are inferred from the mapped footprint. The three
`natural=arch` nodes in the Marinha fixture (4648452192, 11608772986 and
12305489023) and the two original stack footprints already have geometry
in the southern landmark. The landscape pass uses that arch coverage.
[OSM contributors and licence](https://www.openstreetmap.org/copyright)

At Monsanto, the local granite hill emits dense patches of rounded base
rocks, flanking blocks and smaller blocks resting on top. Width varies
from 5 to 25 m by design. The renderer uses an 80-triangle smooth-normal
shape and one additional scene-wide instance batch. Building edges,
bridge and surface-road widths, footways, steps and castle walls constrain
the complete rock footprint. An 18 m inward seam guard accounts for
neighbor-owned building footprints in the Monsanto fixtures. Placement
is inferred from landcover, elevation and seeded spacing. Existing
national boulder scatter is used beyond the local hill.

The coastal appearance follows the Algarve geopark's description of
calcarenite cliffs, and the Monsanto profiles follow Naturtejo's mapped
inselberg and paired rounded blocks. [Algarvensis geology](https://geoparquealgarvensis.pt/explorar-e-conhecer/historia-geologica) ·
[Naturtejo geomonument](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/) ·
[Penedos Juntos](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/)

### Interfaces and reproduction

```js
buildCliffPatch(mesh, tile, quality = 'high') // { ground, face } | undefined
// face.cutTriangles is the count of vertical-cut triangles before the
// rerouted slope and stack triangles in the same non-indexed face buffer.
hasMarinhaSurvey(tile) // boolean for L0 tiles within the survey bounds
marinhaSurface(tile) // { beachAt(e, n, padding = 0), rockAt(e, n), stacks } | undefined
buildBeachPatch(mesh, tile, surface = marinhaSurface(tile)) // Float32Array replacement positions | undefined
inMonsantoTorField(e, n) // boolean for the local mainland inselberg
visitMonsantoTors(tile, sample, landcoverAt, add) // void
// sample(x, y) and landcoverAt(x, y) take tile-local east and north.
// add(x, y, h, yaw, width, height, depth, variant) returns whether the instance was accepted.
```

`build(tile, opts = {})` emits private `MODEL.TOR` instances at the original
ten-float stride. The variant is 0 for a base, 1 for a flanking rock and 2
for an upper rock. `planScatter` uses the existing quality-specific triangle
caps. The base tile installs both coastal replacements, and removal restores
the original geometries and disposes the replacement GPU resources.

```powershell
node --test --test-concurrency=1 test/landscape/index.js test/landscape/cliffs.test.js test/landscape/forests.test.js test/landscape/marinha.test.js test/landscape/monsanto.test.js
node client/landscape/tor-audit.mjs 8
node client/landscape/survey-marinha.mjs --write
node client/landscape/shader-smoke.mjs
```

The two defect cameras are in `tools/qa/cameras/tour-1.json`. Use v8, High
quality, a 1280 × 720 viewport and the manual client's default date of
21 June 2026. The camera schema below works with `tools/qa/capture.mjs`.

```json
[
  {"name":"praia-marinha","lat":37.088,"lon":-8.411,"h":70,"yaw":-1.2,"pitch":-0.2,"time":14,"mode":"fly","wait":30},
  {"name":"monsanto","lat":40.039,"lon":-7.115,"h":820,"yaw":3.141592653589793,"pitch":-0.3,"time":12,"mode":"fly","wait":30}
]
```

### Measurements

The High Marinha fixture used four v8 L0 tiles and compared against
`eb9ef10` on Node 24.19.0. Draws and triangles are CPU submissions before
frustum culling. The geometry preparation time is for the four tiles
combined, with 10 warmups and 30 paired runs per version. It excludes
decoding, Three.js normal generation and GPU upload.

| Praia da Marinha | Before | W106 |
|---|---:|---:|
| Steep coastal triangles on the original terrain material | 2,302 | 0 |
| Calcarenite draws | 3 | 4 |
| Triangles in the calcarenite draws | 944 | 2,828 |
| Net triangles added across the four tiles | 1,196 | 952 |
| Maximum net triangles added in one fixture tile | 744 | 698 |
| Geometry preparation median / p95 | 8.35 / 9.39 ms | 20.14 / 25.18 ms |

Moving existing triangles into the calcarenite draw changes their material
without duplicating them. The updated cut uses fewer vertical strips where
the beach is flattened. The same 13,009 sand triangles leveled from a
maximum 29.10 m ASL to 0.62 m ASL and a maximum grade of 0% in each of v5,
v6, v7 and v8. The original v7 non-Marinha checks still reach a maximum
3,056 extra triangles per tile against the 3,200 limit. Regenerating the OSM
survey from the checked-in selections reproduced 15,287 bytes exactly.

The 25-tile v8 window at Monsanto yielded 792 tors including 104 upper
rocks. The width min/p10/median/p90/max in metres was
6.79 / 8.11 / 10.58 / 19.63 / 24.94. Minimum conservative clearance was
3.06 m from building footprints and 1.24 m beyond the edge of a road,
including features from neighboring tiles. The High camera submitted 762
tors. The earlier batch submitted 1,677 smaller rocks with widths from
2.00 to 7.11 m among the candidates.

| High v8 observer | Scatter draws before → after | Scatter triangles before → after |
|---|---:|---:|
| Monsanto, 820 m | 6 → 7 | 89,165 → 119,725 |
| Penedono, 980 m | 3 → 3 | 87,628 → 87,628 |
| Serra da Estrela, 2,110 m | 3 → 3 | 88,844 → 88,844 |
| Sintra, 540 m | 10 → 10 | 149,997 → 149,997 |

Low, Medium and Ultra at Monsanto used 5, 7 and 7 draws and 27,982,
74,912 and 174,419 triangles, respectively. All four settings remained
within their respective 28,000, 75,000, 150,000 and 265,000 caps.

The isolated landscape suite passed all 44 tests in 4.25 s. It covered
draw assignment and lifecycle, the grade and footprint of the sand,
seam elevations, compatibility, the mapped stacks, tors and their
clearance. The full suite used 115 explicit entries and two concurrent
files to avoid recursively discovering through the national bake. It ran
in 207.67 s with 1,835 passes, two Copernicus skips and four failures
outside Landscape. The failures were the Ribeira, Ribeira das Naus and
Aveiro 30 ms waterfront timing checks and their parent. Full-suite
CPU batch p95 was 36.50, 39.00 and 31.00 ms per build respectively.
`test/ground/waterfront.test.js` in isolation took 34.14 s and measured
23.50, 31.17 and 18.33 ms per build at the same sites. Ribeira das Naus
and its parent still failed in that run. Those checks use ground builders
directly, before the landscape plugin mounts.
`shader-smoke.mjs` linked both GLSL pairs with native ANGLE/D3D11 on an
RTX 5080.

### Integration requests

Replay both cameras outside the Codex sandbox with the Wave 5 isolated
browser launcher. Live WebGL appearance and GPU frame timings remain
unmeasured. Use a closer view above the Marinha sand to inspect the
rock-to-sand join at the back of each cove and the three existing arch
openings. The 0.62 m sand plane and the inferred tors are visual geometry.
A separate terrain and collision change would be needed for walking over
these surfaces. The Monsanto contour-like ground stripes are owned by W107.

### Enum requests

None.

## Wave 15 (W112)

The Landscape plugin now pairs the rendered terrain and sand with their
mesh keys. It checks the live terrain attribute against the worker grid and
builds the cliff cut from the live heights, including the seabed lowered by
Ocean. Full-resolution cliff geometry mounts with the base terrain while
the extension streams. In development a missing or incompatible terrain
grid reports the tile key. Unmounting releases the replacement indices,
attributes and face meshes. It preserves Ocean's geometry and bounds
restore in either removal order, including older Ocean builds that restore
onto the current geometry.

The national survey generator fills the gaps around the five authored
southern sites. It reads OSM cliff, coastline, arch, stack and bare-rock
records from features-v4, and crest and toe samples from the terrain-v6
store. It uses the store's mapped cliff-foot and protected-beach sections
to place the marine break, and keeps overlapping high cliff tops on the
tagged line. The toe of a coastal platform cliff remains on the platform.
The source extends up to 380 m inland on volcanic coasts to account for
fajãs. Mapped beach polygons protect the shore from the marine cut, and a
subset of low pocket beaches shares the existing 0.62 m sand plane.

The extraction contains 17 tagged arch features and zero
`natural=stack` records. The generator retains 11 arches after proximity
and landmark exclusions. It also retains 193 small coastal bare-rock
polygons as detached formations. Their positions and short outlines come
from OSM, with a width-based height when no usable height is present.
The existing Benagil skylight, Camilo, Albandeira and Marinha landmark
openings and the two detailed Marinha stacks retain their authored models.
Each landform draws once in its tile's rock material. Adjacent steep
terrain triangles are moved into that same material batch, with world-metre
coordinates and tidal vertex shading. Dense tiles reduce the bands in
vertical cuts and progressively merge supplemental cuts into the bedded
raster. The coast survey stays on the main thread.

The lithology assignment is a regional appearance rule. Central Algarve
calcarenite, Sagres and the Arrábida–Espichel limestone belt, and the
Peniche and Nazaré limestone and marl tracts use bedded materials. The
rule also supplies sandstone for the clastic sedimentary reaches, granite
and schist for selected mainland Atlantic stretches, and basalt for the
islands. Granitic, metamorphic and volcanic materials use irregular
surface grain without the sedimentary bedding texture. These boundaries
are approximations of the cited geological units.

- [LNEG national geological map, mainland and islands](https://geoportal.lneg.pt/pt/dados_abertos/cartografia_geologica/cgp1m)
- [LNEG lithological units for Cabo Espichel and Sagres](https://sig.lneg.pt/server/rest/services/OcorrenciasMinerais_500k/MapServer/2)
- [Portuguese Environment Agency coastal cliff lithology examples](https://sniambgeoviewer.apambiente.pt/GeoDocs/geoportaldocs/docs/Relatorio_Final_GTL2015.pdf#page=205)
- [IUGS Peniche reference section](https://iugs-geoheritage.org/geoheritage_sites/the-lower-jurassic-reference-section-of-peniche/)
- [Madeira geological heritage inventory, Cabo Girão](https://geodiversidade.madeira.gov.pt/index.php/en/geosites/madeira/camara-de-lobos/cl02-miradouro-do-cabo-girao)
- [Azores Natural Parks, Ponta da Ferraria](https://parquesnaturais.azores.gov.pt/en/parques/9/areasprotegidas/109)
- [OSM contributors and licence](https://www.openstreetmap.org/copyright)

At Fanal, the planner selects an 84-triangle cluster of three overlapping
domes for aerial laurel trees. Smooth lighting normals and a darker
vertex colour around each lobe's contact with its neighbours give the
crowns depth from above. Nearby til geometry uses deeper, uneven crowns
on the same stems and the Fanal height distribution has a 16 m median
target. The footprint tests measure 44.00% synthetic crown cover with the
existing open-woodland gaps. [IFCN rounded til crowns](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Divulgacao/publicacoes/livros/livroplantasfajaOvelha.pdf#page=158)

### Interfaces and reproduction

```js
hasCliffSurvey({ zone, level, originX, originY, size }) // boolean, L0 only
cliffProfileAt(e, n, zone = 0) // { id, rock, distance, crest, toe, shelf, weight, nx, nz } | undefined
buildCliffPatch(mesh, tile, quality = 'high') // { ground, faces, face } | undefined
// mesh carries live positions, original indices and attrs.aGroundUv.
// Each member of faces carries { rock, positions, uv, colors, cutTriangles }.
// face remains the compatibility view for the calcarenite surveys.
coastalLithology(zone, lon, lat) // CLIFF_ROCK value, decimal WGS84 angles
createCliffMaterial(ctx, rock) // THREE.MeshStandardMaterial
```

```powershell
node client/landscape/survey-coastal-cliffs.mjs --write
node --test --test-concurrency=1 test/landscape/index.js 'test/landscape/*.test.js'
node client/landscape/forest-audit.mjs data/tiles-v8 high fanal 1250
```

The v8 camera file is [wave15-W112.json](../../tools/qa/cameras/wave15-W112.json).
Use High and 21 June 2026 with clear weather for the 13 poses. The
architect's isolated capture helper runs outside the worker sandbox.

### Measurements

The generated survey contains 78,583 packed cliff sections across the
five projections, 225 pocket beaches and 204 detached formations. Its
JavaScript asset is 1,226,594 bytes raw and 663,014 bytes with Node gzip,
within the 1.25 MB raw and 700 kB compressed limits. The regeneration
read 3,365 OSM coastline ways and 3,932 tagged cliff ways. The raw survey
accepted 26,989 mapped coastal feet, 26,201 DEM-supported coastal feet
and 34,227 mapped upper edges before coalescing.

| High v8 control | Native terrain triangles | Terrain and cliff triangles | Added cliff draws | Maximum added triangles per tile |
|---|---:|---:|---:|---:|
| Ponta da Piedade | 270,336 | 282,615 | 9 | 2,804 |
| Benagil | 135,168 | 143,456 | 3 | 3,074 |
| Marinha | 202,752 | 208,612 | 5 | 2,828 |
| Carvoeiro | 168,960 | 177,516 | 4 | 2,794 |
| Sagres | 168,960 | 178,086 | 5 | 2,816 |
| Cabo Espichel | 236,544 | 249,643 | 7 | 3,006 |
| Peniche | 168,960 | 177,275 | 5 | 2,591 |
| Nazaré | 168,960 | 175,851 | 5 | 2,968 |
| Cabo Girão | 202,806 | 208,824 | 6 | 2,102 |
| Ponta da Ferraria | 67,584 | 71,581 | 2 | 2,429 |

These are CPU submissions for surveyed L0 tiles in each 3 × 3 control
window. The four original Marinha v8 tiles use four calcarenite draws and
5,193 calcarenite triangles, up from 2,828 with W106. The cut adds 3,947
triangles on those four tiles, versus 952 with W106. None of the 2,352
original steep terrain triangles within the Marinha survey corridor is
left on the ground material. All tested windows fit the existing 3,200
extra-triangle L0 allowance. A separate density check tested the 20
L0 tiles with the most survey segment starts per zone. The 100 v8
tiles peaked at 3,180 additional triangles. For the four Marinha tiles,
paired preparation timings over 30 iterations after 10 warmups went
from 18.68 to 22.83 ms median and from 19.99 to 24.81 ms p95. The timing
covers CPU patch preparation, excluding decoding, normals and GPU upload.

The Fanal v8 preview replay at 1,250 m ASL, High, kept 1,137 aerial
crowns and changed Landscape submissions from 42,622 to 103,194
triangles and from four to three draws. The total including the prop
layer is seven draws, one fewer than before. The High scatter budget is
150,000 triangles, with 46,806 remaining in that replay. V5 through v8
use the same tile format and the Marinha sand regression tests cover all
four editions.

The isolated Landscape run passed 49 tests on Node 24.19.0. It covers
Ocean-first attachment and both removal orders, the v5–v8 survey controls,
material assignment, performance caps, sand and rock seams, arch
openings and the Fanal dome depth and shade. The full run used 119
explicit test entrypoints and `--test-concurrency=2` to avoid walking
the national data folders. It completed in 229.76 s with 1,867 passes,
two skips and five failures outside Landscape. Four waterfront build
subtests exceeded the 30 ms CPU batch p95 allowance, and their parent
reported the aggregate failure. The isolated waterfront group passed
all six tests in 34.59 s. ANGLE linked the terrain and scatter shaders
on the RTX 5080 with D3D11.

| Waterfront CPU batch p95 | Full suite (ms/build) | Isolated (ms/build) |
|---|---:|---:|
| Ribeira | 39.17 | 23.50 |
| Ribeira das Naus | 44.17 | 26.17 |
| Cais do Sodré | 33.83 | 20.83 |
| Gaia | 10.33 | 7.83 |
| Aveiro | 31.33 | 20.83 |

### Integration requests

Replay the camera file from v8 in the isolated integrated client. Check
the contact between pocket sand and cliff feet, normal shading on the
basalt and the Fanal silhouette against the underlying pasture. The
survey is an L0 render treatment. Sub-tile heights and stack and arch
dimensions are inferred and collision still follows the baked DEM.
No live WebGL image or GPU timing was captured in the sandbox.

### Enum requests

None.

## Wave 16 (W117)

The L0 coastal cut now generates shared columns from the live terrain and
the directed survey. It distributes the triangle allowance over long
vertical intervals, samples the base more closely, and splits wide strips
where the remaining allowance permits it. The two sides of a tile boundary
use the same four bands and the same profile direction. Smooth normals
follow the cut and also shade the steep raster triangles reassigned to rock.
The rock material still receives terrain shadows and renders in one batch
per tile and lithology.

Calcarenite gets rounded lobes, vertical fissures, overhangs and tidal
notches. Limestone, marl and sandstone get shallower ledges, and basalt
gets vertical joint detail. The geometry keeps the existing mouth and
skylight at Benagil. Erosion varies the mapped crest by up to 1.07 m for
calcarenite, with the dry terrain blending into the plateau over 12 m.
Detached stacks retain their OSM outline at the submerged skirt. Above
water, the loft uses an inferred section with a narrowed tidal notch and
an asymmetric crown. Sand level, collision and terrain storage use the
existing contracts. The national survey asset remains 1,226,594 bytes raw
and 663,014 bytes gzipped.

The relief reflects the mapped caves, stacks and fracture systems around
Piedade and Marinha, the marl–limestone alternations at Peniche, and the
basaltic flows and dykes at Cabo Girão. The surveyed crest and toe, and
the original 7.0 m and 8.5 m Marinha height estimates, are the geometry
controls. [Piedade geological inventory](https://geossitios.progeo.pt/geosites/luz-de-lagos-porto-de-mos-ponta-da-piedade)
· [Algarve field study](https://www.mdpi.com/2073-445X/10/9/918)
· [Peniche reference section](https://iugs-geoheritage.org/geoheritage_sites/the-lower-jurassic-reference-section-of-peniche/)
· [IFCN Cabo Girão survey](https://ifcn.madeira.gov.pt/images/Destaques/Informacao/CaboGirao/Relatorio_do_Programa_-_PECG_Final.pdf)

### Interfaces and verification

```js
buildCliffPatch(mesh, tile, quality = 'high') // { ground, faces, face } | undefined
// Each member of faces carries { rock, positions, normals, uv, colors, cutTriangles }.
// positions, normals, uv and colors are Float32Arrays in non-indexed triangle order.
cliffDepth(rock, e, n, wet, dry, fraction, shelf) // Signed horizontal offset in metres.
crestWeathering(rock, e, n) // Signed vertical offset in metres.
loftSeaStack({ points, height, e, n }, tile, quality) // { positions, indices, normals } | undefined
// points are zone [e, n] pairs. The returned arrays describe an indexed tile-local mesh.
addSeaStack(stack, tile, quality, face, uv, colors, appearance?, normals?) // void
// addCoastalFormation(feature, tile, quality, batch) also accepts batch.normals.
```

```powershell
node --test --test-concurrency=1 'test/landscape/*.js'
node --test test/landscape/sculpted-cliffs.test.js
```

Node 24.19.0 passed 67 landscape tests in 7.86 s and all 11 entries in
the sculpted-cliff file in 1.25 s. The two adjacent landmark suites
passed 55 tests in 9.69 s. Tests covered High v8 controls within
3 × 3 tile windows, shared unit normals, crest shape, lithology, both stack
heights and proportions, the existing arch openings, v5–v8 compatibility
and Ocean-first installation. Low and Ultra shared 25 cut vertices within
2 cm and 1° across a Piedade tile boundary, including displaced rows. The
largest adjacent shading-normal angle was 97.96° at Piedade against 105°.
The longest crest run within 2.5° of its initial direction was 12.03 m at
Cabo Girão against 15 m. The emersed diameters at High were 7.34 m on the
8.5 m stack and 6.67 m on the 7 m stack. Their height-to-width ratios were
1.16 and 1.05. The two mapped skirt diameters were 33.52 m and 52.09 m.

### Measurements

The table gives terrain and rock submissions in the High v8 tile windows.
Counts include the base terrain and precede frustum culling. Triangle
allowance is per tile. The comparison uses the pre-W117 implementation.

| Site | Triangles before → after | Additional rock draws before → after | Peak added triangles/tile before → after | Longest straight crest run after |
|---|---:|---:|---:|---:|
| Ponta da Piedade | 282,615 → 288,098 | 9 → 9 | 2,804 → 3,192 | 8.23 m |
| Praia da Marinha | 208,612 → 211,504 | 5 → 5 | 2,828 → 3,189 | 6.02 m |
| Benagil | 143,456 → 144,695 | 3 → 3 | 3,074 → 3,182 | 7.36 m |
| Carvoeiro | 177,516 → 181,673 | 4 → 4 | 2,794 → 3,187 | 9.86 m |
| Peniche | 177,275 → 180,918 | 5 → 5 | 2,591 → 3,196 | 10.36 m |
| Cabo Espichel | 249,643 → 254,588 | 7 → 7 | 3,006 → 3,192 | 10.96 m |
| Cabo Girão | 208,824 → 213,476 | 6 → 6 | 2,102 → 3,198 | 12.03 m |

Paired High CPU preparation for four Marinha tiles (`-50/-560`,
`-49/-560`, `-49/-559`, `-48/-559`) took 25.82 → 30.62 ms median
and 32.99 → 35.46 ms p95 per four-tile batch. The benchmark alternated
the two builders for 30 samples after 10 warmups on Node 24.19.0.
Decoding and GPU upload were outside the timed interval. The new
preparation time includes generation of the normals uploaded for rock.

The density audit used the 20 v8 L0 tiles with the most survey-segment
starts in each of the five projections. Across those 100 tiles, Low,
Medium, High and Ultra peaked at +3,108, +3,198, +3,198 and +3,198
triangles per tile against the allowance of fewer than 3,200.

The full test tree used 117 explicit entrypoints and two concurrent
files. It finished in 206.21 s with 1,827 passes, two Copernicus skips and
four failures outside Landscape. Three Ground waterfront measurements
exceeded 30 ms per build and the aggregate check also failed.
The isolated repeat took 38.34 s. It passed Cais do Sodré, Gaia and Aveiro
and still exceeded the budget at Ribeira and Ribeira das Naus.
The waterfront benchmark calls the Ground builders directly.

| v7 waterfront CPU batch p95 | Full suite (ms/build) | Isolated (ms/build) |
|---|---:|---:|
| Ribeira | 34.00 | 31.33 |
| Ribeira das Naus | 39.00 | 31.17 |
| Cais do Sodré | 34.00 | 23.50 |
| Gaia | 7.83 | 7.83 |
| Aveiro | 28.50 | 20.83 |

The camera file contains the nine poses for the integrated High replay
on 21 June 2026 with Clear Nortada, including a separate approach to
each surveyed stack. Heights are metres above sea level. The sandbox
run measured CPU geometry. Live WebGL appearance and GPU timings are
pending the isolated host replay. [Wave 16 camera file](../../tools/qa/cameras/wave16-W117.json)

### Integration requests

- The Piedade landmark's two separate stacks (OSM 157865085 and
  1253692181) use the capped footprint extrusion in
  `client/landmarks/sul/coastal-rock.js`. The landscape cut and stack
  loft cover the surveyed coast and detached Landscape features.
  Adopt `loftSeaStack` in the landmark's `rockStack` to replace the
  flat cap there. Convert its relative `[x, z]` outline into
  `[e, n]` with `n = -z`, retain the landmark heights and materials,
  and pass through the returned normals. Preserve the two authored
  arch openings and the Benagil chamber and skylight.
- Replay the nine camera poses to verify silhouettes, cliff lighting
  and the sand contact in WebGL. Use `tools/qa/capture.mjs` on the host
  under the Wave 5 browser rule.

### Enum requests

None.

## Wave 17 (W123)

Defect 56 had two sources in the Landscape meshes. The calcarenite map's
joints recur every 16 texels and the bedding seams every 8 or 16 texels.
The other bedded rocks used a sinusoidal texture on a repeating map.
The cut audit also found nonmatching edges where a source triangle split
and its neighbor retained the whole edge, as well as added relief columns
whose endpoints subdivided an unsplit crest or toe edge. The original face
materials already used double-sided rendering.

The cut now decides whether to split each source edge consistently for
both incident triangles. A strip with only one supported crossing tapers
to the existing opposite vertex. Interior relief fans keep the crest and
toe edges shared with the indexed ground. The surveyed geological relief,
the beach plane and the authored Benagil openings are still used. The four
seam bands support mixed quality tiles with the existing position and
normal tolerances. The per-tile allowance stays below 3,200 added triangles.

Cliff pigment now combines deterministic noise fields for bedding, broken
fissures, weathering and grain. The bedding stretches laterally and dips
gently. The fissures use a field with a different orientation. Each field
fades as its projected width approaches the pixel footprint. The shader
uses the existing two-component face attribute to anchor colouring in
zone metres through rebases. The material still receives terrain shadows
and composes with the sky hook. It requires no texture asset or survey
change. [Procedural footprint filtering](https://developer.nvidia.com/gpugems/gpugems/part-iv-image-processing/chapter-24-high-quality-filtering)

### Interfaces and verification

```js
buildCliffPatch(mesh, tile, quality = 'high') // { ground, faces, face } | undefined
// faces[i].uv is Float32Array [easting, -northing, ...] in zone metres.
// Positions retain tile-local X/Z and absolute elevation Y.
cliffAppearance(rock, e, y, z, uv, rgb) // void, appends face coordinates and tidal tint
cliffToneLayers(rock) // Array<{ u: number[3], v: number[3], strength: number, fissure?: boolean }>
createCliffMaterial(ctx, rock) // Shared MeshStandardMaterial for this lithology
```

```powershell
node --test --test-concurrency=1 'test/landscape/*.js'
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Measurements

The High v8 controls use 3 × 3 tile windows. The weld audit builds from
Ocean-lowered positions, checks the strip and terrain edges within each
tile, and matches displaced relief on shared tile boundaries within 2 cm.
The pigment reference measures the largest frequency bin as a share of
the first-difference signal along horizontal and vertical traces at 0.125 m
per sample. A periodic grid exceeds 45% on both axes with the same test.

| Site | Cut triangles | Joined relief edges on tile borders | Unmatched edges before → after | Horizontal pigment peak before → after | Vertical pigment peak before → after |
|---|---:|---:|---:|---:|---:|
| Marinha | 6,458 | 8 | 266 → 0 | 5.25% → 1.37% | 20.80% → 5.60% |
| Benagil | 7,310 | 12 | 177 → 0 | 3.81% → 3.68% | 19.77% → 6.26% |
| Carvoeiro | 10,382 | 4 | 403 → 0 | 5.73% → 1.32% | 20.13% → 3.97% |
| Peniche | 8,786 | 20 | 178 → 0 | 2.65% → 1.82% | 2.79% → 3.64% |

For the baseline pigment, the probe sampled the original texture at
its old projected UVs with repeat addressing and bilinear interpolation.
The probe measures pigment before vertex tint, lighting and postprocessing.

CPU preparation compared `cc5a579` and the current builder on the same live
v8 terrain buffers on Node 24.19.0 with other work active on the machine.
Each pair alternated order over 10 warmups and 26 timed samples. Times
are per tile window. They exclude decoding, the Ocean pass and GPU work.

| Site | Tiles | CPU median before → after | CPU p95 before → after | Terrain and cliff triangles before → after |
|---|---:|---:|---:|---:|
| Marinha | 6 | 44.81 → 45.02 ms | 56.47 → 50.65 ms | 211,508 → 211,721 |
| Benagil | 4 | 47.79 → 47.75 ms | 89.31 → 72.99 ms | 144,695 → 144,761 |
| Carvoeiro | 5 | 55.07 → 57.16 ms | 86.89 → 77.48 ms | 181,673 → 181,654 |
| Peniche | 5 | 41.95 → 40.63 ms | 93.52 → 63.71 ms | 180,918 → 180,911 |

The isolated Landscape run passed 74 tests in 12.58 s. Native ANGLE
on the RTX 5080 linked nine GLSL pairs, including each of the seven
cliff lithologies. The five camera records passed complete QA schema
validation. The tests cover the archived v5–v8 tiles without a rebake.

The repository run completed in 219.86 s with 1,906 passes, two skips for
missing raw Copernicus TIFFs and four failure entries outside Landscape.
Three Ground waterfront fixtures exceeded 30 ms per build and their
aggregate test reported the fourth failure. The repository run used
explicit test entrypoints to avoid recursive discovery through `data/`.
The focused Ground timing rerun took 46.55 s. Ribeira returned below
budget while Ribeira das Naus and Cais do Sodré still exceeded it.
The benchmark exercises the Ground builders before the Landscape scene patch.

| Ground waterfront | Full-suite CPU p95 | Isolated CPU p95 |
|---|---:|---:|
| Ribeira | 31.33 ms | 28.67 ms |
| Ribeira das Naus | 46.83 ms | 41.67 ms |
| Cais do Sodré | 49.50 ms | 33.83 ms |
| Gaia | 7.83 ms | 7.83 ms |
| Aveiro | 26.00 ms | 23.50 ms |

### Integration requests

Replay [the five camera poses](../../tools/qa/cameras/wave17-W123.json)
on the v8 client in High at 1280 × 720, with Clear Nortada and 21 June
2026. Compare the upper and lower Marinha seams in `praia-marinha`, then
check fissures and bedding from the closer `marinha-west-stack` pose.
The remaining poses check the seam and the rock finish in the other
three controls. The Wave 17 sandbox excludes the integrated browser
capture. GPU frame timings and the rendered appearance remain pending.

### Enum requests

None.

## Wave 18 (W128)

The existing coastal survey tagged the Madeira and Azores cliff cuts as
basalt. Most of the broad volcanic escarpment lay beyond the 20 m survey
corridor, and L1 lacked a cliff material pass. The raster pass now assigns
steep coastal terrain around surveyed tiles to the appropriate rock batch.
It preserves the surveyed cuts at L0 and the live terrain positions and
normals when only partitioning the raster. It retains mapped agricultural
and paved land cover at L0. The v8 Cabo Girão window emitted 933 existing
terrace sections, including those on cultivated land around the cliff.

The basalt shader uses two scales of laterally coherent lava beds, oxidised
scoria, short vertical fissures, slope-dependent ledge vegetation and
weathered fragments on low deposits. Pixel-footprint filtering fades
the fissures and grit from a distance. Smaller crest relief retains the
survey outline. The Espichel headland and adjacent exposures render as
pale Jurassic limestone with thick, north-dipping beds. Coordinates
remain in zone metres through tile seams, rebasing and LOD changes.

The granite scatter reuses Monsanto's instanced 80-triangle mesh and
cluster placement. The Ground lithology weight, exposed land cover and
sampled elevation govern density. Grounded centres start at 1,600 m and
density increases to 1,740 m. The seeded low domes complement the larger
tors and companion boulders. Every instance uses a clearance radius that
includes its footprint. The 18 m inward tile guard covers neighbouring
building overhangs in the control, and the 85 m Torre exclusion takes its
anchor and radius from the landmark survey.

### Interfaces

```js
volcanicCliffZone(zone) // boolean for Madeira and the three Azores projections
espichelLimestone(e, n, margin = 0) // boolean for the headland region, in mainland metres
hasCliffMaterial(tile) // boolean for surveyed cuts or eligible coastal raster
buildCliffPatch(mesh, tile, quality = 'high')
// { ground, faces, face, rasterOnly?: true } | undefined
// rasterOnly identifies an index partition that can share the original ground attributes.
visitUplandGraniteTors(tile, sample, landcoverAt, add) // void
// Callbacks use tile-local metres and the same signature as visitMonsantoTors.
clearsTorre(e, n, radius) // boolean for mainland metres, including the rock radius
```

```powershell
$entries = Get-ChildItem -LiteralPath 'test/landscape' -File -Filter '*.test.js' | ForEach-Object { $_.FullName }
node --test --test-concurrency=1 test/landscape/index.js @entries
node client/landscape/lithology-audit.mjs 8
node client/landscape/shader-smoke.mjs
```

### Verification

The High controls use 3 × 3 tile windows around the faces. Counts include
the terrain and cliff draw submissions before culling and exclude shadow
passes. Raster-only tiles add at most one colour draw, add zero triangles
and do not add a caster to the shadow pass. The surveyed L0 total stayed
within 3,198 additional triangles per tile versus unpatched terrain.

| v8 control | Tiles | Draws before → after | Total triangles before → after | Rock triangles before → after | CPU p95 before → after |
|---|---:|---:|---:|---:|---:|
| Cabo Girão L0 | 7 | 13 → 14 | 247,261 → 247,261 | 15,321 → 65,344 | 50.39 → 78.24 ms |
| Cabo Girão L1 | 7 | 7 → 11 | 236,544 → 236,544 | 0 → 11,071 | 0.00 → 9.81 ms |
| Porto Moniz L0 | 7 | 12 → 14 | 245,868 → 245,868 | 7,671 → 37,023 | 33.12 → 57.01 ms |
| Porto Moniz L1 | 8 | 8 → 15 | 270,336 → 270,336 | 0 → 18,602 | 0.00 → 16.25 ms |
| Sete Cidades exterior L0 | 7 | 10 → 11 | 244,634 → 244,634 | 9,644 → 21,532 | 26.77 → 47.40 ms |
| Sete Cidades exterior L1 | 6 | 6 → 12 | 202,752 → 202,752 | 0 → 4,861 | 0.01 → 4.39 ms |
| Espichel L0 | 9 | 16 → 16 | 322,094 → 322,094 | 25,547 → 32,865 | 81.88 → 91.11 ms |
| Espichel L1 | 5 | 5 → 9 | 168,960 → 168,960 | 0 → 2,990 | 0.00 → 3.29 ms |

CPU p95 measures the whole tile window over 10 samples after three warm-ups.
These Node 24.19.0 runs were separate and shared the machine with other
work. The interval excludes decoding, Ground preparation, Ocean and GPU
submission. In the 440 × 400 m main escarpment fixture at Cabo Girão,
13,447 steep L0 triangles and 765 steep L1 triangles used basalt. Zero steep
triangles remained in the default terrain batch between 30 and 510 m ASL.
At 1.6 m/pixel, the basalt tone standard deviation was 0.122, its vertical
contrast was 11.34 times the horizontal contrast, and both bed gradients
stayed within 5° of horizontal. Angle measures the bed planes before
weathering.

The 25-tile Estrela camera window yielded 2,813 tors, including a width
range of 6.75–24.97 m and a median of 10.76 m. Ground elevations at centres
spanned 1,601.48–1,991.35 m. The separate Torre-centred window found 3,045
tors and measured at least 1.84 m beyond buildings and 1.26 m beyond road
edges. Every tested rock cleared the Torre radius with its full footprint.

| Estrela preset | Draws before → after | Triangles before → after | Tors submitted |
|---|---:|---:|---:|
| Low | 3 → 4 | 11,112 → 27,996 | 229 |
| Medium | 3 → 4 | 39,112 → 74,996 | 494 |
| High | 3 → 4 | 82,252 → 149,992 | 865 |
| Ultra | 3 → 4 | 149,420 → 265,000 | 1,472 |

The isolated Landscape run passed 73 tests in 17.13 s. An earlier run
encountered a Node allocation failure under machine load. The successful
serial run used `NODE_OPTIONS=--max-old-space-size=320` and counted each
test file once. ANGLE/D3D11 on an RTX 5080 linked all nine shader pairs,
including basalt and Espichel limestone. The five camera records passed the
complete schema. Clearance over the highest terrain or sea at their
positions ranged from 48.00 to 300.00 m.

The cliff compatibility sweep passed all eight L0/L1 controls in every
edition. It loaded 55 tiles apiece on v5 and v6, and 56 apiece on v7
and v8.

The serial repository run passed 1,680 tests, skipped two raw Copernicus
fixtures and reported 13 failures outside Landscape in 580.69 s. The
run used explicit test entries and the same 320 MiB Node heap cap.
Failures covered an assertion about suppressing replaced v4 buildings
in the Lisbon Wave 7 registry test, allocation failures in Ground and
the Lisbon, Norte and Centro landmark suites, and the Ground timing
budgets. The Ground timings exercise geometry before the Landscape
scene patch.

| Ground p95 limit, 30 ms | Full run | Focused run |
|---|---:|---:|
| Dense synthetic L0 | 133.62 ms | 15.62 ms |
| Ribeira | 33.83 ms | 33.83 ms |
| Ribeira das Naus | 41.67 ms | 33.83 ms |
| Cais do Sodré | 33.83 ms | 28.67 ms |
| Gaia | 10.50 ms | 7.83 ms |
| Aveiro | 31.17 ms | 23.50 ms |

### Geological references

- [IFCN, Cabo Girão basalt flows, pyroclasts and slope deposits](https://ifcn.madeira.gov.pt/pt/areas-protegidas/cabo-girao/valores-naturais-e-culturais.html)
- [Madeira geosite inventory, Porto Moniz lava delta and cliffs](https://geodiversidade.madeira.gov.pt/geossitios/madeira/porto-moniz/pm01-vila-do-porto-moniz)
- [Azores Geopark, Sete Cidades exposures at Ponta da Ferraria](https://www.azoresgeopark.com/media/docs/trilho_ferraria.pdf#page=9)
- [Kullberg et al., Cape Espichel structural geology](https://research.unl.pt/ws/portalfiles/portal/325791/Kullberg%20et%20al%20%28Mem%20Geoc%20MNHN%202000%29.pdf#page=12)
- [Vieira et al., granite landforms and summit plateaux of Serra da Estrela](https://www.sciencedirect.com/science/article/abs/pii/S0169555X14003924)

### Integration requests

Replay [the five Wave 18 cameras](../../tools/qa/cameras/wave18-W128.json)
in High with v8 using the Wave 5 isolated browser launcher on the
render host. At Girão, Porto Moniz and Ferraria inspect bedding, crest
transitions and the low deposits, then compare the Espichel finish with
the platform and the Estrela outcrops with the Ground colour. The
stratigraphy, vegetation and debris appearance are procedural. The surf,
the geological ground colour and the exact coastal platform footprint
come from the other Wave 18 modules. The rocks are render instances and
use the baked surface for player collision. Integrated frames and GPU
cost for these views remain pending.

### Enum requests

None.

## Wave 19 (W133)

The national coastal survey is stored in 4,096 m regional cells. Each feature
has one storage cell, and the coverage index records dependencies where its
reach crosses a cell edge. Profiles retain their original 1/8 m horizontal
and 1/10 m elevation precision and their tie order. Beach rings and formation
footprints are stored whole. Decoded profiles and spatial indexes follow the
regional cache's shard lifetime.

The tile worker prepares the shards before it builds Landscape data and uses
the local survey to filter scatter on cut faces. The base payload streams
independently of the Landscape extension. The main plugin applies available
survey data to the live keyed terrain mesh and cancels pending mounts on tile
removal. While the survey is unavailable, the baked terrain and sand remain
visible. A tile that stays visible after a failed request can pick up the
survey when remounted after the loader's retry interval.

The cut reuses sampled profiles if it must try a denser tile again and
classifies rock after the cut has fit the triangle budget. Raster normals
reuse the cross product from triangle classification. The builder writes
face attributes into their final typed arrays and samples raster pigment
once per vertex and material. Five L0 controls retained byte-identical
ground and cliff buffers, including normals, UVs and vertex colours.

Volcanic L2 and L3 use the basalt material on resolved slopes. The High L3
render grid can average several kilometres of relief into each face, so it
uses a 0.24 grade threshold for basalt. L2 retains the 0.70 cliff threshold
and the existing lower talus threshold for explicitly mapped rock. The far
pass partitions indices and preserves the live terrain and its normals.

### Interfaces and reproduction

```js
// Landscape tile builder
prepare(tile, signal?) // Promise<void>

// Landscape main plugin
createLandscapePlugin({ regionalData } = {}) // Landscape plugin with optional test loader

// coastal-survey.js
prepareCoastalSurvey(tile, signal?, loader?) // Promise<boolean> | false
coastalShards(tile, loader?) // { profiles, sand, formations }[] | undefined
coastalFeatures(tile, shards?) // { beachAt(e, n, padding?), formations }

// cliffs.js
hasCliffSurvey(tile, shards?) // boolean
hasCliffMaterial(tile, shards?) // boolean
buildCliffPatch(mesh, tile, quality = 'high', timings?, shards?)
// { ground, faces, face, rasterOnly?: true } | undefined
// timings is an optional mutable map from phase names to milliseconds.

// pipeline/regional/export-coastal-survey.mjs
exportCoastalSurvey(profiles, beaches, formations) // Promise<{ files, bytes, largest }>
```

```powershell
node pipeline/regional/export-coastal-survey.mjs
node client/landscape/survey-coastal-cliffs.mjs --write --features=data/features-v4 --terrain=data/terrain-v6
node --test --test-concurrency=1 test/landscape/wave19.test.js
node --test --test-concurrency=1 'test/landscape/index.js' 'test/landscape/*.test.js'
```

The standalone exporter defaults to the local v4 features and v6 terrain.
It also accepts the previously generated atlas file as a positional input
for migration. The re-export from that atlas matched all 373 assets by
SHA-256. The dataset totals 1,268,970 raw bytes and 736,886 bytes summed
across individually gzipped files. The largest asset is 23,389 bytes.
The index is 15,353 raw bytes and 3,001 gzip bytes.

### Verification

Static JavaScript import closures were measured with Node 24.19.0 and each
asset gzipped separately. The baseline uses the pre-wave Landscape modules
with the same unowned modules as the candidate. A coastal visit loads JSON
outside these closures.

| Import closure | Raw before → after | Gzip before → after |
|---|---:|---:|
| Landscape main plugin | 1,945,321 → 729,146 B | 909,645 → 249,629 B |
| Landscape worker builder | 577,169 → 610,506 B | 200,276 → 211,716 B |
| Eager coastal survey data | 1,226,594 → 0 B | 663,014 → 0 B |

The accelerated High L0 Cabo Girão fixture used seven v8 tiles and kept
247,261 total triangles, 65,344 basalt triangles and 14 draws. The highest
per-tile increase was 3,198 triangles. The isolated Landscape run passed
84/84 tests in 19.64 s, with a window median of 42.60 ms and p95 of
50.34 ms against 55 ms. This uses 12 warm-ups and 24 timed windows with
ground input built beforehand. A separate pair of runs with that protocol
measured 86.29 → 43.49 ms median and 108.08 → 50.77 ms p95. The initial
pre-change phase profile used 3 warm-ups and 10 windows and measured
77.07 ms median and 87.15 ms p95. Wave 18 reported 78.24 ms p95. The timers cover CPU
preparation of the live-shape buffers and exclude streaming, draw submission
and GPU time. Phase medians come from separate timed windows and do not sum
to the window median.

| Cabo Girão phase | Before median | After median |
|---|---:|---:|
| Coverage | 0.06 ms | 0.17 ms |
| Raster-only tiles | 0.29 ms | 0.36 ms |
| Sample profile grid and adjust ground | 17.13 ms | 5.41 ms |
| Split terrain and classify lithology | 14.21 ms | 3.63 / 9.55 ms |
| Create cut relief and smooth normals | 9.69 ms | 6.70 ms |
| Emit raster and face attributes | 23.88 ms | 14.44 ms |
| Pack terrain and faces | 6.88 ms | 0.83 ms |

The real High L2/L3 controls emitted 1,717/119 basalt triangles at Cabo Girão,
187/19 at Flores, 103/85 at Pico and 89/2 at Sete Cidades. All four volcanic
zones passed the synthetic L2/L3 mesh and material checks. Tests also cover
unavailable shards, an aborted main-thread mount, the worker preparation
hook, and archived ground and coastline fixtures. Twelve camera records
passed the complete QA schema, with 22–900 m of clearance above terrain
or mean sea level. The local game server served the index and three
Piedade shards with HTTP 200, JSON content type and gzip encoding.

The serial repository run used `node --test --test-concurrency=1
'test/**/*.js' 'test/**/*.mjs'` to avoid discovery through the national
data directory. Cabo Girão passed at 41.78 ms median and 49.88 ms p95.
The run finished in 440.86 s with 1,955 passes, two missing-Copernicus-TIFF
skips, and three failures in Ground's waterfront budget group. Ribeira
and Ribeira das Naus measured 31.17 and 31.33 ms p95 per build against
30 ms, also failing the parent test. These timings cover the Ground
builder before the Landscape scene patch. The two Wave 7 Landmark files
outside `test/` passed 55/55 in a separate serial run of 11.13 s.

### Integration requests

Deploy `client/regional/coastal-survey/` with the static client assets.
Replay [the Wave 19 camera set](../../tools/qa/cameras/wave19-W133.json) on
v8. Use the normal PNG capture mode for the offshore cameras, since they
are beyond the tour runner's nearby land-L0 requirement. Compare loaded
Marinha, Benagil, Peniche and Piedade with the baseline, and inspect basalt
on the near and distant island faces. Integrated frames and GPU timings
remain to be checked on the render host through the Wave 5 browser launcher.

### Enum requests

None.

## Wave 20 (W142)

Calheta's earlier basalt partition left thousands of steep triangles with the
ground bitmap. The v8 three-by-three L0 window contained 4,267 steep retained
triangles in `ORCHARD` cells above 4 m. The 4 m landcover cells represented the
cultivated parcel as a whole, including exposed rises within it. A binary
material boundary also followed the terrain triangles.

Madeira and the Azores now blend basalt into the live L0 and L1 terrain draw.
The continuous slope ramp starts at a 0.38 grade; triangles at 0.70 and above
get full basalt beyond the 0.62–3.2 m tidal fade. The interpolated normal
extends the blend into the shoulders. This rule covers island slopes during
base streaming and over mapped agricultural parcels, while gentle treads
retain their planted finish. The soil colour and bump fade as the basalt
takes over. Nearly vertical skirts stay outside the terrain blend.
The L0 surveyed crest and toe cut retains its geometry and separate basalt
draw. The mainland uses its existing geometry and materials. L2/L3 keep the
existing volcanic slope partitions and share the new basalt finish.

Two elevation-based bands retain the original frequency vectors and
strengths, including their shallow dip. A triplanar fragment and weathering
pattern uses absolute zone metres with weights from the squared geometric
normal. Individual projections filter by the pixel footprint. The smooth
normal continues to control vegetation on ledges. The painted slopes and
survey strips use the same pigment function and tidal colour.

### Interfaces and verification

```js
// cliff-lithology.js
hasVolcanicTerrainFinish(tile) // boolean, non-sea L0/L1 tiles in the four island zones
applyVolcanicTerrainFinish(material, tile) // void, patch a tile-owned MeshStandardMaterial
// The Landscape plugin applies the hook after its optional landcover mask.
// buildCliffPatch(mesh, tile, quality = 'high', timings?, shards?) retains its signature.
// hasCliffMaterial(tile, shards?) identifies surveyed or partitioned geometry.
```

```powershell
node --test --test-concurrency=1 'test/landscape/index.js' 'test/landscape/*.test.js'
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

In the Calheta v8 High fixture, the reference evaluates the render mesh at
each LOD using the worker entry point. It checks every steep terrain face
whose three vertices are above the tidal fade. The density metric compares
the RMS of the three weighted projection Jacobians along and across the
fall line at both fragment scales. Bedding is a separate geological signal
and retains its intentional directionality.

| Calheta | Steep terrain faces | Uncovered | L0 cultivated faces covered | Soft shoulders | Maximum density ratio |
|---|---:|---:|---:|---:|---:|
| L0 | 56,529 | 0 | 4,514 | 29,522 | 1.414 |
| L1 | 2,037 | 0 | — | 2,571 | 1.414 |

The Cabo Girão offshore bedding reference retained a pigment standard
deviation of 0.122 and a vertical-to-horizontal contrast ratio of 11.34.
The 8,650 surveyed cut triangles matched the Wave 19 positions, normals, UVs
and tint buffers byte for byte. The mainland buffer hashes stayed exact.
ANGLE/D3D11 on an RTX 5080 compiled and linked ten shader pairs, including the
combined Landscape terrain and volcanic shader. Its standalone smoke test
took 775 ms for the combined pair and 435 ms for the standard Landscape
terrain pair. All five camera poses passed the complete schema, with
48–754 m of clearance above the v6 terrain or mean sea level.

The paired CPU run alternated Wave 19 and Wave 20 on prebuilt v8 High terrain.
Each fixture used 12 warm-up windows and 24 timed windows per version. The
timings cover the cliff patch builder and exclude decoding, Ground preparation,
material compilation and rendering. Draw counts cover terrain and cliff faces
in the main pass before culling.

| Fixture | Tiles | CPU median | CPU p95 | Draws | Triangles |
|---|---:|---:|---:|---:|---:|
| Cabo Girão L0 | 7 | 41.77 → 23.44 ms | 48.17 → 27.90 ms | 14 → 12 | 247,261 → 247,261 |
| Calheta L0 | 8 | 50.36 → 20.58 ms | 58.29 → 26.92 ms | 15 → 11 | 279,753 → 279,753 |
| Calheta L1 | 8 | 10.34 → 0.06 ms | 12.35 → 0.09 ms | 14 → 8 | 270,336 → 270,336 |

Cabo Girão kept the maximum addition of 3,198 triangles per L0 tile. W133
reported 50.34 ms p95 in the isolated Landscape run and 49.88 ms in its full
run. The Wave 20 isolated Landscape suite passed 86/86 in 22.52 s and
measured 24.85 ms median and 30.69 ms p95, within the 55 ms budget.
A compatibility sweep at Calheta and Cabo Girão loaded 30 L0/L1 tiles in
each edition from v5 through v8. All stayed within 3,198 additional triangles
per tile.

The full serial run finished in 501.67 s with 2,023 passes, two missing
Copernicus TIFF skips, and three failures in Ground's waterfront budget
group, including the parent test. Ribeira measured 33.83 ms and Ribeira das
Naus 31.33 ms CPU p95 per build against the 30 ms limit. Those timings
measure Ground terrain, roads and areas before the Landscape scene patch.
Landscape passed in the full run. Cabo Girão measured 20.68 ms median and
23.29 ms p95 there.

### Integration requests

Replay [the five camera poses](../../tools/qa/cameras/wave20-W142.json) in
High on the v8 client through the Wave 5 isolated browser launcher. Inspect
the cultivated slopes from both Calheta poses, the horizontal bedding from
offshore Cabo Girão, and the volcanic face beside the surf at Porto Moniz.
Use Cabo da Roca as the mainland control. Integrated browser frames and GPU
frame cost remain unverified in the sandbox.

### Enum requests

None.

## Wave 21 (W145)

The L0/L1 terrain finish now uses the baked cover in every volcanic zone.
Mapped rock and quarry contribute basalt directly. Unclassified ground
transitions to basalt from grade 0.82 to 1.16 (39 to 49 degrees), centred
near 45 degrees. Forest, grass and scrub transition only at grades 1.73
to 2.48 (60 to 68 degrees). Cultivation has an intermediate threshold.
Moderate slopes receive a mix of damp soil, moss and fern tones. Water,
beaches and developed surfaces retain their existing palettes. The
surveyed sea cliffs retain the separate triplanar basalt draw, including
the original Cabo Girão bedding and crest-to-toe geometry.

A 2 × 2 area average of the baked classes encodes separate weights for
vegetation, rock and surfaces with their own finish. Bilinear filtering
and mipmaps interpolate those weights across roughly 8–16 m at L0 and
32–64 m at L1. A sub-texel offset in zone metres breaks up the grid
alignment. The interpolated terrain normal governs basalt coverage
across triangles. The geometric normal keeps the triplanar projection
and allows soil to cover an isolated steep face under a gentler crest.
Tile edges clamp the tile's own mask samples. The L2/L3 distance
partition continues to use its existing coarse cliff rules.

### Interfaces

```js
volcanicCoverMask(landcover) // { side, pixels: Uint8Array } | undefined
applyVolcanicTerrainFinish(material, tile, cover?) // void
// cover = { texture: THREE.DataTexture, side }
```

Landscape owns the cover texture and releases it on hide. L0 builds it
from the base payload's landcover. The Landscape builder supplies
`data.volcanicCover` at L1. An L1 startup payload without that data
uses the vegetation slope ramp until its extension arrives. The mask
contains 16,384 bytes per 128 × 128 baked raster before GPU mipmaps.

### Verification

```powershell
node --test --test-concurrency=1 'test/landscape/index.js' 'test/landscape/*.test.js'
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The isolated Landscape suite passed 89/89 tests in 21.88 s. The v8 High
reference sampled every forest cell centre in the nine-tile Fanal L0
window and eight available L1 tiles. A cell counts as mostly basalt at
50% or greater contribution.

| Fanal | Forest cells | Mostly basalt, W142 → W145 | W145 basalt fraction | W145 summed basalt contribution |
|---|---:|---:|---:|---:|
| L0 | 102,788 | 67,335 → 1,332 | 1.30% | 1.35% |
| L1 | 93,351 | 55,408 → 42 | 0.04% | 0.12% |

Calheta had a terrain finish at every tested steep face centre above the
tidal band in eligible landcover. The High reference counted 56,201 L0
and 2,012 L1 faces at grade 0.70 or greater. Of those, 576 and 145 fell
within a feathered transition with less than 95% finish. The triplanar
density ratio remained at most 1.414. The diagonal boundary test's
largest basalt-weight change was 0.040 over 0.25 m, with a longest
horizontal run of 4 m. The W142 Cabo Girão cut strips kept the exact
buffer hash, including all 8,650 cut triangles. Its bedding reference
retained pigment standard deviation 0.122 and directional contrast
ratio 11.34.

The separate paired Cabo Girão CPU run used the same seven prebuilt v8
High L0 terrain tiles, 12 warm-up windows and 24 timed windows per
variant, in alternating order. The baseline p50/p95 was 24.36/29.34 ms.
Including mask generation gave 21.80/26.22 ms, within the 30.8 ms
window budget. The mask by itself took 0.39/0.50 ms p50/p95, so the
paired total difference is timing variation. The isolated suite's
geometry-only measurement was 23.44/25.96 ms p50/p95. The window used
12 draws and 247,261 triangles. These timings exclude streaming, texture
upload, material compilation and rendering.

The same geometry-only check measured 37.96/50.53 ms p50/p95 in the
serial repository run. It passed the historical suite assertion of 55 ms
and exceeded the 30.8 ms isolated target during that shared run.
The serial run finished in 647.47 s with 2,037 passes, two skips for
missing Copernicus TIFFs and nine failures outside Landscape. Buildings
reported an Évora profile name and chimney vertex-count mismatch, each
twice through the suite's entry points. Ground exceeded the 30 ms limit
at dense L0 (30.57 ms) and in the waterfront group (Ribeira 36.50 ms,
Ribeira das Naus 34.00 ms and Aveiro 31.17 ms, plus the failed parent).
All Landscape checks passed.

The Cape and Calheta compatibility check covered 29 land-containing
L0/L1 tiles in each of v5, v6, v7 and v8. All L1 extension masks matched
the direct masks byte for byte. ANGLE/D3D11 on an RTX 5080 compiled
and linked all 11 shader pairs. The six replay poses passed the camera
schema and the Fanal close pose measured 60.20 m above the v8 ground.

### Integration requests

The Wave 21 ownership table limits this worker to Landscape paths. The
[six camera poses](../../test/landscape/wave21-W145.json) are ready to use
from that path or to copy into the QA camera directory during integration.
Compare the two Fanal and two Calheta views on v8 High. Use
`tools/qa/capture.mjs --png` for the offshore Cabo Girão camera. Check the
Cabo Girão bedding and the Sete Cidades crater wall as controls. Integrated
images, the appearance at neighbouring tile boundaries and GPU frame
cost require replay through the Wave 5 browser launcher.

### Enum requests

None.

## Wave 22 (W147)

Terrain masks and volcanic cover update live uniforms. Cliff faces and the matching ground cut and beach adjustment mount together once the face programs are ready.
See [Render NOTES](../render/NOTES.md#wave-22-w147) for interfaces and validation.

### Integration requests

See Render NOTES.

### Enum requests

None.

## Wave 23 (W151)

Granite terrain uses a filtered open-ground, bare-rock and protected-cover mask
over the existing lithology regions. Slabs, granite grus, grass, broom and
heather pigment use zone-metre fields. Slope changes the slab fraction.
Oblique joints retain soil and vegetation. Estrela changes to a matgrass
palette with altitude. At a mixed rock and farm edge, the continuous finish
blends through the filtered ground bitmap and preserves the field material
away from the edge. The mask occupies 16,384 bytes per affected tile before
mipmaps and is released when the tile hides. Ground no longer repaints
eligible rock polygons with an opaque bitmap layer where baked rock cover is
available. No data migration is needed.

Monsanto's seeded placements use linked piles with more frequent companions
and capstones and a stronger burial allowance. The shared granite mesh now
has broad planar joints and bevelled shoulders. Thin weathered seams fade with
pixel footprint. Estrela retains its placement, polishing and dimensions.
The per-rock geometry drops from 80 to 64 triangles. Both sites retain the
footprint, road, tile edge and Torre clearance rules. Tors are render
instances. Player collision at these sites uses the existing baked surface.

The Lagoa do Fogo repro samples the western end of the north wall in v8 tile
`4/0/-15/45`, around 37.76168° N, 25.48598° W. A CPU camera ray at pixel
(296, 292) of a 1280 × 720, 67° vertical-FOV view hits steep `LC.DEFAULT`
near the lake and scrub. The tile contains zero `LC.ROCK` cells, zero
`AREA.ROCK` polygons and zero cliff-patch faces. The old slope rule
treated the unclassified ground as exposed. Mixed shore texels also
counted their water fraction against the vegetation weight. The dry
fraction now controls that normalisation and a filtered distance from
Azorean inland-water cells softens the transition on the dry side. Mapped
bare rock keeps its exposure response.

On Madeira, a separate use of the same cover channel encodes distance to the
existing marine coast. The steepest slopes within 520 m of the coast can pick
up basalt scars and bedding below the highland forest belt. The strength is
filtered over shore distance, elevation, continuous slope and banding in
zone metres. The existing surveyed coastal strips and L2/L3 partitions
retain their geometry. The marine mask uses the coarse coastline at all
LODs because the precise swash shard halo covers only 176 m.

The granite jointing and grus use the landform descriptions for the Monsanto
inselberg and Penedos Juntos. Madeira's banding follows the documented
lava sequences and pyroclastic deposits. [Naturtejo, Monsanto inselberg](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/)
[Naturtejo, Penedos Juntos](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/)
[Madeira Geosite Inventory, Porto Moniz](https://geodiversidade.madeira.gov.pt/images/images/076_Porto_Moniz_Xen%C3%B3litos.pdf#page=8)

### Interfaces

```js
// client/landscape/volcanic-cover.js
graniteCoverMask(landcover) // { side, pixels: Uint8Array } | undefined
volcanicCoverMask(landcover, tile?) // same shape, optional tile adds the shore channel
// client/ground/rock-surface.js
hasGraniteTerrainFinish({ zone, originX, originY, size }) // boolean
sampleGraniteGround({ zone, e, n, h, slope, cover, footprint = 0 })
// { color: [r, g, b], weight, rock, vegetation, bump }, linear RGB and zone metres
// client/ground/coast-source.js
coarseCoastForZone(zone) // national metric coastline index | undefined
```

`build(tile, opts)` adds optional `data.graniteCover`. At L1 it retains
`data.volcanicCover`. `applyVolcanicTerrainFinish(material, tile, cover?)`
and `visitMonsantoTors(tile, sample, landcoverAt, add)` keep their signatures.
The terrain cache key remains `gnd.terrain`. The neutral state of the
granite uniform has side 0. The optional fourth volcanic-mask channel
defaults to 255 when there is no shore influence.

### Verification

```powershell
$w151 = @(rg -l 'node:test' test/ground test/landscape -g '*.js' | Sort-Object)
node --test --test-concurrency=1 @w151
$allW151 = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$allW151 += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @allW151
node client/landscape/tor-audit.mjs 8
node client/render/program-audit.mjs 3c68998
node client/landscape/shader-smoke.mjs
```

The focused Ground and Landscape suites passed 247 of 247 checks in 62.36 s.
The final rock-to-field edge adjustment and six Wave 23 regression checks
passed together in 0.88 s. Real-data controls use High and v8. The program
audit recorded one terrain variant before and after at Cabo Girão (50
tiles), Calheta (59), Lisbon Baixa (123) and Porto Ribeira (127) across
startup and extension. The granitic, marine and crater fixture audit also
recorded one painted terrain variant. Native ANGLE/D3D11 on an RTX 5080
compiled and linked all 11 standalone shader pairs. The Landscape terrain
pair took 823 ms and the combined terrain and basalt pair took 1,427 ms
in that smoke run.

The serial repository run used 127 entry points and completed in 400.12 s.
It recorded 1,925 passes, zero failures and two skips. The integrated
terrain shader test linked on ANGLE and passed its neutral readback
comparison. The warmed dense L0 ground build measured 16.29 ms p95
in the focused run and 16.35 ms in the full run. The v7 waterfront CPU
batch p95 was 26.17 / 28.67 ms at the Ribeira and 28.67 / 28.67 ms
at Ribeira das Naus (focused / full), below 30 ms at both sites.

| v8 CPU fixture | Measured result |
|---|---|
| Monsanto diagonal | Largest rock-cover change 0.043 over 0.25 m and longest horizontal terrace 2 m |
| Monsanto mapped rock | 29,617 samples, 60.2% slab, 23.3% vegetation, 16.5% mixed or grus |
| Estrela mapped rock | 7,267 samples, 62.3% slab, 23.9% vegetation, 13.8% mixed or grus |
| Monsanto piles | 755 blocks, 315 of 322 bases with companions or caps, 213 bases exposing 5–15 m, burial 26.4–47.6% |
| Fogo exposure | 2,374 → 0 mostly-basalt samples, peak weight 1.000 → 0.024, maximum 0.5 m weight step 0.125 → 0.015 |
| North Madeira steep vegetated nearshore | L0 1,328 → 1,498 mostly basalt out of 4,400. L1 450 → 691 out of 2,530. |
| Fanal forest | L0 1,332 of 102,788 mostly basalt (1.30%). L1 152 of 93,351 (0.16%). |
| Calheta steep faces | L0 56,201, including 4,511 cultivated faces. L1 2,012. Zero uncovered in either LOD. |

Slab and plant categories use weights of 0.65 and 0.35 respectively.
Mostly basalt means weight at least 0.5. Madeira's north shore uses
the Seixal window at the offshore replay. The camera schema and the
four unchanged tour poses passed. The close Monsanto camera is 1.75 m
above the v8 terrain. Compatibility built 70 selected L0/L1 tiles per
edition in v5, v6, v7 and v8, with 33 granite and 34 volcanic masks in
each edition.

The paired workload used Node 24.19.0 with the same decoded tiles before
and after, 18 timed 25-tile build windows after eight warm-ups, and 80
timed nine-tile mask windows after 30 warm-ups. A serial repository suite
was active. The mask timing excludes texture upload, and the build timing
excludes rendering. Shapes and placement remain inside the existing
scatter caps at every quality. Monsanto High uses 104,717 triangles and
seven draws (previously 119,725 and seven). Estrela High uses 149,996
triangles and four draws (previously 149,992 and four).

| CPU window | Before p50 / p95 | After p50 / p95 |
|---|---:|---:|
| Monsanto build | 144.831 / 179.051 ms | 138.918 / 204.888 ms |
| Estrela build | 96.261 / 123.974 ms | 101.118 / 115.304 ms |
| Seixal volcanic mask | 0.588 / 0.874 ms | 1.728 / 2.248 ms |
| Fogo volcanic mask | 0.428 / 0.686 ms | 1.703 / 2.849 ms |

The masked finishes are procedural approximations based on the baked
cover, slopes and coastline. Cover textures clamp at tile edges as in
Wave 21. Integrated browser frames and GPU frame costs are unverified.

### Integration requests

Replay [the six W151 cameras](../../tools/qa/cameras/wave23-W151.json) using
the Wave 5 browser launcher on the integration host with v8 terrain data
and High quality. The offshore Madeira view uses `capture.mjs --png`
because the open sea can fail the tour's land-L0 gate. Compare the Fogo
patch and the Fanal forest against the original national poses.

```powershell
node tools/qa/capture.mjs http://localhost:8080 tools/qa/cameras/wave23-W151.json logs/qa/w151-after --png
```

### Enum requests

None.

## Wave 24 (W153)

The W151 tor placements and 64-triangle far model still supply the piles.
The near model subdivides the same surface to 240 triangles, including a
simpler sealed underside. It rounds existing vertices, smooths welded
normals and stores the original faceted normals and surface for the morph.
Positions, normals and pigment transition from full detail at 34 m to the
original surface at 52 m, measured from each block's centre. The scatter
planner preselects the near mesh within 68 m to cover the 16 m anchor step.
It can add one instanced draw, uses at most 12% of the existing triangle cap
for detail and falls back to the far model if the budget is exhausted.

The tor shader uses rounded sheeting fractures, a separate upright joint
set, filtered irregular feldspar and mica grains, pits, lichen, dark runoff
and moss near ground contact. Fragment relief changes shading without
changing collision. The granite terrain finish uses broad irregular
pockets and two straight fracture sets with staggered spacing, variable
widths and interrupted fill. Filtered terrain concavity and grounded tor
footprints increase soil retention in the existing granite mask's alpha
channel. The terrain effect keeps its original uniform activation and
texture dimensions.

### Interfaces

```js
modelData() // catalogue; MODEL.TOR_NEAR has torBase and torNormals Float32Arrays
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
graniteCoverMask(landcover, size?, sample?, tors?, stride?) // { side, pixels: Uint8Array } | undefined
sampleGranitePockets(e, n, footprint = 0) // { patch, islands, joints: [number, number] }
sampleGraniteGround({ zone, e, n, h, slope, cover, footprint = 0 })
// cover = [open, mappedRock, protectedCover, retention?] in [0, 1]
// returns { color, weight, rock, vegetation, bump }
torJointPhases([x, y, z], seed) // [sheetingPhase, uprightPhase] in metres
torJointDepth(position, seed, weather, islands, pixelWidth) // metres of filtered bump amplitude
```

The near model is selected on the main thread. The existing worker scatter
records continue to use `MODEL.TOR`. The granite mask alpha is 255 with no
extra retention and decreases as retention increases. This preserves the
neutral behavior of the older mask.

### Granite coverage and shape

The targets are 12–23% visually dominant bare slab at Monsanto, with a
vegetated majority, and 26–40% on the Estrela plateau. These target ranges
refer to natural open or mapped-rock L0 samples in the v8 camera windows.
They are render calibration rather than a land-cover estimate. The Estrela
target is centred near the 32% bare rock measured across the larger upper
plateau study area. Its field survey also locates matgrass in depressions.
Naturtejo describes Monsanto's scattered, rounded blocks separated by
fractures and differential weathering. The Monsanto percentage is an
authored target for the more vegetated hill. Both regions increase exposure
on steeper slopes and reduce it in hollows.
[Ferreira, Mora and Rodríguez-Echeverría (2025)](https://www.scielo.pt/scielo.php?lng=en&nrm=iso&pid=S0430-50272025000300202&script=sci_arttext&tlng=en)
[Naturtejo, Monsanto inselberg](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/)
[Naturtejo, Penedos Juntos](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/)

| v8 L0 control | Eligible samples | Dominant slab | Vegetated |
|---|---:|---:|---:|
| Monsanto natural | 77,689 | 15.9% | 74.6% |
| Estrela natural | 134,215 | 33.5% | 54.8% |
| Monsanto mapped rock | 29,617 | 41.8% | 38.2% |
| Estrela mapped rock | 7,267 | 67.4% | 22.4% |

Dominant slab means rock weight at least 0.65. Vegetated means plant weight
at least 0.35. The maximum shared-vertex normal crease fell from 67.1° to
less than 0.001° while normals along rounded faces varied by up to 44.4°.
At morph zero, the subfaces matched the coarse planes, area, pigment and
normals. The effect's sheeting reference measured 0.052 m⁻¹ of curvature.
The two joint beds provide 23 mm of relief at a 20 mm pixel footprint.
The terrain joint sets cross at approximately 84°. Their p10–p90 widths
were 0.80–2.40 m and 0.70–2.35 m, with 31% and 42% gaps and no more than
0.10 m centre drift over 150 m.

### Scatter budget and cameras

| v8 High camera | Scatter draws before → after | Scatter triangles before → after | Near tors |
|---|---:|---:|---:|
| Monsanto aerial | 7 → 7 | 104,717 → 104,717 | 0 |
| Monsanto eye | 7 → 8 | 107,185 → 108,417 | 7 |
| Estrela aerial | 4 → 4 | 142,692 → 142,692 | 0 |
| Estrela eye | 4 → 5 | 150,000 → 149,992 | 10 |

These are CPU-planned Landscape scatter submissions in a 25-tile L0 window.
Both eye cameras are 1.75 m above the v8 terrain, about 14 m from their
framed tor's conservative horizontal footprint and aimed slightly across
it. The two aerial poses exactly match the national tour. Both eye shots
use clear nortada on 21 June at 12:00 or 12:30 local game time.
[Replay cameras](../../tools/qa/cameras/wave24-W153.json)

### Waterfront

Ground's paired v7 High replay identified plaza geometry draping as the
dominant phase at Ribeira das Naus. It now clips both sides of each grid
diagonal in one pass and skips edge clamping on interior sampler probes.
The separate paired wall-clock benchmark at `934ca7c` ran 80 measurements
per implementation, after 16 warm-ups. Area clipping and mesh emission
went from 12.92/19.06 to 10.71/14.88 ms p50/p95. The total ground build
went from 21.83/30.72 to 20.10/26.58 ms. This wall-clock probe includes
terrain, areas, roads and merge. The budget test separately uses thread CPU
time, 360 builds per site and the median of three batch p95s.

The five v7 merged payloads including packed waterfront collision match the
SHA-256 hashes captured before the edits. For Ribeira das Naus the hash is
`92fa2cbf10d5aabe79981b9785ae0ddf5458c0e7cf7ea302c71231f9acece0a8`.
The Git comparison also checks complete terrain, bank, collision and area
buffers for a sixth marine control at Espichel. Both checks run with the
original timing limit and mesh triangle checks.

### Verification

```powershell
node --test test/ground/waterfront.test.js
node client/ground/benchmark-waterfront.mjs 934ca7c
$focused = @(rg -l 'node:test' test/ground test/landscape -g '*.js' | Sort-Object)
node --test --test-concurrency=1 @focused
node client/render/program-audit.mjs 934ca7c
node client/landscape/shader-smoke.mjs
$all = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$all += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @all
```

Node 24.19.0 passed all 254 focused Ground and Landscape tests in 63.33 s.
Ribeira das Naus measured 23.33 ms CPU batch p95 in the isolated waterfront
file and 23.50 ms in the focused module run. The focused run measured
26.00 ms at Ribeira, 18.33 ms at Cais do Sodré, 7.83 ms at Gaia and
20.83 ms at Aveiro.

The program audit recorded one painted terrain variant before and after at
Cabo Girão (50 v8 tiles), Calheta (59), Lisbon Baixa (123) and Porto Ribeira
(127). The Landscape scatter count was also one before and after at those
four controls. A supplemental audit of actual Monsanto and Estrela L0/L1
startup and full payloads likewise recorded one terrain variant. A local
compatibility pass decoded both levels at each site in each of v5–v8,
creating four 16,384-byte granite masks per bake and retaining the two
tor-bearing L0 tile records. Native ANGLE/D3D11 on an RTX 5080 compiled and
linked all 11 shader pairs. The scatter pair took 281 ms, terrain 775 ms
and combined terrain/basalt 1,572 ms in that run.

The serial repository run used 129 entry points and finished in 420.88 s.
It recorded 1,939 passes, zero failures and two skipped DEM checks.
The native terrain controls had zero maximum absolute RGBA delta for
32,768 pixels in each of painted and bare modes. Waterfront CPU batch p95
values were 23.50 ms at Ribeira, 23.33 ms at Ribeira das Naus, 21.00 ms
at Cais do Sodré, 7.83 ms at Gaia and 23.33 ms at Aveiro.

### Integration requests

Replay the four cameras in High on the integration host with v8 using the
Wave 5 isolated browser launcher. At the two eye-height poses, compare the
crystal grain, runoff and joints against the aerial silhouettes. Camera
positions, program counts and shader linking were validated locally.
Integrated pixels, framing and live GPU frame timings require that replay.

```powershell
node tools/qa/capture.mjs http://localhost:8080 tools/qa/cameras/wave24-W153.json logs/qa/w153-after --png
```

### Enum requests

None.

## Wave 29 (W178)

The first-pass measurements below document the marsh classification and
the initial visual pass. The [aerial review revision](#aerial-review-revision)
supersedes its creek routing, colour and performance results.

Defect 113. Landscape distinguishes low tidal wetland from the existing
freshwater marsh finish. Coastal context comes from mapped `SEA` or the
existing coarse coastline within a 12 km mainland belt or 1.5 km island belt.
Within that context, wetland up to 3.2 m ASL qualifies. The limit rises to
5 m within 64 m of a mapped `SEA` or `WATER` cell to tolerate local DEM
relief. The thresholds approximate tidal influence for rendering.
The wetland and salt-pan choices made by the regular field pass take
precedence over the new treatment.

A distance transform over the tile's baked water raster guides the
shoreline strip and creek widths. In tidal texels only, B of the original
categorical mask stores the direction of increasing distance and A stores
the centre distance over a 96 m range. At native mask resolution, the
shader reconstructs part of the within-texel gradient from those bytes.
Zone-metre meanders and tapered side branches give narrow interior creeks
and wider, more frequent creeks near mapped water. Bank pigment and a
fringe of exposed mud build from the same fields. A separate metre-scale
variation applies grey-green and olive plant colours with a red-brown
autumn shift through the shared season. Sub-pixel details blend into the
marsh average.

The worker reuses the ten-triangle `MODEL.GRASS` model and batch. Variant
2 flattens it into a halophyte cushion with a nominal height of 17–30 cm
and follows the same seasonal palette. Rejected plants get up to six
other candidate positions in their own 12 m planting cell. The field
reserves clearance around every channel, bank and open mudflat. The
freshwater material and existing taller reed-like tufts keep their
original mask and instance bytes.

Field references document creek and mudflat habitats, the low
*Spartina*–*Sarcocornia* mosaic and higher *Halimione* stands, and the
freshwater *Phragmites* and *Typha* at Boquilobo. The procedural channel
dimensions and colours are art parameters.
[Arnaud-Fassetta et al., Ria Formosa intertidal habitats](https://doi.org/10.1016/j.csr.2005.12.008) ·
[Carrasco et al., Ria Formosa sedimentation](https://www.nature.com/articles/s41598-022-26708-8) ·
[Paul do Boquilobo management report](https://paul-do-boquilobo.reservasdabiosfera.pt/wp-content/uploads/sites/3/2023/08/RB-Paul-do-Boquilobo-Recursos-Plano-de-Ordenamento-Relatorio1_RNPB.pdf#page=19)

### Interfaces

```js
// marsh.js, worker-safe
applyTidalMarsh(tile, mask, side, sample) // updates tidal texels in the Landscape mask
marshShoreDistance(mask, side, size, x, y) // reconstructed water distance in metres
sampleTidalMarsh(e, n, shore, footprint = 0)
// { creek, mud, vegetation, mosaic, clearance } with clearance in metres
```

`build(tile, opts = {})` preserves the worker payload shape and mask
dimensions. There is one extra private `COVER` value. The terrain and
scatter patches retain their program families and their existing
textures, uniforms, sampler calls and vertex layouts. The terrain branch
queries the mask's existing dimensions with `textureSize`. The branch
adds three value-noise evaluations and no texture samples per tidal
fragment.

### Audit and verification

The read-only v8 audit counts complete L0 tiles intersecting each window
in `marsh-audit.mjs`. Its polygon count is given both as clipped fragments
and distinct OSM IDs. The tidal column counts baked `LC.WETLAND` cells
assigned the new treatment. Remaining wetland cells include higher or
possibly freshwater patches as well as overlaps assigned a salt or other
cover. The audit classifies appearance from the bake.

| System | L0 tiles read | Wetland cells | Tidal | Other | `AREA.WETLAND` fragments / IDs |
|---|---:|---:|---:|---:|---:|
| Ria Formosa | 2,813 | 1,027,264 | 1,024,272 | 2,992 | 1,793 / 597 |
| Tejo | 4,671 | 1,449,886 | 1,408,199 | 41,687 | 1,985 / 488 |
| Sado | 2,237 | 448,552 | 430,061 | 18,491 | 1,096 / 319 |
| Ria de Aveiro | 1,793 | 3,527,080 | 3,451,342 | 75,738 | 2,036 / 690 |
| Mondego | 870 | 273,813 | 228,248 | 45,565 | 560 / 339 |
| Guadiana | 498 | 874,976 | 870,073 | 4,903 | 533 / 247 |
| Paul do Boquilobo | 240 | 274,389 | 0 | 274,389 | 80 / 3 |

These are 60 m-radius eye-height fixtures. The numerical shader
reference samples at 1 m spacing inside the tidal mask. Shares classify
creek first, followed by exposed mud and vegetation. Tufts count marsh
instances in the disk. Draws count CPU-planned Landscape batches,
including other models, from tiles intersecting a 235 m square half-width
around the High observer.

| Fixture | Tidal / reed cells | Creek / mud / vegetation | Tufts before → after | Draws before → after |
|---|---:|---:|---:|---:|
| Horta da Areia, Faro | 695 / 0 | 8.6% / 16.0% / 75.4% | 49 → 49 | 1 → 1 |
| Samouco, Tejo | 662 / 0 | 15.3% / 28.4% / 56.3% | 32 → 31 | 6 → 6 |
| Carrasqueira, Sado | 541 / 0 | 15.0% / 24.2% / 60.8% | 25 → 21 | 3 → 3 |
| Castro Marim, Guadiana | 703 / 0 | 10.0% / 15.2% / 74.9% | 38 → 42 | 3 → 3 |
| Paul do Boquilobo | 0 / 687 | — | 23 → 23 | 4 → 4 |

At Carrasqueira, nearly 40% of the tidal samples are channel or bare mud.
Four old tuft slots are lost after the clearance and relocation pass.
At Castro Marim the +10.5% change is four tufts, with the screening margin
retained at each placement. Both fixtures retain their High draw count.
The v8 montado `0/0/-13/-220`, dune `0/0/-126/87`, salina
`0/0/-89/214` and freshwater `0/0/-68/-61` complete Landscape payloads
match the SHA-256 digests of the `3f45ceb` build. The Faro L0 tile
`0/0/36/-577` builds from v5 through v8, with a 65,536-byte mask and one
scatter batch in each edition.

Paired Landscape worker builds used Node 24.19.0, predecoded v8 L0 tiles,
30 warm-up calls and 24 alternating pairs of ten-call batches, measured
on the same process under 40.6% host CPU load. Ratios divide candidate
p95 by baseline p95. Thread CPU p95 for the unchanged controls moves by
one timer tick of approximately 1.56 ms per build in this batch size.

| Site | CPU p50/p95 before → after, ms | CPU p95 ratio | Wall p50/p95 before → after, ms | Wall p95 ratio |
|---|---:|---:|---:|---:|
| Faro | 3.20/4.70 → 6.30/7.80 | 1.66× | 3.631/4.742 → 6.469/7.161 | 1.51× |
| Samouco | 6.30/7.80 → 7.90/9.40 | 1.21× | 6.822/7.117 → 8.652/9.241 | 1.30× |
| Boquilobo | 17.20/17.20 → 17.20/18.80 | 1.09× | 16.862/17.950 → 16.830/18.286 | 1.02× |
| Montado | 4.70/4.70 → 4.70/6.20 | 1.32× | 4.911/5.260 → 4.837/5.129 | 0.98× |

```powershell
node client/landscape/marsh-audit.mjs data/tiles-v8 3f45ceb
node --test --test-concurrency=1 test/landscape/index.js 'test/landscape/*.test.js'
node client/landscape/shader-smoke.mjs
$w178Suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$w178Suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @w178Suite
```

The focused Landscape run passed 103 tests in 27.92 s, with a 25.99 ms
wall p95 on the Cabo Girão cliff check. The packed worker test transfers
the existing mask and grass arrays. The program audit found one painted
terrain signature across startup, freshwater and tidal tiles.
Native ANGLE/D3D11 compiled and linked all 11 shader pairs on an RTX 5080.
The terrain pair took 1,378 ms, the terrain plus basalt pair 2,243 ms,
and scatter 369 ms in that run. Those are link timings, with GPU frame
cost and the integrated visual result still unmeasured.

The full serial run used 156 entry points and finished in 501.55 s.
It passed 2,094 tests, with zero failures and two unavailable raw
Copernicus checks skipped. The Cabo Girão cliff check measured a 26.69 ms
wall p95 in that run. The Ground waterfront CPU batch p95 was 28.67 ms
at Ribeira, 26.17 ms at Ribeira das Naus, 28.50 ms at Cais do Sodré,
13.00 ms at Gaia and 26.17 ms at Aveiro.

### Integration requests

Replay [the four cameras](../../tools/qa/cameras/wave29-W178.json)
in High with v8 using the isolated QA launcher. Check the Faro eye and
150 m aerial for the creek and vegetation shapes, then compare the Samouco
and Boquilobo eye poses. The creek finish consists of colour and roughness
over the existing terrain. Distance to mapped water uses each tile's own raster, so a
shore represented only in an adjacent tile can narrow the painted creek
until the next tile's mask begins.

### Enum requests

None.

### Aerial review revision

The distance transform uses a saturated border to simplify its two sweeps
over the baked water raster. A jittered 28 m world lattice chooses mouths
from marsh cells sharing an edge with mapped water, with 14 m minimum
mouth spacing. Each trunk starts inside its water cell and climbs the
smoothed distance gradient in 6 m steps. World-space warps at roughly
45 m and 13 m change its heading. Shorter side channels and occasional
secondary forks start on the parent. Each step must gain distance and
remain in tidal marsh. Paths taper as they run inland, including at the
distance divide or near a dry tile edge. This avoids exposed cuts at dry
seams. A tile with no local water seed cannot route a creek to a neighbour.

L0 texels reconstruct the nearest routed cross-section with antialiased
banks. Coarser masks retain shore and vegetation zones with sub-texel
branches omitted. Channel depth is represented by taper and finish. The
lower palette favours olive *Spartina* near water and channels. The upper
palette grades towards grey-green *Sarcocornia* and *Halimione* with a
muted red-brown autumn shift. Small patches modulate plant luminance by
at most 7.5% around this zonation. The existing grass batch stores the
zonation in the instance variation slot and uses it for colour and height.

The nearest-filtered categorical branch replaces the terrain bitmap
albedo in tidal texels. Dune and salt-pan branches have separate cover
values. The four Faro-area L0 tiles `36/-577`, `37/-577`, `36/-578`, and
`37/-578` enable Ocean swash, but their v8 Ocean raster has zero
beach-tagged marsh centres, all wet Ocean cells have the sheltered tidal
classification, and Ground drawdown supplies no mask there. This points
to specular highlights as the likely cause. The old creek core used 0.96
moisture, taking roughness from 0.98 to about 0.37. The new core sets
roughness to 0.91 after weather wetness. It also reapplies dark mud after
the Ocean and Ground tints for creek beds in other settings. The
photographed highlights still need a live replay.

```js
applyTidalMarsh(tile, mask, side, sample) // updates tidal texels in the Landscape mask
sampleTidalMarsh(mask, side, size, x, y, footprint = 0)
// { creek, mud, vegetation, clearance, highMarsh, direction, shore, width }
```

In tidal texels only, R encodes shore distance. B holds shore bearing and
A=255 marks plain ground. In channel texels, R instead packs the shore
distance and bearing, B packs the cross-section normal and width, and A
stores signed offset. Worker consumers that need the original landcover
class read the baked raster for tidal texels. The signed offset has 6 cm
steps, the normal 32 bearings, and the half-width 42 cm steps. The
shader uses one existing categorical texture sample and texture dimensions.
It adds no texture lookups, textures, uniforms, vertex layouts, programs
or draws. One fine-scale value noise and the cross-section reconstruction
replace three value-noise evaluations.

The 60 m-radius fixtures below use 1 m sampling of the CPU shader reference.
Shares classify creek first, then exposed mud and vegetation. Tufts count
grass instances inside the disk. Draws count CPU-planned Landscape batches
within 235 m of the High eye pose, compared with `3f45ceb`.

| Fixture | Tidal / reed cells | Creek / mud / vegetation | Tufts before → after | Draws before → after |
|---|---:|---:|---:|---:|
| Horta da Areia, Faro | 695 / 0 | 7.8% / 10.4% / 81.8% | 49 → 50 | 1 → 1 |
| Samouco, Tejo | 662 / 0 | 14.8% / 25.6% / 59.6% | 32 → 28 | 6 → 6 |
| Carrasqueira, Sado | 541 / 0 | 17.2% / 22.4% / 60.4% | 25 → 26 | 3 → 3 |
| Castro Marim, Guadiana | 703 / 0 | 7.1% / 9.0% / 83.9% | 38 → 41 | 3 → 3 |
| Paul do Boquilobo | 0 / 687 | — | 23 → 23 | 4 → 4 |

Faro's axial circular variance is 0.621 over 802 creek-core samples. The
regression test requires more than 500 samples with at least 0.80 coverage
and variance above 0.45. Doubled angles treat opposite headings on a
single axis alike. Additional checks confirm mouths at mapped water, wider
creeks near water, gradual zonation and no clipped creek at a dry seam.
Samouco loses four of 32 original tufts where channels and banks occupy
more of the ground, with the same draw count.

At 0.5 m spacing and 0.42 creek coverage, an eight-connected flood from the
mapped water margin reaches 86.4% of creek samples in the main Faro tile
and 94.5% in its eastern neighbour. It reaches 97.3% in the main Samouco
tile. Narrow branches and the per-texel cross-section can leave isolated
samples at that threshold. The Faro L0 input builds from v5 through v8,
with a 65,536-byte mask and one scatter batch in each version.

The complete v8 montado `0/0/-13/-220`, dune `0/0/-126/87`, salina
`0/0/-89/214` and freshwater `0/0/-68/-61` Landscape payloads match
`3f45ceb` SHA-256 digests. Native ANGLE/D3D11 on an RTX 5080 compiled
and linked all 11 shader pairs. The terrain, terrain/basalt and scatter
pairs linked in 1,102, 1,939 and 347 ms. These are compile/link timings.
The focused Landscape run passed 105 tests in 22.71 s.

The full serial run used 156 entry points and finished in 521.81 s. It
passed 2,093 tests and skipped two checks for unavailable raw Copernicus
TIFFs. The four failures were the Ground waterfront timing test and
three failing subtests. Ribeira, Cais do Sodré and Aveiro each reported
31.33 ms CPU p95 against a 30 ms limit. The timed function builds Ground
terrain, roads and areas directly.

#### Paired CPU under load

Node 24.19.0, predecoded v8 L0 inputs, one process, 36 warm-up calls per
version per tile. The same 24 paired rounds compared the three revisions
using balanced orders and 20 calls per batch. Aggregate host load
measured from OS CPU counters during the run was 63.0%, with the serial
suite running on the same host. The benchmark builds Landscape masks and
scatter. Timings are per build.

| Site | Thread CPU p50 / p95, ms (pre-wave → first pass → revised) | Revised / pre-wave CPU p95 | Wall p50 / p95, ms (pre-wave → first pass → revised) |
|---|---:|---:|---:|
| Faro | 4.70 / 5.50 → 7.80 / 8.60 → 7.05 / 7.80 | 1.42× | 4.796 / 5.382 → 8.081 / 9.161 → 7.277 / 7.990 |
| Samouco | 6.25 / 7.80 → 8.60 / 10.15 → 7.80 / 8.60 | 1.10× | 6.678 / 7.317 → 8.968 / 9.435 → 7.990 / 8.307 |
| Boquilobo | 17.95 / 19.50 → 17.95 / 19.55 → 17.95 / 19.55 | 1.00× | 18.361 / 19.735 → 17.735 / 19.914 → 18.039 / 20.101 |
| Montado | 5.45 / 5.50 → 5.45 / 6.25 → 5.45 / 6.25 | 1.14× | 5.460 / 5.723 → 5.547 / 5.868 → 5.614 / 6.083 |

The earlier 1.66× Faro result was measured separately under 40.6% host
load. In this paired run, Faro's revised CPU p95 is 9.3% below the first
pass, and wall p95 is 12.8% lower. Boquilobo and Montado are controls for
timing variation.

#### Camera replay

Replay [the four cameras](../../tools/qa/cameras/wave29-W178.json) in High
with v8. The local headless launcher was blocked by Windows denying
`Win32_Process` discovery and captured zero frames. Top-down CPU field
maps confirmed branching and routed mouths at Faro and Samouco. The
live eye-level and aerial render, coastal glare, and GPU frame cost still
need an integration replay.

## Wave 30 (W191)

The scatter material uses the existing leaf and autumn windows with the
same mainland elevation and north-east offsets as Props. The vertex shader
retracts deciduous foliage towards the upper stem. Existing near trunks
remain visible. The unindexed distant deciduous lobe repurposes 18 of its
triangles as a short trunk and two forks in winter. The bare model uses the
same material and instance data. Landscape scatter keeps its existing
shadow policy. Prop trees supply the seasonal cast shadows in the near field.

| Habit | Scatter crown kinds |
|---|---|
| Deciduous | Generic mainland `BROADLEAF` in `CANOPY` and `CANOPY_DETAIL`, `TALL_TREE` in `FOREST` and `HUMID_FOREST`, and the chestnut, pear and fig orchard models. Almond and vine retain their previous seasonal windows. |
| Evergreen | `LAUREL` in `CANOPY`, `CANOPY_DETAIL`, `LAUREL_DOME`, `TIL` and laurel `TALL_TREE`; `PINE`, `CRYPTOMERIA`, `EUCALYPTUS`, `ARBORETUM_CONIFER`; the cork, holm and carob `OAK` variants; orange and olive orchard crowns, olive hedges, banana and tree fern. |

The generic mainland crown represents a deciduous stand in this season model.
Landcover alone cannot distinguish every mixed woodland species. Island
forests keep their existing foliage, and the island ornamental shrubs keep
their established bloom treatment. The [Props season notes](../props/NOTES.md#wave-30-w191)
record species references, verification commands, measured draws and timings.

`scatterLeafOut(model, kind)` returns the spring offset for crown kinds
handled by the shared tree path, or zero. `createScatterMaterial({ THREE,
uniforms?, player?, origin? })` binds the live date and origin. Unit tests
exercise the crown classification and the shader composition without
changing the scatter worker buffers.

### Integration requests

Use the W191 Bragança and montado controls from the Props camera file to
review the scatter under the same date and weather as the prop trees.

### Enum requests

None.

## Wave 30 (W193)

Defect 123. Terrain and granite share a snow finish with caps on tors and
boulders, snow on grass and the upper parts of scrub, and lighter dusting
on upward-facing conifer crowns in the Landscape batches. The finish uses
the baked elevations and vertex normals. North-facing ground and concave
slopes retain more snow. Very steep surfaces and convex crests retain
less. Two rotated, world-metre value-noise fields break the accumulation
edge across tiles and floating-origin changes. The model comes from
[Sky NOTES](../sky/NOTES.md#wave-30-w193).

Snow changes the diffuse albedo and roughness after landscape grading,
the settled-ground finish and substrate wetness. At close range the
fresh-snow reflectance is linear RGB (0.85, 0.87, 0.89). The distant
finish blends back to the original aggregate pigment between 20 and 90 m.
The near finish has broad wind drifts and roughly 3 m ridges. Their
height gradients perturb the lit normal and feather partial cover.
Two fine grain bands use the phase spanned by the projected pixel in
both screen directions. A world-anchored grid places sparse glints on
sun-facing snow, with a footprint fade and a 10–26 m distance fade.

The direct diffuse response rolls off between 8 and 28 m. It is
calibrated against the Torre daylight exposure and uses the direct light
after terrain and cloud shadowing. A soft HDR shoulder limits its
highlights. At high sun, the near snow contribution balances the warm
beam and Lisbon display grade at constant luminance. Where the beam is
blocked, the indirect snow contribution shifts towards blue at its
existing luminance. The nearby tor batch submits shadows through the
existing cascades when there is local snow. Aerial perspective still
applies after lighting. The scene uses the same exposure and filmic
curve, terrain program key, worker payload and main-pass draw counts.
The same uniforms apply at all LODs, including base tiles before the
Landscape extension arrives. The snow finish leaves movement and road
surfaces as authored.

### Interfaces

```js
snowCover(climate, { e, n, h, up = 1, facingNorth = 0, hollow = 0 }) // number, 0–1
patchSnowSurface(shader, uniforms, { conifer = '' } = {}) // void
```

`climate` is the output of Sky's `createSnowClimate()` evaluator. The
surface inputs are zone east and north in metres, metres ASL, the normal's
up and north components, and a signed curvature proxy in [−1, 1].
`patchSnowSurface` takes the live scene uniforms from Sky. The optional
`conifer` is the scatter predicate in GLSL. Standalone Landscape preview
binds a clear-day model to its date slider. On a server serving v10, use
`/landscape/preview.html?tiles=1&zone=0&x=86&y=142` and set 15 January.

### Original verification

```powershell
node --test --test-concurrency=1 'test/landscape/*.js' 'test/sky/*.js'
node client/landscape/shader-smoke.mjs
```

The focused suite passed 153 tests in 63.56 s on Node 24.19.0. Under a fixed
13 s weather warm-up, the CPU reference sampled every 16 m in 5 × 5 v10
L0 tiles around each control. Pico's window is centred on the summit in
view, while the precipitation phase uses the camera's own altitude.

| Replay | Samples with ≥50% snow weight | Mean weight |
|---|---:|---:|
| Estrela, 21 December, clear | 19,374 / 25,600 | 0.748 |
| Estrela, 21 December, storm | 25,226 / 25,600 | 0.971 |
| Torre eye height, 15 January | 24,386 / 25,600 | 0.942 |
| Torre eye height, 15 April | 1,713 / 25,600 | 0.103 |
| Pico summit, 15 January | 1,475 / 25,600 | 0.061 |
| Estrela in June and the three lowland controls | 0 / 25,600 each | 0 |

The native ANGLE/D3D11 test on the RTX 5080 paired baseline `4bf6cd0` with
the candidate in 32 alternating pairs of 12 draws after warm-up. These
are synchronized wall times per isolated High terrain draw at 1280 × 720
under shared desktop load.

| Terrain fixture | Baseline p50 / p95 | W193 p50 / p95 | Median paired ratio |
|---|---:|---:|---:|
| Summer | 0.022 / 0.087 ms | 0.022 / 0.082 ms | 0.998 |
| Winter lowland | 0.021 / 0.053 ms | 0.023 / 0.072 ms | 1.053 |
| Winter mountain | 0.021 / 0.084 ms | 0.031 / 0.115 ms | 1.424 |
| Storm mountain | 0.021 / 0.084 ms | 0.030 / 0.070 ms | 1.449 |

Summer and lowland framebuffers were byte-identical (921,600 pixels each).
Mean linear red changes were 0.4078684 under the clear fixture light and
0.1030118 at one-quarter light in the storm fixture. These readings cover
the isolated terrain shader. The full-frame browser exposure and GPU
cost, including scatter, remain to be checked. The standalone ANGLE
smoke test linked all 11 programs, including instanced scatter and the
combined volcanic-terrain variant.

The full serial suite ran 174 entry points in 681.09 s with 2,177 passes,
zero failures and two skips for unavailable raw Copernicus TIFFs. The
same isolated terrain probe inside it measured winter 0.020 / 0.026 →
0.030 / 0.187 ms and storm 0.020 / 0.053 → 0.030 / 0.067 ms (p50 / p95).
The summer and lowland framebuffers were again byte-identical.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

### Eye-level verification

The revised ANGLE terrain harness samples a 2–9 m foreground with the
15 March 12:30 Torre sun and warmed weather. It passes the drawn HDR
pixels through the daytime filmic curve, the default Lisbon grade and
sRGB. The CPU exposure estimate anchors to the architect's previous
132.7 luma and assumes a 48% metering weight for the affected foreground.
This fixture returned 196.7 mean luma in direct sun, 34.0 under
sky fill alone and a brightest channel of 208.2 on the 8-bit scale.
Shade was blue-tinted and storm snow remained brighter than the granite
control. The full view also includes environment bounce, atmospheric
effects and actual screen metering. The aerial probe reproduced the
previous mean linear red deltas to within 0.000001, and summer and
lowland framebuffers were byte-identical to the pre-snow baseline.
The focused Landscape and Sky run passed all 153 tests in 57.34 s.
The standalone ANGLE shader smoke test linked all 11 programs.
The revised isolated High draw added 0.002 ms at the median in the
summer and lowland samples, 0.013 ms in the winter mountain sample
and 0.012 ms in the storm sample, relative to the pre-snow baseline.
The full serial rerun covered 174 entry points in 556.50 s with 2,177
passes, zero failures and two skips for unavailable raw Copernicus
TIFFs. The isolated winter and storm draws each took 0.034 ms at the
median against 0.022 ms before W193.

### Texture and white-balance verification

The ANGLE probe projects the 1280 × 720 March replay camera onto a
slightly sloped snow plane at the reported ground height. It reads
the foreground crop at x 200–649, y 480–599 after the daytime filmic
transform, modelled exposure, Lisbon grade and sRGB encoding. The
fixture uses the 13 s weather warm-up, grid-corrected sun and sky fill.
On the reference plane, the crop covers 3.3–6.4 m, with projected pixel
widths of 0.5–0.9 cm across the image and 1.0–3.4 cm down the image.
The snow stage follows the landscape, Alpine, settled-ground and wetness
finishes. The transmitted beam and the final grade explain the warm
colour reproduced by the fixture.

| Foreground metric | First resume | Second resume |
|---|---:|---:|
| Sunlit mean luma | 196.35 | 196.45 |
| Sunlit RGB | 202.8 / 195.6 / 184.8 | 197.3 / 195.9 / 199.4 |
| Luma standard deviation | 1.02 | 5.08 |
| Four-neighbour Laplacian RMS | 0.094 | 0.706 |
| Shaded RGB | 25.8 / 35.4 / 43.1 | 26.2 / 34.8 / 42.7 |

A 3.3 cm camera translation gave a 0.059 luma RMS residual after
registering the same ground points. Disabling glints in the probe
showed a peak contribution of 6.67 display levels and 931 of 54,000
pixels with at least one level of lift. The distant clear and storm
fixtures retained the previous mean linear-red deltas of 0.4078680
and 0.1030118. Summer and lowland remained byte-identical to pre-snow.
The climate reference retains full March cover at the eye pose and
zero cover on 1 May and 15 June. The scene test verifies that the near
tor batch casts only over snow and is absent at the aerial pose. A
plan from the local v10 data selected 12 near instances at the March
pose, or 2,880 triangles per shadow pass, and zero at 2,120 m.
Landscape and Sky passed all 156 tests in 62.98 s. The standalone
shader smoke test linked all 11 programs. The full serial suite ran
174 entry points in 588.49 s with 2,180 passes and two skips for
unavailable raw Copernicus TIFFs. In that run, the paired baseline and
candidate draw p50/p95 times were 0.103/1.337 and 0.042/1.336 ms for
winter, and 0.025/1.326 and 0.040/1.336 ms for storm. The median paired
ratios were 1.265 and 1.568. These are isolated terrain submissions
under shared load and omit the tor shadow draw. The shared tree advanced
to `65477f6` during the run with the W194 integration. The W193 changes
remained uncommitted.

The projected probe omits real terrain geometry, environment bounce
and full-frame display metering. The scene test exercises caster
selection and the probe tests blocked sunlight. A full High capture
is needed to measure the actual ground shadows and final scene pixels.

### Integration requests

The architect's first High v10 captures confirmed the expected seasonal
cover, dark road and exposed tors, with 132.7 foreground luma in the
March clear capture. The first resume raised the foreground measure to
198.1. The second resume leaves its High replay for the architect. The
[replay file](../../test/landscape/snow-cameras.json) includes the archived
winter and summer poses and the January, March, April and storm Torre
poses at 1,990.55 m ASL, 1.65 m above the reported 1,988.9 m surface.
The local raw v10 L0 grid samples 1,982.69 m at these coordinates.
The replay altitude uses the architect's in-game ground measurement.
The Pico replay retains the tour time and includes a second noon view.
The regression tour advances explicit weather by at least 13 s.

```powershell
node tools/qa/tour.mjs http://localhost:8081 test/landscape/snow-cameras.json logs/qa/w193-before
node tools/qa/tour.mjs http://localhost:8080 test/landscape/snow-cameras.json logs/qa/w193-after
node tools/qa/compare.mjs logs/qa/w193-before logs/qa/w193-after logs/qa/w193-compare
```

### Enum requests

None.

## Wave 30 (W195)

Defect 125. Vine rows and trellises carry spring foliage, harvest green,
red to golden autumn foliage, and exposed soil with narrow stock lines in
winter. Terrain and instanced vine shaders share the live `lsLeaves` and
`lsAutumn` windows and the near leaf pigments. The distant Douro finish
uses the baked field phase byte for both autumn timing and hue. The byte
comes from the field ID and is constant through clipped polygons. Where
the bake has no field phase, the shader groups three benches at a schist
wall contour or 24 ordinary rows at an inter-row boundary. These fallback
blocks use the world row phase and elevation, including on coarser tiles.
The autumn timing offset is up to 8.4 days in either direction.

Almonds share a white-pink bloom pigment and the existing almond window.
Chestnut, pear and fig use the instanced amber pigment and mainland
altitude and leaf-out adjustment. Orchard bands approximate average
projected crown area, including soil between crowns. Olives, citrus
and the existing pasture and annual crop finishes retain their palettes.

### Pinhão diagnosis

The builder uses effective `LC.VINEYARD` to emit `C_TERRACE` on Douro
slopes of at least 0.18 and `C_VINE` on gentler slopes. `DOURO +
C_TERRACE` is therefore a sound vineyard proxy in the current mask.
An L0 area polygon can supply an effective vineyard where the original
landcover byte differs. Steep land with neither vineyard source keeps
its own classification. `C_SCHIST_TERRACE` also identifies vines.
`C_POIO` can represent other crops and uses the vine finish only when
its original byte is `LC.VINEYARD`, matching the scatter builder. In
the 5 × 5 v10 L0 Estreito de Câmara de Lobos window, 1,849 poio cells
carried vineyard, 110 carried farmland and 3,008 used `C_BANANA_POIO`.

The native ANGLE fixture on RTX 5080/D3D11 rasterizes the v10 High
terrain at the 350 m ASL Pinhão pose with the 67° vertical FOV and
1280 × 720 viewport. The counts use terrain depth before scene objects
and postprocessing.

| Mask | Near terraces | Far slopes |
|---|---:|---:|
| `C_TERRACE` | 16,386 (45.5%) | 16,927 (60.5%) |
| `C_VINE` | 14,741 (40.9%) | 391 (1.4%) |
| `C_SCHIST_TERRACE`, `C_POIO`, `C_TRELLIS` | 0 | 0 |
| `C_SCRUB` | 167 | 109 |
| `C_GRASS` | 347 | 0 |
| Other | 1,580 almond, 2,779 none | 3,266 almond, 2,999 forest, 1,662 none, 390 olive, 158 chestnut, 93 pine, 4 montado, 2,001 with no terrain hit |

Both rectangles classify 100% of visible terrace pixels as vineyard.
All 51,171 Douro terrace cells in the loaded replay masks also carry
original `LC.VINEYARD`. Median vineyard distances are 653 m in the near
rectangle and 2,285 m in the far rectangle.

### Projected coverage

The first resume reached 86.4% mean canopy on the near vineyards and
laid the colour over the schist walls. The current Douro finish caps the
canopy blend at 62% per fragment and attenuates it at wall faces. The
palette uses olive and sage at harvest, then brick, rust, ochre, burnt
orange and fading yellow-green. Sparse spring leaves and bare winter
stocks expose the underlying surface.

| Date | Near vineyard canopy | Far vineyard canopy | Near linear RGB | Estimated near 8-bit RGB |
|---|---:|---:|---|---|
| 15 April | 9.2% | 16.5% | .238/.201/.104 | 117.0/113.3/95.3 |
| 25 September | 36.9% | 57.2% | .197/.252/.103 | 104.8/115.0/94.7 |
| 5 November | 32.4% | 51.6% | .350/.202/.105 | 118.7/98.9/95.0 |
| 21 December | 0% | 0% | .246/.189/.107 | 114.0/104.0/93.0 |
| 10 February | 0% | 0% | .247/.191/.109 | 116.0/107.0/95.0 |

Means include all pixels in x 950–1249, y 330–449. The two architect
September captures calibrate a local per-channel albedo-to-display
response. Each date's estimate starts from the latest captured RGB.
September G−R and chroma are 10.2 and 20.3. November R−G and chroma are
19.8 and 23.7. The standard deviation of vertical linear-luma profiles
over contiguous terrace sections is 91.3% of `354ca37` in September
and 86.1% in November. The November leaf green/red variance between
mapped parcels was 0.0221 and between unmapped terrace blocks 0.0656.
Within each block it was below 1e-30 in the controlled shader probe.

### Eye-level hand-off

The High terrain material keeps the pre-W195 vine ground through 300 m
and fades in the distant finish through 450 m. At other qualities the
fade uses the scatter distance scale with lower bounds of 300 and 450 m.
The road replay uses 185.354 m ASL, 1.68 m above the v10 ground at the
camera coordinates. The native terrain readback matches `354ca37` on
the flat vineyard and on the left side within 40 m. Across the terrain
within 300 m, the average maximum linear RGB channel delta was 0.0000208.
Only 351 of 593,505 sampled pixels differed by more than 1e-6, all on
terraces. The projected canopy blend was zero in the full 300 m sample. The modelled
High scatter cutoff step was 0.00324 in linear RGB. The nine control
fixtures are byte-identical to `354ca37` across all seven dates.

### Verification

```powershell
node --test --test-concurrency=1 'test/landscape/*.js'
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
node client/landscape/shader-smoke.mjs
```

The focused Landscape suite passed all 128 checks in 62.06 s on
Node 24.19.0. The November isolate at High and 1280 × 720 measured
0.022/0.185 → 0.033/0.254 ms for terraces and 0.019/0.028 → 0.022/0.057 ms
for montado (p50/p95 against `354ca37`). Synchronized draw timing depends
on desktop load.

The full serial suite ran once across 175 entry points in 610.78 s.
There were 2,183 passes, zero failures and two skips for unavailable
raw Copernicus TIFFs. The full-suite isolate measured
0.022/0.113 → 0.030/0.249 ms for terraces and 0.019/0.260 → 0.021/0.048 ms
for montado. The ANGLE smoke check linked all 11 programs.

### Integration requests

This pass used no browser. The [19 replay cameras](../../test/landscape/crop-season-cameras.json)
include the five Pinhão dates, the eye-level replay and the named
controls. In the previous capture the architect measured mean RGB deltas
of ≤0.008 at the montado poses, ≤0.02 on the islands, ≤0.10 at Sado
and 0.09 at Gerês. In-game verification still needs the two aerial
frames, the eye-level frame with scatter, the control deltas and
whole-frame timings. The native replay measures terrain albedo and mask
coverage and the displayed RGB values are estimates.

### Enum requests

None.

## Wave 30 (W201)

Defect 131. The granite scatter uses a rounded loft with a recessed joint
between the lower and upper courses. Granite boulders use a shorter domed
loft, clustered in sparse patches with occasional smaller companion rocks.
The existing feature-position seed selects one of three height proportions
within each instanced batch. Positions and normals morph to the matching
coarse hull across each distance band. Near detail uses the existing scatter
triangle budget. The rock finish uses light warm-grey mineral pigments,
filtered mica and feldspar grain, lichen and darker sheeting and upright
joints. The material still receives the existing sun, sky and snow.

Tors preserve their seeded centres, roles and footprint widths. Estrela's
primary and cap proportions are lower than before. The worker fits a base
plane to the local terrain gradient and limits tilt to 12.41 degrees.
It lowers the sole below the minimum terrain clearance over an enclosing
octagon, using grid vertices and crossings with the rendered triangle edges.
Caps follow the parent tilt and start inside its upper course. Low and Medium
use an extra 10 cm of burial to cover their permitted terrain decimation error.
The scatter is
visual and uses the existing terrain collision. Extremely steep ground can
hide part or all of a seeded rock. Boulders outside granite regions still use
the original topology, material and placement.

The Estrela terrain blends into granite pavement, loose grus and short
matgrass from 1,660 to 1,750 m ASL. Three world-metre texture bands cover
roughly 0.55 to 4.8 m. They fade separately with the projected footprint.
Existing landcover protects paved and managed areas, and the W193 climate,
snow pigment and snow lighting still apply last. The L0 worker reuses the
scrub batch for low juniper and broom, with terrain and mapped obstacles
limiting the distribution. No new terrain texture or shader program family
is used.

The granite shape follows the observed link between jointing, weathering
and Estrela tor morphology. ICNF documents cervunal grassland and dwarf
juniper above 1,700 m. Exact shapes, pigments and scatter density are
procedural. [Granite geomorphology and its geological controls, Serra da Estrela](https://www.sciencedirect.com/science/article/pii/S0169555X14003924)
· [ICNF, Parque Natural da Serra da Estrela](https://www.icnf.pt/conservacao/rnapareasprotegidas/parquesnaturais/pnserradaestrela)

### Interfaces

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
// TOR and GRANITE_BOULDER groups also carry tilts: Float32Array, [east, north] grades per instance.
// The ten-float values stride and MODEL.TOR role values remain the same.
graniteSeat(sample, gridStep, x, y, width, depth, burial) // { h, east, north }
graniteBasis(yaw, width, height, depth, east, north) // row-major 3 × 3 transform
graniteHeightScale(seed) // 0.9, 1 or 1.1
sampleAlpineGranite({ e, n, h, slope, cover, footprint = 0 }) // { color, weight, rock, grass, bump }
// e, n and h are zone metres and metres ASL, color is linear RGB.
```

### Verification

```powershell
node --test --test-concurrency=1 'test/landscape/*.js'
node test/landscape/granite-fixture.mjs 5bcecc6
node test/landscape/granite-gpu.mjs 5bcecc6
node client/landscape/shader-smoke.mjs
```

| Model | Far triangles | Near triangles |
|---|---:|---:|
| Tor | 80 | 304 |
| Granite boulder | 48 | 176 |
| Other boulder | 20 | 20 |

The v10 geometry fixture checks both LODs in 25 L0 tiles per replay. Its
signed base gap measures the sole above the terrain. Across the four stone
views the maximum positive gap was 0 m. The closest sole sample remained
3.1 cm below terrain and the closest cap centre remained 28.3 cm below
its parent's surface. The paired fixture confirms identical tor counts,
centre coordinates and roles in all four windows, including 755 Monsanto
stones of which 130 are caps.

The 5,264 natural terrain rays at `estrela-plateau-eye` returned a mean
luma of 161.61 before and 163.19 after, and luma variance of 15.38 before
and 50.48 after (8-bit sRGB albedo). With the candidate sampled at an
18 m footprint, variance drops to 0.011. The metric excludes lighting,
exposure, vegetation occlusion and postprocessing. The central Torre eye
crop is protected cover and is omitted from that comparison.

The desktop was shared during the paired native ANGLE/D3D11 test on the
RTX 5080. It draws the High terrain shader at 1280 × 720 with rock and grass
cover and the projected extents shown below. Values are synchronized draw
times across 32 alternating pairs of 12 draws after warm-up.

| Terrain extent | Baseline p50 / p95 | W201 p50 / p95 | Median paired ratio |
|---|---:|---:|---:|
| 34 m | 0.343 / 0.606 ms | 0.321 / 0.519 ms | 0.937 |
| 260 m | 0.364 / 0.581 ms | 0.333 / 0.591 ms | 0.928 |

The ANGLE smoke check linked all 11 programs, including Scatter and the
combined terrain and basalt program. The W193 snow tests kept the clear
winter mean cover of 0.748, storm cover of 0.971 and June cover of zero.
Its neutral summer and lowland framebuffer controls were byte-identical.

The landscape sweep exercised 131 cases. Two legacy preview assertions were
updated for the new granite model and the exact near-tor limit, then passed
in the 28-test focused rerun. The Cabo Girão cliff-preparation check measured
311.53 ms p95 in the sweep and 64.62 ms alone against 55 ms. Its timed path
calls the existing cliff mesher on already-built terrain, with no W201 scatter
or material code in that loop. The Cabo Girão geometry digest and other
coastal buffers passed. The same timing check passed in the full serial run.

The final repository run used 183 registered Node test entries, including
the buildings benchmark. It finished in 1,015.72 s with 2,217 passes,
zero failures and two skips. This run also checked the additional Low and
Medium burial margin against the 12 cm terrain decimation tolerance.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

### Integration requests

The four June poses are in
[`wave30-estrela-granite.json`](../../tools/qa/cameras/wave30-estrela-granite.json).
They give heights relative to terrain. The fixture converts those to the
absolute `h` field that the capture tool reads:

```powershell
node test/landscape/granite-fixture.mjs --cameras
```

In the order of the source file the v10 baked heights with the camera offsets
are 1,993.315, 2,008.739, 1,807.018 and 669.991 m ASL. Use High, clear
nortada and the pose times on 21 June 2026. Compare the Torre 30 m and
plateau eye views with the Monsanto control. The W193 January and March
poses in [the snow replay](../../test/landscape/snow-cameras.json) cover the
winter check. Integrated frames and whole-frame GPU timing against +0.5 ms
are for the architect's Wave 5 browser run. The native numbers above
isolate terrain, and scatter counts are submissions before frustum culling.

| High v10 scatter plan | Draws before / after | Triangles before / after |
|---|---:|---:|
| Torre summit eye | 5 / 5 | 149,994 / 149,986 |
| Torre summit 30 m | 5 / 6 | 149,994 / 148,078 |
| Estrela plateau eye | 5 / 6 | 149,986 / 126,746 |
| Monsanto tors eye | 9 / 8 | 120,867 / 129,883 |

The paired Node fixture uses 14 timed rounds after six warm-ups with the
same decoded v10 tiles and alternating order against `5bcecc6`. At Torre
30 m, building all 25 Landscape payloads took wall p50/p95
327.407/935.468 → 356.836/1,481.710 ms under shared desktop load (median
paired ratio 1.045). Thread CPU was 187/298 → 218/282 ms, with a median
paired ratio of 1.103. Scatter selection took wall p50/p95
3.659/6.698 → 2.566/4.526 ms (median paired ratio 0.624). It runs when
tiles or the camera anchor change. These measurements omit rendering.

### Resume after the v10 captures

Estrela now uses four seeded forms at the existing primary sample lattice.
Two- and three-course piles use separate beveled corestones with broad faces,
open vertical fractures, dark sheet joints and clustered mineral and lichen
pigments. One form has a small lateral ledge, and whalebacks use a low single
corestone. The terrain clearance test rejects stacks whose exposed height
would be lost to burial. The two LODs keep the same blocks and joints during
the bevel morph. The far tor reach is 700 m at High for the smaller piles.
Monsanto retains the rounded Wave 30 model pair, terrain seating and seeded
placements, including its separate capstones. The Monsanto replay still
builds 755 rocks (130 caps) and submits the same 754 tor instances at High.

The Estrela finish samples the 0.56, 1.59 and 4.76 m bands in a zone-metre
volume. Both the sample position and its pixel footprint include elevation.
This removes horizontal projection stretch on slopes. The cover texture
retains its map coordinates and snow still applies after the terrain finish.
Slope boulders use an independent seed and a grade window on natural cover.
Each selected cell can retry once when its first point fails clearance or
seating. Four slope boulders in the High plan fall inside the plateau eye
camera cone within 65 m, before terrain occlusion. The same rounded boulder
geometry and terrain seating serve both scatters.

| Model or form | Far triangles | Near triangles |
|---|---:|---:|
| Estrela two-course / three-course | 176 | 240 |
| Estrela lateral ledge | 132 | 180 |
| Estrela whaleback | 44 | 60 |
| Monsanto tor | 80 | 304 |
| Granite boulder | 48 | 176 |

| High v10 scatter plan | Draws | Triangles before frustum culling |
|---|---:|---:|
| Torre summit eye | 10 | 128,934 |
| Torre summit 30 m | 9 | 126,190 |
| Estrela plateau eye | 8 | 106,602 |
| Monsanto tors eye | 8 | 129,883 |
| Estrela winter summit | 7 | 107,888 |

At Torre 30 m, the 25-tile v10 fixture measures 1,572 upland tors. Exposed
height divided by the wider horizontal model dimension has a median of 0.805
and a range of 0.223–1.081. The range includes the whalebacks. The median
exposed height is 4.01 m, 87.2% of forms are in the 0.50–1.20 aspect band,
and 115 tors (7.32%) use the lateral ledge. The 1,374 stacked forms alone
expose 2.15–5.89 m, have a median ratio of 0.830 (0.465–1.081) and have
an 8.37% lateral ledge share at this pose. Across the four Estrela windows
the maximum positive ground-contact error was 0 m in the sampled soles.
At Torre 30 m the closest tor sole sample was 4.42 cm below terrain and the
closest sole among all rocks was 3.11 cm below terrain. The fixture checks
both LODs. A slope-aware ground sample at the plateau eye pose uses the
derivatives of the ray/facet intersection. Its 5,264 unlit samples give an
8-bit sRGB luma variance of 98.52, with 0.017 after an 18 m filter.

The final landscape sweep passed 130 of 131 tests. The Cabo Girão High L0
cliff preparation benchmark measured 103.46 ms p95 against 55 ms. This
benchmark times the existing cliff mesher on prepared terrain. The focused
Estrela regression and the v8 Monsanto and Estrela clearance checks passed.
The single full repository run collected 184 entries and reported 2,212
passes, 10 failures and two skips in 902.04 s. Cabo Girão passed in that run
at 39.13 ms p95. The failures were the W83 island paving lamp check (twice),
the waterfront timing suite and four of its sites, and three Pico field
checks. The checkout included concurrent work outside W201.

The native ANGLE smoke check linked all 11 programs. Against `5bcecc6`, the
paired terrain-only draw p50/p95 times were 0.040/0.263 → 0.045/0.253 ms
at 34 m span and 0.052/0.310 → 0.042/0.253 ms at 260 m span. The median
paired ratios were 0.999 and 0.932 respectively. The architect's v10 game
captures are still needed to verify the visual result and whole-frame cost.

### Enum requests

None.

## Wave 30 (W205)

Defect 135. The existing terrain material shades the foreground from a shared
256 × 256 RGBA height texture. Its four procedural channels represent clustered
blades, soil crumbs, angular mineral grains and curved fragments of leaf litter.
Landscape cover and the existing slope-rock blend select and mix those channels.
Estrela uses the alpine finish to distinguish vegetation, grus and exposed slabs.
Volcanic terrain weights angular grains and crumbs to suggest basalt gravel.
The current seasonal pigments stay underneath the grain, with summer straw in
grass and an autumn accent in litter. Snow still shades the resulting surface.

The two triplanar samples repeat over 4.75 and 7.31 m with different offsets and
orientations. Their phases derive from zone coordinates with double-precision
tile offsets. This keeps fine features aligned when a tile or floating origin
changes. Explicit per-projection gradients choose the mip level and a separate
surface-footprint falloff removes unresolved relief at grazing angles. The High
distance fade spans 15.84–36 m. Low uses one band to 17 m, Medium two to 28 m,
and Ultra two to 43 m. High and Ultra perturb the lit normal. The texture costs
349,524 bytes including mipmaps, shared across tile materials. The effect adds
zero draw calls, geometry, vertex attributes or terrain program variants.

### Interfaces

```js
terrainDetailPixels() // Uint8Array, 256 × 256 × 4, linear height channels
terrainDetailPhases(east, north) // [fineE, fineN, wideE, wideN], each in [0, 1)
createTerrainDetailTexture(THREE) // THREE.DataTexture, linear repeat with mipmaps
createLandscapeMaterial(ctx, quality) // existing service, also exposes dispose() for the shared texture
```

The landscape plugin creates the texture at initialization and disposes it after
releasing the tile bindings. The individual bindings use `lsDetailEnabled`,
`lsDetailMap` and `lsDetailPhase` in the same terrain shader. Paved, urban and
water cover keep their existing finish. Salt pans, rice paddies, tidal marsh and
greenhouses also use their existing dedicated treatment.

### Verification

```powershell
node --test --test-concurrency=1 'test/landscape/*.js'
node client/landscape/shader-smoke.mjs
node test/landscape/terrain-detail-angle.mjs
node test/landscape/terrain-detail-angle.mjs --cameras
```

The focused Landscape run passed 134 checks in 78.39 s on Node 24.19.0. The
serial repository run covered 186 test files and benchmark entries in 863.08 s
and reported 2,225 passes, five failures and two skips. The four failing cases
and their parent were in `test/ground/waterfront.test.js`. The paired wall p50
and CPU ratios were 1.096/1.051 at Ribeira, 1.065/1.023 at Ribeira das Naus,
1.075/1.077 at Gaia and 1.101/1.071 at Aveiro. That benchmark times the Ground
worker's mesh construction against W181. Cabo Girão's separate cliff build
passed at 36.69 ms p95 in isolation and 30.89 ms p95 in the full run, against 55 ms.

The native smoke check linked all 11 programs. `ANGLE_DIR` can point the standalone
replay at the installed native ANGLE DLLs. It compiles the baseline from
`f087d06` and the candidate. Both passes use the v10 High L0 terrain geometry
and bitmaps produced by the archived Ground code, the same Landscape masks and
the same June solar directions at all six prescribed poses. The
replay uses a directional diffuse beam and ambient fill. Integrated shadows,
weather, roads, scatter and post-processing are outside the replay.

The readback is 1280 × 720, with metrics over terrain in the bottom third.
The band energy is mean squared display luma after a metric horizontal
difference of low-pass filters (approximately 0.1–1 m). Motion is luma RMS
after a 0.5 m lateral move, with a second RMS after reprojecting to compare
the same surface points. The larger raw deltas include the newly resolved
surface sliding through the frame. The reprojected error is below 0.60 luma
levels at each pose. In the Douro foreground most landcover samples have
`COVER.NONE`, so the measured increase is concentrated where the camera sees
natural cover. The Minho and Azores foregrounds include woodland.

| Pose | Band energy before → after | Raw motion RMS before → after | Reprojected RMS before → after |
|---|---:|---:|---:|
| Estrela plateau | 3.944 → 21.749 | 7.404 → 12.036 | 0.092 → 0.339 |
| Alentejo field | 0.096 → 20.521 | 1.754 → 10.767 | 0.017 → 0.112 |
| Douro terraces | 0.096 → 0.384 | 1.769 → 2.484 | 0.122 → 0.431 |
| Azores pasture | 0.567 → 3.922 | 3.163 → 5.549 | 0.136 → 0.592 |
| Algarve scrub | 0.086 → 7.812 | 1.815 → 6.889 | 0.021 → 0.064 |
| Minho field | 0.034 → 3.047 | 1.188 → 4.355 | 0.013 → 0.098 |

Each pose contributed 246,443–268,834 band samples. The far control, raised
75 m, had identical RGB on all 109,969 terrain pixels. The paved mask control
had identical RGB on all 140,187 terrain pixels.

ANGLE D3D11 on an RTX 5080, 2560 × 1440 at High, measured 24 alternating pairs
of four terrain pass repetitions using GPU timer queries. These are isolated
terrain pass times under shared desktop load.

| Pose | Before p50 / p95 (ms) | After p50 / p95 (ms) | Paired delta p50 / p95 (ms) |
|---|---:|---:|---:|
| Estrela plateau | 0.244 / 0.302 | 0.287 / 0.333 | +0.043 / +0.089 |
| Alentejo field | 0.089 / 0.091 | 0.124 / 0.185 | +0.035 / +0.095 |
| Douro terraces | 0.078 / 0.079 | 0.094 / 0.097 | +0.016 / +0.020 |
| Azores pasture | 0.081 / 0.097 | 0.114 / 0.117 | +0.034 / +0.036 |
| Algarve scrub | 0.090 / 0.150 | 0.129 / 0.133 | +0.038 / +0.043 |
| Minho field | 0.107 / 0.110 | 0.141 / 0.146 | +0.034 / +0.039 |

### Integration requests

Use the six [terrain eye cameras](../../tools/qa/cameras/wave30-terrain-eye.json)
at High, on 21 June 2026 in `clear_nortada`. `--cameras` converts the supplied
1.7 m eye offset to the GeoTIFF-derived v10 heights in the capture tool's JSON
format. In source order, the heights are 1,807.018, 208.391, 124.706, 278.015,
28.243 and 306.607 m ASL. The W193 winter Estrela capture covers the snow
overlay. Whole-frame High timing and visual review remain for the integrated
capture. The near-field detail is a shader effect, with no added grass meshes.

### Enum requests

None.

## Wave 30 (W216)

Defect 147. The aerial forest reuses the established stand envelopes and stem
positions. Inside each envelope, a locally warped arrangement of ellipsoid
lobes controls the vertex relief, foliage normals and saddle shading. The
instance rotation, size, offset and seed cross tile seams with the old stem
field. The two envelope meshes retain 28 and 128 triangles. Upper rings place
more vertices where the lobe relief affects the skyline. Shading fades with
screen footprint, with a distance ramp in the LOD overlap. The staggered
handoff uses each stem's deterministic variation, with independent admission
for the near and aerial populations in the overlap.

Arrabida's generic closed aerial woodland uses a feathered height factor
across the coastal massif. The fixture's median aerial envelope height is
6.62 m and the near-tree median is 14.42 m. The coastal stature rule follows
observations of dense maquis and sclerophyll woodland in the range. Exact
stature remains procedural because the tile cover does not resolve those
stands individually. [Arrabida vegetation field study](https://www.sciencedirect.com/science/article/pii/S0301479721015346)

Fanal's park domes and shared til stems use the existing park handoff.
Palettes, deciduous timing, plantation rows, Props trees and the terrain
finish keep their existing paths. The original stems, obstacle checks and
forest mask determine the footprint. A continuous shell models the forest
mass, with lobe relief sampled at its vertices and analytic normals between
them. Individual lobes have no independent geometry or bounds. The darkest
saddles are a material effect. Individual silhouettes resolve best above
the canopy with a clear view of the top surface.

### Interfaces

```js
// canopy.js
AERIAL_LOBES // [radius relative to horizontal scale, diameter / depth] by CROWN
arrabidaCanopyHeight(zone, e, n) // number, multiplier for the generic aerial woodland height
// models.js
modelData() // crown entries also expose lobes: [x, y, z, radiusX, radiusY, radiusZ][]
```

`build(tile, opts)` and `planScatter(entries, observer, qualityName, catalogue,
heritage?)` retain their signatures and the existing 10-float instance layout.

### Measurements

Diameters use two times the lobe radius times the geometric mean of the
horizontal instance scales. The LOD ratio compares actual High submissions in
the overlap band. Near woodland uses the broadest lobe and planted crowns
use the span of their overlapping lobes.

| Crown | Aerial diameter p10 / p50 / p90 (m) | Diameter / depth | Near / aerial p50 at handoff |
|---|---:|---:|---:|
| Broadleaf | 7.34 / 10.88 / 16.17 | 1.28 | 0.875 |
| Laurel | 7.41 / 11.25 / 16.90 | 1.26 | 0.955 |
| Pine | 5.79 / 8.02 / 11.09 | 1.66 | 0.990 |
| Cryptomeria | 5.02 / 6.92 / 9.09 | 1.12 | 1.015 |
| Eucalyptus | 5.01 / 7.40 / 10.90 | 1.26 | 0.874 |
| Park conifer | 7.11 / 9.60 / 12.83 | 1.18 | 0.993 |

Orthographic rasterisation of the submitted foliage gives 82.88–89.71% closed
stand coverage. Fanal stays at 44.00%, with 219 shared til stems and a 17.80 /
29.07 / 46.66 m p10 / p50 / p90 diameter of the whole clump. Serpa is 7.57%,
with the same 450 oak placements and the same buffer hash. The 25-tile budget
fixture submits at most seven near draws and two aerial draws at each preset.
High uses 149,975 near and 149,996 aerial triangles. The worker's 4,608
instance limit and the 12% detail premium both pass at every preset.

### Native ANGLE replay

```powershell
node test/landscape/canopy-angle.mjs
node --test --test-concurrency=1 test/landscape/index.js 'test/landscape/*.test.js'
node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'
```

Run the full suite with explicit `test/` globs if this workspace contains
archived checkouts in `logs/`. Root discovery also runs their test trees.

The driver compares `ffcd59d` with the working tree. An optional revision
argument selects another baseline. `--preview=<existing-directory>` exports
the paired native stills. `ANGLE_DIR` selects an installed DLL directory.
The replays use `build`, `planScatter`, `modelData` and the real scatter shader
hooks on two 1,536 × 1,536 m forest fixtures and the v10 Arrabida tiles.
The light is a June 21, 15:00 civil-time diffuse beam with fixed ambient fill.
The colour readback is 1280 × 720, at 230 m above the flat stand and −0.16 pitch.
Coverage and the 110-to-120 m LOD histogram distance use the depth output from
the same native draw. Timing is terrain plus scatter at 2560 × 1440 High on
RTX 5080, ANGLE D3D11, with 24 alternating pairs of four GPU repetitions.

The component metric uses the 300–600 m range band, a 31 × 31 local-mean
luminance threshold and depth back-projection of pixel area. A 7 × 7 box
prefilter applied identically to both versions suppresses leaf grain for the
resolved-crown median. The raw threshold remains dominated by small flecks
on both versions. Gaps use the raw luminance and are at least 25% below the
median of the above-local-mean crown pixels. LOD distance is the total
variation between 32-bin luminance histograms from the two heights at −1.18
pitch.

| Stand | Resolved median before → after (m) | Raw median before → after (m) | Gap share before → after | LOD distance before → after |
|---|---:|---:|---:|---:|
| Broadleaf | 18.54 → 9.67 | 2.96 → 2.95 | 3.28% → 12.45% | 0.0151 → 0.0070 |
| Laurel | 18.78 → 9.17 | 2.96 → 3.00 | 1.22% → 10.82% | 0.0363 → 0.0124 |

| Pose | Scatter draws / triangles, both versions | GPU before p50 / p95 (ms) | GPU after p50 / p95 (ms) | Paired delta p50 / p95 (ms) |
|---|---:|---:|---:|---:|
| Arrabida | 4 / 51,164 | 0.167 / 0.173 | 0.172 / 0.176 | +0.005 / +0.008 |
| Broadleaf | 2 / 139,216 | 0.219 / 0.221 | 0.225 / 0.228 | +0.007 / +0.011 |
| Laurel | 2 / 143,576 | 0.216 / 0.218 | 0.224 / 0.226 | +0.008 / +0.013 |

### Test results

Node 24.19.0. The Landscape suite passed 125/125 in 51.80 s. The separate
native replay passed the resolved-crown, gap, LOD and Arrabida GPU gates.
Root discovery entered two old checkouts in `logs/`, so the run was stopped
and replaced with the explicit repository test globs above.

The serial `test/` run took 839.90 s and recorded 2,460 passes, seven
failures and two skips. The failures were the three Buildings surface
digests at Baixa and Funchal, the Ribeira waterfront timing and its parent
test, and `measure-urban-infill.mjs` and `measure-urban-pool.mjs` in Workers.
Ribeira's paired wall and CPU ratios were 1.086 and 1.095. The Buildings
reference buffers were updated concurrently and the three digest cases
passed in the focused recheck. That recheck included the four test files
under `client/` and passed 68/68 in 10.85 s. The Ground and Workers failures
remain recorded from the serial run.

### Integration requests

Use the [national tour](../../tools/qa/cameras/tour-national.json) on v10 at
High. Override `arrabida` to 15:00 on 21 June 2026 at 38.4750, −8.9810,
230 m ASL, yaw 0.72 and pitch −0.16. Use the existing `fanal`, `sete-cidades`
and `sintra-overcast` poses and the
[`tomar-convent-60m`](../../tools/qa/cameras/wave30-landmarks.json) pose.
Compare `evora-montado`, `pinhao` and `alqueva` as controls. Integrated
lighting, weather, whole-frame cost and acceptability at those cameras still
need the architect's browser capture. The native harness covers terrain and
scatter with simplified lighting.

### Low-sun correction

The Arrabida stature field also marks the local aerial broadleaf crowns for
low-sun shading. The correction raises the dark saddle floor, wraps the
normal towards the light around the terminator, and limits the combined
diffuse and specular highlight to an olive tint and 1.6 times the instance
base luminance. It fades from 580 to 650 m. Crown shapes, placement and
contact occlusion keep their existing paths.

The native replay uses the tour camera at 19:57, with the grid-corrected sun
at 10.88 degrees. It also samples 3, 8 and 20 degrees in both directions
using the same camera. Its lighting uses the clear Nortada solar beam and
hemisphere fill, with a GGX approximation. The probe reads linear RGB
before aerial perspective and display processing. The original stand
metrics use the effective ambient-only lighting of the first replay.

At 19:57, mean RGB chroma (maximum minus minimum channel) in the lower third
was 0.02251 at HEAD, 0.04150 in W216, and 0.02161 after correction.
The corresponding 95th-percentile luminance values were 0.10459, 0.14063,
and 0.11141. The corrected values are 4.0% below and 6.5% above HEAD,
respectively. The brightest directly lit foreground decile averaged
linear RGB (0.109, 0.133, 0.062). The maximum foreground luminance was
1.50 times its instance base. The 20,201 distant crown pixels sampled
beyond 651 m had identical RGB with the correction enabled and disabled.

| Sun | Direction | HEAD highlight RGB | Corrected highlight RGB | Corrected peak Y/base Y |
|---|---|---:|---:|---:|
| 3° | Backlit | .151/.059/.008 | .059/.073/.034 | 0.81 |
| 3° | Front-lit | .056/.030/.002 | .020/.024/.011 | 0.22 |
| 8° | Backlit | .213/.125/.030 | .105/.128/.060 | 1.44 |
| 8° | Front-lit | .097/.075/.009 | .044/.053/.024 | 0.49 |
| 20° | Backlit | .128/.132/.053 | .090/.110/.051 | 1.17 |
| 20° | Front-lit | .088/.108/.026 | .059/.072/.033 | 0.64 |

| Pose | W216 crown pixels | 300–600 m resolved median (m) | Filtered gap share |
|---|---:|---:|---:|
| Arrabida | 176,236 | 19.18 | 1.00% |
| Sintra | 488,525 | 9.13 | 19.83% |
| Fanal | 165,981 | 12.49 | 4.95% |
| Mouros | 358,782 | 9.88 | 14.05% |

The four control readbacks and the broadleaf and laurel stand metrics
matched the W216 baseline. The Arrabida low-sun depth readback also matched
with the correction toggled. On the RTX 5080, the paired median Arrabida
GPU delta was +0.015 ms against HEAD. Landscape passed 125/125.

The single full Node run covered `test/` and the tests under `client/`.
It took 1,279.54 s and recorded 2,537 passes, five failures and two skips.
Ribeira and Cais do Sodre exceeded the waterfront timing ratios, which
also failed their parent test. The two urban worker benchmarks failed
payload equality. The complete messages are in
`logs/w216-low-sun-suite.log`.

The round 2 measurements are in
[`w216-low-sun-angle.json`](../../logs/w216-low-sun-angle.json).

### Round 3 Arrabida replay

The upper third of the architect's 700 × 300 crop is predominantly 651–737 m
from the camera in the native replay (p10–p90). The entire pose has visible
crown fragments only from the coarse `CANOPY` batch. The previous clamp faded
between 580 and 650 m. The low-sun highlight and terminator now apply across
the maquis crown paths for the full submitted range. Perspective interpolation
can move a floating-point model ID off its integer value, so maquis fragments
recover their model and species IDs before selecting their shader paths.
The lobe normal and pigment use the projected footprint for rim filtering,
and the silhouette comes from opaque triangles.

The distant maquis envelope gains connected shoulders from 555 to 645 m.
The envelope footprint widens while the lobe field keeps its original
spacing, radii, species scale, stems and triangle counts. The revised batch
bounds include the shader displacement.

The [native metrics](../../logs/w216-round3-native/final-metrics.json) store
each comparison as HEAD, round 3, round 2. Chroma is the maximum minus the
minimum linear RGB channel. The LOD mask records the frontmost visible
crown model with terrain depth testing. Coverage counts crown pixels above
terrain pixels classified as closed canopy, using the architect's crop
and a straight-down view centred 400 m along its bearing at 370 m ASL.

| CANOPY scope | Revision | Chroma p50 | Chroma p95 | Luminance p95 | Warm pixels |
|---|---|---:|---:|---:|---:|
| Upper crop | HEAD | .00290 | .15008 | .13557 | 1,335 |
| Upper crop | Round 2 | .00398 | .37917 | .33151 | 3,351 |
| Upper crop | Round 3 | .04733 | .08822 | .14438 | 0 |
| Full pose | HEAD | .00367 | .11680 | .10989 | 24,545 |
| Full pose | Round 2 | .01502 | .12117 | .16525 | 11,680 |
| Full pose | Round 3 | .02536 | .08440 | .14660 | 0 |

Warm pixels have R > G and R − B > .06. The upper-crop median includes the
olive fill on surfaces that were almost neutral in shadow at HEAD.

| View | HEAD | Round 2 | Round 3 | Round 3 relative to HEAD |
|---|---:|---:|---:|---:|
| Arrabida crop | 81,755 / 134,203 (60.92%) | 69,642 / 134,203 (51.89%) | 74,306 / 134,203 (55.37%) | −9.11% |
| Nadir | 393,253 / 502,212 (78.30%) | 371,439 / 502,212 (73.96%) | 371,439 / 502,212 (73.96%) | −5.55% |

The [720p 4× MSAA crops](../../logs/w216-round3-native/arrabida-msaa-head-round2-round3.png)
show HEAD, round 2 and round 3 from left to right with the same lighting.
The 19:57 lower-third mean chroma is .02161 → .02298 and luminance p95 is
.11141 → .11051 from round 2 to round 3. The bright foreground decile changes
from linear RGB (.109, .133, .062) to (.104, .128, .060). All seven solar
probes retained olive highlights. The synthetic 3-degree backlit probe
returned a lower p95 (.05660 → .04005).

| Pose | Crown pixels | Resolved median (m) | Filtered gap share |
|---|---:|---:|---:|
| Sintra | 488,525 | 9.13 | 19.83% |
| Fanal | 165,981 | 12.49 | 4.95% |
| Mouros | 358,782 | 9.88 | 14.05% |
| Tomar | 169,226 | 10.21 | 5.02% |
| Sete Cidades | 75,546 | 9.92 | 1.80% |

These controls match round 2 in all three metrics and the depth readback.
The maximum linear RGB difference is 8.94 × 10⁻⁸. Arrabida submits 51,164
scatter triangles in four draws. At High the paired GPU p50/p95 increments
against HEAD were +0.018/+0.020 ms on the RTX 5080.

```powershell
node test/landscape/canopy-angle.mjs --round2=logs/w216-round2-source --report=logs/w216-round3-native/final-metrics.json --preview=logs/w216-round3-native
node --test --test-concurrency=1 test/landscape/index.js 'test/landscape/*.test.js'
node --test "test/**/*.js" test/buildings/benchmark.mjs
```

The round 3 harness used `--round2` to load the five saved round 2 Landscape
modules for replay. The visual evidence is native terrain and scatter with
simplified lighting. Integrated client capture remains an architect check.

The standalone Landscape suite passed 125/125 before the full run and again
after the final shader adjustment. The single full run reported 2,428
passes, four failures and two skips across 2,434 tests. The known waterfront
failures were Ribeira (paired wall p50 ratio 1.084, CPU ratio 1.062), Ribeira
das Naus (1.084 and 1.077) and their parent. The limits were 1.055 and 1.02.
Cabo Girao's cliff-preparation p95 was 69.3 ms against a 55 ms budget in
the full run and 37.95 ms in the final standalone Landscape suite.
[Full suite log](../../logs/w216-round3-suite.log)

### Round 4 forest and scrub split

Arrabida's v10 cover represents the visible maquis with generic broadleaf
`CANOPY` instances. Inside the same coastal footprint used for the earlier
height adjustment, the planner submits these as `MAQUIS_CANOPY` or
`MAQUIS_CANOPY_DETAIL`. The worker payload keeps the original model ID and
10-float instance record. Both batches use the original height, LOD handoff,
mesh, shader model ID and 3-float instance attribute. They share the original
scatter shader with `MODEL.SCRUB`, including its seasonal shrub variants.
Tree crowns use the round 3 shader, meshes and real-scale lobe parameters.

The 19:57 Arrabida replay used the RTX 5080 via ANGLE/D3D11 and v10 terrain.
At 1280 × 720, the depth-tested scrub mask was identical on 197,538 visible
pixels. The maximum absolute linear RGB channel difference against `d36275c`
was 0, with a tolerance of 1/255. The harness also compared scrub shader
source with the archived HEAD after normalizing whitespace. The 4× MSAA
crop matched across all 210,000 resolved RGBA8 pixels.

| Buffer | Bytes | SHA-256, identical in HEAD and round 4 |
|---|---:|---|
| Arrabida baked scrub, 4,046 records | 161,840 | `b49a13a7f854f0eabaf799ab08bf0218b06602badbc1c8d0275540dc56a599c2` |
| Arrabida submitted scrub, 1,550 records | 142,600 | `2115bceba1ee6df6f6ceccb2798abc7becdb4bb9b47ebb8c19ff97a0f9c80e63` |
| `SCRUB` geometry | 6,048 | `9e412684647724465a2ccc04d7b8186d627291c98a8a40cd48d6ff24bd0b40a1` |
| Coarse maquis geometry | 3,360 | `e58a3e91e1a24c9141212429dba56726f6ef9cea4ba2fda802c2f6058d497c7e` |
| Detailed maquis geometry | 15,360 | `3365eea87140b0b32ab939ce36751da19dcbdaca1707c8e583245bdec936e72f` |

All five tree controls in the round 3 table had identical frame and depth
digests and exactly matching crown counts, median lobe diameters and gap
fractions. The harness uses the production scatter hook and simplified
lighting. [Native metrics](../../logs/w216-round4-native/metrics.json) ·
[4× MSAA crop](../../logs/w216-round4-native/arrabida-msaa-head-round4.png)

```powershell
node test/landscape/canopy-angle.mjs --round3-report=logs/w216-round3-native/final-metrics.json --report=logs/w216-round4-native/metrics.json --preview=logs/w216-round4-native
node --test --test-concurrency=1 test/landscape/index.js "test/landscape/*.test.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The Landscape suite passed 125/125. [Landscape log](../../logs/w216-round4-landscape.log)

The single serial full suite recorded 2,429 passes, three failures and two
skips across 2,434 tests in 668.50 s. Defect 156 accounted for two failing
subtests and their parent. Ribeira exceeded the paired wall p50 ratio limit
of 1.055 with 1.086 and a CPU ratio of 1.078 above 1.02. Cais do Sodre had
ratios of 1.098 and 1.082. Cabo Girao passed with a cliff-preparation p95 of
24.52 ms against the 55 ms budget. Both skips required unavailable raw
Copernicus TIFFs. [Full suite log](../../logs/w216-round4-suite.log)

### Enum requests

None.

## Wave 30 (W222)

Defects 148, 151, 152 and 154. The High terrain retains the native L1 and
L2 landcover raster as one byte per cell. The smaller RGBA mask
still provides regional forest, crop and row metadata for matching source
classes. Where the raster resolves a different class, the shader uses a
bounded lookup over the same cover catalogue. Unresolved crop metadata falls
back to the Ground bitmap. Four actual class texels contribute to the
filtered natural-cover pigment, with a world-space warp that tapers to zero
at tile edges. The terrain applies the filter behind a uniform gate, so
nearby crop shading uses the existing code path and its exact ANGLE
readback.

The visible tile plugin gives the finer tile the coarser tile's edge
samples, with a metre-aligned lookup and a 1.4-cell transition inside the
fine tile. Same-level L1/L2 neighbours take their common edge from the west
or south tile. L0 interiors keep their single-sample terrain path. Only
the categorical signal is shared at the edge. Height, underlying Ground
bitmap, lighting and biome settings still come from each tile. Missing
neighbours, sea-only payloads and L3 use the existing tile-local fallback.

Steep mainland coastal terrain uses the cliff lithology palette. Mapped
sand keeps its dune treatment, and scrub softens the mineral blend.
Volcanic slope terrain uses basalt, lapilli and scoria mottling with a
high-altitude vegetation fade. Bedding on the continuous surface now
requires both coastal proximity and sufficient grade. Dedicated surveyed
cliff meshes retain their existing shader and geometry. Azores tiles near
the ocean can use the same metre-based coast distance as Madeira. A tile
carrying inland water retains the lake-fringe treatment.

Montado stems are proposed with full-cell jitter and a local spacing test
that reads world-space proposals on both sides of each tile boundary.
Two stand-scale noise fields at 157 m and 337 m vary acceptance, and
mapped arable parcels thin the L0 Landscape stand. Crown width follows
seeded age variation. On L1/L2 the Landscape plugin moves a subset of the
existing Props canopy matrices from sparse patches into denser patches of
the same native class, retaining their count, appearance and tile ownership.
The lift follows the streamed terrain and clearance tests reject steep
destinations. Coarse relocation stays inside the source tile because the
source tile supplies the class and terrain evidence. L0 Props supplements
retain their survey-era placement and still reserve the legacy 22 m stem
proposals. Clearance between the two independent L0 populations is
approximate.

The geological palette follows the explanatory notes for the Sintra and
Cascais sheet. Pico's treatment follows the documented basaltic volcanic
terrain and alpine plant communities. The montado distribution follows
the documented mosaic of cork oak, holm oak, dry fields and pasture.
[LNEG geological sheet](https://docbase.lneg.pt/docs/NoticiasExplicativas/SintraCascais.pdf#page=20) ·
[Azores Geopark geology of Pico](https://www.azoresgeopark.com/media/docs/totens_pico.pdf#page=2) ·
[Azores Natural Parks, Montanha do Pico](https://parquesnaturais.azores.gov.pt/en/parques/5/areasprotegidas/30) ·
[FAO Serpa montado system](https://www.fao.org/giahs/giahs-around-the-world/portugal-montado-serpa/en)

### Interfaces

```js
// build.js keeps build(tile, opts = {}). Its optional coarse data adds:
data.nativeCover // { side: number, pixels: Uint8Array, kinds: Uint8Array }
// cover-filter.js
coverCell(data, x, y, target, offset) // writes one RGBA sample, x/y are native grid indices
coverEdgeDonor(tile, other, edge) // boolean, edges 0–3 are west, south, east, north
writeCoverEdge(pixels, params, tile, donor, edge) // writes the donor row and coordinate transform
createCoverEdges(terrain) // { add(key, data, materials) -> release(), update() }
// cliff-lithology.js
coastalRockPigment(rock) // [r, g, b] in linear RGB
volcanicBeddingWeight(up, height, shore) // reference, up and shore in [0, 1]
// montado.js
montadoDensity(e, n) // relative intensity in zone metres
montadoDensityWindow(west, south, size) // (e, n) => same intensity with cached noise corners
visitMontado(zone, west, south, size, visit) // invokes visit(e, n, seed, roll)
montadoHasRoom(zone, e, n, seed) // boolean
clusterMontadoCanopies(matrices, data, sample) // original or replacement Float32Array
```

### Verification

```powershell
node test/landscape/far-field-audit.mjs 8f76b2f
node test/landscape/far-field-audit.mjs 8f76b2f --worker
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 "test/landscape/*.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The audit compares local v10 fixtures against `8f76b2f` on Node 24.19.0.
The boundary statistic is the p95 change in reconstructed closed-canopy
weight over a quarter of a native texel, across edges that were abrupt in
HEAD. These are CPU references for the categorical inputs and shader math.

| Control | LOD | Samples | Boundary jump p95, HEAD → W222 |
|---|---:|---:|---:|
| Monsanto | L1 | 17,392 | 1.000 → 0.465 |
| Monsanto | L2 | 29,952 | 1.000 → 0.338 |
| Pico | L1 | 9,092 | 1.000 → 0.377 |
| Pico | L2 | 3,292 | 1.000 → 0.337 |

An eligible L1/L2 tile adds 16,416 bytes to its worker payload, including a
32-byte lookup table. `lsMask` stores the square 64² or 32² RGBA metadata
first and appends the 16,384 native bytes at four IDs per texel. The first
edge donor extends the same texture by 2,048 bytes for four RGBA edge
strips. Materials reuse those rows while visible and clear the edge row
uniform when the last donor leaves. Metadata retains the original nearest
sampling on square masks. Native and donor lookups fetch exact texels.

The mean Roca red-minus-blue mineral component fell from 0.1773 to
0.0499 in linear RGB over 1,819 steep ground samples. The v10 control
tiles identify 14,851 dune cells at Guincho, 7,747 at Costa da Caparica
and 6,015 at Comporta. Those cells retain the explicit sand branch.
Mean bedding weight fell from 1.000 to 0.000 across 2,621 eligible cone
samples. On steep coastal terrain the new means are 0.898 at Cabo Girão
(608 samples), 0.999 at the Pico coast (16) and 0.822 at São Jorge (162).

| Évora montado | Stems, HEAD → W222 | Cardinal lattice amplitude | 300 m count variance |
|---|---:|---:|---:|
| L0 Landscape oak | 3,519 → 3,762 | 0.8511 → 0.0145 | 521.53 → 1,517.37 |
| L1 Props canopy | 6,617 → 6,617 | 0.0163 → 0.0148 | 11.35 → 18.74 |
| L2 Props canopy | 966 → 966 | 0.0159 → 0.0332 | 0.129 → 0.134 |

The lattice amplitude is the larger of the east and north first Fourier
harmonics divided by the stem count, at 22 m, 60 m and 480 m respectively.
L0 crown width p90 rose from 10.59 to 14.00 m. Cork-class stems increased by
7.0% over the nine L0 tiles. A holm-only stand-class control on the same
relief, produced by substituting the native cork class with broadleaf,
changed from 3,519 to 3,762 (+6.9%). The L0 rule also preserved its exact
proposal and density values across signed tile boundaries.

The W216 non-montado scatter instance buffers are byte-identical across the
nine L0 tiles around each control. The digest compares the group order,
model IDs and packed attributes for 19 Arrábida groups, 78 Sintra groups
and 77 Mouros groups. Distant landscape pixels can change where the new
landcover filter is active. Integrated browser screenshots and full GPU
frame timings were outside this worker verification.

The High Landscape build timings below are paired in one process under
desktop load. Each batch builds four tiles. Values are thread CPU
milliseconds per tile, excluding rendering. All six median ratios are
within +10%. The p95s at Évora L0 and Pico L2 exceed that margin in this
isolated module measurement.

| Site | LOD | p50 ms, HEAD → W222 | p95 ms, HEAD → W222 | p50 / p95 ratio |
|---|---:|---:|---:|---:|
| Évora | L0 | 1.485 → 1.610 | 1.610 → 1.838 | 1.084 / 1.142 |
| Cabo da Roca | L0 | 1.728 → 1.838 | 1.838 → 1.956 | 1.064 / 1.064 |
| Pico | L1 | 0.446 → 0.426 | 0.469 → 0.491 | 0.955 / 1.049 |
| Monsanto | L1 | 0.737 → 0.693 | 0.826 → 0.737 | 0.940 / 0.893 |
| Pico | L2 | 0.133 → 0.134 | 0.134 → 0.157 | 1.011 / 1.170 |
| Monsanto | L2 | 0.223 → 0.201 | 0.246 → 0.224 | 0.904 / 0.913 |

Coarse canopy relocation at Évora took 0.271/0.273 ms p50/p95 per L1
tile and 0.028/0.056 ms per L2 tile over nine tiles at each level. The
standalone native ANGLE shader smoke check linked all 11 programs using
the RTX 5080 D3D11 backend. The terrain-only and volcanic terrain smoke
programs took 3,648 ms and 5,076 ms to compile and link respectively.
The existing terrain program family serves both filtered and unfiltered
materials, with the filter selected by uniforms.

The two cases above the isolated p95 margin also ran through
`buildTilePayload` with Ground, Buildings, Props and Landscape loaded.
The benchmark changed only the Landscape builder between variants and
excluded bitmap painting, which needs browser OffscreenCanvas. Évora L0
measured 3.25/3.92 ms p50/p95 before and after. Pico L2 measured 1.09/1.23
→ 0.98/1.11 ms. Both representative worker builds met the +10% CPU margin.

The focused Landscape suite passed 141 of 141 in 57.63 s. The complete
serial suite took 709.28 s and recorded 2,428 passes, four failures and
two skips. No Landscape case failed. Cabo Girão's cliff preparation
measured 25.12 ms p95 in isolation and 27.99 ms in the full suite, against
its 55 ms limit. The two skips required raw Copernicus TIFFs.

Repository failures:

- `test/ground/waterfront.test.js`, Ribeira: `Ribeira: paired wall p50 ratio 1.058 exceeds 1.055 with CPU ratio 1.040 above 1.02`.
- `test/ground/waterfront.test.js`, Cais do Sodré: `Cais do Sodre: paired wall p50 ratio 1.062 exceeds 1.055 with CPU ratio 1.071 above 1.02`.
- The waterfront parent test failed because those two subtests failed.
- `test/workers/urban-pool.test.js`: `FATAL ERROR: Committing semi space failed. Allocation failed - JavaScript heap out of memory`.
  The isolated run reproduced the error after 88.09 s. Loading the five
  Landscape production modules from `8f76b2f` in the same workspace also
  reproduced the fatal allocation error, at about 82 s.

### Round 2 shader budget

Run `node --test test/landscape/sampler-budget.test.js` to count fragment
samplers with the production Landscape, Sky, Ocean and Render patches
and the active Three r170 built-ins for the cascaded pass.

| Material | Round 1 | Round 2 |
|---|---:|---:|
| `gnd.terrain` with bitmap | 18 | 16 |
| `gnd.terrain` without bitmap | 17 | 15 |
| `landscape.scatter`, `landscape.scatter.scrub` (each) | 7 | 7 |
| `landscape.cliff.*` (each of seven lithologies) | 7 | 7 |

Both counts use the same Sky patch. The far-field audit reports identical
results across rounds, including the boundary p95, Pico bedding, montado
distribution and Roca mineral colour. Native ANGLE linked all 11 programs
in the standalone Landscape smoke check.

The focused Landscape run passed 143 of 143 checks. The single full
serial run recorded 2,445 passes, three failures and two unavailable DEM
fixtures across 2,450 checks while other workers updated the workspace.
The wet-ground check and Sé de Évora height check passed when rerun on
the updated tree. The historical snow shader initially mixed the archived
terrain material with the working-tree `settled-surface.js`. It passed
when the diagnostic loaded both baseline modules from `4bf6cd0`.

Defect 173 remains open. Review the orchard chestnut crown at eye level
in [models.js](models.js#L187).

### Camera replay

Use the v10 bake and High quality. Each pose has a paused civil clock and
uses the game capture tool's normal weather warm-up.

```json
[
  {"name":"monsanto-far","lat":40.039,"lon":-7.115,"h":820,"yaw":3.14,"pitch":-0.3,"time":12,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"pico-cone-14h","lat":38.499,"lon":-28.406,"h":1450,"yaw":-2.973,"pitch":0.22,"time":14,"wait":55,"mode":"fly","date":"2026-06-21"},
  {"name":"roca-north-face-15h","lat":38.7827,"lon":-9.503,"h":175,"yaw":-1.75,"pitch":-0.18,"time":15,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"evora-montado","lat":38.564,"lon":-8.006,"h":390,"yaw":-1.65,"pitch":-0.42,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"guincho-dune","lat":38.733,"lon":-9.477,"h":95,"yaw":-1.40,"pitch":-0.19,"time":15,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"caparica-dune","lat":38.604,"lon":-9.222,"h":85,"yaw":-1.55,"pitch":-0.18,"time":15,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"comporta-dune","lat":38.380,"lon":-8.814,"h":95,"yaw":-1.48,"pitch":-0.18,"time":15,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"cabo-girao","lat":32.6422,"lon":-17.0050,"h":300,"yaw":0,"pitch":0,"time":12.5,"wait":45,"mode":"fly","date":"2026-06-21"},
  {"name":"pico-coast","lat":38.570,"lon":-28.341,"h":135,"yaw":3.14,"pitch":-0.2,"time":14,"wait":45,"mode":"fly","date":"2026-06-21"},
  {"name":"sao-jorge-north-coast","lat":38.669,"lon":-27.928,"h":230,"yaw":3.14,"pitch":-0.09,"time":14,"wait":45,"mode":"fly","date":"2026-06-21"},
  {"name":"arrabida","lat":38.4750,"lon":-8.9810,"h":230,"yaw":0.72,"pitch":-0.16,"time":19.95,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"sintra-overcast","lat":38.786,"lon":-9.388,"h":540,"yaw":2.3562,"pitch":-0.25,"time":13,"wait":35,"mode":"fly","date":"2026-06-21","weather":"fog_sintra"},
  {"name":"mouros-north-60m","lat":38.7946213,"lon":-9.3901559,"h":493.3,"yaw":-2.7925,"pitch":-0.2085,"time":11,"wait":30,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"}
]
```

### Integration requests

None.

### Enum requests

None.

## Wave 30 (W230)

### Rendering changes

- **163, Arrábida.** Broadleaf and scrub pixels on the massif use a continuous
  3.2 m canopy field with smaller leaf variation, filtered relief, olive foliage
  and grey limestone on steep ground. The worker thins the old proxy stems
  through the geographic transition. Mapped tree points retain their priority.
  Roads, mixed forest stands outside the massif and plantation classes retain
  their normal treatments. Small shrub shoulders receive a muted grazing-light
  term. The terrain carries this effect across LODs using the existing mask.
  The forest and scrub pigments also participate in W222's boundary filter.
- **164, granite.** Monsanto tors use convex single corestones. Adjacent and
  occasional offset upper stones form visible joints. The separate pigment
  band on each corestone is shallow, interrupted and seed-dependent. Both
  landscapes use a continuous outcrop field to leave exposed belts and gaps.
  Monsanto adds scrub, holm oak and olive in pockets clear of mapped obstacles
  and the new tors. The categorical vegetation and granite exposure formerly
  produced green and grey patches at markedly different brightness levels.
  Monsanto now uses a regional mineral-to-scrub transition and Estrela uses
  closer stone, lichen and grass tones. Both retain metre-scale texture.
- **167, Cabo Girão.** A v10 transect near 32.655°N, 17.005°W rose from 39.5 m
  to 450.2 m across 168 horizontal metres before reaching the inland surveyed
  break. The live terrain then reached 594.4 m. The existing extruded strip in
  the same area also reached 590.4 m, explaining how the two surfaces could
  appear to be separate walls. Madeira's surveyed basalt cuts fade for
  135–215 m crest heights. Taller profiles follow the live terrain. The
  marine material suppresses vegetation as the face approaches 60° and varies
  basalt and scoria bed spacing laterally and vertically. Low shore cuts keep
  their survey treatment. The Azores retain their existing coastal shading.
- **173, Bragança.** The chestnut-only near mesh subdivides the existing lobes
  and creates rounded lower shoulders, smooth normals and underside
  occlusion. Both geometry and shading return to the original orchard surface
  between 16 and 38 m from the crown. The planner holds the morphable model
  through the existing scatter-anchor step. Other orchard species keep their
  existing geometry and seasonal treatment.

### Interfaces and reproduction

The worker still exports `build(tile, opts = {}) → { data?: LandscapeTile }`.
`LandscapeTile.maquisSurface?: boolean` indicates that the renderer should
let the terrain carry the maquis and apply normal tree rendering to any
remaining woodland. The runtime keeps the legacy route for older payloads.
`intersectsMaquis({ zone, originX, originY, size }) → boolean` and
`maquisWeight(zone, e, n, kind) → number` are internal helpers in `maquis.js`.
`planScatter(entries, observer, qualityName, catalogue, heritage)` retains
its return shape and can select `MODEL.CHESTNUT_NEAR` (40). It is a client
model ID. It does not enter the PTT1 codebook.

```powershell
node --test --test-concurrency=1 "test/landscape/**/*.js"
node test/landscape/hero-audit.mjs f297b1a --cpu
node test/landscape/hero-audit.mjs f297b1a
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The audit compares the archived and working Landscape modules on the same
v10 terrain and High-quality cameras. It uses L0 at the affected sites and L1
at the distant São Jorge control. A native ANGLE/D3D11 context captures
terrain, scatter and basalt strips with the game's solar direction and
weather light inputs. Native measurements exclude the game camera's
post-processing, aerial perspective, ocean and buildings.
Use `--sites=name,name` for selected views. `--preview=<directory>` writes PNGs
to an existing directory. The CPU audit interleaves revisions in one process
and includes the live cliff preparation at Cabo Girão.

### Measurements

CPU measurements used Node 24.19.0 on Windows under desktop load. Each batch
processed the same tiles four times. Twelve measured pairs per view followed
three warm-up pairs. Figures are milliseconds per L0 tile.

| v10 view | Tiles | CPU p50 / p95 at f297b1a | CPU p50 / p95 with W230 |
|---|---:|---:|---:|
| Arrábida, 15:00 | 18 | 4.125 / 4.347 | 3.694 / 4.556 |
| Arrábida, 19:57 | 18 | 3.903 / 4.333 | 3.472 / 4.125 |
| Monsanto | 21 | 6.893 / 7.429 | 7.250 / 7.988 |
| Serra da Estrela | 21 | 6.143 / 7.619 | 5.952 / 7.440 |
| Cabo Girão | 48 | 5.536 / 5.938 | 4.880 / 5.370 |
| Bragança | 21 | 3.726 / 4.286 | 3.536 / 4.274 |

Granite p10/p50/p90/p99 use primary widths, in metres. The dispersion is
the variance divided by the mean count of primaries per occupied 80 m cell.
The same tile windows and 80 m grid are used in each pair.

| View | Primary widths at f297b1a | Primary widths with W230 | Dispersion |
|---|---:|---:|---:|
| Monsanto | 9.11 / 14.01 / 22.04 / 24.61 | 5.31 / 6.47 / 15.18 / 19.74 | 1.13 → 2.02 |
| Serra da Estrela | 4.07 / 5.14 / 6.28 / 7.35 | 3.50 / 4.15 / 8.67 / 13.16 | 0.58 → 1.43 |

The convexity test checks every corestone vertex against every supporting
face plane. At the v8 Monsanto fixture the nearest measured footprint and
road-edge clearances are 5.95 m and 1.70 m. There are 28 upper blocks and 89
primary blocks rise 5–15 m above ground.

On the RTX 5080, the Arrábida High ANGLE GPU p50/p95 went from
0.169/0.175 ms to 0.123/0.136 ms in the initial comparison. The final rerun
with the maquis pigment participating in the boundary filter measured
0.385/0.478 ms → 0.211/0.273 ms under desktop load. Its paired p95 delta
was −0.104 ms. The median original mesh envelope was
26.09 m across. The candidate readback resolves 218 clumps with a 4.70 m
median diameter, measured from connected canopy shoulders and projected
surface area. The projected vegetation fraction is 73.80% → 68.86%
at both times. The linear-light colour readings use the same terrain-and-
scatter crop for each pair.

| Arrábida time | Mean chroma | Linear luminance p95 | Saturated warm vegetation pixels |
|---|---:|---:|---:|
| 15:00 | 0.08329 → 0.07261 | 0.40211 → 0.40283 | 0 → 0 |
| 19:57 | 0.01453 → 0.01569 | 0.07515 → 0.07307 | 1,978 → 0 |

The Estrela crop mean chroma falls from 0.16590 to 0.12832 and the
Monsanto crop from 0.10792 to 0.08243. The Cabo Girão offshore window
includes 39,417 → 19,991 basalt cut triangles across all visible tiles
and nearby shore. In the closer v8 escarpment control there are no separate
survey strips above the lower shore. Steep ground remains in the same
terrain draw at L0 and L1. The wider Cabo Girão crop mean absolute RGB
difference is 0.00498. The close chestnut luminance p50 is
0.14323 → 0.10284. Its aerial control has exactly zero RGB delta in the
readback, with the same 99,188 scatter triangles. The Sintra, Mouros,
Évora montado, Pico cone and Pico coast controls also show zero RGB delta
in the sampled pixels. In the São Jorge L1 coastal control all 92,948
sampled pixels matched. Sampler counts are 16 for painted terrain, 15 for
bare terrain and seven each for scatter and all cliff materials.

### Tests

The focused Landscape run passed 143 checks and hit an allocation failure
while trying to print a bytewise diff of two 14 MiB native snow readbacks.
The snow check now compares every neutral RGBA channel with a tolerance of
2e-6 and reports the peak error. It passed in isolation and the winter and
storm red deltas remained 0.4078680 and 0.1030118. The 144 Landscape checks
passed across those focused runs.

The full serial command finished in 764.760 s with 2,465 passing, zero
failures and two skips. The skipped tests require raw Copernicus TIFFs,
including the Cape St Vincent raster. The native snow check also passed in
the full suite, and the painted terrain sampler count stayed at 16.

### Sources

- [ICNF, ZEC Arrábida/Espichel](https://www.icnf.pt/conservacao/redenatura2000/zec/zecmeiomarinho/zecarrabidaespichel)
- [Naturtejo Geopark, Montes-ilha de Monsanto](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/)
- [Naturtejo Geopark, Penedos Juntos](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/)
- [Estrela Geopark and DGEG, Planalto da Torre](https://roteirodasminas.dgeg.gov.pt/pt/lista-de-pontos/planalto-da-torre-geossitio-pt-1/)
- [Madeira Geosite Inventory, Cabo Girão](https://geodiversidade.madeira.gov.pt/index.php/geossitios/madeira/camara-de-lobos/cl02-miradouro-do-cabo-girao)

### Camera replay

The complete set is [hero-cameras.json](../../test/landscape/hero-cameras.json).
Use `data/tiles-v10`, High quality, a paused civil clock and normal weather
warm-up. At Cabo Girão the observer is over open sea. Use the capture utility's
PNG mode for that pose because it cannot meet the national tour's land-L0 gate.

```json
[
  {"name":"arrabida-forest-15h","lat":38.475,"lon":-8.981,"h":230,"yaw":0.72,"pitch":-0.16,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"arrabida","lat":38.475,"lon":-8.981,"h":230,"yaw":0.72,"pitch":-0.16,"time":19.95,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"monsanto","lat":40.039,"lon":-7.115,"h":820,"yaw":3.14,"pitch":-0.3,"time":12,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"serra-da-estrela","lat":40.323,"lon":-7.608,"h":2120,"yaw":1.84,"pitch":-0.23,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"cabo-girao","lat":32.6422,"lon":-17.005,"h":300,"yaw":0,"pitch":0,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"braganca-cidadela-eye","lat":41.802797,"lon":-6.755524,"h":701.256,"yaw":1.5,"pitch":-0.04,"time":11,"wait":70,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sintra-overcast","lat":38.786,"lon":-9.388,"h":540,"yaw":2.3562,"pitch":-0.25,"time":13,"wait":35,"mode":"fly","date":"2026-06-21","weather":"fog_sintra"},
  {"name":"mouros-north-60m","lat":38.7946213,"lon":-9.3901559,"h":493.3,"yaw":-2.7925,"pitch":-0.2085,"time":11,"wait":30,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"evora-montado","lat":38.564,"lon":-8.006,"h":390,"yaw":-1.65,"pitch":-0.42,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pico-cone-14h","lat":38.499,"lon":-28.406,"h":1450,"yaw":-2.973,"pitch":0.22,"time":14,"wait":55,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pico-coast","lat":38.570,"lon":-28.341,"h":135,"yaw":3.14,"pitch":-0.2,"time":14,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sao-jorge-north-coast","lat":38.669,"lon":-27.928,"h":230,"yaw":3.14,"pitch":-0.09,"time":14,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

Capture these poses with the integrated renderer to verify the post-processed
image. The native harness measures the affected passes in isolation.

### Round 2

The Arrábida canopy now integrates the main clump field along the long axis
of each pixel footprint. Occlusion darkens the saddles under direct and
diffuse light, and pale grey limestone emerges in discontinuous ribs on
steep ground. The native audit samples the polygon above the road separately.
All 55,375 sampled ground pixels in that polygon are mapped as
`FOREST_MIXED` in the v10 landcover. Projected vegetation cover is
100.00% at HEAD and 99.82% with round 2 there. Across the wider crop it is
73.80% and 67.42%, a relative reduction of 8.65%. The candidate clump median
is 4.83 m. At 15:00, the 75th percentile absolute linear-luminance
difference across three horizontal pixels inside the polygon rises from
0.01294 to 0.05277. At 19:57, it rises from 0.00096 to 0.04127.

At the national tour pose for Cabo Girão, the audit follows the shelf beneath
the apparent upper wall. It samples absolute linear-luminance differences
5 px above and below that fixed path. The 90th percentile is 0.06634 at
HEAD, 0.03745 in round 1 and 0.01919 in round 2. Survey-cut mesh pixels in
those samples fall from 38.62% at HEAD to zero in both W230 rounds. In the
central 5 px strip, green excess above 0.008 in linear RGB falls from
10.20% of pixels at HEAD to 4.66%. The shelf remains in the DEM. The
basalt finish continues across its sloping ledges, with weaker continuous
scoria pigmentation and a monotonic warp that gives the new beds visibly
different thicknesses.

The waterfront benchmark assembles terrain, roads, areas and the merged
mesh payload. Its CPU profile includes none of the W230 placement,
canopy or cliff-patch functions. A paired first-build profile on HEAD and
the round-1 overlay gave identical payload hashes at Ribeira, Ribeira das
Naus and Cais do Sodré. Mean thread CPU at the first two sites measured
24.391/24.328 ms and 25.125/25.047 ms respectively (HEAD/overlay).
The Landscape worker now skips the upland tor visitor outside the granite
finish footprint. Survey profile evaluation applies the existing high-basalt
fade directly to its weight in Madeira, saving a copied profile per sample.
The focused Landscape suite passed all 144 tests. Two consecutive runs of
the waterfront suite passed all 31 tests each. The paired wall p50 ratios
against W181 were 1.036 and 1.038 at Ribeira, and 1.019 and 1.020 at Ribeira
das Naus. The threshold is 1.055.
The complete serial suite on the clean HEAD overlay passed 2,454 of 2,456
tests, with two skips for unavailable Copernicus TIFFs and zero failures.
Its highest waterfront wall ratio was 1.050.

Reproduce the visual measurements with the local v10 bake and native ANGLE.
The integrated capture runner could not read Windows process information in
this session, so the recorded comparison uses the native render passes.

```powershell
node test/landscape/hero-audit.mjs 4a38298 --sites=arrabida-forest-15h,arrabida,cabo-girao
```

### Enum requests

None.

## Wave 30 (W244)

- Added Sado and Sorraia rice inference to the existing Lezíria and Mondego
  coverage. In the new districts the worker checks the valley bounds, grade
  and elevation at each agricultural sample, then uses a stable parcel seed.
  Mapped crop names still take precedence. The shared terrain material
  represents spring flooding with a view-dependent sky and sun response,
  low earth banks and a near-continuous summer canopy. L0 rice stands leave
  clearance from the bank grid. The banks are terrain shading and relief.
- Replaced isolated slatted boxes with granite *espigueiros*
  in groups of two to six around a paved *eira*. The planner uses actual
  parcel edges and nearby village buildings in the Minho, Barroso and
  Peneda-Gerês. It checks floor levels, footprint and carriageway clearance,
  mapped trees and nearby mapped granary landmarks.
- Extended warm limewash to rural buildings of at least 100 m² inside Douro
  vineyard parcels. The existing named quinta rule still applies. The
  worker retains explicit facade colours and non-plaster materials. Nearby
  mapped service roads and tracks can carry pairs of cypresses if both
  vineyard verges have clearance and a gentle grade.
- Added raised timber boardwalk sections along suitable mapped footways and
  paths over coastal sand. Sections share elevations and use mitred ends
  at bends. The path remains the walkable surface in the engine. Added
  small, evergreen ice-plant mats on low dune crests, with seasonal pink
  flowers. The existing dune grass and marsh tests retain their original
  coverage and geometry controls.

### Interfaces and limits

```js
build(tile, opts = {}) // { data?: LandscapeTile }
styleRuralBuildings(tile, biome = biomeAtTileCentre) // tile or shallow copy with eligible finishes
paddyDistrictAt(zone, e, n) // 0 outside the fallback districts, 1 Sado, 2 Sorraia
intersectsPaddyDistrict(zone, e, n, size) // boolean, southwest origin and side in zone metres
quintaSites(tile) // { building, x?, y?, area?, parcels }[]
visitGranaryCourt(tile, fields, sample, slopeAt, landcoverAt, visit) // void
visitQuintaAllee(tile, sites, sample, slopeAt, available, visit) // void
visitDuneBoardwalk(tile, sample, duneAt, coverAt, visit) // void
duneMatProbability(sample, x, y, h, slope, e, n) // number in [0, 1]
isCoastalDuneTile(tile) // boolean
canWhitewash(building) // boolean
```

The court visitor receives `{x, y, h, angle, stores, score}`, where each
store is `[x, y, h, yaw, sizeVariation]`. The allée visitor receives
`(x, y, h, width, height)`. The boardwalk visitor receives
`(x, y, h, yaw, length, width, grade, startTrim, endTrim)` and returns
a Boolean indicating accepted placement.

The tile payload retains its mask and instance schema. For
`MODEL.BOARDWALK`, fields 7 and 8 store the start and end trim as the
longitudinal displacement per unit of transverse model coordinate. Field 9
still holds grade. Eira, cypress, boardwalk and ice plant reuse the existing
scatter material. Painted terrain still uses all 16 fragment texture units.
The cap remains 4,608 instances per tile and 150,000 High scatter triangles
per plan. The placement caps are one court, 24 cypresses and 192 boardwalk
sections per L0 tile. Elevated decks and heritage structures have purely
visual Landscape geometry. Rice uses a procedural sky reflection, with
terrain colour, normal and roughness changes on the shared terrain surface.

### Replay and geometry

`node test/landscape/cultural-audit.mjs ae94f48 --cpu` reads v10 tiles,
checks ground and footprints at the exact coordinates, and compares the
High Landscape scatter submission with the archived baseline. The triangle
and draw counts exclude terrain, buildings, and other plugins. A uniform
change drives spring flooding on the existing terrain draw.

| Pose | Ground (m ASL) | Draws before → after | Triangles before → after | Placement |
|---|---:|---:|---:|---|
| Comporta reference | 15.424 | 4 → 4 | 149,978 → 149,978 | 57,929 → 76,621 rice cells in the sampled tile window |
| Comporta paddies | −0.358 | 6 → 6 | 126,036 → 126,054 | 1,482 rice stands in range; 75,705 rice cells in the sampled tile window |
| Pinhão | 79.820 | 5 → 5 | 149,992 → 149,996 | 2 → 15 eligible building finishes in the sampled tile window |
| Pinhão allée | 173.711 | 4 → 5 | 149,992 → 150,000 | 20 cypresses in range |
| Pitões das Júnias | 1,092.906 | 10 → 11 | 76,204 → 76,616 | 6 granaries and an eira in range |
| Pitões eira | 1,116.031 | 9 → 10 | 69,778 → 70,344 | 6 granaries and an eira in range |
| São Jacinto reference | 11.815 | 4 → 4 | 150,000 → 150,000 | Aerial forest reference |
| São Jacinto boardwalk | 9.160 | 5 → 7 | 90,770 → 97,394 | 124 deck pieces and 4 mats in range |

Within the 3 × 3 tile window centred on the brief's Comporta coordinates,
10,987 of 14,978 native farmland cells (73.35%) receive the rice cover.
The supplied Comporta and São Jacinto coordinates sit over forest. The
reference flights use those coordinates and the closer views use open
v10 farmland or sand. The camera schema's clear-weather preset is
`clear_nortada`. May 15 is the additional replay for flooded rice before
canopy closure. The architect captures the integrated views.

```json
[
  {"name":"comporta-reference","lat":38.380,"lon":-8.780,"h":75.424,"yaw":1.94,"pitch":-0.07,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"comporta","lat":38.374,"lon":-8.791,"h":59.642,"yaw":0.86,"pitch":-0.31,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"comporta-spring","lat":38.374,"lon":-8.791,"h":59.642,"yaw":0.86,"pitch":-0.31,"time":15,"wait":35,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"pinhao","lat":41.188,"lon":-7.539,"h":139.820,"yaw":-0.34,"pitch":-0.24,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pinhao-allee","lat":41.19291,"lon":-7.53668,"h":175.411,"yaw":-0.87,"pitch":-0.02,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pitoes-das-junias","lat":41.840,"lon":-7.948,"h":1152.906,"yaw":-0.97,"pitch":-0.22,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pitoes-eira","lat":41.840743,"lon":-7.94659,"h":1117.731,"yaw":-1.02,"pitch":-0.04,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sao-jacinto","lat":40.680,"lon":-8.735,"h":71.815,"yaw":1.72,"pitch":-0.09,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sao-jacinto-boardwalk","lat":40.66915,"lon":-8.74505,"h":10.860,"yaw":2.67,"pitch":-0.12,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sao-jacinto-ice-plant","lat":40.66915,"lon":-8.74505,"h":10.860,"yaw":-2.21,"pitch":-0.41,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Validation and budgets

```powershell
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-concurrency=1 test/landscape/cultural-landscape.test.js test/landscape/marsh.test.js
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The focused cultural and maritime cases passed 13 of 13 after retaining
the original grass placements in the dune regression fixture and counting
the halophyte batch separately. The v8 dune, salina and freshwater mask
and legacy scatter checks passed against their existing digests. Native
ANGLE compiled and linked the three terrain configurations, scatter and
seven cliff configurations. The production painted terrain stayed at
16 fragment samplers, bare terrain at 15, and scatter and cliff materials
at seven each. The native snow regression passed with zero changed pixels
in the summer and lowland readbacks. The initial focused Landscape run
measured the Cabo Girão cliff p95 at 60.2 ms under load. The isolated rerun
passed at 34.47 ms against the 55 ms budget.

The v10 audit alternated 72 first builds per variant in one process under
desktop load. Times are Landscape build thread CPU in milliseconds per
tile. The CPU ratio is pooled candidate time divided by pooled baseline time.

| Tile at pose | CPU p50/p95 before → after (ms) | CPU ratio | Wall p50 ratio |
|---|---:|---:|---:|
| Comporta reference | 5.88/7.75 → 5.88/9.75 | 1.089 | 1.056 |
| Comporta paddies | 21.50/27.25 → 21.50/27.38 | 0.999 | 1.109 |
| Pinhão | 13.75/21.50 → 15.63/17.63 | 0.982 | 1.001 |
| Pinhão allée | 29.25/35.25 → 31.25/33.25 | 1.015 | 0.970 |
| Pitões | 17.50/19.63 → 17.63/19.63 | 1.109 | 1.027 |
| Pitões eira | 13.63/21.38 → 17.63/21.50 | 1.130 | 1.123 |
| São Jacinto reference | 5.88/9.75 → 5.88/7.88 | 0.812 | 0.962 |
| São Jacinto boardwalk | 7.75/7.88 → 7.75/7.88 | 1.029 | 1.005 |
| Ribeira | 5.88/9.75 → 4.00/5.88 | 0.771 | 0.988 |
| Cais do Sodré | 5.88/7.88 → 3.88/5.88 | 0.906 | 0.992 |
| Aveiro | 5.88/9.75 → 5.88/7.88 | 1.042 | 1.034 |

Both isolated v7 waterfront suites passed 31 out of 31 checks. This
benchmark times the Ground terrain, road, area and merge passes against
W181. Its wall-ratio threshold is 1.055 with the CPU floor at 1.02.

| Waterfront tile | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio |
|---|---:|---:|
| Ribeira | 1.017 / 1.090 | 1.002 / 1.017 |
| Ribeira das Naus | 0.987 / 1.003 | 1.020 / 1.005 |
| Cais do Sodré | 1.032 / 0.987 | 0.996 / 1.026 |
| Gaia | 1.042 / 0.920 | 0.970 / 0.876 |
| Aveiro | 1.038 / 1.022 | 1.052 / 1.034 |

The first full run ended when the host session closed. Its Ground benchmark
recorded 1.095 wall and 1.027 CPU at the Ribeira. The resumed serial run at
`0b62b72` finished in 2,154.202 seconds on Node 24.19.0 with 2,581 passes,
four failures and two skips. Both skips require raw Copernicus TIFFs.
Landscape passed all 149 tests, including the native snow regression and
the Cabo Girão benchmark at 46.27 ms p95.

| Waterfront tile | Resumed full suite wall / CPU ratio |
|---|---:|
| Ribeira | 1.077 / 1.030 |
| Ribeira das Naus | 1.041 / 1.058 |
| Cais do Sodré | 1.018 / 0.996 |
| Gaia | 0.963 / 0.946 |
| Aveiro | 0.972 / 1.016 |

The Ribeira exceeded both Ground thresholds in the resumed full run, which
records a failure for the subtest and for its parent. The two remaining
failures were in `test/landmarks`. The placement audit counted 647 survey
origins against an expected 649. Fixture generation reported missing
controls for `forte-de-santo-alberto-do-pessegueiro` and
`forte-de-nossa-senhora-da-queimada`.

### Sources

- The national production districts and late-spring sowing window. [COTArroz technical report](https://www.cotarroz.pt/wp-content/uploads/2024/07/Publicac%CC%A7a%CC%83o-Te%CC%81cnica.pdf), [CCDR-LVT May 2026 crop report](https://www.ccdr-lvt.pt/wp-content/uploads/2026/06/ecpc_maio_2026_ccdrlvt_publicacao.pdf)
- The Comporta rice landscape and the Sorraia floodplain. [Comporta parish](https://www.jfcomporta.pt/freguesia.php), [APA Tagus basin plan](https://sniambgeoviewer.apambiente.pt/GeoDocs/geoportaldocs/ARHTejo/PBHTejo/Fase1_Analise_Diagn_Sit_Referencia/AnexTematicos/TAnexo11_.pdf)
- Northern granary construction and eira layout. [Peneda-Gerês National Park, Eira do Penedo](https://pnpgeres.pt/2019/04/07/a-eira-do-penedo-espigueiros-de-soajo/), [Paredes municipality, Eiras, Casa d'Eira e Espigueiros](https://www.cm-paredes.pt/pages/844), [University of Coimbra, Terras do Barroso field study](https://impactum-journals.uc.pt/cadernosgeografia/article/download/8338/7027/37872)
- Estate buildings among Douro vineyard terraces. [IVDP estate catalogue](https://ivdp.pt/pt/rota-enoturismo/consulta-de-aderentes/)
- São Jacinto dune habitat and identification of the invasive ice plant. [ICNF reserve guide](https://www.icnf.pt/api/file/doc/982705a0372d2044), [Flora de Portugal](https://imprensanacional.pt/wp-content/uploads/2022/11/Guia-de-Bolso-Botanica-II.pdf), [Dunes of São Jacinto management regulations](https://diariodarepublica.pt/dr/detalhe/aviso/6396-2017-107477082)

### Integration requests

The COS crosswalk loses the rice label before the raster reaches the client.
Reserve a landcover code and preserve it under generic OSM farmland and
grass. Keep mapped water, paved surfaces and more specific crop classes at
their current priority. The change belongs to the enrichment, shared-enum
and bake owners.

```diff
--- a/shared/enums.js
+++ b/shared/enums.js
@@ LC
-  EUCALYPTUS: 26, SALT_PAN: 27, ROAD_SURFACE: 28,
+  EUCALYPTUS: 26, SALT_PAN: 27, ROAD_SURFACE: 28, RICE: 29,
--- a/pipeline/enrich/thematic.js
+++ b/pipeline/enrich/thematic.js
@@ COS label crosswalk, before generic agricultural labels
-  [/agricultura|cultura[s]? temporaria|horta|arroz/, LC.FARMLAND],
+  [/\barroz\b/, LC.RICE],
+  [/agricultura|cultura[s]? temporaria|horta/, LC.FARMLAND],
--- a/pipeline/bake/terrain.js
+++ b/pipeline/bake/terrain.js
@@ landcoverGrid, after the existing explicit water and coast branches
       else if (!cls[index] && water === LC.WATER) cls[index] = water;
+      else if (base?.[index] === LC.RICE && water !== LC.WATER &&
+          (!cls[index] || cls[index] === LC.FARMLAND || cls[index] === GENERIC_GRASS)) {
+        cls[index] = LC.RICE;
+        cosUsed = true;
+      }
       else if (cls[index] === GENERIC_GRASS) {
```

In the same integration, map the new code to the farmland base pigment
in Ground and to `COVER.RICE` in Landscape before the geometric fallback.
Keep the fallback for older tiles. Verify a Sado pilot with COS rice,
generic OSM arable, water and roads side by side before a national rebake.

### Enum requests

`LC.RICE = 29`, coordinated with the COS integration above.

## Wave 30 (W251)

Field walls use three battered courses with 13 staggered stones per detailed
section. The stones have open vertical joints, varied corners and crowns, and
small seeded height and depth offsets. The field-wall palette selects dark
basalt in the Azores and Madeira, warm grey granite in Minho and Trás-os-Montes,
and schist in the Beiras. The main thread selects the 130-triangle instance
within 54 m at High, with quality-scaled reach. The distant instance uses the
18-triangle prism. Detailed sections replace prisms under an 8% per-tile
premium, a 1.8% scene detail allocation, and the existing preset triangle cap.
Mapped wall masking through Heritage applies before both LODs are selected.

The Gorreana and Porto Formoso tea cover starts from ten crop-tagged OSM
orchard IDs present in the v10 bake. Older and coarse tiles can use the
agricultural landcover within tight bounds around the planted areas. Mixed
land-use tiles with surviving tea polygons use the polygon footprints and
holes. L0 traces the baked terrain facets, using a gentle northward bias to
keep rows on shallow slopes. Adjacent eligible sections share contour
endpoints. A clipped hedge has a rounded cross-section, a 1.08 m mesh height,
1.35 m width and a base seated 0.10 m into the terrain. Rows stop at obstacles
and exposed parcel boundaries. Spatial bins spread the 1,250-section L0 cap
across a tile when it fills. Across distance, the existing terrain shader
applies filtered green rows and darker aisles using the same contour phase.

### Interfaces

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
teaCoverage(tile, fields) // ((x, y, landcover, field?) => boolean) | undefined
teaParcelEdges(fields, side, cell) // Uint8Array
visitTeaHedges(tile, sample, inside, visit) // void
```

The tea visitor accepts `(x, y, h, yaw, length, width, height, grade) => boolean`.
`visitContours(tile, eligible, visit, rise = TERRACE_RISE, options?)` also
accepts a north-grade bias and minimum grade and can return unoriented
sections. `MODEL.WALL_NEAR` is a main-thread LOD of the existing wall
instances, and `MODEL.TEA_HEDGE` uses the existing stride. `COVER.TEA`
uses the second byte of the landscape mask. Both geometries use the shared
scatter material. Landscape artwork uses the terrain and obstacle layers as
placement inputs.

### Verified v10 poses

The audit checks ground elevation and mapped building footprints at these
coordinates and reports High landscape scatter submissions for a 5 × 5 L0
tile window. The numbers cover the Landscape scatter before frustum culling.
The wall premium uses the same scene with detailed walls disabled as the
per-tile denominator. The largest measured premium was 6.76% in Madeira.
The Gorreana windows have 10,728 tea cells at four metres per side. The Porto
Formoso window has 3,331.

| Pose | Ground (m ASL) | Draws before → after | Triangles before → after | Detailed walls | Hedge sections |
|---|---:|---:|---:|---:|---:|
| Biscoitos | 46.363 | 6 → 7 | 149,984 → 149,972 | 13 | 0 |
| Soajo | 275.960 | 9 → 10 | 124,221 → 125,789 | 14 | 0 |
| Pitões das Júnias | 1,094.059 | 9 → 10 | 102,876 → 105,564 | 24 | 0 |
| Madeira | 7.064 | 5 → 6 | 21,051 → 21,835 | 7 | 0 |
| Gorreana eye | 203.115 | 5 → 5 | 149,998 → 149,992 | 0 | 536 |
| Gorreana aerial | 212.576 | 5 → 5 | 150,000 → 138,672 | 0 | 1,090 |
| Porto Formoso | 116.188 | 5 → 7 | 149,980 → 107,768 | 13 | 538 |

Use the supported `clear_nortada` preset for clear weather. The eye poses
are 1.7 m above the exact v10 samples and the aerial pose is 60 m above ground.

```json
[
  {"name":"biscoitos-basalt-eye","lat":38.79517872,"lon":-27.25770349,"h":48.063,"yaw":-2.37,"pitch":-0.22,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"soajo-granite-eye","lat":41.87272585,"lon":-8.26107339,"h":277.660,"yaw":3.02,"pitch":-0.18,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pitoes-granite-eye","lat":41.84109586,"lon":-7.94985969,"h":1095.759,"yaw":2.02,"pitch":-0.20,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"madeira-basalt-eye","lat":32.67906798,"lon":-17.10416772,"h":8.764,"yaw":-0.23,"pitch":-0.19,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"gorreana-tea-eye","lat":37.81802210,"lon":-25.40302253,"h":204.815,"yaw":1.13,"pitch":-0.17,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"gorreana-tea-aerial","lat":37.816,"lon":-25.402,"h":272.576,"yaw":2.92,"pitch":-0.52,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"porto-formoso-tea-eye","lat":37.81678039,"lon":-25.42430198,"h":117.888,"yaw":0.045,"pitch":-0.17,"time":14,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Sources

- The reference for the irregular weathered basalt of Azorean walls. [UNESCO, Pico Island vineyard landscape](https://whc.unesco.org/en/list/1117/)
- North-west field terraces and granite construction in Alto Minho. [CIM Alto Minho, Traditional Architecture](https://altominho.pt/fotos/editor2/experiencias/r009_arquitectura_tradicional.pdf)
- The two plantations and the observation paths through the rows. [Azores Trails, Gorreana](https://trails.visitazores.com/pt-pt/trilhos-dos-acores/sao-miguel/cha-gorreana), [Visit Azores, Porto Formoso tea trail](https://www.visitazores.com/storage/media/2022/03/guia-pt-bq-0.PDF#page=78)

### Validation and budgets

```powershell
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-concurrency=1 test/landscape/field-walls-tea.test.js test/landscape/sampler-budget.test.js
node test/landscape/field-walls-tea-audit.mjs e1d00f5 --cpu
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Node 24.19.0 passed 156 Landscape checks including the W244 rice,
granaries, quintas and dunes. After the tea parcel-edge optimisation and
the palette adjustment, the seven W251 regressions and sampler guard
passed together. Native ANGLE on the RTX 5080 linked scatter, three
terrain variants and seven cliff variants. The painted terrain uses
16 fragment samplers, bare terrain 15 and scatter seven.

The v10 audit alternated 72 first builds per variant against `e1d00f5`.
Times measure the Landscape worker on the tile beneath each pose under
desktop load. The dense Gorreana tile took 48.88 ms median thread CPU
after marking parcel boundary cells once and using the exact ring checks
there. The initial implementation measured 99.50 ms median on that tile.

| Tile at pose | CPU p50/p95 before → after (ms) | Paired wall p50 ratio |
|---|---:|---:|
| Biscoitos | 7.75/9.88 → 7.75/9.63 | 0.978 |
| Soajo | 15.63/19.50 → 15.75/19.63 | 0.958 |
| Pitões | 17.50/19.50 → 15.63/19.63 | 0.992 |
| Madeira | 11.75/15.63 → 11.75/15.63 | 0.946 |
| Gorreana eye | 5.88/7.88 → 7.88/15.63 | 1.814 |
| Gorreana aerial | 13.63/13.75 → 48.88/56.75 | 3.757 |
| Porto Formoso | 5.88/7.88 → 17.63/23.50 | 2.983 |
| Ribeira | 3.88/5.88 → 3.88/5.88 | 0.960 |
| Ribeira das Naus | 3.88/4.00 → 3.88/4.00 | 1.001 |
| Cais do Sodré | 3.88/5.88 → 3.88/5.88 | 1.043 |
| Gaia | 3.88/5.88 → 3.88/4.00 | 1.034 |
| Aveiro | 5.75/5.88 → 5.75/5.88 | 1.026 |

Across the five v10 waterfront Landscape controls, median CPU batches
matched the baseline. Pooled CPU ratios for these short batches were
1.155, 1.132, 1.051, 0.883 and 1.090 in table order. The wall medians
remained within the +5% allowance.

The isolated v7 Ground benchmark first passed 31/31. The second run passed
29/31. Ribeira exceeded 1.055 in wall time with a CPU ratio above the 1.020
floor, so its parent also failed. The benchmark times Ground's terrain,
roads, areas and mesh merge. The shared workspace also contained concurrent
Ground paving edits. Ratios compare Ground with W181.

| Waterfront tile | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio |
|---|---:|---:|
| Ribeira | 1.025 / 1.050 | 1.062 / 1.036 |
| Ribeira das Naus | 1.018 / 1.049 | 0.997 / 0.998 |
| Cais do Sodré | 1.037 / 1.045 | 0.983 / 1.018 |
| Gaia | 0.957 / 0.954 | 0.956 / 0.938 |
| Aveiro | 1.008 / 0.996 | 1.015 / 1.007 |

The full serial suite finished in 1,310.592 seconds with 2,623 passes,
six failures and two skips out of 2,631 tests. All seven W251 regressions,
the Landscape sampler guard and the five Ground waterfront cases passed.
Full-suite Ground wall/CPU ratios were 1.027/1.074 at Ribeira,
0.982/1.032 at Ribeira das Naus, 1.016/1.005 at Cais do Sodré,
0.988/0.938 at Gaia and 1.001/0.952 at Aveiro.

- Landmarks counted 649 surveyed origins against 655 expected.
  Fixture generation reported six missing controls for Peneda, Furnas
  lagoon, Biscoitos pools, Machico bay, Capela dos Milagres and Forte do
  Amparo. These account for two failures.
- Life walker digests differed at `comercio-eye`, `comercio-centre`
  and `lisboa-augusta-arco`. Counting the parent, these account for
  four failures. The replay loads Life and Characters and uses its
  scoped Ground, Props and Decor inputs.
- Both skips require raw Copernicus TIFFs.

### Integration requests

Capture the seven v10 poses at High in the integrated client. Use the
Gorreana aerial and eye poses to review both terrain shading and hedge
instances alongside the Ilhas factory. Use the low wall poses to review
the stone joints and top line.

### Enum requests

None.

## Wave 30 (W256)

The Sagres strip in the W32 capture is a sand area over the open sea.
CPU rays through the tan patch hit `gnd.sand` at about 4 cm above sea
level, in cells classified as SEA. Representative rays from the recorded
camera hit the sheet 32–48 m seaward of the precise OSM coastline. At
Cabo da Roca, rays below the surveyed upper cliff hit the
original rocky DEM ramp. At Cabo Espichel the same path exposes flat
intermediate raster treads under the upper cliff.

The L0 renderer pairs the directed regional coastline with nearby
landward limestone, granite and schist survey profiles. Neighbouring
survey segments contribute to the shore height and shoulder gradient.
The upper escarpment merges into the lower rock slope, with a coast cut
that carries the local lithology down to a nominal −1.35 m ASL. Lower
terrain triangles use the existing material for that rock. The
deformation follows the precise vector shore and feathers into the
original elevation inland. Surveyed beaches, mapped dry sand and
developed or agricultural cover remain protected. Seaward sand-overlay
vertices over baked SEA sink beneath the surface where the cliff survey
supports a rocky coast. The same sand draw and material are reused.

Roca uses the existing shared granite finish as a proxy for the local
syenite. The scope is a visual L0 reconstruction at mapped cliffs in
these mainland lithologies. The decoded terrain continues to drive
collision and coarse terrain, so local render heights can diverge from
ground queries. Tiles without a precise coast shard retain the legacy
cliff path. No new geological data, bake, codec field or shader variant
is required.
[LNEG, Sintra–Cascais geological sheet](https://docbase.lneg.pt/docs/NoticiasExplicativas/SintraCascais.pdf#page=20) ·
[Fortaleza de Sagres, headland and cliffs](https://fortalezadesagres.pt/sobre-o-promontorio/flora/) ·
[Sesimbra, Espichel geology and marine terraces](https://www.sesimbra.pt/cmsesimbra/uploads/writer_file/document/7571/geobrochura.pdf#page=10)

### Interfaces

```js
hasHeadlandProfiles(tile, shards) // boolean
headlandSurface(tile, shards) // { sample, gridSides, offshoreSandHeight, protectedAt } | undefined
// sample(e, n, knownSide?) → guide | undefined, in zone metres
// gridSides(count, step) → coast side constant or Uint8Array
// offshoreSandHeight(e, n, height) → number, in metres above sea level
// protectedAt(e, n) → boolean, from baked landcover
headlandCliff(guide, lowerProfile) // cliff cut profile, with a tidal toe
headlandHeight(raw, guide, cliff) // height in metres above sea level
submergeHeadlandSand(positions, tile, headland) // Float32Array | undefined
buildCliffPatch(mesh, tile, quality = 'high', timings?, shards?, headland?) // existing patch format
```

Landscape loads the precise coast in the main realm when a matching
survey is present. The cliff pass reads the current terrain position
attribute after Ocean. The sand pass keeps the existing beach levelling
and swaps the live position attribute on a geometry clone that is
released with the tile.

### CPU evidence

```powershell
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-concurrency=1 test/landscape/headlands.test.js
node test/landscape/headland-audit.mjs
node test/landscape/headland-audit.mjs 8fb7650
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

- Sagres used 20 precise shore normals with three offshore probes each.
  Above-water sand fell from 58/60 probes to 0/60 (0%, below the 5%
  threshold). All 20 cuts reached −1.35 m ASL and the surface 6 m inland
  was limestone at all 20 stations. This is a geometric proxy for the
  smooth tan area in the affected capture.
- At Roca, 20/20 cuts reached −1.35 m ASL. Three camera rays that formerly
  hit the DEM ramp now hit the granite batch.
- At Espichel, 20/20 cuts reached −1.75 to −1.35 m ASL, a 0.40 m spread.
  Three camera rays across the former treads now hit limestone.
- A 29.7-degree synthetic DEM ramp with a surveyed toe at 29 m has
  continuous cut edges below 3 m across two tiles at every quality.
  The vertical seam vertices agree across all four qualities.
- The terrain, cliff, sand and area mesh buffers are byte-identical across
  51 v10 L0 tiles at Marinha, Piedade, Cabo Girão and Nazaré.

High preset, v10, 48 builds per variant after warm-up, alternating
against the archived `8fb7650` in one Node 24.19.0 process under desktop
load. The measurement covers the CPU cliff patch, including guide
construction, with Ocean's live positions and prepared regional data.
The table gives batch thread CPU and wall-clock measurements in
milliseconds. Buffer bytes cover positions, indices, and explicit cliff
UVs, colours and normals.

| Site and L0 tile | CPU p50/p95 before → after | Wall p50/p95 before → after | p50 CPU / wall ratio | Triangles before → after | Bytes before → after |
|---|---:|---:|---:|---:|---:|
| Sagres `0/0/-142/-577` | 7.88/13.75 → 15.63/17.50 | 10.42/21.08 → 15.83/20.80 | 1.984 / 1.519 | 36,990 → 35,942 | 908,406 → 1,079,668 |
| Roca `0/0/-232/-191` | 7.88/9.88 → 17.50/17.63 | 8.74/10.94 → 17.02/21.50 | 2.222 / 1.947 | 37,018 → 37,018 | 1,031,722 → 1,674,972 |
| Espichel `0/0/-186/-271` | 13.63/17.50 → 27.25/31.25 | 15.94/21.61 → 27.54/33.84 | 2.000 / 1.728 | 35,060 → 36,990 | 1,480,452 → 2,015,068 |

### Test results

The Landscape suite passed 161/161 in 107.449 s, including the W251
field-wall and tea tests. After the coast scanline optimisation, the
five headland tests passed again in 4.766 s.

The first isolated v7 Ground run passed five of seven checks in 128.076 s.
Ribeira exceeded the paired limit (wall 1.068, CPU 1.054) and its parent
reported the second failure. The second run passed all seven in 131.553 s.
The benchmark times Ground's terrain, roads and areas before Landscape's
tile hook and compares with W181 `a7d71b8`.

| Ground tile | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio | Full suite wall / CPU ratio |
|---|---:|---:|---:|
| Ribeira | 1.068 / 1.054 | 1.003 / 1.020 | 1.011 / 1.025 |
| Ribeira das Naus | 1.014 / 1.024 | 0.997 / 1.018 | 0.998 / 1.016 |
| Cais do Sodré | 0.995 / 1.012 | 1.020 / 1.022 | 1.017 / 1.031 |
| Gaia | 0.959 / 0.962 | 0.955 / 0.973 | 0.926 / 0.910 |
| Aveiro | 0.996 / 0.980 | 0.993 / 1.007 | 0.993 / 0.967 |

The full serial suite finished in 1,021.525 s. It passed 2,654 of 2,659
checks, with three failures and two skips. All W256 checks and all five
Ground waterfront budget cases passed. The two skips require raw
Copernicus TIFFs. The failures were Machico's W248 landmark claim
switching, the landmark origin audit and the landmark survey fixture
reproduction. All three passed when rerun in isolation together
afterward (3/3 in 15.600 s). The full-suite result reflects the shared
workspace during its original run.

### Integration requests

Replay the existing national tour cameras on v10 at High with
`clear_nortada` on 21 June 2026. Sagres uses 110 m ASL at 20:03, Roca
175 m at 20:06 and Espichel 79 m at 13:00. Inspect the three requested
crop regions and compare the Marinha, Piedade, Cabo Girão and Nazaré
controls. The CPU harness covers mesh geometry and material selection.
Integrated frames and GPU timing are pending the architect's host replay.
[National camera file](../../tools/qa/cameras/tour-national.json)

### Enum requests

None.

### Round 2 (W256)

The host accepted the Roca correction and the Espichel, Marinha, Piedade,
Cabo Girão and Nazaré controls. The Sagres image still showed a sand shelf,
two offshore sand fringes and a submerged slab. The capture's visual
tide was −0.817 m ASL. Round 1's mean-sea-level probes missed residual
geometry at grazing incidence and the submerged overlay's optical
contribution.

The western cliff sector overlaps mapped sand in v10, including the
broad OSM sand polygon 1255056879. A substrate correction bounds this
overlap south of the dry northern Tonel beach. It removes the affected
triangles from `gnd.sand` and `gnd.platform`, supports the cliff from the
precise coast at −2.8 m ASL and lowers the underlying offshore grid
below the Ocean floor at −66 m ASL. The mapped dry sand at the northern
Tonel access still measures 1.12 m ASL. The patch also keeps the
curated calcarenite and beach path in the rest of the Algarve.

`classifySagresFoam(payload)` writes the rock grade and zero beach
weight to the exposed coastal atlas samples before Ocean uploads the
new tile page. Clear-water impact foam uses the existing vector shore
and rock shader. Sand swash remains on beach-classified cells beyond the
rock sector. No new shader, sampler or draw is required for the foam.
[APA, Ponta de Sagres](https://apambiente.pt/sites/default/files/_A_APA/Comunicacao/Media/NotasOCS2020/Nota_OCS_2020-66_IntervencoesFortalezaSagres.pdf#page=1) ·
[DGT, Sagres headlands and pocket beaches](https://cnt.dgterritorio.pt/system/files/ren_documentacao_tecnica/Demarcacao_Leito_Margem_Aguas_Mar_Litoral_Sul_Algarve_0.pdf#page=32) ·
[APA, Tonel bathing-water point](https://rmsl.apambiente.pt/content/tonel)

The updated CPU replay traced 98 rays across the reported Sagres
regions at the capture's tide. It hit no sand or platform triangles.
Of those rays, 64 hit water with terrain at or below Ocean's floor
and 32 hit the limestone batch. All 20 shore profiles retain
limestone 6 m inland. The atlas check reclassified 2,454 sandy samples
on the rock sector and preserved 2,307 outside it.

#### Defect 176

The requested exact coordinates and two points within the mapped
areals were sampled in the v10 render meshes. The Rocha coordinate is
47.83 m outside the v10 OSM beach polygon and has baked scrub cover.
The Açoteias coordinate is within its OSM beach polygon and already
sits on a low coastal platform. The reported integrated elevations of
13.9 and 17.9 m ASL did not reproduce in this mesh replay. Dry sand at
the two in-polygon control points is below the backdrop cliffs.

| Sample | Latitude, longitude | Round 1 → Round 2 surface (m ASL) |
|---|---|---:|
| Rocha, reported point | 37.118100, −8.537300 | 8.08 → 8.08, scrub slope |
| Rocha, mapped dry sand | 37.117500, −8.537300 | 2.71 → 2.71, sand |
| Açoteias, reported point | 37.086000, −8.168300 | 0.44 → 0.44, coastal platform |
| Açoteias, mapped dry sand | 37.08625707, −8.16844221 | 2.63 → 2.63, sand |

#### Main-thread preparation

Each 32 m bin omits coast segments too far away to win a nearest-edge
query anywhere in the bin. The exclusion follows the triangle
inequality. Marine grid samples use the existing 20 m cutoff at
lookup time. Sagres uses fewer redundant face subdivisions as its
visible rock surface length grows. The two measured tiles in Roca
and Espichel retained their exact round-1 mesh digests.

Paired High v10 builds used the round-1 source snapshot taken before
editing. There were 56 builds of each variant per site in one Node
process after 12 warm-ups per variant. Both used the same decoded
tiles and live, Ocean-adjusted positions. The figures cover
`buildCliffPatch` only. Browser geometry upload and shader compilation
are separate costs.

| Site | CPU p50/p95 before → after (ms) | Wall p50/p95 before → after (ms) | Triangles before → after |
|---|---:|---:|---:|
| Sagres | 15.63/19.63 → 13.75/15.63 | 17.82/40.73 → 22.43/35.50 | 35,942 → 36,308 |
| Roca | 13.75/15.63 → 13.75/15.63 | 14.36/17.50 → 13.19/18.59 | 37,018 → 37,018 |
| Espichel | 23.38/25.38 → 21.50/25.25 | 23.23/28.06 → 20.91/25.21 | 36,990 → 36,990 |

#### Test results

The Landscape suite passed 165/165 in 106.468 s. The two isolated v7
Ground waterfront runs passed 7/7 each in 150.587 s and 147.305 s.
Wall and CPU values below are paired ratios to W181.

| Ground tile | Run 1 wall / CPU | Run 2 wall / CPU | Full suite wall / CPU |
|---|---:|---:|---:|
| Ribeira | 0.995 / 1.008 | 1.029 / 1.046 | 1.042 / 1.016 |
| Ribeira das Naus | 1.020 / 1.029 | 1.023 / 1.029 | 1.003 / 1.029 |
| Cais do Sodré | 0.989 / 0.990 | 0.995 / 1.004 | 1.022 / 1.030 |
| Gaia | 0.932 / 0.946 | 0.917 / 0.941 | 0.968 / 0.945 |
| Aveiro | 0.961 / 0.986 | 0.972 / 1.004 | 0.997 / 1.028 |

The full serial suite took 1,027.972 s and passed 2,670 of 2,673
checks. All five Ground waterfront budget cases and all Landscape
checks passed. Two raw Copernicus TIFF checks were skipped. The
single failure was `test/buildings/benchmark.mjs`. Its isolated
rerun also failed on timing in 16.337 s. The wall ratio was 1.117
against a 1.055 limit and the CPU ratio was 1.066 against a 1.020
floor. The benchmark builds building meshes, outside the Landscape
coastal render path.

#### Integration requests

Replay the original Sagres High pose and inspect the same three crops
at 20:03 civil time. Inspect the dry sand at the Rocha and Açoteias
control points from 4.41 m and 4.34 m ASL respectively. For defect 176,
record the actual camera coordinates after the host capture settles
and the active tile version beside the terrain probe result. This
distinguishes the raw coordinates, visible draw and spawn position.
[Bandeira Azul, Rocha](https://bandeiraazul.abaae.pt/plataforma/index.php?id=156&p=beaches&s=beach) ·
[Bandeira Azul, Falésia Açoteias](https://bandeiraazul.abaae.pt/local-galardoado/falesia-acoteias/)

#### Enum requests

None.

## Wave 30 (W257)

### Terrain, trees and field boundaries

- **Arrábida.** Rays through the reported ribbon hit the steep terrain
  beneath the road, in mixed forest and scrub 174–240 m from the shore.
  The material now interrupts limestone exposure along the strike of the
  ledges, uses warm cream-grey rock, and halves the shrub-scale pigment and
  relief amplitude. The normal blend accounts for low, rounded shrubs
  covering steep slopes. The physical ground and shoreline are retained.
- **Évora montado.** Alentejo oaks render with two shaded lobes, continuous
  vertex normals and an improved trunk. The worker keeps the W222 clustered
  positions and uses 5.2–11.5 m instance widths for the oak scatter.
  The 99-triangle silhouette replaces the 99-triangle oak in that biome.
- **Bragança.** Orchard chestnuts retain a closed, round silhouette through
  their submitted range. Foliage normals are smooth, branch fans sit
  under the lower lobes, and the finish attenuates underside light and
  direct specular glare independently of the observer's range.
- **Sintra and Fanal.** Sintra uses overlapping rounded forms within the
  existing scene detail allocation. The Fanal aerial mesh carries a bent
  til trunk and two distinct crowns. Both Fanal meshes share the same stem
  positions and dimensions. The open park retains gaps between real-sized
  specimens.
- **Island walls.** The basalt field walls of Madeira, the western and
  central Azores and the São Miguel tea estates use charcoal pigment and
  vesicular grain on both the coursed mesh and the 18-triangle prism. The
  basalt prism resolves staggered joints farther into the distance. A ray
  probe of the Porto Formoso crop hit the narrow Props island-field strip
  beside the hydrangea. The Landscape material adapter adds filtered
  stone relief to that branch on tea-estate tiles and their neighbours.
  The hydrangea branch uses the original shading and mesh.
- **Tea.** Generic contour hedges have a smooth, clipped profile, a 0.92 m
  height above the seated base and filtered leaf-scale pigment. The
  Gorreana landmark adapter rounds the existing surveyed crowns and
  retains their shoulders, skirt, parcels and linework. The crown lift
  yields approximately 0.78–1.02 m above the surveyed centre-line ground.
  The adapter handles each streamed tier when it becomes available and
  releases its geometry and materials when the tile hides.

The limestone and maquis follow [ICNF, ZEC Arrábida/Espichel](https://www.icnf.pt/conservacao/redenatura2000/zec/zecmeiomarinho/zecarrabidaespichel).
The tree ranges use [IFCN, Madeira flora, p. 158](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Divulgacao/publicacoes/livros/livroplantasversaofinal.pdf#page=158)
and [Oliveira et al., mature cork oak, p. 236](https://www.afs-journal.org/articles/forest/pdf/1996/02/AFS_0003-4312_1996_53_2-3_ART0006.pdf#page=2).
The currais and tea reference [IVV, Açores](https://www.ivv.gov.pt/regioes-vitivinicolas/mapa-das-regioes/acores/)
and [Visit Azores, PRC28 SMI](https://www.visitazores.com/storage/media/2022/03/guia-pt-bq-0.PDF#page=85).

### Cliff tile jobs

Landscape starts one module worker on demand. A job copies the live,
post-Ocean terrain position, normal, index and ground UV buffers, and
transfers them with the relevant sand and platform inputs. The job computes
the existing W256 profile and overlays, including the final indexed ground
normals. The main thread wraps the returned typed arrays as attributes and
uses the existing shader preparation before swapping geometries. Pending
requests are cancelled when the owning tile hides or refreshes. The queue
discards cancelled entries before dispatch and only attaches a response to
the same terrain and quality. Standalone runtimes without a Web Worker
retain the original synchronous path.

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
cliffMountInput(group, meshes, payload, quality) // { input, terrain, overlays, original, position }
prepareCliffMount({ tile, terrain, overlays, quality }, shards) // { patches, overlays? }
camelliaCrest(positions) // { positions, normals, uv } | undefined
```

The Landscape worker payload, PTT1 wire format and asset data are unchanged.
The two added scatter model IDs are catalogue-local. The sector-specific
Sagres foam correction still runs during the main tile-added hook.

### Reproduction

```powershell
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
node test/landscape/w257-audit.mjs ba83536
node test/landscape/hero-audit.mjs ba83536 --w257 '--sites=arrabida,braganca-cidadela-eye,sintra-overcast,evora-montado,fanal,serra-da-estrela,pinhao,sete-cidades'
```

The paired audit uses High and v10. It alternates 64 observations of
each revision per timed category in one Node process. The render audit
uses the native ANGLE shader harness with the game sun, diffuse sky,
weather and camera profiles. It omits buildings, Props, post-processing
and Ocean. Its off-screen pixel measurements use scene-linear light
unless labelled sRGB.

### Measurements

| Pose | Worker wall p95, baseline → W257 | Worker CPU batch p95 | Scatter-plan wall p95 | Scatter-plan CPU batch p95 |
|---|---:|---:|---:|---:|
| Sintra overcast | 11.94 → 11.02 ms | 11.75 → 9.88 ms | 4.97 → 3.74 ms | 5.88 → 3.88 ms |
| Évora montado | 3.81 → 2.99 ms | 3.88 → 4.00 ms | 1.01 → 1.24 ms | 2.00 → 2.00 ms |

High scatter submissions remained at 149,984 triangles in Sintra and
149,985 in Évora. The largest increase on one sampled tile was 1.78%
in Sintra (`0/0/-214/-190`, 39,328 → 40,028). Fanal fell from 102,270
to 96,640, with the same 1,235 instances in the submitted window.
The Fanal fixture measured crown diameters of 9.35, 12.12 and 15.60 m
at p10, p50 and p90. The Serra da Estrela, Pinhão and Sete Cidades
scatter buffers and ordered placements have identical hashes.
The Gorreana owner tile `4/0/-1/58` gains 2,746 triangles in the Near
landmark tier, 1,008 in Middle and 266 in Far. The largest increment
is 4.76% relative to the 48,087 base mesh and 9,670 Near landmark
triangles on that tile. Including its 85,154 submitted Landscape
triangles at `gorreana-tea-eye` gives a 1.92% increment.

In the Arrábida crop, pixels with over 50% exposed limestone occupied
99.6% → 30.6% of the columns. The three-pixel maquis luma contrast p75
fell from 0.04127 to 0.02106, while its median clump diameter was
4.75 m. Exposed ledges went from sRGB 30/35/41 to 106/101/91 in the
native replay. At Bragança the brightest of 21,611 matched underside
pixels measured 0.00860. The median of 16,143 sunlit top pixels was
0.07453. Resolving interpolated instance IDs before evaluating the
foliage shader removed the sporadic bright chestnut fragments.

The real Node worker reproduces the W256 ground and cliff buffer hashes
and the render-path overlay indices and positions on all three headland
fixtures. Main-thread snapshot and attachment p95 in Node, with stubbed
render objects and transfer semantics, was 2.31 ms at Sagres, 2.27 ms at
Roca and 4.41 ms at Espichel in the focused run. The two module-suite
passes of the mounting check measured 2.22–2.31, 1.91–2.17 and
3.72–4.02 ms respectively. These timings exclude the worker build,
WebGL uploads and browser shader compilation. Landscape passed 171/171
checks in 95.376 s.

The isolated v7 waterfront check passed 7/7 twice in 110.900 s and
101.013 s. The paired wall p50 ratio to W181 ranged from 0.959–1.020
in the first run and 0.947–1.030 in the second. The paired CPU ratio
ranged from 0.982–1.048 and 0.939–1.054 respectively.

Serra da Estrela and Pinhão reproduced the baseline native frames
byte for byte. Sete Cidades did so after limiting the charcoal basalt
finish to its intended field-wall variants. The earlier uniform island
palette changed Sete Cidades by a mean absolute 0.00001547 in linear RGB.

The full serial command finished in 888.478 s with 2,751 passes, two
failures and two skips. The full-suite v7 waterfront check passed. The
failures were the registry-origin check in `test/landmarks/placement-audit.test.js`
and the fixture reproduction check in `test/landmarks/survey-generation.test.js`.
An isolated rerun of both files on the shared tree passed all eight
checks in 23.153 s. The Landscape changes were limited to their assigned paths.

### Integration requests

- Replay `arrabida`, `evora-montado`, `sintra-overcast`, `fanal`,
  `serra-da-estrela`, `pinhao` and `sete-cidades` at High from
  `tools/qa/cameras/tour-national.json`. Replay `braganca-cidadela-eye`
  from `test/landscape/hero-cameras.json` at 701.256 m ASL. Check the same
  crops against the Wave 32 frames.
- Replay `biscoitos-basalt-eye` and `gorreana-tea-eye` from the W251 pose
  table above. At `porto-formoso-tea-eye`, keep the position and yaw and
  use 132.888 m ASL and pitch −0.5. Inspect columns 1000–1280 and rows
  400–500 of the 1280 × 720 frame.
- Profile the WebGL mount of the latest Sagres, Roca and Espichel tiles
  at High. Include the cold regional lookup and report shader preparation
  and GPU uploads separately from CPU attachment.

### Enum requests

None.

### Round 2 (W257)

The Arrábida comb came from the round-one cosine gate on the horizontal
strike coordinate. Its period was approximately 96.7 m. The projected
scarp stretched each high part of that gate from the crest towards the
foot. The road, contours and terrain buffers retain their original positions.

The exposure mask now uses three scales of two-dimensional noise in a
warped bed coordinate. Its second axis includes elevation so that the
upper and lower parts of a steep face can expose different material.
Gentler slopes fade the mask. Mapped rock and scree, which share `LC.ROCK`
in the bake, favour exposure. In mapped maquis, the existing relief mask
supports inferred outcrops. The fine scree detail fades with the projected
surface footprint.

The native ANGLE regression renders the original High v10 `arrabida` pose
at 1280 × 720, 19:57 civil time on 21 June 2026. It averages the exposure
mask over steep terrain samples in rows 360–469 for each of the 780
columns under the road. It checks lagged autocorrelation from 24 to 195 px
over the full contour and over three overlapping 320 px windows. The
coverage measurement counts columns containing at least one sample with
exposure above 0.5. The regression keeps that share between 24% and 37%
and rejects a full-contour peak of 0.25 or more. It also rejects a short
window peak of 0.45 or more whose rise from the preceding minimum is
at least 0.20.

| Native readback | Round 1 | Round 2 |
|---|---:|---:|
| Exposed column share | 30.64% | 28.46% |
| Strongest secondary contour peak | 0.732 at 102 px | 0.099 at 126 px |
| Strongest short-window peak | 0.898 at 104 px | 0.095 at 34 px |
| Three-pixel maquis contrast p75 | 0.02106 | 0.02112 |
| Scatter triangles | 6,554 | 6,554 |

```powershell
node --test test/landscape/arrabida-mask.test.js
node test/landscape/hero-audit.mjs ba83536 --arrabida-contour --sites=arrabida
```

Replay `arrabida` from `tools/qa/cameras/tour-national.json` and compare the
slope just below the road with the integrated `kp-arrabida.png` crop.

Landscape passed 172/172 checks in 106.967 s, including the native
contour regression in 24.738 s. The two isolated v7 waterfront checks
passed 7/7 in 103.380 s and 99.705 s. Paired wall p50 ratios to W181
ranged from 0.947 to 1.037 and from 0.949 to 1.005 respectively.

The full serial command finished in 812.794 s with 2,766 passes,
zero failures and two skips. The full-suite v7 waterfront check passed.
The contour check reproduced the same 28.46% width and 0.099 peak in
23.961 s during that run.

## Wave 30 (W275)

The Madeira agriculture pass follows DEM contours on the southern slopes
from Calheta through Ribeira Brava to Caniço and on mapped vineyards in
the Porto Moniz–São Vicente coastal belt. South-facing agricultural
cells from 4 to 700 m ASL qualify at 15–45° of slope. The northern
district applies the same slope gate to vineyards up to 450 m ASL.
Where the landcover supports flatter vineyards, the regular parcel
rows use 1.8 m latadas.

The Douro contour intersection supplies the front of each basalt riser.
The Madeira overlay uses the shared even-metre elevation datum, with
1–1.98 m walls and 2–6 m horizontal treads. Buried returns close the sides
where a terrace ends or the original slope is exposed. It checks landcover, sampled
grade and road, tree and building clearance using the existing tile
obstacle grid. Flat treads are visual overlays on the original DEM.
The far terrain uses filtered bands in the existing landscape-mask
shader and retains the season on vine cover. The render path preserves
the existing terrain program families and sampler count.
The worker shares the existing 4,608-instance tile cap across terrace
sections, crops and neighbouring stands. The scene keeps its
quality-specific triangle caps.

Low orchards and some unlabelled low farmland get broad-leaf banana
instances below 300 m. Mapped vine parcels take priority. Selected
unlabelled upper farmland gets vines, while other cultivated beds keep
a mixed soil and vegetable-row finish. Northern vines use spaced
heather screens and no inferred banana plots. Procedural orchard trees
yield to the planted banana and vine cells. The plugin retains mapped
tree positions and restores the original Props instance buffers when
the tile is hidden. Existing Props retaining strips use their odd
contour phase.

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
modelData() // indexed instanced model catalogue with triangle counts
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
forestPropFilter(data) // (matrices: Float32Array) => Float32Array, or undefined
```

W275 adds private mask kinds and instance IDs. The payload may include
`hasPoioCrops: true` together with the existing packed `mappedTrees`
positions. The tile and worker formats support the existing data.
Plantations enter through the agricultural classes available in PTT1.
Meadow shares `LC.GRASS`. Unclassified terrain is left to the existing
landscape, so agriculture that is missing from the source can remain
smooth. The 4 m terrain and obstacle raster limit placement precision.
Physics uses the baked terrain and roads.

### Measurements

The decoded v10 Câmara de Lobos tile `1/0/-32/-42` has 556 eligible
four-metre agricultural cells. Actual emitted riser centres occupy
344 cells (61.9%). The builder emits 621 riser sections and 577 banana
instances, compared with 907 legacy terrace sections and 333 bananas
before. No tested riser centre exceeds 45°, and the Funchal urban
tile `1/0/-20/-44` has zero poios. Porto Moniz `1/0/-66/0` sends
941 risers, 730 latadas and 124 screens. Seixal, São Vicente
(`1/0/-55/-8`) sends 18 risers, 12 latadas and 3 screens.

Node v24.19.0, High, v10, under shared-machine load on 11 December 2026
at 09:23 WET. Baseline
`2e555f6` and candidate alternate in the same process, with 12 warm-ups
and 15 pairs of 16-build batches per tile. The paired ratio uses each
thread CPU batch.

| L0 tile | CPU ms p50 / p95 before → after | Wall ms p50 / p95 before → after | Paired CPU median |
|---|---:|---:|---:|
| Câmara de Lobos | 4.875 / 5.875 → 5.875 / 6.875 | 4.725 / 6.114 → 6.369 / 7.955 | 1.205× |
| Dense banana `1/0/-30/-43` | 21.500 / 23.500 → 21.438 / 23.438 | 22.514 / 27.357 → 21.849 / 25.470 | 0.956× |
| Estreito `1/0/-38/-39` | 8.750 / 9.750 → 9.750 / 11.750 | 8.662 / 10.575 → 10.249 / 12.434 | 1.128× |
| Funchal | 3.875 / 4.875 → 3.875 / 4.875 | 3.859 / 4.667 → 3.886 / 4.924 | 1.016× |
| Porto Moniz | 12.688 / 13.688 → 10.688 / 11.688 | 12.911 / 15.209 → 10.320 / 13.138 | 0.838× |
| Seixal | 10.688 / 10.750 → 9.750 / 10.750 | 10.409 / 12.993 → 10.039 / 12.285 | 0.918× |

The 25-tile High scatter plan around the June 21, 15:00 Câmara de Lobos
poses submits 40,945 → 117,788 triangles in the air (+76,843), 54,836 →
142,415 low (+87,579), and 54,212 → 141,641 at the original eye pose
(+87,429).
Each stays at three Landscape scatter draws and under the 150,000-triangle
High cap. The planner retains all four existing quality budgets. The
Pinhão, Sete Cidades, Sintra and Évora mainland farmland control windows
(25 decoded tiles each) produce byte-identical Landscape worker data
and matching triangle and draw counts.

The six-angle native D3D11 ANGLE replay on the RTX 5080 linked the
terrain, cliff, scatter and scrub shaders against both revisions. The
solid basalt returns close the visible ends of the treads at the
adjusted Câmara de Lobos eye pose. The north-coast camera shows
the lighter vineyard treatment with screens between some rows.
Linear RGB mean absolute differences over comparable rendered pixels
were 0.0220 and 0.0232 for the Câmara de Lobos aerial and low poses,
0.0867 for the adjusted eye pose, 0.0275 at Estreito, 0.0521 at
Porto Moniz and 0.0024 at Seixal. At Estreito the native replay
submits 124,620 → 149,996 Landscape scatter triangles, within the High
cap. The replay uses the real terrain and landscape shaders and omits
the full game composition.

```powershell
node test/landscape/madeira-poios-audit.mjs 2e555f6
node test/landscape/hero-audit.mjs 2e555f6 --cameras=test/landscape/madeira-poios-cameras.json --sites=camara-lobos-poio-eye,estreito-latadas,porto-moniz-latadas,seixal-latadas
node --test --test-concurrency=1 'test/landscape/*.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The final Landscape run passed 177 of 177 checks in 110.618 s. The two
isolated v7 waterfront runs passed all seven checks in 96.919 s and
101.914 s. Across the five timed controls, the paired wall p50 ratios to
W181 were 0.926–1.029 and 0.956–1.038. The paired CPU ratios were
0.926–1.048 and 0.964–1.033.

The full serial command finished in 865.746 s with 2,846 passes,
zero failures and two skips for unavailable raw Copernicus TIFFs.
The waterfront benchmark passed in that run with paired wall p50
ratios of 0.915–1.023. The same decoded Câmara de Lobos tile from
v5 through v10 builds 621 risers and 1,198 Landscape instances in
every edition, with 25,646 planned triangles at the High aerial
observer for that tile.

### References

The Madeira tourism authority identifies stone terraces, the coastal
latadas and the vineyards in Câmara de Lobos, Porto Moniz and São Vicente.
[Madeira Wine Route](https://www.visitmadeira.com/pt/o-que-fazer/apreciadores-de-gastronomia-e-vinho/enoturismo/a-rota-dos-vinhos-da-madeira/)

The regional agricultural regulation documents altitude limits and
planting density for bananas. The regional PEPAC presentation pairs
traditional vineyard latadas with woven heather windbreaks.
[Banana altitude limits](https://joram.madeira.gov.pt/joram/2serie/Ano%20de%202020/IISerie-230-2020-12-09.pdf#page=4) ·
[Banana planting density](https://joram.madeira.gov.pt/joram/2serie/Ano%20de%202020/IISerie-230-2020-12-09.pdf#page=17) ·
[Madeira PEPAC](https://pepac.madeira.gov.pt/images/2026/Apresenta%C3%A7%C3%A3o_PEPAC_20260601_Ponta_do_Sol_Mini.pdf#page=12)

### Integration requests

Replay the two aerial Câmara de Lobos poses in
[`infra-w35.json`](../../tools/qa/cameras/infra-w35.json) and the four
[`madeira-poios-cameras.json`](../../test/landscape/madeira-poios-cameras.json)
poses on v10 at High. Use the adjusted eye-height pose for a view
towards the banana terraces. Check the basalt treads, canopy silhouette,
latadas and heather screens against the real game terrain. No rebake
or new regional assets are needed.

### Enum requests

None.

## Wave 30 (W277)

### Capelinhos and other unsupported shelf cuts

The reported slabs come from the national Landscape coastal shelf path.
`survey-coastal-cliffs.mjs` derives the shelf's crest and toe from
samples as far as 20 m from the mapped line. The streamed cliff patch
previously brought those elevations to one vertical cut. At Capelinhos,
this pulled both sides of older, gentler slopes towards the shelf
heights. The Azores Geopark identifies Costado da Nau as the deeply
eroded fossil sea cliff behind the younger cone.
[Azores Geopark geosite](https://www.azoresgeopark.com/geoparque_acores/geossitios.php?id_geositio=8&lang=EN)

The generic shelf mesher now samples the live terrain facets on the
directed OSM normal, 8 m on each side at L0. It seats the crest and toe
within that local height interval and attenuates the cut at grades of
0.65–1.15. The shelf transitions back to the shared terrain edge within
two grid steps. The rule applies in all five zones. Authored cliff
sectors and the headland solver continue to use their own relief and
shore models. Sea-foot profiles and detached formations use the
existing path. The correction runs inside the W257 cliff tile job and
the synchronous fallback.

Eight representative rays through the supplied Capelinhos low-frame
wall hit a basalt cut at `921dc5d`. All eight hit terrain after the
change. The v10 probe near zone 3 coordinates (−72107.625, −5740.625)
reduces a nominal cut over 20 m to a fitting interval under 5 m and
leaves this section on the terrain. The national survey associates
the visible slope with mapped cliff traces including OSM ways
659196665 and 974431595. Basalt cut triangles across the nine-tile
window change from 10,262 to 12,032 as the surviving cuts receive
more of the existing per-tile allowance. The test verifies both
the unsupported slope and the retained cuts on the same decoded
tile. The established per-tile excess bound stays at 3,198 triangles.
The regional-load snapshots update for the generic parts of the
Benagil, Peniche and Piedade windows. Marinha's original snapshot and
the existing crest, weld and seam checks still pass.

The read-only national audit checks every distinct packed shelf
section at its midpoint against the decoded v10 terrain and matches
the point and bearing to its original directed OSM way within 1 m.
It counts an effective rise reduction greater than 1 m, including
the new edge fade. It excludes the separate authored and headland
paths. Counts describe the survey input before mesh budgets and
camera culling.

| Zone | Shelf sections | Sections with reduction | Sections with cut suppressed | OSM cliff ways affected |
|---|---:|---:|---:|---:|
| Mainland | 16,674 | 4,138 | 1,824 | 310 |
| Madeira | 4,720 | 2,835 | 501 | 114 |
| Western Azores | 1,314 | 1,294 | 125 | 27 |
| Central Azores | 8,370 | 8,203 | 2,425 | 188 |
| Eastern Azores | 1,473 | 1,417 | 348 | 47 |
| Total | 32,551 | 17,887 | 5,223 | 686 |

### Porto Santo quarry

The centre of the dark patch rays into v10 tile `1/0/83/46` and
lands in `LC.QUARRY`. It corresponds to [OSM way 623961275](https://www.openstreetmap.org/way/623961275)
with exactly `landuse=quarry`. Madeira's transport institute confirms
the Matas quarry operated by Sahara, and the regional record describes
stone extraction and works to lower the site to Estrada das Matas.
The baked class is correct. The former rendering treated every quarry
cell as exposed natural rock, giving Porto Santo the same dark volcanic
finish and boulder scatter as bare basalt. The quarry finish now uses
warm, dry aggregate tones and filtered grain. Its protected-cover
weight keeps the volcanic and granite landform finishes out of the
quarry interior. The rock scatter no longer places procedural boulders
inside quarry cells. The 25-tile Porto Santo aerial window carries 97 → 0 such
placements and submits 1,838 → 738 Landscape scatter triangles.
[IMT Madeira inspection report, p. 115](https://imt.madeira.gov.pt/images/Plano%20Atividades/Relatorio_Atividades2021.pdf#page=115) ·
[Regional record, p. 3](https://joram.madeira.gov.pt/joram/1serie/Ano%20de%202014/ISerie-046-2014-04-02.pdf#page=3)

The local v4 extract contains 1,066 distinct quarry areas, including
837 carrying only `landuse=quarry`: 786 on the mainland, 12 in the
Madeira zone, and 2, 29 and 8 in the three Azores zones. The terrain
finish reads the existing national quarry class at each LOD. Exact
aggregate mineralogy and stockpile geometry are unavailable in the
baked tiles.

### Grass and meadow poios

Meadow shares `LC.GRASS` in PTT1. W275 already covered grass that
met the aspect rule for south-facing planted fields. W277 also uses
terrace risers and treads on transverse grass and meadow slopes
inside the southern belt. It keeps the 4–700 m elevation and 15–45°
grade windows, the existing urban, forest and obstacle exclusions,
and the W275 crop and northern vineyard rules. The foliage tint on
the terrain shader uses the original grass class. The grass surfaces
use the existing unplanted tread model.
[Agrodiversity study in Santa Cruz](https://www.scielo.pt/scielo.php?pid=S0871-018X2019000300001&script=sci_arttext)

In the 25-tile low-view window at Câmara de Lobos, the 763 eligible
four-metre grass cells move from 285 to 763 in the poio mask
(37.4% → 100%) and from 160 to 435 containing emitted risers
(21.0% → 57.0%). The increase in riser cells covers 4,400 m² of
grid cells. The High observer submits 142,415 Landscape scatter
triangles in both builds against the 150,000 limit. The earlier W275
agricultural control still places risers in 344 of 556 cells. Pinhão,
Sete Cidades, Sintra, Évora, Arrábida, Fanal, Serra da Estrela and
Bragança reproduce their complete Landscape worker buffers against
`921dc5d`. The W257 Sagres, Cabo da Roca and Espichel worker hashes
also match the existing controls.

### Interfaces and verification

```js
fitSurveyShelf(profile, x, y, size, step, sample) // Fitted profile, updating the fresh query result in place.
hasAuthoredCliffTerrain(tile) // Boolean for the local coastal models that seat their own breaks.
build(tile, opts = {}) // {} or { data: LandscapeTile }
buildCliffPatch(mesh, tile, quality = 'high', timings?, shards?, headland?) // Patch or undefined.
```

`cliffProfileAt` retains its survey-height interface and also returns
the signed normal offset `cross`. `COVER.QUARRY` is private to the
Landscape mask. The PTT1 format, regional assets and main-thread
terrain program families are unchanged. The painted terrain uses
16 fragment samplers and the bare terrain uses 15.

```powershell
node test/landscape/island-artefacts-audit.mjs 921dc5d
node test/landscape/island-artefacts-audit.mjs --national
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

In alternating 12 pairs of eight builds, following 12 warm-ups per
variant, the Capelinhos L0 tile `3/0/-141/-12` measured thread CPU
p50/p95 of 5.875/7.750 → 5.875/7.875 ms, and wall p50/p95 of
6.324/8.441 → 6.536/8.394 ms under shared desktop load. These
measurements cover only the local cliff geometry, before attachment.
The Landscape suite passed 182/182 checks in 127.041 s. Its Cabo
Girão cliff preparation p95 was 16.20 ms against a 55 ms budget.

The two isolated v7 waterfront checks each passed 7/7 in 118.035 s
and 118.502 s. Their paired wall p50 ratios to W181 ranged from
0.934 to 1.043 and 0.937 to 1.046. Paired CPU ratios ranged from
0.907 to 1.059 and 0.963 to 1.043, respectively. The Ribeira
candidate measured a 39.00 ms thread CPU batch p95 in both runs
under shared desktop load.

The full serial command finished in 873.799 s with 2,851 passes,
zero failures and two skips for unavailable raw Copernicus TIFFs.
The waterfront gate passed and the Cabo Girão cliff preparation
measured 28.61 ms p95 in that run.

The High native ANGLE replay on the RTX 5080 linked the terrain,
cliff, scatter and scrub shaders in both revisions. In the 380 × 310 px
Capelinhos wall crop, pixels below 52 luma decreased from 25,724 to
4,081. The smaller remaining cut is on supported terrain, with five
probe cross-sections rising 13.89–15.92 m across 16 m. In the
103 × 56 px central quarry crop, median display RGB changed from
81/78/75 to 162/147/129. The original Madeira low angle barely
changes in the native render because its foreground already has
W275 terraces. The additional grass-slope camera shows basalt
risers replacing a smooth meadow next to the retained banana
terraces, with 149,994 scatter triangles at High. Native frames
omit buildings, ocean and the complete game lighting pass.

```powershell
node test/landscape/hero-audit.mjs 921dc5d '--cameras=test/landscape/island-artefacts-cameras.json' '--sites=faial-capelinhos-low,porto-santo-praia-air,madeira-socalcos-camara-lobos-low,madeira-camara-lobos-grass-poios'
```

### Integration requests

Rebake cells: none. This is a client rendering change. Replay the
[four poses](../../test/landscape/island-artefacts-cameras.json) at
High on v10. Compare the central slab face at Capelinhos, the Matas
quarry surface and the grass terraces at Câmara de Lobos. The
integrated browser remains a host check.

### Enum requests

None.

### Round 2 (W277)

**Sagres.** With round 1 (`55c3fbc`) and the snapped coordinates from
`d26-d32-sagres`, the inland face on the west cliff had two distinct
geometry problems. The rocky shoulder began losing its reconstruction
before the baked DEM could carry the plateau. Independently, at the
20 m transition from the headland guide to a nearby inland shelf, an
edge could change cut side with zero support. The rocky branch still
applied its −2.8 m maritime toe to that edge. The lowered vertices
created a second, inland trench in the actual mesh.

The unsupported edge now retains the terrain. The rocky apron rounds
off into the measured crest, holds it for 14 m and blends back over
16 m. A raw sample above the apron remains the visible surface.
Across 20 directed transects and 820 samples, 12–52 m inland, the
maximum depression between the two shoulders fell from 15.864 m to
0.046 m. Sections with a depression above 0.6 m fell from 20 to zero.
The first W256 profile to the sea and its waterline tests continue to
pass. In the native replay the Sagres window submits 39,157 → 38,989
cut triangles and retains 42,828 Landscape scatter triangles.

**Espichel ramps.** At the reported camera, twelve rays on the exposed
streaks hit the same `gnd.platform` triangles, at approximately
0.40–0.55 m ASL, with the headland reconstruction enabled and bypassed.
Ground creates those meshes in `client/ground/platforms.js`. Five
additional probes farther down the image follow the underlying
`gnd.terrain` at −2.30 to −1.97 m ASL in both cases. The above-water
test identifies the emitting mesh. The native terrain replay omits
ocean optics, so it leaves the exact visibility of the submerged
line in the complete renderer as an integration check.

**Espichel stripes.** The 1280 × 720 native ANGLE replay reproduced the
diagonal bands in a pigment-only pass, without lighting, cloud
shadows or the ocean shader. The periodic contribution came from
the sine and cosine modulation of the cliff vertex colours, overlaid
by the long directional material layer. The regional limestone
finish now uses footprint-filtered triplanar pigment and weak,
warped patches of dipping bedding. The colour envelope fades into the
existing limestone finish outside Espichel. In columns 455–789 and rows
343–406, the unlit diagonal four-pixel second-difference of display
luma fell from 33.33 to 8.50 RMS. Geometry and draw counts at Espichel
remain identical. The chip-scale detail uses the existing shader and
sampler allocation.

**Capelinhos.** The remaining dark strip came from the same shelf cut
as round 1. Its local samples measured 13.89–15.92 m of rise across
16 m, enough for round 1's partial cut. The continuous volcanic
terrain now carries such slopes. The separate shelf cut starts above
a 1.0 grade and reaches full weight at 1.35 for basalt profiles.
Five rays across the residual strip change from basalt cut to
terrain. In the native crop (columns 414–538, rows 385–539), pixels
below 52 display luma fell from 4,071 to zero. Steeper volcanic
scarps retain the fitted cut, and the maritime toe path is unchanged.

#### Verification

```powershell
node --test test/landscape/island-artefacts-round2.test.js
node test/landscape/hero-audit.mjs 55c3fbc '--cameras=test/landscape/island-artefacts-round2-cameras.json' '--sites=d52-espichel' --espichel-stripes
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

W257's worker transfer and live-mesh parity checks cover the updated
Sagres and Espichel outputs. Roca preserves its original buffers and
Espichel preserves its original cliff positions, topology and normals.
The W256 toe, sand and foam checks, W257 Arrábida test and round-1
Matas and Madeira fixtures remain in the Landscape suite.

The Landscape suite passed 186/186 in 147.161 s, including the four
new regression cases. Its Cabo Girão cliff preparation was 20.18 ms
p95 against a 55 ms budget. Both isolated waterfront runs passed 7/7
in 121.380 s and 116.664 s. Across the five waterfront controls, the
paired wall p50 ratios to W181 were 0.914–1.041 and 0.985–1.033.
Paired thread CPU ratios were 0.948–1.046 and 0.994–1.059.

The full serial command finished in 1,082.272 s with 2,889 checks:
2,885 passes, two failures and two skips for unavailable raw Copernicus
TIFFs. The Landscape and waterfront checks passed. Both failures came
from the shared landmark registry having 687 entries against 680
survey controls. The origin check in `test/landmarks/placement-audit.test.js`
reported the count difference. The generator test in
`test/landmarks/survey-generation.test.js` reported missing survey
controls for three Norte entries and four Sul entries.

The paired audit against `55c3fbc` reproduces the eight W257/W275
Landscape worker buffers byte for byte. The Câmara de Lobos low
window again recorded 763 grass mask cells, 435 grass riser cells and
142,415 submitted triangles. The Porto Santo window retained zero
quarry boulders and 738 triangles. For Capelinhos tile `3/0/-141/-12`
under shared load, the paired build measured wall p50/p95
6.811/9.902 → 7.006/10.450 ms and thread CPU p50/p95
5.875/7.875 → 7.750/7.875 ms.

#### Integration requests

Rebake cells: none. Replay the [Sagres and Espichel poses](../../test/landscape/island-artefacts-round2-cameras.json)
and [Capelinhos low](../../test/landscape/island-artefacts-cameras.json)
at High on v10. Give the exposed Espichel `gnd.platform` strips to
Ground. Compare the submerged `gnd.terrain` trace with the live Ocean
pass if it is still visible once Ground addresses the platforms.

#### Enum requests

None.

## Wave 30 (W290)

### Crop silhouettes

Close wheat clusters have 42 crossed stalks, 42 narrow leaves and 42 ears.
The cluster uses 210 triangles, up from 18. At nominal row scale its tallest
ear reaches 0.920 m and its largest horizontal triangle edge is 0.096 m.
Close maize has nine stalks, 45 leaves and nine tassels. It uses 216 triangles,
with 0.096 m leaves and a maximum height of 1.975 m at nominal scale.
Vegetable labels use the generic Landscape crop inference. Modelled vegetable
beds belong to the Props yard path. Rice uses its original crop mesh and its
existing flood and canopy schedule.

Wheat uses the live `uSeason` reference. Standing shoots are green in spring,
approach full height by late spring and turn golden by late June. Seeded
harvest timing spreads the cut across July into early August. The shader
removes leaves and ears after the cut and leaves roughly 0.15 m of stubble.
The calendar approximates the local growing season. Mapped parcels inherit
that timing from their rendered crop class.
See [Yang et al., winter wheat in southern Portugal](https://link.springer.com/article/10.1007/s10584-019-02419-4)
and [CCDR-N, cereal crop observations for July 2025](https://agrodigital.ccdr-n.pt/sia/Portals/0/DPAE/ECPC/CCDR-N_ECPC_2025_07.pdf#page=20).

### Berlenga beach perimeter

The national beach pad can lower rendered terrain outside a surveyed outline
only at heights up to 8 m. The existing Marinha sand support and Sagres rock
exclusion still apply. The test runs the cliff reconstruction over decoded v10
Ground geometry with Ocean's bed lowering applied. At Berlenga tile
`0/0/-232/-54`, the diagnostic point (local `464,428`) goes from 0.56 m to
16.27 m ASL against 16.31 m on the incoming terrain. Fifteen regular-grid
heights change. All 80 points inside the precise beach retain their grade.
Five rays through the affected foreground hit terrain at 16.28–16.31 m ASL.
The Marinha and Peniche control patch buffers match `30220f4` byte for byte.

The same guard protects high ground on the older v8 Benagil and Piedade
controls, so their digests have been updated with two direct elevation
assertions. The samples were 0.56 m in both previous patches. They now read
35.91 m at Benagil (incoming 36.10 m) and 45.27 m at Piedade (incoming
45.38 m). The Marinha and Peniche v8 digests are unchanged.

### Interfaces and draw budget

```js
modelData() // adds catalogue entries MODEL.WHEAT_NEAR and MODEL.MAIZE_NEAR
planScatter(entries, observer, qualityName, catalogue, heritage)
// { groups, triangles, count, draws }
buildCliffPatch(mesh, tile, quality = 'high', timings, shards, headland)
```

The crop IDs are render-only. Existing worker payloads carry `MODEL.CROP`
and the same crop variants. The planner uses the original crop model beyond
the seed-staggered near band, 32.8–40 m at High. Near upgrades can spend up to
20% of the existing preset cap and add at most two draw batches. At saturation
they can displace lower-priority distant instances from the same shared cap.
The shader uses the same sampler count, material and program family.

Measured on the High 5 × 5 v10 L0 windows. Forward counts cover the 90°
sector around yaw 4.0 and detail triangles count the added faces before the
global cap displaces lower-priority scatter.

| Pose | Close wheat, forward / total | Detail triangles | Total triangles, before → after | Instances, before → after | Draws |
|---|---:|---:|---:|---:|---:|
| Ourique | 41 / 112 | 21,504 | 149,985 → 149,994 | 4,225 → 3,875 | 4 → 4 |
| São Jacinto | 28 / 134 | 25,728 | 149,994 → 149,990 | 3,332 → 2,479 | 6 → 7 |

### Verification

```powershell
node --test --test-concurrency=1 'test/landscape/**/*.js'
node client/landscape/shader-smoke.mjs
node test/landscape/island-artefacts-audit.mjs f9a1d1d
node test/landscape/w257-audit.mjs f9a1d1d
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The Landscape suite passed 192/192 in 138.34 s on Node 24.19.0. Cabo Girão
L0 cliff preparation was 19.23 ms p95 against the 55 ms limit. The ANGLE
smoke check linked all 11 programs on D3D11 and the RTX 5080. Its local
lighting stub supplies the `directSpecular` member read by the existing
chestnut highlight clamp, as three.js already does in the game.

The W257 scatter and worker buffers matched `f9a1d1d` at all eight audited
poses. The W275/W277 Câmara de Lobos replay kept 763 grass mask cells,
435 grass riser cells and 142,415 submitted triangles. Porto Santo kept
zero quarry boulders and 738 triangles. Capelinhos kept all eight ray hits
and 12,692 cut triangles. Existing Sagres, Cabo da Roca and Espichel worker
and live-mesh parity checks passed.

Paired High scatter planning against `f9a1d1d` used 288 calls per variant
after warm-up, in alternating batches of 24. Wall p50/p95 were 2.394/5.020
→ 2.374/3.873 ms at Ourique and 1.965/3.447 → 1.821/2.430 ms at São Jacinto.
Thread CPU p50/p95 were 2.583/3.917 → 2.583/2.625 ms and 1.958/2.583
→ 1.958/1.958 ms. Capelinhos paired wall p50/p95 were 7.125/10.507
→ 7.163/9.703 ms and thread CPU p50/p95 were 7.75/9.75 ms in both variants.
These are measurements under shared desktop load.

Both isolated waterfront runs passed all seven tests in 114.60 s and
109.78 s. Each run used 396 first builds per variant against W181.

| Site | Paired wall p50 ratio, run 1 / 2 | Candidate CPU batch p95, ms/build, run 1 / 2 |
|---|---:|---:|
| Ribeira | 1.015 / 1.020 | 36.50 / 36.33 |
| Ribeira das Naus | 0.995 / 1.007 | 31.33 / 28.67 |
| Cais do Sodré | 1.003 / 1.019 | 31.33 / 33.83 |
| Gaia | 0.954 / 0.962 | 15.67 / 15.67 |
| Aveiro | 1.016 / 0.981 | 31.33 / 31.33 |

The full serial run took 1,061.25 s. Of 2,931 checks, 2,924 passed, five
failed and two were skipped. The new crop and coastal checks passed. All
failures were outside the Landscape paths.

- The Ground waterfront benchmark failed at Ribeira (paired wall p50 ratio
  1.063, CPU ratio 1.031) and Ribeira das Naus (1.058, 1.038). The limits
  are 1.055 for wall time and 1.02 for CPU time. The parent test accounted
  for the third failure. The candidate CPU batch p95 was 39.00 ms at
  Ribeira and 36.33 ms at Ribeira das Naus in this run. Both sites passed
  the two isolated runs. The benchmark exercises Ground terrain, road
  and area builders and mesh merging.
- The shared landmark placement tests found 680 controls for 691 registry
  entries. The audit and regeneration tests each failed because survey
  controls for eleven new Norte, Centro and Sul entries are pending.

### Integration requests

Rebake cells are unnecessary. For visual review use High on v10 at 11:00 on
21 June 2026 with yaw `4.0` and pitch `-0.03`. Use the fly-mode
`alentejo-ourique-eye`, `ria-aveiro-sao-jacinto-eye` and
`peniche-berlengas-eye` poses in the [landscape survey](../../tools/qa/cameras/land-w40.json).
The recorded poses are about 196, 4 and 18 m ASL respectively. Replay the two
crop poses on 15 April and 15 August to inspect the green and stubble stages.
For coast controls use `marinha` and `peniche` in the [national tour](../../tools/qa/cameras/tour-national.json).
The integrated captures and whole-frame GPU timings remain pending.

### Enum requests

None.

## Wave 30 (W292)

The L0 wheat cover now carries a compact occupancy mask with four 2 m
quarters per 4 m cell. The worker applies the existing obstacle mask and
checks mapped field boundaries before marking quarters. The scatter
planner uses the decoded terrain and its local grades to seat 32-triangle
patches of crossed cutout cards. Each card resolves 22 procedural stem
columns, with separate ear and leaf profiles. The W290 geometry still
provides individual stems, leaves and ears at close range. The existing
scene triangle cap includes the added batches and dormant seasonal bales.

The terrain uses the same wheat calendar and pigment as the cards.
Precise 17 cm drill marks contribute at most 3.3% pigment contrast and
filter out as the pixel footprint grows. The near canopy uses the same
terrain colour under the stems and beyond them. At High the card height
eases into the terrain from 23 to 45 m. The outer bound includes the
8 m observer replan distance, and the material evaluates the fade against
the current camera. The added models share the current scatter program.

At Ourique growth is green in March and April and gold by late May.
The July cut scales the geometry to about one fifth of standing height. The planner
places a maximum of one round bale per 20 m block, with seeded offsets
only in full wheat cells. Bales appear from early July and clear in late
September. Stubble clears by October and the first green shoots return
in December. The calendar is representative for rain-fed winter cereals.
On parcels without a crop tag, the existing cover inference still
determines which crop appears.
The 2 m quarter grid can leave a narrow unplanted margin at an irregular
parcel edge. Road and tree clearance still follows the 4 m obstacle mask.

### Interfaces

```js
build(tile, opts = {}) // {} or { data: LandscapeTile } with optional cereal: Uint8Array
planScatter(entries, observer, qualityName, catalogue, heritage?) // { groups, triangles, count, draws }
modelData() // adds MODEL.WHEAT_BED and MODEL.STRAW_BALE
```

Attach the decoded `terrain` to an entry with `cereal` before passing
it to `planScatter`. The Landscape plugin takes that terrain from the
streamed payload. Older entries continue to supply their regular scatter.
The mask is at most 16,384 bytes on an eligible tile and reuses the
streamed terrain. The worker produces it at load time from PTT1.

### Coverage and geometry

The Node raster casts rays from the W290 evidence positions into the
decoded v10 terrain and the production cutout card mesh. It measures
terrain hits at a slant distance of 5–15 m inside the wheat cover mask
and counts all exposed ground as soil. This conservatively excludes both
the gold ground tint and occlusion by W290's individual stalks.

| High camera | Height ASL | Patches / bales | Added crop triangles | Total scatter triangles / draws | Exposed soil, 21 June |
|---|---:|---:|---:|---:|---:|
| Ourique survey | 195.95 m | 1,178 / 9 | 38,056 | 149,992 / 6 | — |
| São Jacinto survey | 4.18 m | 1,095 / 14 | 35,600 | 149,996 / 9 | — |
| Ourique W290 replay | 195.48 m | 1,116 / 9 | 36,072 | 149,994 / 6 | 280 / 1,924 (14.55%) |
| São Jacinto W290 replay | 4.07 m | 1,625 / 15 | 52,600 | 149,978 / 8 | 605 / 5,486 (11.03%) |

### Paired CPU timings and controls

The W290 baseline `6657a6c` and this revision ran in one Node process,
alternating 12 batches of 12 calls per variant after warm-up. Wall
times and thread CPU times are milliseconds, measured under shared
desktop load. Worker timings use the camera's L0 tile and planner
timings use the full 5 × 5 L0 window.

| Replay | Stage | Wall p50 / p95, W290 → W292 | Thread CPU batch p50 / p95 | Wall p50 ratio |
|---|---|---:|---:|---:|
| Ourique | Worker | 10.200 / 12.862 → 12.979 / 16.910 | 9.167 / 10.417 → 11.750 / 14.333 | 1.272 |
| Ourique | Scatter planner | 3.164 / 4.129 → 3.772 / 7.238 | 2.583 / 3.917 → 3.917 / 5.250 | 1.192 |
| São Jacinto | Worker | 8.391 / 12.031 → 8.393 / 9.918 | 7.833 / 10.333 → 7.833 / 9.167 | 1.000 |
| São Jacinto | Scatter planner | 2.213 / 3.234 → 3.281 / 4.475 | 2.583 / 2.583 → 2.667 / 3.917 | 1.483 |

Worker mask and scatter-buffer digests and submitted scatter digests
match W290 at the eight W257 controls, Câmara de Lobos and Porto Santo.
Câmara de Lobos submits 142,415 triangles and Porto Santo 738. The
W290 Berlenga test keeps all 80 surveyed beach heights and matches
the Marinha and Peniche buffers. The W290 stalk tests retain 42 wheat
plants and nine maize plants per detailed model, with their original
210 and 216 triangles respectively.
Capelinhos retains all eight audited ray hits and 12,692 cliff triangles.
Its paired thread CPU batch p95 was 9.75 ms in both variants.

### Test results

The serial Landscape suite passed 195 of 198 tests (zero skips) in
153.68 s. All six cereal tests passed. Three coastline controls in
`headlands.test.js`, `island-artefacts-round2.test.js` and
`w257-cliffs.test.js` reported changes to the Roca cliff toe or digest
and to Espichel's Ground platform traces on the shared tree. A read-only
Node module hook replayed those three tests with the four edited
Landscape source files loaded from W290 (`6657a6c)) and the current
Ground, Ocean and v10 inputs. The paired replays failed at the same three
assertions and produced the same Cabo da Roca digest (`7063d665…`).
The native ANGLE shader check linked all 11 programs using D3D11 on
the RTX 5080.

Both isolated v7 waterfront runs passed 7 of 7 tests, in 152.72 s and
159.01 s. Each run used 396 first builds per variant against W181.

| Site | Paired wall p50 ratio, run 1 / 2 | Candidate thread CPU batch p95, ms/build |
|---|---:|---:|
| Ribeira | 1.030 / 1.035 | 39.00 / 39.00 |
| Ribeira das Naus | 1.029 / 0.970 | 36.33 / 36.50 |
| Cais do Sodré | 1.013 / 1.033 | 39.00 / 39.00 |
| Gaia | 0.960 / 1.011 | 20.83 / 20.83 |
| Aveiro | 0.994 / 1.008 | 36.33 / 36.50 |

The full serial command finished in 1,456.56 s on the shared tree with
2,972 tests: 2,963 passed, seven failed and two were skipped. The cereal,
Berlenga and waterfront tests passed. The waterfront wall p50 ratios
ranged from 0.982 to 1.051. The seven failures were the three coastline
controls listed above and four landmark tests. The Centro and Norte v10
replacement replays failed their generic-mesh suppression assertions.
The national registry held 695 origins for 680 survey controls, and
the fixture regeneration disagreed with the checked-in origin data.

### Reproduction

```powershell
node --test test/landscape/cereal.test.js test/landscape/crop-detail.test.js
node client/landscape/shader-smoke.mjs
node test/landscape/island-artefacts-audit.mjs 6657a6c
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Plant rhythm references the 17 cm sowing rows in a
[Beja field trial](https://pmc.ncbi.nlm.nih.gov/articles/PMC10475739/).
The calendar uses the [Alentejo winter wheat study](https://link.springer.com/article/10.1007/s10584-019-02419-4)
and [CCDR-N harvest and baling records](https://agrodigital.ccdr-n.pt/sia/Portals/0/DPAE/ECPC/CCDR-N_ECPC_2025_07.pdf#page=23).

### Integration requests

The change requires zero rebake cells. For integrated review use the v10 tile set with
High, fly mode, yaw `4.0`, pitch `-0.03` and 11:00 civil time. Replay
Ourique at `37.65000, -8.21993, h=195.48` on 15 April, 21 June,
15 August and 15 November 2026. Replay São Jacinto at
`40.66973, -8.72968, h=4.07` on 21 June. Inspect the 23–45 m handoff
while moving along the crop edge. The browser review and whole-frame GPU
timing remain pending.

### Enum requests

None.

## Wave 30 (W293)

At L0, the Landscape worker keeps partial 2 m wheat beds at mapped parcel
edges and records signed distances in the cells that touch a margin. It
uses the original polygon and hole segments where available. In raster
farmland, including São Jacinto, it measures to cover transitions and
the existing obstacle clearance. Clipped polygon edges are ignored so a
tile seam does not create an artificial verge in a continuous field.

The scatter material uses those distances for a 1.5 m taper in stalk
height and seed-staggered stem density. Shorter plants lean and take on
the verge pigment. Full-height W290 clusters yield where they would cross
the taper. The terrain reads four distances from the existing cover
texture and mixes in seasonally tinted straw and weeds at the verge. The
season calendar, LOD range, per-bed topology and shader program count are
unchanged. Under a closed June canopy the drill term can darken albedo
by at most 1% before footprint filtering and contributes zero height
to the normal perturbation. Open and tilled soil keep a stronger relief.

### Interfaces

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }
cerealLayout(mask, side, cell, fieldMap, fields, blocked)
// {} or { cereal: Uint8Array, cerealMargins?: { cells: Uint16Array, distance: Uint8Array } }
visitCereal(tile, observer, radius, visit)
// visit(bale, e, n, h, yaw, variation, score, eastGrade, northGrade, margin?)
```

`cereal` retains the four bed bits per 4 m cell. Each sorted `cells`
entry addresses nine uint8 samples on a south-first 2 m grid. Distance is
`(byte - 128) / 32` metres. The worker payload adds 12,562 bytes at Ourique
and 2,134 at São Jacinto. The terrain packs four corner distances into
one additional RGBA block of up to 65,536 bytes on tiles with margins.
It uses the same sampler and material variants. Scatter reuses an
existing instance attribute. Parts narrower than the 2 m sample lattice
can be under-resolved. On raster-only tiles the worker can locate
obstacles and cover transitions only within its decoded tile.

### Coverage, seasons and budgets

The two edge fixtures measure 0.25 m bins. The largest adjacent height
step is 24.7 percentage points of full crop height. The largest density
step is 24.6 percentage points of full density. The tests also exercise
partial mapped cells, a mapped hole, raster obstacle clearance and
clipped seams.

At the two v10 evidence cameras, the CPU raster intersects the production
card triangles at 5–15 m. On rays that hit the ground, the bare-soil
equivalent is the remaining soil weight after the crop or verge pigment.
The geometry-only fraction remains below 15% inside the crop. Including
the margins, the geometry-only fraction is higher because shorter and
thinner vegetation exposes the tinted verge.

| Camera, High | Bare-soil equivalent | Ground hits, all | Ground hits, interior | Scene triangles / draws |
|---|---:|---:|---:|---:|
| Ourique evidence | 3.08% | 515 / 1,924 | 87 / 1,316 (6.61%) | 150,000 / 6 |
| São Jacinto evidence | 3.18% | 1,298 / 5,486 | 84 / 2,640 (3.18%) | 149,996 / 9 |
| Ourique survey | — | — | — | 150,000 / 6 |
| São Jacinto survey | — | — | — | 149,980 / 9 |

The March, April, late May, June, July–September and October–November
assertions retain the W292 standing growth, harvest, bales and bare
ground sequence. W290 keeps its 42 separate wheat stalks and nine maize
plants in the detailed source meshes. Its Berlenga probe holds 80 beach
heights and restores the foreground sample to 16.27 m ASL. Its Marinha
and Peniche buffers remain byte-identical to their reference.

### Paired preparation timing

The decoded v10 centre tiles ran in one Node 24.19.0 process against
W292 (`49feb75`). Timings exclude decode and use 12 alternating pairs of
12 builds after 20 warm-ups per variant. Times are milliseconds per build
under shared desktop load.

| Tile | Wall p50 / p95, W292 → W293 | Thread CPU batch p50 / p95 | Wall p50 ratio |
|---|---:|---:|---:|
| Ourique `0/0/-15/-438` | 13.562 / 19.338 → 13.076 / 18.034 | 13.000 / 15.583 → 13.000 / 14.417 | 0.964 |
| São Jacinto `0/0/-99/217` | 9.722 / 15.703 → 10.386 / 17.897 | 7.833 / 10.417 → 9.083 / 10.500 | 1.068 |

### Validation

```powershell
node --test --test-concurrency=1 'test/landscape/**/*.js'
node client/landscape/shader-smoke.mjs
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Landscape passed 201 of 201 tests in 151.92 s, including the two fixture
replays, the new edge and drill assertions, and the W290 crop and coastal
controls. ANGLE linked 11 shader programs using D3D11 on the RTX 5080.

A read-only W292 comparison loaded 5 × 5 v10 L0 windows at the eight W257
control poses and four island poses (Capelinhos, Porto Santo and the two
Câmara de Lobos views). All twelve retained identical worker cover masks,
scatter buffers and submitted instances. The comparison attached the
decoded terrain to both revisions' cereal entries, as in the live plugin.

The two isolated v7 waterfront runs each passed 7 of 7 tests, in 120.47 s
and 119.34 s. Each run used 396 first builds per variant against W181.

| Site | Paired wall p50 ratio, run 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|
| Ribeira | 1.021 / 1.028 | 36.50 / 36.50 |
| Ribeira das Naus | 0.971 / 1.012 | 31.17 / 31.33 |
| Cais do Sodré | 0.979 / 1.004 | 33.83 / 33.83 |
| Gaia | 0.903 / 0.904 | 15.67 / 15.67 |
| Aveiro | 0.990 / 0.987 | 33.83 / 31.33 |

The full serial run finished in 1,225.29 s. Of 2,984 tests, 2,980 passed,
two failed and two were skipped because the raw Copernicus TIFFs were
unavailable. The Landscape and waterfront tests passed. The full-run
waterfront wall p50 ratios were 0.977–1.042. Both failures were in
Landmarks. The placement check counted 688 surveyed controls for 695
registered landmarks. The regeneration check produced a fixture that
differs from `test/landmarks/survey-centres.json`, which lacks the new
controls. Those paths fall outside W293 ownership.

### Integration requests

Rebake cells are empty. For visual integration replay `40.66973, -8.72968`
at `h=4.07` and `37.65000, -8.21993` at `h=195.48`, both at High, fly mode,
yaw `4.0`, pitch `-0.03`, 21 June 2026 at 11:00 civil time under
`clear_nortada`. These are the W292 evidence poses. The integrated browser
frame and its GPU timings remain unmeasured.

### Enum requests

None.

## Wave 30 (W296)

The eastern Madeira massif now has basalt, scoria and ochre tuff in the
terrain shader. Pigment uses zone-metre bed variation, filtered grain and
discontinuous dark dykes. The finish feathers from 1,400 to 1,580 m and
uses the native cover channel where available. Grass, scrub, bare rock
and unclassified open ground are eligible. Mapped woodland, water,
pavement and cultivated cover retain their own materials. The spatial
envelope preserves Paul da Serra moorland. The worker uses the same
height and spatial envelope to place small, low heath and loose volcanic
stones in pockets. The shader uses the existing landcover sampler and
program cache keys. It leaves the path geometry and the tile format intact.

The v8 and v10 Monsanto control centre each previously emitted 71 tors.
The existing 21 m cluster lattice produced few rocks in the immediate
camera corridors even when the L0 landscape was fully submitted. A 16 m
lattice now places 1–15 m rounded corestones in jointed groups on open
ground. It reuses the W278-compatible granite finish, terrain seating,
instanced models and the existing per-preset triangle and LOD budgets.
The tile worker clears paved areas, mapped structures, walls and routes
using indexed footprints and segments, with a radius for the inclined
stone. An 18 m seam guard leaves space for nearby mapped overhangs.
The main-thread plugin clears the actual synthetic house colliders on
tile addition. If a synthetic house clips a base, its cap is also removed.

### References

- [SRPC Madeira, regional land-cover map derived from CORINE 2018, map 4, p. 223](https://procivmadeira.pt/images/planeamento-de-emergencia/2024/PREPCRAM%20III_Aprovado2024_PUBLICO.pdf).
  The map separates exposed and sparsely vegetated land from open scrub,
  woodland and permanent pasture. The 1 km bound is a visual target for
  the model, with the baked cover used for masks. No CORINE pixel fractions
  are claimed.
- [IFCN, Central Massif management plan, geology and soils](https://ifcn.madeira.gov.pt/images/Doc_Artigos/POG/POGMMC.pdf#page=16)
  and [LNEG, geological tour of Madeira, Arieiro](https://repositorio.lneg.pt/bitstreams/006fd781-6f0a-4db8-a586-eb507ae711fe/download#page=74).
  These describe lava beds, pyroclastics, dyke-controlled crags and rocky
  terrain. The [IFCN vegetation chapter](https://ifcn.madeira.gov.pt/images/Doc_Artigos/POG/POGMMC.pdf#page=23)
  places the high heath series above about 1,400 m and describes exposed
  rock as dominant above about 1,650 m, with heath surviving in deeper soils.
- [Naturtejo, Monsanto inselbergs](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/montes-ilha-de-monsanto-idanha-a-nova/)
  and [Penedos Juntos](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/)
  describe the base landform and rounded blocks around the village.

The local `features-v4` search within 1.2 km of each site found the mapped
`natural=bare_rock` Monsanto inselberg (way 1341334977), plus `natural=stone`
nodes such as Penedos Juntos (10203815120). Sortelha has mapped
`bare_rock` polygons, including 1436566051 and 1339689474, and confirmed
granite outcrops. Penha Garcia has a `bare_rock` polygon (relation
17976745) on its quartzite ridges. The placements stay in Monsanto because
the OSM classes alone cannot distinguish the two lithologies. [Sortelha
granite](https://aldeiashistoricasdeportugal.com/local/cabeca-da-velha/) ·
[Penha Garcia quartzites](https://www.naturtejo.com/ficheiros/conteudos/files/Neto%20de%20Carvalho%20%26%20Rodrigues%202012.pdf#page=14).

### Interfaces

```js
build(tile, opts = {}) // {} or { data: LandscapeTile }, existing mesh and mask layout
madeiraSummitWeight(zone, e, n, h, lc) // number in [0, 1]
sampleMadeiraSummit(e, n, h, lc, slope, footprint = 0) // { plants, color: [r, g, b] }, linear pigment
visitMonsantoTors(tile, sample, landcoverAt, add) // void, same callback and units
filterMonsantoTors(group, colliders, stride, size) // group, compacted copy only when a synthetic collider rejects a candidate
```

### Verification

```powershell
node test/landscape/w296-audit.mjs
node --test --test-concurrency=1 'test/landscape/**/*.js'
node client/landscape/shader-smoke.mjs
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The 1 km Arieiro test used 15,625 real v10 height samples per level and
checked the production cover masks and the CPU reference of the shader.
Green coverage counts both the remaining original blend and all heath as
green, conservatively. The limit is 19% by area-equivalent weight and 18%
of predominantly green samples, leaving ample room for patchy heath
without a lawn. These are pigment proxies before lighting.

| Arieiro | Eligible samples | Green equivalent | Predominantly green | Red/ochre | Cool basalt |
|---|---:|---:|---:|---:|---:|
| L0 | 15,387 | 12.88% | 11.46% | 49.1% | 13.7% |
| L1 | 15,403 | 12.33% | 10.86% | 49.2% | 13.8% |
| L2 | 15,241 | 12.12% | 10.58% | 49.8% | 13.8% |

The Monsanto v8 footprint replay found 1,568 corestones, including 106
caps. 676 of the 802 bases belong to a pile with at least one companion.
415 bases expose 5–15 m and base burial is 23–53% of model height. The
minimum measured building and road gaps beyond the inclination clearance
radius are 1.98 and 1.24 m, respectively. The earlier close-range camera
keeps its position and height. Its yaw and pitch now frame a 9.68 m tor
20.57 m away and retain the original eye-height and LOD assertions.

| v10 Monsanto pose, High | Submitted tors | Rocks at least 5 m wide within the view cone | Draws / triangles |
|---|---:|---:|---:|
| Village eye | 639 → 1,193 | 7 → 16 | 9 / 149,985 |
| Air | 642 → 1,404 | 34 → 64 | 6 / 149,988 |

The view-cone counts include positions within 240 m at eye level or
520 m in the air replay. The audit reconstructs the ordinary village
infill plan from the decoded tiles and excludes its footprint conflicts.
The live plugin takes the actual colliders from the worker payload.
The counts do not model occlusion by houses, individual rocks or terrain.
The audit compares all Landscape worker buffers and submitted instances
at 16 control poses, including the W257 broad landscape controls,
Capelinhos, Porto Santo, Câmara de Lobos, Paul da Serra, Sortelha,
Ourique and São Jacinto. All 16 matched `6a131c2` byte for byte.

The paired test built already-decoded v10 tiles in one Node 24.19.0
process under shared desktop load, with 24 warm-ups and 14 AB/BA pairs
of 24 builds per variant. Times exclude decode and are milliseconds per
Landscape build. The median wall and thread-CPU batch p95 ratios are
inside the +10% threshold at both sites. An earlier run under background
load recorded a Monsanto wall p95 outlier of 1.538× with a CPU p95 ratio
of 1.046×.

| Tile | Wall p50 / p95, baseline → W296 | Thread CPU batch p50 / p95, baseline → W296 | Wall p50 / CPU p95 ratio |
|---|---:|---:|---:|
| Arieiro `1/0/-24/-25` | 4.36 / 11.37 → 4.51 / 8.17 | 3.92 / 5.88 → 3.88 / 4.58 | 1.034 / 0.780 |
| Arieiro air `1/0/-24/-26` | 4.76 / 14.94 → 4.66 / 7.97 | 3.92 / 5.88 → 3.92 / 4.58 | 0.979 / 0.780 |
| Monsanto `0/0/169/81` | 13.64 / 23.61 → 13.89 / 24.10 | 12.38 / 15.63 → 11.08 / 13.04 | 1.018 / 0.835 |

The standalone Landscape suite initially passed 203 of 204 tests in
399.75 s. Its only failure was the previous Monsanto eye camera framing
the old rock layout. The post-adjustment run passed all 19 selected
Madeira, Monsanto, tor-detail and W278 outcrop tests in 7.30 s.
The ANGLE smoke linked all 11 programs on D3D11 and the RTX 5080.
The sampler test counted 16 fragment units on painted terrain and 15 on
unpainted terrain, the existing limits.

Both isolated v7 waterfront invocations passed the geometry comparison
and finished with 5 passes and 2 failures each, counting the failed
benchmark parent. The timed function builds Ground terrain, roads and
areas and merges their buffers. It does not call the Landscape builder
or compile terrain shaders.

| Site | Paired wall p50 ratio, rounds 1 / 2 | Candidate CPU batch p95, rounds 1 / 2 (ms/build) |
|---|---:|---:|
| Ribeira | 1.026 / 1.084 | 44.33 / 44.33 |
| Ribeira das Naus | 0.974 / 0.980 | 39.17 / 41.83 |
| Cais do Sodré | 1.081 / 1.015 | 44.33 / 44.17 |
| Gaia | 0.873 / 0.954 | 26.00 / 18.33 |
| Aveiro | 1.021 / 1.006 | 44.33 / 41.67 |

Round 1 took 230.72 s and exceeded both timing-ratio thresholds at
Cais do Sodré. Round 2 took 210.46 s and exceeded both at Ribeira.

The full serial run with the 4,096 MiB Node heap limit completed in
2,323.21 s. It passed 2,991 of 2,995 tests, with 2 failures and 2 skips.
All Landscape tests passed, including the re-aimed review camera.
The only failed subtest was Ground's v7 waterfront timing at Ribeira
(1.075× wall p50 and 1.037× pooled thread CPU, versus 1.055× and 1.020×).
Its parent accounts for the second failure. The two skips were for
unavailable raw Copernicus TIFFs.

### Integration requests

Rebake cells are empty. Replay `arieiro-air`, `arieiro-disc`,
`pico-arieiro-eye`, `monsanto-air` and `monsanto-village-eye` from
`tools/qa/cameras/tour-w41.json` on v10 at High, clear weather, 21 June
2026 at 15:00. Compare the rock and plant pigment beside the ridge paths,
the corestones around the village and their scale in the air views.
The finish and tors are delivered when Landscape data arrives through
normal tile streaming. The tors are visual scatter. The collision
surface still uses terrain and the existing building colliders.
Browser captures and GPU timing remain host checks. The floating
platform belongs to W297.

### Enum requests

None.

## Wave 30 (W301)

The Arieiro finish routes runoff along the steepest of eight downslope
directions on a bounded grid from the decoded DEM. Contributing areas
merge into a single downstream flow. Cross-slope concavity makes shallow
tributaries visible and suppresses flow over convex spurs. Darkening
follows the local drainage rather than a repeating diagonal. Mildly
dipping, noise-warped beds set the purple-grey basalt, red-brown scoria
and ochre tuff. The W296 eligibility mask and heath placement are reused.

The worker sends up to 4,225 bytes of drainage samples on qualifying
tiles. Landscape stores them after any cereal margin data in the existing
terrain atlas. Four texel reads reconstruct the channel strength. The
channel pigment tapers to zero at the tile boundary and at unresolved
pixel footprints. Each tile has a local catchment with no cross-tile
inflow. Drainage grid spacing is 8 m at L0 and 64 m at L1. L2 uses the
bed colours without a drainage raster. The L1 grid and L2 omission
limit preparation cost where fine channels cannot be resolved.

Monsanto uses three reused instanced meshes: a faceted corestone, an
asymmetric split pair and two offset blocks with a sheeting joint. The
instance seed selects a mesh after the W296 placement and clearance pass.
Capstones and their supports retain the solid profile. The near meshes
morph to the corresponding far geometry. The finish combines metre-scale
lichen and weathering, finer mineral grain and darker fracture faces.
The far shapes each use 80 triangles. The near shapes use 304, 300 and
310 respectively. The same quality triangle budgets apply.

```js
summitDrainage({ n, heights }, size, maxSegments = 64) // { side, pixels: Uint8Array } | undefined
sampleMadeiraSummit(e, n, h, lc, slope, footprint = 0, channel = 0)
// { plants, color: [r, g, b] }, before lighting and wetness
monsantoTorForm(values, offset, stride) // 0 (solid), 1 (split), 2 (stack)
build(tile, opts = {}) // {} | { data: LandscapeTile }, optional data.drainage
modelData() // includes the three Monsanto base meshes and their near tiers
```

The colour and form references are the
[LNEG geological guide to Arieiro](https://repositorio.lneg.pt/server/api/core/bitstreams/006fd781-6f0a-4db8-a586-eb507ae711fe/content#page=74)
and [Naturtejo's Penedos Juntos entry](https://www.naturtejo.com/conteudos/visitar/explorar/pontos-interesse/geodiversidade/penedos-juntos-idanha-a-nova/).
The channels and bed tint are visual effects. The rendered terrain
positions, terrain collision and tile format are unchanged.

### Measurements

The v10 L0 regression measured 42 gaps on 12 connected DEM contours
between 1,490 and 1,760 m ASL. Within-contour spacing had a coefficient
of variation of 0.679. The lower bound of 0.30 rejects regular spacing
whose perturbations have a standard deviation below 30% of the mean.
The synthetic slope checks runoff convergence, the absence of a gully
on a planar slope and matching zero channel strength on shared edges.
The W296 open-cover regression passed at three LODs. Green-equivalent
pigment remained at 12.88%, 12.33% and 12.12% at L0, L1 and L2.

The Monsanto v8 placement replay retained 1,568 instances, 106 caps,
widths of 1.00–14.99 m, and minimum clearances beyond the placement
radius of 1.98 m from buildings and 1.24 m from roads. All three forms
were submitted at every preset. High submitted 678 solid, 496 split
and 157 stacked instances in nine draws and 149,986 triangles at the
existing aerial control.

Native ANGLE D3D11 compiled and linked the 11 Landscape smoke programs
on the RTX 5080. An independent shader readback took 256 albedo
samples per variant and pixel footprint. The mean is linear luminance.

| Footprint | W296 mean | W301 mean | W301 standard deviation |
|---|---:|---:|---:|
| 0.06 m | 0.397 | 0.255 | 0.045 |
| 0.65 m | 0.466 | 0.259 | 0.037 |

The archive comparison against W296 (`628a52e`) checked 25 v10 control
windows. All retained identical Landscape payloads and active scatter
plans. The controls include the W257 broad landscape poses, Madeira
poios and latadas, Capelinhos, Porto Santo, Paul da Serra, Sortelha,
Marvão, Gerês, Peniche, Marinha, Berlenga, Ourique and São Jacinto.

| v10 Monsanto pose, High | Submitted tors | At least 5 m wide within view cone | Draws, W296 → W301 | Triangles, W296 → W301 |
|---|---:|---:|---:|---:|
| Village eye | 1,193 | 16 | 9 → 13 | 149,985 → 149,995 |
| Air | 1,404 | 64 | 6 → 8 | 149,988 → 149,988 |

The paired build audit used already-decoded v10 tiles, High, Node
24.19.0 and 14 AB/BA pairs in one process. Batches held 48 L0, 128 L1
or 256 L2 builds. Times are milliseconds per Landscape build under
shared desktop and full-suite load. Wall p50 increased by at most
7.9%. Tail timing was more variable under this load.

| Tile | Wall p50 / p95, W296 → W301 | Thread CPU batch p50 / p95, W296 → W301 | Wall p50 change |
|---|---:|---:|---:|
| Arieiro `1/0/-24/-25` | 3.880 / 10.856 → 4.005 / 11.711 | 3.583 / 4.875 → 3.896 / 6.188 | +3.2% |
| Arieiro aerial `1/0/-24/-26` | 3.165 / 4.232 → 3.415 / 4.748 | 3.250 / 3.271 → 3.271 / 3.917 | +7.9% |
| Arieiro `1/1/-6/-7` | 0.800 / 1.065 → 0.828 / 1.105 | 0.734 / 0.859 → 0.734 / 0.977 | +3.4% |
| Arieiro `1/2/-2/-2` | 0.190 / 0.254 → 0.200 / 0.252 | 0.184 / 0.242 → 0.184 / 0.184 | +5.5% |
| Monsanto `0/0/169/81` | 11.205 / 24.881 → 10.846 / 27.884 | 10.104 / 12.354 → 10.417 / 13.979 | −3.2% |

The standalone rerun after the suite used the same batch sizes and
the shared desktop. Its maximum wall p50 increase was 7.2%. The
maximum paired CPU median increase was 8.7%, and the maximum CPU
batch p95 increase was 7.8%. Wall p95 exceeded 10% at the Arieiro
eye tile (+10.8%) and Monsanto (+18.0%).

| Tile | Wall p50 / p95, W296 → W301 | Thread CPU batch p50 / p95, W296 → W301 | Paired CPU median |
|---|---:|---:|---:|
| Arieiro `1/0/-24/-25` | 3.688 / 4.705 → 3.955 / 5.212 | 3.250 / 3.917 → 3.563 / 4.208 | 1.007× |
| Arieiro aerial `1/0/-24/-26` | 4.218 / 6.397 → 4.385 / 5.898 | 3.583 / 4.542 → 3.583 / 4.896 | 1.087× |
| Arieiro `1/1/-6/-7` | 0.942 / 1.556 → 0.994 / 1.601 | 0.977 / 1.094 → 0.977 / 1.102 | 1.000× |
| Arieiro `1/2/-2/-2` | 0.217 / 0.428 → 0.217 / 0.351 | 0.184 / 0.301 → 0.184 / 0.246 | 0.984× |
| Monsanto `0/0/169/81` | 11.779 / 16.627 → 12.078 / 19.613 | 10.729 / 12.042 → 10.750 / 11.417 | 0.972× |

### Reproduction

```powershell
node test/landscape/w296-audit.mjs 628a52e --preserve-monsanto
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Test results

The Landscape suite passed 207 of 207 tests in 165.614 s.
The isolated v7 waterfront checks passed 7 of 7 tests in 100.791 s
and 103.843 s. Each run used 396 first builds per variant. Paired wall p50
ratios to W181 were 0.975–1.039 and 0.956–1.028. Paired thread CPU
ratios were 0.935–1.034 and 0.976–1.043 respectively.

After the coarse-grid adjustment, all four focused Madeira tests passed
in 3.034 s. The full serial suite ran 3,014 tests in 1,577.122 s and
finished with 3,012 passes, zero failures and two skips for missing raw
Copernicus TIFFs. The full-suite v7 waterfront check passed, with
paired wall p50 ratios of 0.950–1.041 and CPU ratios of 0.959–1.063.
The Render program audit passed the unified terrain shader and neutral
pixel readback checks in ANGLE.

### Integration requests

Rebake cells are empty. The integrated browser frame and GPU timing are
host checks. Replay the following cameras from
`tools/qa/cameras/tour-w41.json` with v10, High, fly mode, clear weather
and 21 June 2026 at 15:00 local time. Use the camera file's ground
clearance and streaming wait.

| Camera | Lat | Lon | Yaw | Pitch |
|---|---:|---:|---:|---:|
| `arieiro-air` | 32.7330 | −16.9286 | 0.0 | −0.35 |
| `pico-arieiro-eye` | 32.7353 | −16.9286 | 0.5 | 0.02 |
| `monsanto-air` | 40.0375 | −7.1145 | 0.0 | −0.35 |
| `monsanto-village-eye` | 40.0389 | −7.1145 | 0.0 | 0.02 |

### Enum requests

None.

## Wave 30 (W312)

### Terrain colour shader

Landscape resolves the native landcover bytes before uploading the atlas.
Each native cell keeps the representative row direction. It also keeps the
representative cover kind and phase when the two landcover classes agree.
On a mismatch it receives the worker's native fallback kind and a zero
phase. The terrain, summit and outcrop lookups receive one RGBA texel per
cell. The shader no longer indexes `lsNativeKind[32]` or extracts one
channel of a packed native ID texel. The existing atlas still owns the
coarse metadata, cereal margins, drainage and optional donor rows. The
native rows use 65,536 bytes instead of 16,384 on a 128 × 128 native grid.
The 48 KiB difference is per eligible L1/L2 texture. The worker payload
keeps its existing class bytes and table.

A Node 24.19.0 replay of the Rocha L1 atlas (`0/1/-11/-140`) alternated
128 allocations and fills per arm after 30 warm-up pairs. The atlas
without donor rows grew from 32,768 to 81,920 bytes. Packing wall p50/p95
went from 0.014/0.026 ms to 0.142/0.163 ms under desktop and test load.
That interval excludes texture creation, upload and tile decoding.

The cover filter uses one pigment call across its ordered samples. It
keeps up to four local samples and up to two samples for each donor edge,
including the same bilinear nesting and donor accumulation order. Outcrop
shading keeps four bilinear or sixteen spline samples. The row spacing
table packs exact Float32 decimetre values into three constant vectors.
Other spacings can still use literal values. Forest membership uses a bit
mask. The main cover calculation uses its existing coordinate,
derivative and seasonal blend expressions, which retain the near-vineyard
readback at Pinhão.

The volcanic terrain uses one ordered triplanar stencil for the active
soil, lapilli, stain and chip bands. The same three projections contribute
to each active band. Integer cliff noise evaluates four hash corners in
one vector and keeps their original blends.
The terrain still uses the two existing Ground program keys and its current
samplers and draw calls. Alpine granite, Monsanto, drainage and snow remain
in the shared shader composition. Neither tile geometry nor baking changes.

```js
writeNativeCover(target: Uint8Array, data: LandscapeTile): void
// cover-filter.js; target receives the native row-major RGBA cells
landscapeTerrainUniforms(uniforms = {}) // LandscapeTerrainUniforms
patchLandscapeTerrain(shader, uniforms) // void
createLandscapeMaterial({ THREE, uniforms = {} }, quality) // material adapter
```

### Native ANGLE evidence

The Landscape harness pins the Coast modules and reference Landscape
shader to `72140de`. It uses the same Ground and W310 graphics harness on
both arms. Each order below runs in a single EGL context using native
ANGLE/D3D11 on an RTX 5080, driver 32.0.16.1088. The wall times include
GLSL translation and link, under shared desktop load.

| Plain terrain colour | Reference | W312 | Reference with main Landscape gates disabled |
|---|---:|---:|---:|
| Candidate first, while the waterfront benchmark ran | 18.880 s | 13.183 s | 7.874 s |
| Reference first, after the serial suite | 22.155 s | 12.762 s | 7.220 s |
| Candidate first, after the serial suite | 20.330 s | 11.812 s | 7.355 s |

These pairs saved 5.698, 9.393 and 8.518 s, or 51.8%, 62.9% and 65.6% of
the corresponding ablation. The last two pairs exceed the brief's 6.6 s
absolute saving. The final candidate stayed above the 11 s ceiling and
below the 75% ablation target in all three pairs. An experimental
version linked in under 10 s but changed the Pinhão near-road crop
readback. The final version retains the existing coordinate, derivative
and seasonal blend expressions in the main cover pass. Pinhão's maximum
near-road RGB delta returned to zero on flat vineyard and close-left
samples. The Ria Formosa source contract also passes after preserving the
original nearest mask read.

The source census for the composed plain variant is 103,457 → 103,373 GLSL
characters, 31,443 → 31,300 tokens and 13 → 13 loops. The standalone
Landscape budget test covers its terrain, snow and volcanic contributions.
It counted 77,693 added characters, 23,712 added tokens and two loops.
Translated HLSL grew from 77,641 to 79,257 tokens with 26 source-level
loops on each arm. These counts do not measure FXC's final instructions
or GPU frame time. [ANGLE D3D11 compiler configuration](https://chromium.googlesource.com/angle/angle/+/e897cecfe050d570c64ee8872f8e33c7f2375dc8/src/libANGLE/renderer/d3d/d3d11/Renderer11.cpp)

In candidate-first order, disabling Coast reduced the W312 program to
7.053 s and disabling the main Landscape gates reduced it to 6.045 s.
Those switches are profiling ablations. The full source keeps both effects.
The W310 harness with the shared worktree's concurrent W313 Coast edits
and W312 measured 8.553 s for plain terrain. That combined reading uses
the live Coast rather than the pinned Coast in the paired table.

The paired settled-atlas program took 22.629 → 15.329 s. Both arms
drew the local v10 terrain and ran the same Ground and Coast code. The
native replay verified that geometry, common uniforms and common textures
matched between arms. It then bound each program's own Landscape atlas
and offsets. All 326,479 drawn pixels were RGBA8-identical across the five
fixtures. The replay is a top-down 256 × 256 terrain readback with no
browser lighting, atmosphere or post-processing.

| Fixture | v10 tile | Drawn pixels | Maximum channel delta |
|---|---|---:|---:|
| Belém | `0/0/-184/-211` | 64,431 | 0 |
| Rocha | `0/1/-11/-140` | 65,536 | 0 |
| Vila Formosa | `0/0/58/-98` | 65,536 | 0 |
| Culatra | `0/0/51/-580` | 65,440 | 0 |
| Pico do Arieiro | `1/0/-24/-25` | 65,536 | 0 |

The Landscape ANGLE smoke compiled and linked its eleven programs. The
test suite also checks the exact texel packing at L1 and L2, including
unknown raw classes, retained field phases and donor row updates.

### Reproduction

Run from the root using Node 24. The compile replay uses the locally
installed ANGLE DLLs and accepts an `ANGLE_DIR` override.

```powershell
node test/landscape/cover-compile.mjs
node test/landscape/cover-compile.mjs --reverse --ablations
node test/landscape/cover-compile.mjs --pixels
node client/landscape/shader-smoke.mjs
node --test --test-concurrency=1 'test/landscape/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Node validation

The initial Landscape run completed in 140.198 s with 206 passes and
two failures. The failing checks covered the Douro near-road crop and
the Ria Formosa mask sample. After restoring the main cover expressions,
the native Douro check passed in 22.000 s, with zero maximum RGB delta
on 24,395 flat-vine pixels and 263,353 close-left pixels. The Ria
Formosa, Landscape chunk budget and Ground terrain shader checks passed
10 of 10 in 1.523 s. The assertion thresholds stayed in place.

Both isolated v7 waterfront commands passed 7 of 7 in 129.725 s and
130.702 s. The benchmark measures 396 first builds per arm and site
against `a7d71b8`. It covers Ground worker geometry on the shared desktop.

| Site | Wall p50 ratio, rounds 1 / 2 | CPU ratio, rounds 1 / 2 | Candidate CPU batch p95 (ms/build) |
|---|---:|---:|---:|
| Ribeira | 1.006 / 1.036 | 1.003 / 1.032 | 39.00 / 39.17 |
| Ribeira das Naus | 1.037 / 1.002 | 1.022 / 0.980 | 31.33 / 33.83 |
| Cais do Sodré | 1.022 / 1.003 | 1.051 / 1.023 | 39.00 / 39.17 |
| Gaia | 0.960 / 0.980 | 0.962 / 0.985 | 18.17 / 18.33 |
| Aveiro | 1.007 / 0.988 | 0.996 / 1.010 | 36.50 / 33.83 |

The final serial suite ran 3,073 tests in 1,442.970 s. It passed
3,070 tests, including all 208 Landscape checks, the Ground tests,
the waterfront gate and the Buildings benchmark. Two tests skipped
because raw Copernicus TIFFs were unavailable. The shared dense-tile
decoder benchmark was the sole failure. Its decode p95 was 29.113 ms
in the suite and 1.793 ms in a passing isolated rerun. The benchmark
exercises the shared tile codec without Landscape material preparation.

### Integration requests

The existing v10 tiles supply every input. For an integrated redraw, use
High on 21 June 2026 at 15:00 with `rocha-air` in `stall-w43.json`,
`vf-air-close` in `vila-formosa-w43.json`, `culatra-village-low` in
`wave29-W280.json` and `pico-arieiro-eye` in `tour-w41.json`. Use the
`belem-blue` camera in `tour-national.json` at 12:00. All camera files
are under `tools/qa/cameras/`. Repeat cold compile and GPU draw timings
with the integrated Coast changes before evaluating the 5 s wave target.

### Enum requests

None.

## Wave 30 (W320)

### Wave 40 (W320)

The Landscape cover mask already carries the regional crop, scrub and grass
classes. Parks and built ground use the Ground bitmap and reach the Landscape
shader as neutral cover. The neutral L0 cells now carry lawn or soil detail in
their spare phase byte. Area rings follow Ground's base paint order,
including garden holes and paved overlays. Mapped roads, water and plazas
retain their original cover. Exposed BUILTUP and RESIDENTIAL cells use the
soil finish, which is an inference from the baked cover where surface tags are
unavailable.

The new close band reuses the Landscape RGBA atlas that W318 also samples.
Blade clusters are stronger in turf and grass, while scrub mixes blades and
earth. Soil, quarry and crop rows receive stronger crumbs and chips. The
existing two anchored scales and the reflected second band vary the pattern
across the ground. A pixel-footprint fade limits unresolved detail. The added
modulation fades from 10 m to 30 m, and neutral lawn and soil use restrained
normal relief. Ground's frontage weight clips the added finish against paved
frontage. The coast, named crop patterns, and the original distant cover
colours use their existing material inputs.

```js
writeNeutralCoverDetail(tile, mask, side) // boolean, updates the neutral L0 phase bytes
patchLandscapeTerrain(shader, uniforms, settled = false) // void
createLandscapeMaterial({ THREE, uniforms = {} }, quality) // existing material adapter
```

A tile with lawn or soil and no regional shading can carry a detail-only
mask. It borrows the same atlas and keeps the broad cover and donor stencil
disabled. Such previously empty masks cost 65,536 bytes per L0 tile before
GPU upload. Tiles with a populated L0 cover reuse those same bytes. This
uses the existing per-tile mask sampler and shared mipmapped detail texture.
Neither the baked PTT1 format nor the geometry changes.

### Native readback

`node test/ground/town-frontage-angle.mjs --w320 --1440p` uses decoded v10
tiles, the Ground atlas, the Landscape cover bytes, and occluding meshes.
It compares against `71ca4bc` at High in native ANGLE/D3D11 on an RTX 5080.
It reads terrain RGB with fixed directional illumination. The local contrast
metric is squared display-luminance residual at approximately 12 cm. The
changed-pixel threshold is half an 8-bit channel value.

| Eye pose | Height ASL | Near terrain pixels changed | Local detail metric, before → after | Paired GPU p50 / p95 delta |
|---|---:|---:|---:|---:|
| `s-braga-se` | 191.46 m | 1,398,640 / 1,476,868 | 8.19 → 207.47 | +0.034 / +0.040 ms |
| `s-leiria-castelo` | 61.58 m | 691,533 / 773,431 | 10.22 → 182.31 | +0.018 / +0.021 ms |
| `s-castelo-branco` | 403.35 m | 1,051,644 / 1,161,481 | 14.89 → 213.61 | +0.043 / +0.047 ms |
| `c-costa-nova` | 6.45 m | 1,631,512 / 1,782,926 | 67.39 → 189.51 | +0.018 / +0.090 ms |

All 887,445 Batalha and 691,706 Mafra terrain pixels matched exactly.
The eye views had zero significant RGB differences beyond 30.1 m. The
largest distant float change was 5.96e-8, at Costa Nova. The GPU measurements
cover the terrain draw after the occluder prepass. Full-frame lighting,
exposure and final scene cadence are outside the replay.

### Integration requests

On v10 at High, replay `s-braga-se`, `s-leiria-castelo` and
`s-castelo-branco` from `eye-cities-w56.json` on 21 June 2026 at 10:30.
Replay `c-costa-nova` from `coast-w57.json` with its saved position,
yaw and pitch, overriding the aerial clearance with 1.7 m above rendered
ground and 11:00. Use `lm-batalha` and `lm-mafra` from
`landmarks-w53.json` as the 16:00 aerial controls. Camera files are under
`tools/qa/cameras/`. Print the replay coordinates and eye heights with
`node test/ground/town-frontage-angle.mjs --w320 --cameras`. Compare the
street crops with `logs/w57-evidence/g18-sheet.png` and the coastal crop
with `logs/tour-w57/cn-sheet.png`. The paired native fixture ran without
a browser. No tiles require a rebake.

### Enum requests

None.

## Wave 30 (W321)

The existing W320 terrain detail atlas now has a stronger litter
channel, with 235 low duff patches and 2,350 overlapping broad leaves
and needles. The channel retains a neutral mean, with additional local
contrast in the same mipmapped RGBA image. The other three channels
retain their original samples. The shader already uses the litter
channel on closed canopy and ends its detail pass at 36 m in High.
Open montado pasture keeps the W320 grass and soil finish.

An initial GLSL blend added separate floor pigment to forest and
montado cover. The native plain link rose from 19.329 to 50.304 s in
one paired run under desktop load. The final implementation changes
atlas bytes only and retains the W320 shader source, program keys,
samplers and draw calls. It adds no per-tile storage or baked field.
The three RGB channels matched all 196,608 bytes of the W320 atlas.
The litter channel changed in 65,341 of 65,536 bytes and its variance
rose from 1,227.74 to 1,942.91 squared byte values.

The existing `patchLandscapeTerrain(shader, uniforms, settled = false)`
interface remains in use. The per-site ANGLE fixture reads the actual
v10 cover and terrain geometry. Reproduce the terrain and tree checks with
`node test/landscape/terrain-detail-angle.mjs --woodland` and
`node test/props/crown-foliage-angle.mjs --woodland`. The composed
terrain shader is measured separately by
`node test/ground/terrain-compile.mjs plain settled --compare=fa4c178`.

The final paired native translation and link measurements were
7.464 → 7.406 s for plain and 9.386 → 9.073 s for settled. The shader
source matched the reference, with 102,675 characters and 11 loops in
plain and 116,796 characters and 14 loops in settled. The W313 coast
guard measured 13,508 characters and four loops. All source guards
passed. End-to-end WebGL cold load was outside the native replay.

### Native ANGLE readback

The terrain replay uses native ANGLE/D3D11 on an RTX 5080, with 1440p
timing and a 1280 × 240 colour readback of the lower frame. It includes
decoded terrain and cover and excludes other scene objects and post.
The local contrast metric is the squared display-luminance residual
at band widths from 3.8 to 24 cm.

| v10 pose | Local contrast before → after | Near pixels changed | Paired GPU p50 / p95 delta |
|---|---:|---:|---:|
| Pinhal de Leiria | 2.66 → 4.38 | 279,648 / 307,200 | −0.001 / +0.004 ms |
| Supplied eucalyptus pose (mapped pine) | 2.99 → 4.75 | 270,831 / 303,927 | 0.000 / +0.002 ms |
| Corrected eucalyptus pose | 3.23 → 5.43 | 261,433 / 294,044 | 0.000 / +0.097 ms |
| Buçaco | 0.84 → 1.71 | 124,964 / 206,347 | +0.001 / +0.014 ms |
| Montado | 75.75 → 75.75 | 0 / 307,200 | −0.001 / +0.003 ms |

No change of half an 8-bit channel value or more was detected beyond
36 m. The Batalha, Guimarães castle and Furnas aerial samples match
within that threshold: 307,200, 307,200 and 36,827 terrain pixels.

### Node validation

The directed modules and compile guards passed 289 of 291 tests in
619.399 s. The two failures were wall-clock checks under shared
desktop load. Cabo Girão cliff preparation measured 88.23 ms p95
against 55 ms, and the Props pasture builder measured 11.81 ms
median against 10 ms. Geometry, card counts and the source caps
passed. This run preceded the final atlas-only terrain refinement.

The two isolated `v7 waterfront terrain` runs passed all seven tests
each in 336.193 s and 342.576 s. They used the prescribed 4,096 MB
Node heap and alternated 396 first builds per variant per control.

The prescribed full serial run recorded 3,090 passes, one failure
and two skips out of 3,093 checks in 1,409.712 s. The skips require
raw Copernicus TIFFs. The only failure was the initial new litter
contrast assertion, which used turf as its reference. The corrected
test compares with the W320 litter atlas. The complete terrain detail
file passed six of six and the final directed set passed seven of
seven, including the Cabo Girão and pasture timing checks. In that
set the Cabo Girão p95 was 14.47 ms and pasture L0 median was 2.71 ms.

```powershell
node --test --test-concurrency=1 'test/props/**/*.js' 'test/landscape/**/*.js' test/engine/tile-instances.test.js test/ground/terrain-shader.test.js test/ocean/terrain-coast.test.js
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Integration requests

Capture the complete scene at High using the four v10 cameras in
`tools/qa/cameras/forest-w59.json` and the corrected eucalyptus pose
in the Props notes. Use the Batalha, Guimarães castle and Furnas
aerials as controls. Measure the complete cold load in WebGL for both
terrain variants. No rebake is required.

### Enum requests

None.

## Wave 30 (W321), round 2

The Landscape scatter now instantiates the Props maritime pine,
eucalyptus, mixed oak, cork oak, stripped cork oak and holm oak meshes
at the existing stem roots. Stem position, rotation and scatter
dimensions come from the same tile data. The near models use flat
foliage cards in needle or leaf clusters, as well as tapered, 10-sided
trunks with bark shading. Maritime pine has a bare red-brown trunk and
high needle tufts. The blue gum has a pale peeling trunk and a high,
slender crown with pendulous blue-green leaves. Mixed oak uses round
crowns and the existing deciduous season controls.

The two instanced surfaces use complementary pixel coverage and the
live camera-to-stem distance. The per-species cutoff leaves room for
four metres of camera movement between nearby plans. The fade width
contracts where a cap brings the cutoff closer. Landscape's existing
scatter program now handles the legacy side, using zero coverage on
stems outside the handoff. This avoids compiling two versions of the
same legacy material in a forest. Near meshes are batched by model
across tiles. The matrix and fade buffers grow once to their maximum
tier sizes when a batch first mounts.

| Tier | Fade end / maximum overlap (m) | Pine / eucalyptus / mixed / cork / holm caps | Scatter triangles |
|---|---:|---:|---:|
| Low | 34 / 16 | 18 / 18 / 8 / 6 / 6 | 28,000 |
| Medium | 46 / 20 | 36 / 36 / 18 / 10 / 10 | 75,000 |
| High | 60 / 24 | 70 / 70 / 34 / 16 / 16 | 150,000 |
| Ultra | 60 / 24 | 100 / 100 / 54 / 24 / 24 | 265,000 |

Both surfaces count against the existing scatter triangle limit.
The near geometry can spend at most 28% of that limit. At saturation
the planner submits fewer distant legacy instances. The cork quota
includes stripped cork. On the High poses, the final cutoff margin
lowered the selected pine and eucalyptus stands from 70 to 56 stems
each and Buçaco from 53 to 44. The Montado pose still has two Landscape
detail oaks. The configured species quotas were kept.

### Decoded v10 budgets

The table gives Landscape scatter triangles and draw calls. Props and
terrain are common to both sides of the comparison. The baseline is
`42f2617`, which predates the Landscape integration.

| Pose | Tier | Triangles before → after | Draws before → after | Near instances |
|---|---|---:|---:|---:|
| Montado | Low | 22,572 → 22,572 | 2 → 2 | 0 |
| Montado | Medium | 54,864 → 54,864 | 4 → 4 | 0 |
| Montado | High | 124,003 → 124,935 | 5 → 7 | 2 |
| Montado | Ultra | 239,205 → 240,137 | 5 → 7 | 2 |
| Pinhal de Leiria | Low | 27,976 → 27,976 | 3 → 4 | 12 |
| Pinhal de Leiria | Medium | 74,988 → 74,974 | 3 → 4 | 27 |
| Pinhal de Leiria | High | 149,984 → 149,984 | 3 → 4 | 56 |
| Pinhal de Leiria | Ultra | 264,984 → 264,984 | 3 → 4 | 84 |
| Eucalyptus | Low | 27,994 → 27,991 | 3 → 5 | 8 |
| Eucalyptus | Medium | 74,998 → 74,989 | 5 → 4 | 26 |
| Eucalyptus | High | 149,996 → 149,992 | 6 → 6 | 56 |
| Eucalyptus | Ultra | 264,981 → 264,995 | 7 → 7 | 80 |
| Buçaco | Low | 27,988 → 27,986 | 7 → 10 | 11 |
| Buçaco | Medium | 74,977 → 74,995 | 8 → 11 | 22 |
| Buçaco | High | 149,984 → 149,986 | 8 → 11 | 44 |
| Buçaco | Ultra | 264,979 → 264,981 | 8 → 11 | 64 |

The six shared detail meshes total 472,864 bytes of geometry.
Their maximum combined instance capacity uses 22,168 bytes at
68 bytes per slot, plus four bytes per existing legacy instance slot
in batches that have had an overlap. The leaf and needle atlases are
created on demand and total 327,680 bytes of RGBA base levels if both
are active. Mipmaps add 109,224 bytes. No tile payload changed.

### Integrated native ANGLE replay

`node test/landscape/woodland-angle.mjs` renders the mounted
Landscape scatter, v10 terrain and common Props tree batches in
native ANGLE/D3D11 on an RTX 5080. It uses 24 alternating pairs of
four-frame GPU elapsed queries after warm-up at High, 2560 × 1440.
The eucalyptus location is 40.03023988923536, -8.20619032917339.

| Pose | Before p50 / p95 (ms) | After p50 / p95 (ms) | Paired delta p50 / p95 (ms) |
|---|---:|---:|---:|
| Montado | 0.986 / 1.460 | 1.015 / 1.401 | +0.014 / +0.500 |
| Pinhal de Leiria | 1.007 / 1.442 | 1.074 / 1.464 | +0.047 / +0.483 |
| Eucalyptus | 1.060 / 1.407 | 1.082 / 1.531 | +0.059 / +0.449 |
| Buçaco | 1.477 / 1.790 | 1.412 / 1.852 | −0.075 / +0.523 |

All four pass the round 2 limit of +1.0 ms p95. An earlier run
with the same final handoff had a maximum delta of +0.621 ms.
The changed legacy scatter shader translated and linked in 1.844 s
versus 1.791 s for the baseline. The woodland evergreen and
deciduous programs took 0.251 and 0.179 s, for a combined link
delta of +0.483 s. Terrain shader source remains as in round 1.
The native replay uses fixed lighting and excludes the full WebGL
frame graph and startup.

At 1280 × 720, Batalha changed 205 of 921,600 pixels (0.02224%).
Guimarães castle and Furnas matched. The Montado frame matched too.
Its visible foreground oaks already come from Props. The Landscape
oak handoff is exercised by the mounted-scatter unit tests and the
budget replay. The Leiria, eucalyptus and Buçaco frames changed
384,447, 196,528 and 558,046 pixels. The fixed views show the
near species silhouettes and textured bark. Legacy crowns remain
visible beyond the overlap. The screen-door coverage is visible
as fine grain where the near and legacy silhouettes diverge.

### Node validation

The final directed run passed all 293 Props, Landscape, tile instance
and terrain shader source checks in 160.502 s. The two isolated
`v7 waterfront terrain` runs each passed all seven tests in 113.311 s
and 112.398 s. The initial attempts hit a temporarily unavailable
v7 data mount. The final runs read the existing archive without
changing any tile files.

The full serial suite took 2,269.923 s with the requested 4,096 MB
heap. It recorded 3,090 passes, three failures and two skips out
of 3,095 checks. Both skips need raw Copernicus TIFFs. The Ribeira
waterfront timing reported a paired wall ratio of 1.059 against
1.055 and a CPU ratio of 1.048. Node counted the subtest and its
parent as separate failures. The same benchmark passed both
isolated runs. Cabo Girão preparation had a p95 of 107.48 ms
against 55 ms in the full suite, 22.72 ms in the directed run
and 20.42 ms in a single-test replay after the suite. All new
woodland checks passed in both suites.

The repeat terrain compile compared the generated GLSL with
`fa4c178`. Both vertex and fragment sources matched byte for byte
in each pair. The plain fragment has 102,675 characters and 11
loops. Settled has 116,796 characters and 14 loops. Translated
HLSL has the same size and loop count within each pair as well.

Native translation plus link measured 12.701 → 13.994 s for plain
and 14.823 → 16.838 s for settled. Reversing the compile order
gave 12.269 → 13.725 s and 14.993 → 15.001 s respectively.
For plain in the reversed run, link CPU time fell from 12.063 to
11.344 s while elapsed time rose. The identical shader sources
and variable timings leave complete WebGL cold load for the
architect's capture. Separate project edits appeared in the
shared working tree during the serial suite and were left intact.

### Integration requests

Capture the four named forest views and the three aerials in
the game's WebGL pipeline. Check the transition while moving through
the canopy and measure complete cold load. The atlas and geometry
come from runtime code. No rebake is required.

### Enum requests

None.

## Wave 40 (W322)

### Douro trained vines

The tour frame `ru-pinhao-douro` showed disconnected wall faces as well
as tiny vines. The worker sampled every nth triangle crossing once it had
more than 2,000 sections, planted only at indices divisible by three,
scaled the stock to 0.93 m and covered 92% of its segment. Scatter then
thinned walls and vines independently from 150 and 125 m respectively.
The June leaf window was already fully open.

`vineyard.js` exports two worker-safe functions.

- `plantVineyard(contours, limit, allowed, add, models) → void` takes the
  existing oriented [x,y,u,v,z,slope,...] contours, a maximum pair count,
  a local eligibility predicate, the scatter add callback and MODEL.
  It joins edges by elevation and millimetre endpoint, follows closed
  contours too, then fits straight chords with 0.28 m tolerance (0.65 m
  under pressure). It checks the shortcuts against the obstacle and parcel
  masks. Long continuous runs have priority over isolated fragments.
  Gaps remain possible on tight bends, near roads and at the instance cap.
- `vineyardModel() → { positions, normals, colors, parts, tris }` provides
  a six-triangle non-indexed mesh. The two sloping leaf cards meet above
  a masked card for posts, cordon and shoots. Each row is 1.38 m high,
  0.68 m deep and set 0.44 m uphill of its retaining wall. Neighbouring
  cards overlap by 0.22 m along straight runs. Beyond 110 m only one
  two-sided leaf card remains in full leaf. The canes remain visible
  after leaf fall. Both surfaces share a 415 m High cutoff scaled by
  quality. The existing far terrain shading takes over.

The scatter material uses the existing vine season and pigment functions,
thin staggered grey-brown schist courses, and patchy grass over soil.
Only the new row model and TERRACE instances marked COVER.TERRACE use
these finishes. No tile format, engine, atlas or terrain shader changes.
The existing flat vine, Madeira and Pico generation paths are retained.

### Verification

Run from the root with Node 24. No browser is involved. The integration
edits below run through synchronous Node module hooks in the test process.
They have not been applied to the shared worker or plugin on disk.

```text
node --test test/landscape/vineyard.test.js test/landscape/cover-compile.test.js
node test/landscape/vineyard-angle.mjs --control --eye --preview
```

Native ANGLE uses installed EGL/GLES DLLs on Windows, the canopy harness,
v10 L0 grids at 4 m spacing and High scatter. The plugin self-test uses
the mounted tile groups and the W321 woodland catalogue. The GPU replay
measures terrain and scatter alone, without the game's post-processing,
sky, buildings or other plugins. The PNGs are 640 × 360 diagnostic samples
of the 1280 × 720 colour pass. Black sky is intentional.

Pinhão, 41.19, −7.55, 21 June 2026, 11:00 local, yaw 1.5, pitch −0.12,
40 m above ground. [Before](../../test/landscape/vineyard-0.png),
[after](../../test/landscape/vineyard-1.png) and
[eye height](../../test/landscape/vineyard-eye.png) at 1.7 m, pitch 0.18.
The 40 m replay shows continuous green rows across the slope. At eye
height the rising ground hides the closest benches.

| High scatter | Before | With integration |
| --- | ---: | ---: |
| Instances | 3,398 | 6,629 |
| Retaining sections | 1,586 | 2,474 |
| Vine sections | 454 | 2,417 |
| Triangles | 149,990 | 149,976 |
| Draw calls | 8 | 8 |
| Eye triangles / calls | 149,992 / 8 | 149,988 / 8 |

Holding light fixed and changing only uSeason, the central crop had
46,902 green pixels in June and September and zero in December.
Red-dominant pixels rose from 643 in June to 11,491 in October and
19,445 in November. These counts describe the crop, not a species mask.
The complete worker output matched the old output byte for byte in the
Estreito tile 1/0/−38/−39 (1,193 vine poio cells) and Criação Velha
3/0/−92/−29 (8,343 curral cells). Both plain and settled Landscape terrain
shader strings matched the reference. The terrain source guard measured
77,334 added characters, 23,967 tokens and two loops. Camera verification
in the integrated client remains with the architect.

Native ANGLE D3D11, RTX 5080, 2560 × 1440 High, 24 alternating
pairs of four frames. The first implementation exceeded the +0.6 ms
paired p95 limit (+0.829 ms). The final version drops the rear leaf
card and summer cane beyond 110 m and filters a single leaf hash.
On the control run, the same old geometry with the two scatter shaders
measured −0.020/+0.521 ms paired p50/p95. The Pinhão comparison was
0.600/1.380 ms before and 0.708/1.205 ms after, paired +0.122/+0.497 ms.
The p95 limit passed on that run but is not reliable under load.
Earlier runs of the optimized version returned +0.908, +0.940 and
+0.934 ms paired p95, with p50 deltas +0.120, +0.134 and +0.176 ms.
Repeat on an idle GPU before signing off. The sample counts and 4 m
terrain grid are the same in both variants. No browser was launched.

After the full suite, the standard four-frame rerun failed at paired
+0.061/+0.877 ms (before 0.766/1.407, after 0.840/1.595). Even the
unchanged-geometry control returned +0.666 ms paired p95. A separate
`--control --long-batch` diagnostic with 16 frames per sample and the
same 24 pairs passed at +0.188/+0.452 ms (before 1.063/1.213, after
1.230/1.472, control +0.357 ms paired p95). This does not supersede
the failure of the default timing gate.

### Node validation

The Landscape directory entry point passed 26/26 in 11.790 s.
The vineyard and terrain compile checks passed 6/6 in 1.458 s.
Two isolated runs of the v7 waterfront terrain pattern passed 7/7
each in 206.605 s and 159.267 s.

The full serial run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
took 2,007.822 s. Of 3,101 tests, 3,098 passed, two skipped and one
failed. The Cabo Girão High L0 cliff preparation test in wave19.test.js
measured 72.58 ms p95 against 55 ms. Its isolated rerun passed in
2.168 s with 21.52/28.92 ms p50/p95 over the seven tiles. The cliff
preparation code was unchanged.

### Integration requests

Apply both sets of changes together. The original contour selection and
obstacle tests live in build.js, outside W322 ownership. The plugin
needs a dedicated catalogue entry for the six-triangle cards, and
distance culling must preserve the matching wall. Without these edits
the live client still emits the sparse stock model. No rebake is needed.
The patch below passed git apply --check against the shared worktree.
Capture ru-pinhao-douro again after integration, including the 110 m
and 415 m handoffs, the island controls and a winter eye view.

```diff
--- a/client/landscape/build.js
+++ b/client/landscape/build.js
@@ -22,5 +22,6 @@
 import { smoothstep } from '../ground/noise.js';
 import { montadoDensityWindow, montadoHasRoom, visitMontado } from './montado.js';
-import { canWhitewash, quintaSites, visitGranaryCourt, visitQuintaAllee } from './rural-culture.js';
+import { plantVineyard } from './vineyard.js';
+import { canWhitewash, quintaSites, visitGranaryCourt, visitQuintaAllee } from './rural-culture.js';
 import { duneMatProbability, isCoastalDuneTile, visitDuneBoardwalk } from './dunes.js';
 import { intersectsTeaEstate, teaCoverage, teaParcelEdges, visitTeaHedges } from './tea.js';
@@ -519,5 +520,10 @@
       contours.push([x, y, u, v, z, slope, mx, my]);
     }, biome === BIOME.MADEIRA ? 2 : TERRACE_RISE);
-    const stride = Math.max(1, Math.ceil(contours.length / Math.max(1, 2000 - structural)));
+    if (biome === BIOME.DOURO) {
+      plantVineyard(contours, Math.min(2000 - structural, Math.floor((TILE_INSTANCE_LIMIT - total) / 2)),
+        (x, y) => inTile(x, y) && !blocked[at(x, y)] && eligible(x, y), add, MODEL);
+      contours.length = 0;
+    }
+    const stride = Math.max(1, Math.ceil(contours.length / Math.max(1, 2000 - structural)));
     for (let i = 0; i < contours.length; i += stride) {
       const [x, y, u, v, z, slope, mx, my] = contours[i];
--- a/client/landscape/plugin.js
+++ b/client/landscape/plugin.js
@@ -1,3 +1,4 @@
-import { AERIAL_MODELS, CLIFF_SCATTER, MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS,
+import { vineyardModel } from './vineyard.js';
+import { AERIAL_MODELS, CLIFF_SCATTER, MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS,
   STRIDE, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from './build.js';
 import { createLandscapeMaterial, createScatterMaterial } from './materials.js';
@@ -133,5 +134,6 @@
   const cerealRadius = CEREAL.fadeEnd * cerealScale + CEREAL.anchorStep + Math.SQRT2;
   const cereals = [];
-  const ranked = [];
+  const vineyardId = Object.keys(MODEL).length;
+  const ranked = [];
   for (const tile of entries) {
     if (tile.zone !== observer.zone) continue;
@@ -171,5 +173,13 @@
               cerealDistanceAt(tile, x0 + u, y0 + v) < CEREAL.margin + 0.70) continue;
         }
-        let maquis = false;
+        if ((model === MODEL.TERRACE || model === MODEL.VINE) && values[i + 7] === COVER.TERRACE) {
+          if (dist2 <= (415 * quality.distance) ** 2) {
+            const row = model === MODEL.VINE && catalogue[vineyardId];
+            ranked.push({ model, renderModel: row ? vineyardId : model,
+              values, i, x, h, n, score: dist2 / 4 });
+          }
+          continue;
+        }
+        let maquis = false;
         if (model === MODEL.CANOPY) {
           if (dist2 > forestFar2) continue;
@@ -931,5 +941,6 @@
       unregister = ctx.services.materials?.register?.(material.name, material);
       unregisterScrub = ctx.services.materials?.register?.(scrubMaterial.name, scrubMaterial);
-      catalogue = modelData();
+      catalogue = modelData();
+      catalogue.push(vineyardModel());
       woodlandModels = createWoodlandModels(ctx, woodlandOverlap);
       batches = catalogue.map(() => null);
```

### Enum requests

None. The extra local catalogue slot follows the existing dense MODEL
indices. The worker keeps existing MODEL.VINE and MODEL.TERRACE groups.

## Wave 40 (W322), round 2

### Integrated Douro rows

The round 1 integration request is complete. Its patch applied cleanly
on top of W321 (ee4b05a). The L0 worker in build.js now hands the
Douro contour list to plantVineyard before the old subsampling loop.
The landscape plugin appends vineyardModel to the runtime catalogue.
It keeps wall and row sections at the same priority and distance,
without the old independent random thinning. The 415 m High radius
and 110 m leaf detail distance are unchanged. No further segment
merging was needed. No changes were made to models.js, the woodland
handoff, stem reuse, species caps, public interfaces or baked data.

The native replay now imports the working worker and plugin directly.
It reads the three reference modules (build, plugin and materials)
from the W321 Git revision, retaining the shared catalogue and other
dependencies on both sides. The previous simulated integration edits
are gone. The plugin self-test checks that the new slot was populated.

### Pinhão performance

Run `node test/landscape/vineyard-angle.mjs --median` on Windows with
the v10 tiles and the W321 commit available. Each run starts a fresh
native ANGLE process on the same pair of submitted scenes. The gate
uses the median of three paired p95 deltas, each from 24 alternating
pairs of four frames. No long-batch override was used.

RTX 5080, D3D11, High, 2560 × 1440, ru-pinhao-douro, 21 June 2026
at 11:00, eye 40 m. All entries are milliseconds.

| Run | Before p50 / p95 | After p50 / p95 | Paired delta p50 / p95 |
| --- | --- | --- | --- |
| 1 | 0.651 / 0.865 | 0.762 / 1.056 | +0.149 / +0.403 |
| 2 | 0.616 / 0.828 | 0.731 / 0.950 | +0.145 / +0.397 |
| 3 | 0.590 / 0.704 | 0.777 / 1.021 | +0.202 / +0.388 |

Median paired p95 **+0.397 ms**, 0.203 ms below the +0.6 ms cap.
The mounted plugin and native replay agreed on 149,990 → 149,976
scatter triangles and 8 → 8 draws. Vine sections rose from 454 to
2,417 and retaining sections from 1,586 to 2,474. These measurements
exclude the rest of the frame graph. June and September retained
46,902 green pixels in the diagnostic crop. October and November had
11,491 and 19,445 red-dominant pixels, and December had no green pixels.

### Validation

- `node --test --test-concurrency=1 "test/landscape/**/*.js" test/ground/terrain-shader.test.js test/ocean/terrain-coast.test.js`
  passed 220/220 in 195.557 s, including woodland, terrain detail,
  vineyard continuity, season windows, Madeira and Pico controls.
- `node test/ground/terrain-compile.mjs plain settled` compiled and
  linked both programs. Plain used 102,675 characters and 11 loops,
  settled 116,796 and 14. Link times under load were 13.590 s and
  18.255 s. Both Landscape shader strings matched W321 exactly in
  each layout. The cover guard measured 77,334 characters, 23,967
  tokens and two loops. The terrain coast source check passed.
- Two isolated `node --test --test-concurrency=1 "--test-name-pattern=v7 waterfront terrain" test/ground/waterfront.test.js`
  runs passed 7/7 each in 143.187 s and 134.354 s. The largest paired
  wall p50 ratios were 1.028 and 1.048.
- `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 1,967.904 s. Of 3,105 tests, 3,103 passed, zero failed,
  two skipped and zero were cancelled. The shared checkout also received
  W323 changes during this round. No browser, rebake or commit.

Round 2 changed client/landscape/{build.js,plugin.js,NOTES.md} and
test/landscape/{vineyard-fixture.mjs,vineyard-angle.mjs}. Retain the
round 1 vineyard.js, materials.js, vineyard.test.js and the three PNG
diagnostics alongside these changes.

### Integration requests

The architect can now capture ru-pinhao-douro in the integrated game.
The native replay does not validate the final browser image.

### Enum requests

None.

## Wave 30 (W321), round 3

The old handoff discarded complementary random pixels on surfaces with
different silhouettes. Each stem now uses a continuous opaque vertex
transition over 7/8/10/10 m (Low through Ultra), limited to half its
cutoff. First expand the incoming tree about the stem axis, then contract
the outgoing tree. At least one stays full width. The legacy crown also
contracts vertically toward its centre. Both instances interpolate the
same cutoff over 320 ms when the selection changes. An interrupted ramp
continues from its live value for surviving stems. This costs one extra
float per allocated transition slot. No new draws, textures or caps.
Near woodland cards use the filtered Props atlas without screen stipple.

Closed forest uses a ground-anchored patch mask and a warm needle,
pale eucalyptus or darker mixed litter base under the existing two-scale
relief. The pigment survives grazing footprints while the fine texture
filters away. It replaces the seasonal fallen tint. The new base skips
laurel and respects paving, granite and the tier distance ramp.

### Native checks against ee4b05a

Run node test/landscape/woodland-angle.mjs --images=<output-directory>
and node test/landscape/terrain-detail-angle.mjs --woodland. Eucalyptus
uses 40.03023988923536, -8.20619032917339. The fixed-light ANGLE D3D11
replay uses decoded terrain and instanced trees without browser post effects.

Scatter triangles/draws are identical before and after in all 16 cases.

| Pose | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Montado | 22572/2 | 54864/4 | 124935/7 | 240137/7 |
| Leiria | 27976/4 | 74974/4 | 149984/4 | 264984/4 |
| Eucalyptus | 27991/5 | 74989/4 | 149992/6 | 264995/7 |
| Buçaco | 27986/10 | 74995/11 | 149986/11 | 264981/11 |

RTX 5080, 2560×1440 High, 24 paired GPU samples, milliseconds.
Paired p95 is the percentile of differences.

| Pose | Before p50/p95 | After p50/p95 | Paired p95 | Terrain alone paired p95 |
| --- | --- | --- | --- | --- |
| Montado | 0.575/1.293 | 0.586/0.806 | +0.237 | +0.052 |
| Leiria | 0.650/1.686 | 0.431/0.566 | −0.114 | +0.116 |
| Eucalyptus | 0.734/1.714 | 0.623/1.354 | +0.718 | +0.113 |
| Buçaco | 0.780/1.732 | 0.638/1.443 | +0.703 | +0.006 |

At 1280×720, Batalha changed 205 pixels (0.0223%). Guimarães castle,
Furnas and Montado were unchanged. Native stills show no loose stipple
around bark or foliage. Terrain alone changed no aerial pixels or samples
beyond 36 m. In the lower 240 rows under 12 m, Leiria had 91.66% warm
(R−G > 4), 5.99% green (G−R > 4), mean R−G 18.26. Eucalyptus had
97.36% warm, 0.48% green and mean 7.86.

### Round 3 serial validation

- Props, Landscape, tile instances, terrain shader and terrain coast
  passed 298/298 in 185.140 s. W313 had 13508 fragment characters and
  4 loops. W318/W320 passed at 102810/11 plain and 116931/14 settled
  (69 characters left under the settled cap).
- node test/ground/terrain-compile.mjs plain settled --compare=ee4b05a
  passed. Plain translation/link took 111.4/13233.6 ms before and
  119.0/13002.8 ms after. Settled took 144.5/17938.3 ms before and
  127.2/16766.4 ms after. Single native run, no browser cold-load claim.
- Isolated v7 waterfront terrain passed 7/7 twice in 129.494 and 126.259 s.
- NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1
  "test/**/*.js" test/buildings/benchmark.mjs completed in 1608.922 s.
  3105 tests, 3103 passed, 0 failed, 2 skipped for missing raw Copernicus
  TIFFs (Cape St Vincent and summit/Tagus checks). Shared working tree.

### Integration requests

Architect to recapture the four WebGL eye poses and aerial controls.
Check motion across the band for silhouette changes and filtered card
edge aliasing. Native stills cannot validate temporal continuity in game.
No materials patch or rebake required.

### Enum requests

None.

## Wave 40 (W326)

### Fractured coastal stacks

loftSeaStack({ points, height, e, n }, tile, quality) still returns
{ positions, indices, normals } or undefined. The full mapped outline
remains at -1.6 m. Vertical joints use deterministic local coordinates
and a site phase, with sloping beds, a wave notch, a projecting lip
and an uneven crown. High has eight rings as before. Low uses seven
instead of five to retain the notch and upper ledge.

addSeaStack(stack, tile, quality, face, uv, colors, appearance = coastalAppearance, normals)
appends triangle soup with a dominant face normal and a small shared
normal contribution. RGB is multiplied by 0.68 at the wet toe and
recovers to 1 by 1.70 m. The deep skirt retains its lithology colour.
No new material, shader, arch, Arieiro or Monsanto tor changes.

### Evidence

test/landscape/sea-stack.test.js checks four Nazaré stacks, Piedade
157865084 and Benagil-area 1247674314. At repeated positions above
30% height, 40.9–81.0% of subsequent normals differed by over 30
degrees from the first normal across low/high controls. The colour
test uses a neutral finish to isolate the wet band. Marinha's 8.5
and 7 m stacks measured 8.06 and 6.61 m emersed diameter.
No Berlengas stack was found in the mainland formation data within
12 km of the island control. The Berlenga beach regression retained
80 samples and five foreground hits at 16.28–16.31 m.

W19 hashes changed for Marinha and Piedade. The archived Marinha
comparison verifies each revision's detached tail separately and
compares the rest byte for byte. W257 compares historical cliffs
and arches without stacks, then compares complete worker and
synchronous output including the new stacks.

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

## Wave 40 (W325)

### Models and selection

The public entry points retain their signatures. woodlandModel(model, variant)
now also returns 'olive', 'hedge' or 'laurel' for matching orchard, hedge
and tall-tree covers. createWoodlandModels(ctx, overlap).get(key) lazily
builds the paired geometry and material. planScatter(entries, observer,
qualityName, catalogue, heritage, woodlandModels) retains the W321 distance
ordering, overlap, 320 ms cutoff interpolation and 28% shared detail budget.
The two olive forms share a species cap. No Props, worker or tile changes.

- Split grey trunks and five open olive lobes use reoriented narrow sprays
  from the existing Props woodland atlas. The intensive form has three
  short stems and a continuous row. Both remain evergreen.
- The v10 Trindade tile has 4,508 ORCHARD stems and 100 hedge instances
  at High. All 353 orchard stems sampled within 100 m in the camera tile
  carry PEAR, also the worker fallback for unnamed orchards. Treat PEAR
  as an olive visually in Alentejo groups of at least 512 orchard stems
  (about 1.23 ha at 4.8 by 5 m). Smaller groups retain the fruit model.
  This heuristic cannot distinguish a real large pear orchard or guarantee
  continuity across tile boundaries. The planting grid and seasonal ground
  mask remain as baked. No site coordinates or overrides.
- Five overlapping laurel tiers use the broadleaf atlas, roughness 0.46,
  moss-coloured lower bark and ten two-sided fronds rooted at the bole.
  Fanal's distinct TIL and LAUREL_DOME remain separate.
- Minho and Trás-os-Montes broadleaves and laurel stands get seeded
  shoulder displacement and shading on stems and canopy envelopes.
  The legacy handoff uses a negative forest weight for this selection,
  clearing it before the maquis calculation. The bounding sphere includes
  displacement. No new shader program or atlas layout.

### Native replay

Run node test/landscape/woodland-angle.mjs --groves against W321 round 3
(b862266). The first two final-model timings used 60893bd with the pending
W321 changes overlaid. The archived model and plugin blob hashes were
subsequently verified against the integrated revision.
Use --images=<existing directory> for before/after stills. The replay uses
decoded v10 terrain and fixed light without browser post-processing.

Scatter triangles/draws before → after, excluding common terrain and Props.

| Camera | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| ru-alentejo-wheat | 27972/1 → 27964/2 | 75000/2 → 74964/2 | 149940/1 → 149968/2 | 264996/2 → 264984/3 |
| is-laurisilva-caldeirao | 27990/4 → 27984/5 | 74982/4 → 75000/5 | 149976/4 → 149982/5 | 264980/5 → 265000/6 |
| ru-geres-valley | 27976/6 → 27976/6 | 74980/6 → 74980/6 | 149988/6 → 149988/6 | 265000/7 → 265000/7 |

High selects 56 olives, 33 laurels and 28 mixed trees plus 24 pines
respectively. Detail displaces distant scatter under the fixed cap. In
Madeira High the submitted count drops from 3,187 to 1,912 including paired
instances. Inspect distant coverage in motion. The four W321 poses retain
identical scatter counts, triangles, draws and instance attributes at all
tiers. All four High stills have zero changed pixels at 1280×720.
Batalha and Guimarães change by 0.189% and 0.872%, Furnas by 0%.

RTX 5080 D3D11 ANGLE, High 2560×1440, 24 alternating pairs of four draws
per side. GPU milliseconds under shared load. Paired p95 is the percentile
of differences. Two runs showed large spikes even in unchanged controls.

| Pose | Paired p95 runs 1 / 2 | Final before p50/p95 | Final after p50/p95 | Final paired p95 |
| --- | --- | --- | --- | --- |
| Trindade | 1.748 / 1.969 | 1.983/2.257 | 1.757/2.183 | 0.423 |
| Queimadas | 1.070 / 1.434 | 0.726/0.875 | 0.685/0.812 | 0.121 |
| Gerês | 1.529 / 0.382 | 0.701/0.802 | 0.717/1.024 | 0.277 |
| Montado | 0.096 / 0.210 | 0.533/0.640 | 0.524/0.635 | 0.106 |
| Leiria | 0.055 / 0.484 | 0.474/0.649 | 0.471/0.615 | 0.192 |
| Eucalyptus | 1.627 / 0.066 | 0.543/0.636 | 0.527/0.617 | 0.101 |
| Buçaco | 1.551 / 1.460 | 0.622/0.699 | 0.606/0.724 | 0.146 |

The final run passed all GPU thresholds, including +0.8 ms at Trindade,
the most expensive pose. The two earlier failures make this a
load-sensitive result. No guarantee of that bound under contention.

### Tests on Node 24.19.0

- node --test --test-concurrency=1 "test/landscape/*.js" passed 222/222
  in 185.974 s including W321 and three new grove tests.
- node --test --test-concurrency=1 --test-name-pattern="v7 waterfront terrain"
  test/ground/waterfront.test.js passed 7/7 in 156.097 s, then 5/7 in
  192.274 s. Ribeira das Naus wall/CPU ratios 1.058/1.069 exceeded
  1.055/1.020, failing both the site and its parent.
- NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1
  "test/**/*.js" test/buildings/benchmark.mjs ran once on the shared tree
  in 2660.878 s. 3110 tests, 3104 passed, 4 failed, 2 skipped for missing
  raw Copernicus TIFFs. Dense ground CPU p95 was 31.25 ms against 30.
  Ribeira failed with wall/CPU ratios 1.073/1.039, also failing its parent.
  Ribeira das Naus passed. The QA handoff fixture timed out awaiting
  DevToolsActivePort. A focused rerun passed dense ground at 23.50 ms
  and failed the fake-browser fixture checking Windows UserDataDir policy.
  Ground and QA are outside W325 ownership.

### Integration requests

Use the three tour-w61 poses at 11:00. Check silver sprays and forked
trunks at Trindade, darker layered foliage at Queimadas and irregular
shoulders at Gerês from 20 m. Native stills show the new silhouettes,
but polygonal cores remain visible at middle distance. Verify the cutoff
in motion, glossy reflections and winter behaviour in the integrated game.
The native fixed-light shader does not model full PBR or post effects.
No browser launched, materials.js change or rebake required.

### Enum requests

None.

## Wave 40 (W336)

### Madeira and Monsanto

Arieiro and Ruivo share two scales of dipping, warped beds. Along-strike
variation interrupts individual layers. Sparse, offset vertical sheets
darken only steep rock. Both heath scatter and pigment use slope and the
W301 drainage field, which combines cross-slope curvature and upslope
area. Debris fans spread across low-gradient channel exits. The field
still stops at tile edges, uses 8 m / 64 m spacing at L0 / L1 and is
absent at L2. This changes shading and cover only. No surveyed dyke
positions, new terrain cuts or cross-tile catchments are implied.

Monsanto retains the W301 placement, cap support and clearance checks.
The three forms now loft bevels around planar walls with flat crowns
and bases. Orthogonal joint planes dominate the welded normals and
constrain the near subdivision. Split blocks leave a through-gap.
All models stay inside the original clearance circle. Existing triangle
counts, tilts, clustering, scatter seeds and model IDs are unchanged.

### Interfaces

- sampleMadeiraSummit(e, n, h, lc, slope, footprint = 0, channel = 0)
  returns { plants, color, dyke }. The CPU sample approximates GLSL
  noise in double precision. It is not a pixel match.
- madeiraSummitHeath(e, n, lc, slope, channel = 0) returns coverage.
- summitDrainage({ n, heights }, size, maxSegments = 64) still returns
  { side, pixels } or undefined. summitChannelAt(field, size, x, y)
  bilinearly samples the field in local metres, returning zero outside.
- detailTor(far, rounding = 1, jointed = false) returns the existing
  near mesh and morph buffers. jointWeight(x, y, z) returns the normal
  weight for an axial plane or bevel.
- build(input, opts = {}) and modelData() keep their existing contracts.

### Checks on Node 24.19.0

- node --test --test-concurrency=1 "test/landscape/*.js" passed 226/226
  in 258.447 s on the final files. First run 225/226 in 152.214 s due
  to the Landscape token cap. Final cost 77,415 characters, 24,189
  tokens and two loops. No limits changed.
- The strongest non-DC bin held 10.07% of spectral power over 32 vertical
  sections of 384 one-metre samples. Colour contrast correlation at
  100 m east was 0.089. The v10 drainage test counted 43 gaps across
  12 contours with spacing CV 0.722. Green equivalent at L0/L1/L2 was
  12.28/11.85/11.63%. The v8 Monsanto replay retained 1,568 tors with
  106 caps and minimum building/road gaps of 1.98/1.24 m. New tests
  check repeatability, fan widening, slope exclusion, open splits and
  planar area along three axes per block at both detail levels.
- node --test --test-concurrency=1 --test-name-pattern="v7 waterfront terrain"
  test/ground/waterfront.test.js passed 7/7 twice in 121.758 and 115.543 s.
- NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1
  "test/**/*.js" test/buildings/benchmark.mjs ran once on the shared tree
  in 2,037.012 s. 3,167 total, 3,162 passed, 3 failed, 2 skipped.
  Two failures were the same engine assertion at test/engine/wave2.js:45.
  The working manifest includes energy, giving 16 plugins against 15
  expected. Reproduced independently. The third failure was the composed
  settled shader at 117,473 characters. After shortening the generated
  summit source, node --test test/ground/terrain-shader.test.js
  test/landscape/cover-compile.test.js passed 2/2 in 0.562 s. Settled
  now uses 116,877 characters, ordinary terrain 102,756. The entire suite
  was not repeated after that fix.

### Native ANGLE

Run node test/landscape/woodland-angle.mjs --summit on Windows against
7fa190c with local v10 data. Optional --images=<existing directory>
writes paired 1280x720 views. The harness now supplies the mask row shift,
both drainage fields and the granite mask. Initial trials without the
shift sampled the wrong rows and were discarded. The final run compiled
12 programs on RTX 5080 D3D11. High, 2560x1440, 24 alternating pairs of
four draws. All values below are GPU milliseconds under shared load.

| View | Before p50/p95 | After p50/p95 | Paired p95 delta | Identical draws p95 delta |
| --- | --- | --- | --- | --- |
| arieiro-air | 0.266/0.315 | 0.285/0.338 | 0.076 | 0.042 |
| pico-arieiro-eye | 0.235/0.241 | 0.248/0.303 | 0.070 | 0.047 |
| monsanto-air | 0.613/1.259 | 0.568/0.670 | 0.102 | 0.572 |
| monsanto-air scatter only | 0.249/0.301 | 0.245/0.251 | 0.001 | 0.004 |

Monsanto retained 2,022 submitted Landscape instances, 149,977 triangles
and eight draws. Arieiro air went from 23,188 to 23,372 triangles and
eye from 22,728 to 22,900, both still two draws. The last run passed
the +0.2 ms gate. Earlier corrected trials exceeded it, including
+0.583 ms air and +1.352 ms Monsanto with identical-draw controls of
+1.412 and +1.958 ms. The gate is load sensitive. No control values
were subtracted. These fixed-light views omit buildings and post effects.

### Integration requests

No rebake or enum changes. In tools/qa/cameras/tour-w41.json at 15:00
check arieiro-air and pico-arieiro-eye for discontinuous beds, steep
dark intrusions and sheltered green pockets. Check monsanto-air for
flat-sided piles, through-joints and clearance near roofs. Confirm the
LOD transition in motion. No browser launched. The engine owner should
reconcile the plugin count with the energy integration.

## Wave 40 (W339)

### Azorean uplands

The v10 summit tile 3/0/-68/-40 already contains 9,421 ROCK, 6,950 SCRUB
and 13 WATER cells. The main change is a height-dependent finish after
landscape cover filtering, including distant L2 terrain. The v10 São
Jorge sample 3/0/-4/-3 has 16,223 DEFAULT cells and no area polygons.
Consequently an OSM-only parcel treatment would leave that view almost
uniform.

The [Pico vascular plant transect](https://frct.azores.gov.pt/wp-content/uploads/2023/08/CO5D7A1.pdf#page=16)
reports pasture near Lagoa do Caiado and low Calluna and Erica at
1,400 m. The [Montanha do Pico Nature Reserve](https://parquesnaturais.azores.gov.pt/en/parques/5/areasprotegidas/30)
describes the lava and pyroclastic deposits and records vegetation above
1,800 m, even at 2,200 m. The effective-height transitions of 760–1,040 m
for heath and 1,500–1,860 m for exposed basalt and red scoria are rendering
choices. They do not imply a sharp biological limit. Slope, southern
exposure and seeded variation shift those transitions. Other islands use
the same rules, so their lower peaks develop heath without a black cap.

The terrain vertex stage evaluates two scales of zone-space noise and
interpolates one pigment and weight. A native cover lookup after the
existing L1/L2 filter keeps it off roads, water, plantations and vineyards.
The shared terrain program omits scatter-only constants and season
functions. It keeps explicit canopy comparisons for Ground's switchCover
rewrite. Both islands use lsIslandCover(). No sampler, program variant or draw was
added for the finish. Existing snow and weather passes remain in place.

Above 260 m, grass uses mapped parcel phases or a rotated zone-space
paddock pattern where polygons are absent. Grass and scrub metadata
from 160 m reserve blue for concavity and alpha for the parcel id hash
plus one (zero means unmapped). Dark turf and rush-like tufts approximate
wet hollows. The worker does not infer a surveyed peat boundary. It skips
concavity within one stencil radius of a tile edge. L0 reuses the existing
obstacle, cliff and instance limits for short heath, sparse tufts, stones,
flowering hedge clumps and occasional Cryptomeria windbreaks beside mapped
pasture walls. Existing mapped plantation blocks keep their original
classifier and models. Roadside hedges and synthetic enclosure geometry
remain owned by Props.

### Interfaces

No public signature, enum, tile format or dependency changes. The worker
entry stays build(input, opts = {}). Internal azores-uplands.js exports

- uplandWeights(height, slope, exposure, noise) -> { heath, lava }
- markUpland(mask, offset, field, sample, x, y, size, cell) -> void
- scatterUpland(models, add, sample, mask, k, x, y, seed, rand) -> boolean
- wallHedge(id, x, y, u, v, sample, coverAt, add, models) -> void
- AZORES_VERTEX and AZORES_GLSL, shared terrain shader strings.

### Integration requests

No rebake. The architect should check a-pico-mountain, a-sao-jorge-fajas,
a-flores-falls and a-corvo-caldeirao in tools/qa/cameras/azores-uplands-w88.json
and watch the L0/L1 handoff. Only mapped fields retain individual IDs and
only L0 supplies polygons. The fallback paddocks cannot reproduce Props'
private district axes. For exact alignment the Props owner should expose
a common parcel lookup and check roadside bloom and overlaps with mapped
walls. No browser or capture was launched by this worker.

### Checks

Node 24.19.0. Decoding the v10 summit tile and running build produced
583 boulders and 44 tufts, with no scrub. The shader audit measured 76,925
added characters, 24,181 tokens and two loops against limits of 78,500,
24,200 and two. Very little fragment token headroom remains.

Run `node test/landscape/terrain-detail-angle.mjs --azores` on Windows
with local ANGLE DLLs and v10 fixtures. High, RTX 5080 D3D11, 24 paired
rounds of four draws per variant, alternate order. The control removes
the upland finish call from the same shader. This measures the marginal
terrain shader cost on nearby L2 meshes with expanded native masks and
a 12.5 km far plane. It excludes streaming, cover filtering, props, L0
instances, other passes and browser overhead. It is not a game frame time.

| Camera | Control p50/p95 ms | W339 p50/p95 ms | Paired delta p50/p95 ms |
|---|---|---|---|
| a-corvo-caldeirao | 0.074/0.078 | 0.082/0.084 | 0.009/0.010 |
| a-flores-falls | 0.118/0.123 | 0.133/0.135 | 0.014/0.016 |
| a-pico-mountain | 0.084/0.089 | 0.090/0.095 | 0.006/0.011 |
| a-sao-jorge-fajas | 0.141/0.144 | 0.158/0.160 | 0.017/0.019 |

Final paired p95 stayed under +0.25 ms. An earlier São Jorge run during
development reached +0.385 ms with a +0.016 ms median. The overhead
limit is not demonstrated for the integrated game.

Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
passed 7/7 in 163,055.7 and 144,786.4 ms. Across the five sites the paired
wall ratios were 0.963–1.054 and 0.976–1.032 against a7d71b8, under load.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
reported 3,178 tests, 3,171 passed, 5 failed, 2 skipped, 0 cancelled
in 1,543,656.3 ms. Two plugin loader assertions saw 16 IDs instead of
15 (also reproduced in isolation at test/engine/wave2.js:45). The
Ribeira waterfront subtest and its parent failed with wall ratio 1.070
and CPU ratio 1.099. The composed terrain test failed before the
switchCover correction during this run. The corrected test passed
separately. No changes were made to Engine, Ground or their tests.

Final verification with the same heap limit and
`node --test --test-concurrency=1 "test/landscape/**/*.js" test/ground/terrain-shader.test.js`
passed all 232 tests (231 Landscape plus one Ground integration),
0 failed or skipped, in 137,319.2 ms. This includes the five W339 tests,
the lowland vineyard and crop controls, and both shader budget checks.

### Wave 40 (W339), round 2 — distant summit albedo

The original ANGLE replay used all 129 vertices per side. In High the
tile worker actually samples 33 per side at L2 and 17 at L3. A base-only
request also omits the Landscape payload. I could reproduce those two
conditions in Node, but the architect's original screenshot does not
identify which path was active. The original upper colour depended on a
valid mask and three exact cover classes.

The pasture function and parcel hashes are unchanged. The high-elevation
finish now writes base diffuse colour after Ground and Landscape surface
operations, before snow and lighting. It needs no mask on base-only tiles
or above 1,200 m. With a mask, neutral lowland cells stay protected.
The existing tile-owned Ground material supplies the hook. The internal
helper bindUplandFrame(material, tile) returns a restore function or
undefined and sets the island frame while an unpainted tile is visible.
No new material, texture, program family, public API or rebake is needed.

The revised terrain pigment uses effective elevation 720–1,000 m for
olive heath and 1,500–1,710 m for dark and oxidised lava. Aspect, slope
and zone-space noise perturb both. Lower Azorean peaks get a partial or
full heath transition without a false lava cap. L0 instance probabilities
remain as in round 1. Radial noise darkens gullies. The approximate ring
uses the local Piquinho survey point and the [Natural Park's 550 m mean
diameter](https://parquesnaturais.azores.gov.pt/en/parques/5/geodiversidade).
It is a pigment approximation, not a surveyed crater mesh. The 2,048 m
High L3 vertex spacing cannot resolve an individual rim or narrow gullies.

Run `node --test test/landscape/azores-uplands.test.js` or
`node test/landscape/terrain-detail-angle.mjs --azores`. The latter now
uses buildTilePayload for High terrain, including the decimated grid,
and 128 px ground paint. Native L2 cover is expanded for the test. The
second readback offsets the crop to include the skyline and stores height
in alpha. The control removes only the final upland mix, keeping pasture.
The regression requires RGB distance >=45, green loss >=35 against
pasture and >=12 against the identical summit without the finish, plus
ordered green means. Readback is fixed-light terrain RGB on a 0–255 scale,
without atmospheric fog, post-processing, instances or browser capture.

| Pico replay | 350–650 m | 1,100–1,400 m | 1,900 m and up | Summit pixels | RGB distance |
|---|---|---|---|---:|---:|
| L2 | 68/80/48 | 36/39/22 | 26/22/20 | 797 | 76.89 |
| L2 base only | 82/87/56 | 36/39/22 | 26/22/20 | 797 | 93.04 |
| L3 | 65/77/46 | 36/41/24 | 28/27/23 | 351 | 66.32 |

Native ANGLE High on RTX 5080, 24 paired rounds, four frames per batch.
The seven targeted tests passed in 17,857.5 ms. Control/modified GPU p95
in ms was 0.070/0.071 for Pico, 0.068/0.069 for Corvo, 0.107/0.110 for
Flores and 0.126/0.128 for São Jorge. Paired p95 delta was +0.004 ms
at all four cameras, +0.003 ms for Pico base-only and +0.002 ms at L3.
The fragment audit recorded 77,067 characters, 24,199 tokens and two
loops. The architect still needs to check the integrated atmosphere.

Round 2 validation, Node 24.19.0 with a 4,096 MiB heap and serial tests:

- `node --test --test-concurrency=1 "test/landscape/**/*.js"` passed
  233/233 in 156,990.1 ms.
- Both isolated waterfront runs described above passed 7/7 in 116,262.3
  and 125,609.5 ms. Paired wall ratios ranged from 1.007 to 1.036 and
  from 0.951 to 1.022 against a7d71b8.
- One full run with the round 1 command took 1,978,193.6 ms. Of 3,213
  tests, 3,205 passed, six failed and two skipped. Failures were the dock
  building comparison, Ribeira (wall 1.074, CPU 1.072) and its parent,
  Fátima landmark IDs and two QA fake-browser startup diagnostics.
  The checkout changed during the run. No failures were in Landscape.
- Final recheck of azores-uplands.test.js, cover-compile.test.js and
  Ground terrain-shader.test.js passed 9/9 in 18,091.7 ms with identical
  colour measurements. Maximum paired GPU p95 was +0.057 ms on Flores
  and +0.005 ms on Pico. No browser launched and no tile data changed.

## Wave 40 (W357)

### Rural audit and scope

Ranked by visible simplification on approaches and over parcels at 300 m.
The regional references are the existing [research notes](RESEARCH.md)
(EDIA on Alqueva, INIAV on wheat and rice, IVV on trained vines, ICNF on
chestnut, SIARAM on hydrangea) and the existing planting tables, paddy
districts and Madeira bench profiles. Dimensions of new details are art
choices. No external data or fetched assets.

| Rank | Before | Opaque material change |
|---|---|---|
| 1 | Barrocal citrus, carob and dryland olive trees shared green stripes | Separate evergreen palettes, dark planting lines and filtered crown discs on the existing two-axis planting grid |
| 2 | Chestnut, pear, almond and fig belts lacked along-row breaks | Crop-specific tree spacing, seasonal crown radius and mean projected area at distance |
| 3 | Cereal drill disappeared from altitude | Paired 1.8 m wheelings at 18 m intervals, faded with the existing verge and footprint |
| 4 | Alentejo field walls had a yellow tint on regular courses | Warm dark schist, flatter courses and irregular bedding |
| 5 | Lowland grass inside mapped pasture had little intermediate structure | Cooler grazed patches between the fine blade and broad parcel scales in Minho, Beiras and the Azores |
| 6 | Sado and Mondego paddy banks bordered homogeneous beds | Wet inside furrow registered to the existing bank, with parcel-dependent bed colour |
| 7 | Minho and island walls had a uniform base | Dark damp foot on granite and basalt, uneven filtered courses on the distant solid wall |
| 8 | Maize blocks merged into continuous colour from above | Every eighth inter-row lane darkened, with seeded block variation |
| 9 | Non-Douro vine alleys read as uninterrupted soil | Seasonal green centres between rows, retaining the existing Douro branch |
| 10 | Madeira benches lacked a clear transition from basalt to crop | Damp toe on the uphill side of the riser |
| 11 | Hydrangea hedge foliage had little vertical contrast | Dark lower foliage and brighter tips below the existing blossoms |

Boundaries still follow clipped fields and mapped walls. The v10 3×3 L0
neighbourhoods around the Minho, Alentejo and São Miguel cameras contained
27 granite, 2,288 southern and 384 basalt wall segments respectively, plus
975 variant-3 scrub instances on São Miguel. The same check centred on
mainland (-91,-276) found 44,927 rice mask cells in the Sado and (-95,111)
only 23 in the Mondego. These are procedural classifications. A field
is not proof of irrigation. There is no pivot centre/radius in the cover
contract, so no artificial circles were placed. Mapped farm tracks are
Ground roads. The new wheelings are field surface detail only.

### Implementation and replay

No public API, instance buffer, geometry, placement, sampler, shader variant
or tile format change. The existing `patchLandscapeTerrain(shader, { snow,
...uniforms }, settled = false)` and `createScatterMaterial(ctx,
forestCrowns = true)` apply the finish. Repeated scalar literals are
interned at module load to stay within the terrain compiler budget. Shared
season, granite and detail code and Ground's branch markers stay intact.

- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357.json --fix --out test/landscape/w357-fixed.json` found 0/8 bad poses and moved none. Four views are 1.7 m above ground and four are 300 m above ground.
- `node --test test/landscape/rural.test.js` passed 8/8. The centre tiles retained 4,608 instances each except São Miguel (167) and Madeira (4,238). High used 0–6 draws and at most 149,994 triangles on these individual tiles. The tests compare repeated masks, groups and selected counts plus fixed v10 placement totals.
- `node test/landscape/rural-angle.mjs --median --long` uses the native ANGLE DLLs and the existing vineyard/canopy adapters. It requires the Git references used by the adapter and d885414 for the pre-polish materials. The same v10 High scatter plans, detail atlas and terrain grids feed both programs. Positions are relative to the camera. The nadir series targets the field centre 9 m north of eye views or 45 m north of aerial views. The full-frame metric counts pixels with any gamma-encoded RGB channel changing by at least 1/255 at 1280×720. This includes occlusion and background. Timings use 2560×1440, alternating pairs, six warmups and 24 measured batches of 16 frames. The adapter isolates landscape with simplified lighting, zero detail phase and square masks, without the full renderer or post-processing.

### Measurements

V10 centre cover and changed pixels (%) on RTX 5080, D3D11, High.
The first adapter trial inadvertently sampled the cover mask for close
detail. The figures below use the corrected detail atlas on texture unit 3.

| Region | Centre | QA view | 10 m | 50 m | 200 m |
|---|---|---:|---:|---:|---:|
| Minho | Maize | 46.396 | 94.593 | 95.730 | 46.972 |
| Trás-os-Montes | Almond | 15.804 | 25.033 | 22.311 | 14.936 |
| Beira Interior | Pear | 34.012 | 57.355 | 60.943 | 25.587 |
| Ribatejo | Rice | 63.421 | 93.334 | 94.939 | 66.263 |
| Alentejo | Wheat | 30.942 | 8.876 | 7.776 | 21.580 |
| Algarve | Orange | 25.660 | 30.798 | 29.129 | 21.614 |
| São Miguel | Pasture | 56.087 | 100.000 | 96.100 | 77.843 |
| Madeira | Banana poio | 0.786 | 0.070 | 2.140 | 0.836 |

These are whole-view changes. They do not measure quality or attribute
every pixel to a single feature. Madeira's toe is intentionally narrow.
The busiest baseline by median GPU p95 was Trás-os-Montes. During the
serial suite its p95 went from 0.804 to 0.864 ms (medians of three runs).
The paired-difference p95 was +0.276 ms, above +0.2 ms. The two statistics
are distinct because individual samples include scheduling variation.

After the full suite, a separate 16-frame run put Trás-os-Montes at
+0.112 ms paired p95. Algarve had the highest baseline (0.879 to
0.940 ms) and +0.291 ms paired p95. Beira reached +0.726 ms. To reduce
variance, `node test/landscape/rural-angle.mjs --median --batch64`
repeated all eight views three times with 64 draws of the whole frame per
batch. Pixel percentages were identical across all three experiments.
The busiest baseline was again Trás-os-Montes (0.798 to 0.852 ms p95).
Median paired p95 deltas in table order were +0.036, +0.070, +0.056,
+0.047, +0.067, +0.096, +0.094 and +0.027 ms. This meets +0.2 ms in
the longer batches. Short-batch tails remain noisy on this shared host.

- The initial parallel run exhausted memory. Serial Landscape ran 241 tests,
  239 passed and 2 failed in 647.56 s. Preserving shared pigment source and
  replacing obsolete pre-W195 byte equality on three deliberately modified
  surfaces with local contrast and mean-colour checks resolved both. Other
  controls retain byte equality. Crop and compile recheck passed 4/4 in
  64.84 s, including the native Douro readback with zero maximum flat-vine
  delta up to 300 m. The final combined Ground and Landscape compiler check
  passed 2/2. Landscape added 77,379 characters, 24,123 tokens and two loops.
  Settled Ground used 116,841 characters and 14 loops.
- Two separate `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  runs passed 7/7 each in 264.04 s and 249.00 s under load.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`:
  3,533 tests, 3,525 passed, 6 failed, 2 skipped in 4,966.59 s. Ribeira
  (wall ratio 1.156, CPU 1.046) and its parent failed. Isolated Ribeira
  wall ratios were 1.026 and 1.012. Cabo Girão cliff preparation measured
  61.18 ms p95 against 55 ms. Three QA fake-browser tests encountered the
  Windows UserDataDir policy check. No change to those paths or budgets.
- Final standalone `node --test --test-concurrency=1 "test/landscape/*.js"`
  passed 241/241 in 382.26 s, including Cabo Girão, forest, crop and batch checks.

### Integration requests

None. No rebake, enum changes, browser or commit.

### Round 2

- Removed the circular orchard floor term entirely. The controls at Alcaide
  and Poço Fundo sample pear and citrus cover. Native montado has no separate
  disc term. The row tint and seasonal floor colour remain.
- São Miguel retains the original pasture camera unchanged. Cut grass follows
  parcel-specific swathes. Flowering hedges vary in height and show filtered
  blue and lavender clusters. One in five eligible field IDs selects a
  cryptomeria screen on runs of at least 19 m between 50 and 850 m elevation,
  with low hydrangeas at each end. The nearest screen found was about 571 m
  from the original pose, so three additional views isolate flowers, trees
  and basalt. Mapped walls take precedence.
- Madeira poios use a raised masonry lip, closed returns and a level tread
  (14 triangles). Minho ramadas use granite posts, crossbars, two rails and
  three foliage lobes (90 triangles). The same trellis serves Madeira.
  Regional wall colours, crests and damp feet distinguish granite, basalt and
  schist. The existing near stone LOD now also serves Alentejo and Algarve.
- Alentejo gets at most one inferred 9.2 m threshing floor per tile. The
  worker trades one wheat cluster for a paved court on a clear grass shoulder
  near a farm, testing 49 elevations with less than 0.41 m total relief.
  The staggered slabs meet the skirt directly. Nine eligible tiles were found
  in a 15 by 15 sample around mainland L0 (40, -353). These sites are procedural.
- Almond, carob and olive groves on sloping barrocal ground have filtered
  limestone contour edges and recessed joints in the opaque surface shader.
  They do not change terrain elevation or collision. No new overlay, tile
  format, rebake, browser or commit.

#### Evidence

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r2.json --fix --out test/landscape/r2-poses.json`
returned 14 unchanged poses. [Offscreen comparison](../../test/landscape/rural-r2.png)
shows R1 left and R2 right in camera order. Reproduce with
`node test/landscape/rural-angle.mjs --round2 --proof --median --batch64`.
The adapter reconstructs the approved uncommitted R1 from 388fd29 and
`rural-r1.json` in memory. Each arm uses its own worker, models, scatter
plan and shaders on the same decoded tiles. Lighting is simplified and
the sky is black. Other game layers are omitted.

Percentages count full-frame pixels where any RGB channel changed by at
least 1/255 at 1280 × 720, including surrounding vegetation and LOD changes.
The three vertical views centre on the feature along the QA heading.
GPU times use High on RTX 5080, ANGLE D3D11 at 2560 × 1440, six warmups,
24 alternating pairs of 64 draws per arm and three runs. The last column
reports the median of the three paired p95 deltas in ms.

| Camera | QA % | 10 m % | 50 m % | 200 m % | Δ p95 ms |
|---|---:|---:|---:|---:|---:|
| alcaide-orchard | 66.062 | 85.445 | 86.656 | 30.020 | 0.012 |
| poco-fundo-citrus | 64.268 | 72.223 | 72.023 | 33.394 | 0.010 |
| sao-miguel-pastures | 56.127 | 100.000 | 96.100 | 77.843 | 0.113 |
| sao-miguel-hydrangea | 59.665 | 100.000 | 84.554 | 72.561 | 0.102 |
| sao-miguel-windbreak | 58.669 | 95.930 | 83.827 | 78.762 | 0.238 |
| sao-miguel-basalt | 69.125 | 100.000 | 100.000 | 93.655 | 0.088 |
| madeira-risers | 22.787 | 9.182 | 13.546 | 4.157 | 0.032 |
| minho-granite | 13.471 | 5.457 | 3.892 | 7.707 | 0.041 |
| minho-ramada | 11.334 | 11.221 | 9.755 | 4.200 | 0.009 |
| alentejo-schist | 15.524 | 13.944 | 3.918 | 5.115 | 0.052 |
| alentejo-eira | 21.301 | 28.423 | 11.284 | 33.147 | 0.042 |
| barrocal-almond | 70.688 | 82.888 | 81.963 | 86.681 | 0.129 |
| barrocal-carob | 64.944 | 66.250 | 78.045 | 51.060 | 0.166 |
| barrocal-olive | 67.222 | 83.082 | 81.031 | 58.361 | 0.125 |

Madeira was busiest by median baseline p95 (1.195 to 1.089 ms).
The paired p95 change of +0.032 ms meets the +0.2 ms requirement there.
The additional windbreak camera exceeded that threshold on paired tails
(+0.238, +0.082 and +0.278 ms). Its median absolute p95 rose from 0.519 to
0.649 ms, with 43,736 to 62,528 triangles and five to six scatter draws.
GPU measurements varied under shared load.

#### Validation

- The 14 v10 focus tiles preserve R1 placement counts, including the
  converted hedge and eira slots. The deterministic checks also verify
  the target type, 4,608 placement cap, 25 draws and 150,000 High triangles.
  Visible instances can change with the LOD budget.
- Initial serial Landscape run passed 254/258 in 300.76 s. The Arrábida
  compile caught a reserved GLSL identifier. The Azores preview caught a
  missing hedge shoulder. Both passed separately after correction.
  The historical vineyard replay now matches changed Azorean hedge slots
  once by position and bearing and still compares other records exactly.
  The Pico and Madeira real tiles retain byte equality. Rural R2 and
  vineyard tests passed 22/22. Cabo Girão measured 73.94 ms against 55 ms.
- The two isolated v7 waterfront runs passed 5/7 in 184.22 s and 7/7 in
  178.95 s. Ribeira and its parent failed in the first run. Wall and CPU
  ratios were 1.137 and 1.082, then 1.050 and 1.094.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  ran 3,617 tests in 3,918.84 s. 3,608 passed, seven failed and two skipped.
  The corrected Landscape cases and all 17 R2 tests passed. Failures were
  Ribeira (wall 1.152, CPU 1.113), Cais do Sodré (1.082, 1.083), their
  parent, Cabo Girão (70.87 ms p95), Props Pico L1 (25.88 ms p90), a QA
  fake-browser hand-off assertion blocked by the Windows UserDataDir
  policy check and dense tile decoding (15.963 ms p95). A serial recheck
  of the three compute benchmarks passed Pico (13.15 ms p90). Cabo Girão
  (55.03 ms p95) and dense decoding (37.686 ms p95) still exceeded budget.
  Those implementations and thresholds were left unchanged.

### Round 3

All 11 views target decoded mainland v10 parcels. Landscape already owns
the `COVER.SALT` mask, pond dimensions and seasonal salt mounds. This pass
changes opaque terrain and instanced materials. It adds no placements,
meshes, texture units, network calls or collision changes.

- Vinho Verde uses the tall trellises and bardos, with greener alleys and
  broken leaf colour. Bairrada keeps pale soil between low rows. Alentejo
  uses warmer earth and darker planting lines. These are cover and biome
  rules, so Bairrada uses the general low-vine treatment outside the south.
  The Douro terrain branch is unchanged. The local leaf finish is shared
  by ordinary vine meshes, separate from the trained Douro row model.
- Cork montado uses irregular, world-anchored cistus patches with a
  finer filtered twig and flower pattern over grazed grass. This is
  ground relief and pigment, without shrub collision or circular tree bases.
- Eucalyptus crowns narrow across the existing rows. Every twelfth
  inter-row gap has a roughly 4 m bare-earth track with wheel marks.
  The test checks the camera centre and every plantation stem on the
  focus tile against the same 84 m period. The tracks are procedural.
- The Ribatejo and Sado paddies retain their flood calendar, unplanted
  banks and drainage channels. Vegetation, surface variation and angle
  modulate the wet reflection. Raised-looking bunds use the terrain
  normal and pigment. Aveiro, Figueira and Castro Marim share brine
  reflections, pale crystallisation rims and raked mound surfaces.
  More concentrated ponds retain more of their underlying colour.
- Algarve citrus has reddish alleys, shaded planting strips, deep green
  crowns and filtered spring blossom and winter fruit. Fruit and flowers
  share one spatial hash. Neither uses a transparent layer.

#### Reproduction and limits

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r3.json --fix --out test/landscape/r3-poses-final.json`
returned the 11 original poses unchanged, including the over-water
Castro Marim view. [Offscreen R2 and R3 comparison](../../test/landscape/rural-r3.png)
shows the views in JSON order, R2 on the left. Reproduce with
`node test/landscape/rural-angle.mjs --round3 --proof --median --batch64`.
The verified `rural-r2.json` hunks reconstruct the R2 material from
3878cc6 in memory. Both sides use the same R2 worker and geometry.
The native adapter uses lit mode 4 for both sides because mode 0
returns before the opaque reflection. It uses the dated sun direction
and fixed clear-sky lighting, with no sky pass or unrelated game layers.
The black background is outside the rendered terrain.

The four percentage columns count full-frame pixels changed by at
least 1/255 in any display RGB channel at 1280 × 720. QA uses the
camera pose. The other views look straight down at the focus from
10, 50 and 200 m. Changes include the surrounding land and vegetation.
High timings use ANGLE D3D11 on RTX 5080 at 2560 × 1440, six warmups,
24 alternating pairs of 64 draws and three runs. All times are in ms.
The last three columns are medians of the two absolute p95 measurements
and of the paired p95 difference, respectively.

| Camera | QA % | 10 m % | 50 m % | 200 m % | R2 p95 | R3 p95 | Paired Δ p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| vinho-verde | 88.017 | 98.059 | 78.778 | 26.239 | 0.757 | 0.775 | 0.026 |
| bairrada | 83.803 | 98.721 | 74.317 | 65.416 | 0.573 | 0.584 | 0.023 |
| alentejo-vineyard | 72.047 | 97.526 | 81.686 | 33.211 | 0.572 | 0.554 | 0.002 |
| montado | 82.762 | 59.115 | 61.058 | 47.365 | 0.45 | 0.475 | 0.049 |
| eucalyptus | 75.592 | 11.998 | 75.130 | 3.129 | 0.957 | 0.901 | -0.036 |
| ribatejo-rice | 70.655 | 98.915 | 83.676 | 53.358 | 0.348 | 0.341 | 0.000 |
| sado-rice | 62.555 | 99.753 | 79.026 | 37.884 | 0.458 | 0.441 | -0.001 |
| aveiro-salt | 64.350 | 99.229 | 79.534 | 29.737 | 0.27 | 0.273 | 0.028 |
| figueira-salt | 86.658 | 99.634 | 99.372 | 63.621 | 0.3 | 0.304 | 0.015 |
| castro-marim-salt | 74.491 | 99.693 | 87.082 | 45.502 | 0.28 | 0.281 | 0.030 |
| algarve-orange | 91.166 | 99.577 | 90.592 | 21.378 | 0.886 | 0.9 | 0.051 |

The busiest final baseline was eucalyptus. The paired change there was
−0.036 ms, within +0.2 ms. The largest increase was +0.051 ms in citrus.
An earlier run under load before sharing the fruit and blossom calculation
had +0.356 ms paired p95 in citrus. Its R2 p95 varied from 1.266 to 3.538 ms.
The final run followed the full suite. The host load also changed, so the
difference between experiments cannot be attributed to the shader alone.
All 44 pairs had identical scatter triangle and draw counts. Peak High
use was 150,000 triangles and eight draws.

#### Checks

- R3 tests passed 12/12. Each target has its expected mask class, model
  count and total placements. Repeated builds match on masks and groups.
  The crop readback retains exact comparisons on untouched controls and
  checks montado contrast and mean drift alongside other changed surfaces.
  The Douro seasonal, road and near handoff checks passed.
- Compact decimal and numeric argument formatting preserves the shared
  shader chunks. Ground and Landscape source checks passed 2/2. Landscape
  added 77,163 characters, 24,147 tokens and two loops. Settled Ground used
  116,625 characters and 14 loops.
- `node --test --test-concurrency=1 "test/landscape/*.js"` passed 269/270
  in 721.08 s. Cabo Girão cliff preparation measured 75.94 ms against 55 ms.
- The two isolated `v7 waterfront terrain` runs passed 4/7 in 305.08 s
  and 2/7 in 387.32 s. Ribeira, Aveiro and the parent failed both times.
  Ribeira das Naus and Cais do Sodré also failed the second run.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  ran 3,690 tests in 6,695.68 s. 3,681 passed, seven failed and two skipped.
  Failures were the historic Porto GLES timeout, Ribeira (wall 1.079, CPU
  1.072) and its parent, Cabo Girão (71.64 ms p95), Props Pasture L1
  (26.96 ms p90), a QA fake-browser timeout assertion blocked by the
  Windows UserDataDir policy check, and dense decoding (18.705 ms p95).
  A separate serial recheck passed 4/4 for Porto, Cabo Girão (25.92 ms),
  Pasture L1 (10.58 ms) and dense decoding (7.973 ms). Waterfront and the
  policy check remain unresolved. No thresholds changed.

No integration requests. No browser, rebake or commit.

### Round 4

#### Architect follow-ups

- Lordelo and Paços de Ferreira have 8,241 and 13,388 residential samples
  respectively in their central 128 × 128 v10 tiles. The old neutral
  surface covered much of the open ground. In the Minho biome between
  41.08–41.56 N and 8.58–8.08 W, the worker now shades exposed residential,
  built-up and default gaps as grazing parcels. World coordinates stagger
  the parcels across tile boundaries. The L0 exclusion mask uses mapped
  roads, trees, building bounds and explicit area rings. Quarries and
  mapped construction or brownfield surfaces keep their own treatment.
  The original LC byte survives. Where v10 omits a tag it cannot be
  recovered. Low-detail tiles have less obstacle information.
- Minho maize rows have green inter-row soil. Vines follow the inside
  edges of mapped fields and continuous crop boundaries in raster-only
  farmland. Cameras use absolute `h`. Lordelo is at 498.678 m and Paços at
  605.654 m, both 300 m above the local terrain sample.
- The former Alentejo court is gone. A rural house on its own no longer
  qualifies. An agricultural building or named monte, quinta or herdade
  with nearby wheat supplies the wall and orientation for an inferred yard.
  A candidate must clear the sampled surface, other buildings, roads,
  mapped trees and scatter. The raised 8 × 6.7 m swept stone surface
  has a continuous skirt and a 10.5–13 cm stone kerb. The shared mesh
  has 122 triangles, down from 134. Its rim also serves northern eiras.
  The reference farm at mainland L0 (35, −365) has the court centre
  15.00 m from an agricultural wall and 0.263 m above the centre terrain.
  The former site at (33, −353) remains a negative control.

#### Regional work and limitations

- Douro hedges and Trás-os-Montes stone boundaries follow parcels or
  continuous raster edges. Serra da Estrela has granite walls and
  differentiated upland pasture. Chestnut foliage has new light and shade.
- The Fundão belt uses cherry blossom before full leaf-out for unlabelled
  pear and chestnut fallback records. Explicit species hints take priority.
  Olive and Rocha pear foliage use different crown tones and fine detail.
- In the lezíria, mapped drains and canals guide mixed lines of slender
  poplars and lower spreading willows. Oeste can infer a tunnel on small
  unlabelled, level farm parcels after checking its footprint. The opaque
  roof carries the ribs directly, replacing detached geometry. Inferred
  crops, yards and tunnels are visual approximations, not survey data.
- The worker exchanges existing records one for one, with at most 96
  exchanges for field edges and tunnels per tile. The new scatter
  variants are internal. No change to tile encoding or placement caps.

#### Evidence

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r4.json --fix --out test/landscape/r4-final-poses.json`
returned all 14 poses unchanged. [Offscreen comparison](../../test/landscape/rural-r4.png)
shows R3 left and R4 right in JSON order. The lit Landscape-only pass
omits buildings, roads, props and sky. The farm relationship and cleared
urban gaps are checked against the decoded data. The neutral background
in this adapter cannot reproduce the full client's ground bitmap.

`node test/landscape/rural-angle.mjs --round4 --proof --median --batch64`
reconstructs R3 from 0b3355f and the verified `rural-r3.json` hunks.
Both arms render their own terrain masks, worker output and models.
QA and nadir views at 10, 50 and 200 m count the percentage of the
1280 × 720 frame with at least one display RGB channel changing by
1/255 or more. This includes neighbouring features and LOD changes.
High timings use ANGLE D3D11 on RTX 5080 at 2560 × 1440, six warmups,
24 alternating pairs of 64 draws and three runs. Last columns are
median absolute p95 per arm and median paired p95 change in ms.

| Camera | QA % | 10 m % | 50 m % | 200 m % | R3 p95 | R4 p95 | Paired Δ p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| lordelo | 41.617 | 99.900 | 27.814 | 39.770 | 0.538 | 0.391 | 0.162 |
| pacos-de-ferreira | 39.181 | 99.760 | 39.200 | 31.014 | 0.307 | 0.306 | 0.114 |
| former-eira | 14.105 | 28.375 | 1.507 | 3.183 | 0.775 | 0.757 | 0.165 |
| monte-eira | 8.017 | 21.344 | 0.801 | 1.358 | 0.45 | 0.488 | 0.080 |
| sousa-ramada | 88.975 | 96.080 | 89.420 | 67.641 | 0.469 | 0.572 | 0.255 |
| douro-hedge | 2.313 | 5.836 | 1.288 | 0.267 | 0.835 | 0.992 | 0.104 |
| tras-os-montes-wall | 4.777 | 2.188 | 0.727 | 3.208 | 0.771 | 0.861 | 0.144 |
| souto | 31.794 | 79.650 | 24.000 | 3.238 | 0.911 | 0.795 | 0.118 |
| fundao-cherry | 10.270 | 7.774 | 4.121 | 3.228 | 0.825 | 0.755 | 0.081 |
| beira-olive | 23.383 | 20.277 | 20.508 | 10.432 | 0.813 | 0.855 | 0.164 |
| leziria-ditch | 8.273 | 38.965 | 2.254 | 0.822 | 0.577 | 0.601 | 0.157 |
| oeste-rocha | 16.475 | 8.886 | 5.937 | 3.532 | 0.751 | 0.771 | 0.110 |
| oeste-greenhouses | 5.903 | 54.919 | 2.167 | 0.126 | 0.622 | 0.664 | 0.079 |
| estrela-pasture | 47.999 | 42.194 | 52.694 | 24.946 | 0.609 | 0.531 | 0.074 |

The souto had the highest reference p95. Its paired change of +0.118 ms
meets the +0.2 ms requirement there. The additional Sousa trellis view
exceeded that threshold at +0.255 ms. Peak scatter across 56 pairs was
150,000 triangles and ten draws. Visibility and batch composition changed
in 36 pairs. The 14 focus tile placement totals match the R3 worker.

#### Validation

- The combined R2–R4 rural and source-budget run passed 47/47, including
  16 new tests. Landscape used 75,237 added characters, 24,197 tokens
  and two loops. Settled Ground used 116,632 characters and 14 loops.
  The token budget has only three tokens of headroom.
- Serial Landscape passed 285/286 in 662.34 s. Cabo Girão cliff
  preparation measured 76.58 ms p95 against 55 ms.
- The two isolated v7 waterfront runs passed 3/7 in 253.48 s and 2/7
  in 183.70 s. Ribeira das Naus, Cais do Sodré, Aveiro and the parent
  failed both runs. Ribeira failed the second run.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  ran 3,767 tests in 4,933.21 s. 3,752 passed, 13 failed and two skipped.
  All 16 R4 tests passed. Failures included all five waterfront controls
  and their parent, dense Ground (31.25 ms CPU p95), Cabo Girão (99.19 ms
  p95), dense Props (26.66 ms median), Pasture L1 (72.82 ms p90), dense
  decoding (16.933 ms p95) and two fake-browser QA assertions blocked by
  the Windows UserDataDir policy check.
- A separate serial recheck passed Pasture L1 (12.97 ms p90) and dense
  decoding (7.655 ms p95). Dense Ground (31.25 ms), Cabo Girão (80.68 ms)
  and dense Props (15.58 ms) still exceeded budget. No limits changed.

No integration requests. No browser, rebake or commit.

### Round 5

#### Changes and limits

- Saltworks first. Removed per-pan hashes and the white rims. Brine now
  shifts from grey-blue to a faint blush over multiple pans. The surface
  uses the existing depth-writing wet pass with low roughness, stronger
  solar specular and view-dependent sky reflection. The dry brown-grey
  banks are about 0.9 m wide. White heaps grow seasonally at crossings.
  A flat, unobstructed crossing can exchange a heap for one timber shed
  per working tile with at least twelve heaps. Its pitched roof reuses
  the tunnel mesh with a different vertex profile and plank finish.
  These are inferred locations. Water follows the DEM and does not
  reflect individual nearby objects.
- Douro uses the existing contour benches. Stronger split-schist shading
  and green rows keep the approved near ground and handoff. No quinta
  buildings were added. Madeira has deeper basalt toes and broader coping.
  Barrocal orchards have a wider limestone lip and darker uphill joint.
- Azorean paddocks gain more variation between parcels. Keep contiguous
  hydrangea runs out to 495 m at High, with brighter heads and a graded
  basalt base charged to the wall draw inside the triangle cap.
- In Alentejo a stable subset of unnamed cereal parcels rests as dry
  grass and stubble. The test tile has 858 resting cells. Isolated
  holm oaks reuse wheat slots away from edges and obstacles. The worker
  totals at the eight targets match R4. Inferred crops and trees are
  illustrative. No new tile fields, external assets or dependencies.

#### Evidence

All eight absolute-altitude poses in `tools/qa/cameras/polish-w357-r5.json`
passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r5.json --fix --out test/landscape/r5-final-poses.json`.
The salt cameras are 19 m above terrain, Douro 41 m and the other four
300 m. The 10/50/200 m diagnostics look down at the target along the
same heading.

`node test/landscape/rural-angle.mjs --round5 --proof --median --batch64`
replays the verified R4 hunks in `rural-r4.json` over `11b452a`.
[Comparison](../../test/landscape/rural-r5.png) in JSON order, R4 left,
R5 right. [Full static scene frames](../../test/landscape/rural-r5/)
use the same depth buffer for terrain, High scatter, water, areas, roads,
buildings and props. The native adapter uses a 4 m terrain grid, a
simplified palette and lighting, distant prop meshes within 550 m and
a constant sky. No live traffic, browser post-processing, shadow maps
or dynamic ocean. The other three views isolate Landscape. Percentages
count full 1280 × 720 pixels changing by at least 1/255 in any RGB channel.
Timing columns are median p95 GPU milliseconds across three High runs
at 2560 × 1440, RTX 5080 D3D11 ANGLE, six warm-ups, 24 alternating pairs
of 64 draws per arm. The last column uses paired differences.

| Camera | Full % | 10 m % | 50 m % | 200 m % | R4 p95 | R5 p95 | Paired Δ p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Aveiro | 71.481 | 100.000 | 96.111 | 44.832 | 2.576 | 3.711 | 2.236 |
| Figueira | 59.671 | 92.241 | 54.214 | 59.797 | 2.882 | 2.083 | 1.133 |
| Castro Marim | 75.863 | 99.996 | 97.094 | 47.761 | 2.109 | 1.567 | 0.724 |
| Douro | 8.797 | 3.266 | 4.696 | 2.036 | 3.155 | 4.253 | 2.150 |
| São Miguel | 34.094 | 53.425 | 44.478 | 39.177 | 3.026 | 2.716 | 0.820 |
| Barrocal | 12.691 | 14.286 | 11.657 | 10.449 | 4.770 | 4.639 | 1.301 |
| Alentejo | 60.015 | 99.969 | 100.000 | 81.103 | 2.540 | 2.501 | 0.608 |
| Madeira | 3.021 | 6.649 | 6.961 | 4.884 | 3.682 | 3.584 | 1.218 |

Peak scatter was 149,999 triangles and ten draws across 32 pairs.
Barrocal had the highest reference p95. Although absolute p95 fell
by 0.131 ms, paired p95 exceeded the +0.2 ms limit in this run.
The reference p95 varied from 4.607 to 11.662 ms between runs.

A separate `--round5 --only=barrocal-almond-r5 --median --batch64`
run after the suite gave +1.320 ms paired. Adding `--interleave`
(16 alternating four-frame blocks per arm per pair) gave +0.225 ms.
Keeping the original contiguous batches and adding `--landscape-only`
instead gave 0.976 → 1.042 ms, paired +0.079 ms. The module meets the
target in isolation. Full-scene paired timing remains above budget.

#### Validation

- Initial serial Landscape suite, 291/294 passed. Restored the Douro
  near terrain, the unseeded pasture tone and the v8 salt heap records
  (scaling now happens in the vertex shader). A serial recheck of
  crop-season, marsh, rural-r5, cover-compile and terrain-shader passed
  21/21, including the two affected regression tests. The remaining
  failure was Cabo Girão cliff preparation, 167.06 ms p95 vs 55 ms.
  Terrain additions use 24,161 tokens and two loops. Composed source
  peaked at 116,657 characters.
- Two additional serial v7 waterfront checks failed at Cais do Sodré
  both times and Ribeira das Naus on the second pass.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
  3,845 tests in 5,381.86 s, 3,832 passed, 11 failed, two skipped.
  Landscape passed including Cabo Girão and all eight new tests. The
  failures were four Buildings GLES PowerShell timeouts, three Ground
  waterfront ratios (Ribeira, Ribeira das Naus, Cais do Sodré) and their
  parent, Ocean Belém lamp selection, Props Pasture L0 and a fake-browser
  startup assertion blocked by the Windows UserDataDir policy check.
  A targeted repeat passed Ocean and Props. The four timeouts persisted.

No browser, rebake or commit. No integration requests.

### Round 6

#### Follow-up and regional changes

- Kept the Barrocal R5 view as a full-scene control. Skip grain sampling
  once the pixel footprint has filtered it out, rock evaluation at zero
  rock weight, and high-frequency foliage work when its contribution
  has faded. The native adapter now rejects off-camera static props
  with a conservative transformed bounding sphere in both arms. This
  last change affects proof overhead only.
- Lordelo uses 233 m absolute altitude. Minho meadow colours vary by
  parcel from muted brassica green through meadow to resting stubble.
  Removed the mowing pattern there, toned down maize soil, and traced
  long field boundaries with graded granite walls and hedges. Paços
  retains its R4 300 m pose and mapped walls. It has only five wall
  records on the target tile and no crop slots to exchange.
- Centro plantations use shorter edge trees and narrower crowns on the
  sides of fire lanes. Both pine and eucalyptus use a half-row offset
  every twelve rows. Distant crowns taper back from the same lane.
  These are inferred forestry clearances. Charred colours require
  explicit burn evidence. Neither plantation target supplied any.
- Alentejo canopy closure follows the density field already used to
  admit stems. Holm oaks have lower, cooler crowns and cork oaks are
  taller and warmer. Fixed stem counts preserve existing clearances.
- On mapped mainland rivers, use water polygon shores where a river
  runs through them and offsets from the open line for narrow reaches.
  Reject wet centres, steep slopes and occupied cells. Willow and
  poplar groups share the same bounded exchange as valley walls, at
  most 128 slots and one fifth of available wheat and maize placements.
  No extra records or changes to the tile format. Coverage is limited
  in woodland, rice-only or built-up tiles without eligible donors.

#### Evidence

All ten poses passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r6.json --fix --out test/landscape/r6-final-poses.json`.
[Comparison](../../test/landscape/rural-r6.png) in JSON order, R5 left,
R6 right. [Full static scene frames](../../test/landscape/rural-r6/)
use native ANGLE with the same simplified non-Landscape materials and
lighting as R5. One full scene per pose includes roads, buildings,
water, props, areas, terrain and scatter. The three diagnostics isolate
Landscape looking down at the focus, 10, 50 and 200 m above ground.

`node test/landscape/rural-angle.mjs --round6 --proof --batch64 --interleave --median`
reconstructs R5 from verified hunks over `583ec99`. Percentages count
1280 × 720 pixels changing by at least 1/255 in any RGB channel. GPU
times are indicative on the shared machine, in ms at 2560 × 1440 High,
RTX 5080 D3D11 ANGLE. Three runs, six warm-ups, 24 pairs each with 16
alternating four-frame blocks per arm. Table shows medians of p95s.

| Camera | Full % | 10 m % | 50 m % | 200 m % | R5 p95 | R6 p95 | Paired Δ p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Lordelo | 24.716 | 99.803 | 61.955 | 58.083 | 1.617 | 1.836 | 0.292 |
| Paços de Ferreira | 37.056 | 99.759 | 39.103 | 30.998 | 1.899 | 1.726 | 0.490 |
| Pinhal Interior | 31.640 | 10.867 | 9.272 | 43.499 | 2.567 | 2.397 | 0.203 |
| Serra da Lousã | 25.786 | 81.150 | 40.141 | 45.670 | 3.158 | 3.219 | 0.070 |
| Montemor | 12.182 | 99.179 | 11.241 | 10.213 | 1.418 | 1.601 | 0.271 |
| Évora | 6.128 | 15.487 | 11.828 | 7.424 | 1.484 | 1.350 | 0.338 |
| Mondego | 0.821 | 54.260 | 2.740 | 0.151 | 2.534 | 2.435 | 0.198 |
| Sorraia | 1.114 | 98.401 | 1.600 | 0.358 | 1.833 | 1.688 | 0.350 |
| Arouce | 7.141 | 73.818 | 8.333 | 1.663 | 2.042 | 2.602 | 0.409 |
| Barrocal control | 0.000 | 0.000 | 0.000 | 0.000 | 2.745 | 2.260 | 0.137 |

The busiest reference view (Lousã) and the previous Barrocal control
both met the +0.2 ms paired p95 target in the final three-run comparison.
Seven other views exceeded that threshold. A prior single pass gave
+0.514 ms for Lousã and +0.504 ms for Barrocal, so timing on this
machine is not a reliable estimate of a small GPU change. The comparison
is R6 vs R5, not a cumulative R6 vs R4 benchmark. The static scene
adapter and camera frustum are identical in both arms. Peak scatter
across the 40 pairs was 150,000 triangles and eleven draws. No change
to the placement totals of the ten focus tiles.

#### Validation

- All eleven R6 tests passed. The first module run also saw a
  concurrent change to the cliff shader, taking the combined cost to
  24,402 tokens. The rural shader emitter now uses equivalent GLSL
  exponent literals for integer-valued floats. Expanding those 215
  literals back to decimal notation reproduced the proof shader source
  exactly. No limits changed. Final combined cost 23,972 tokens and
  two loops, composed terrain 116,559 characters.
- Final `node --test --test-concurrency=1 "test/landscape/*.js" test/ground/terrain-shader.test.js`
  with `NODE_OPTIONS=--max-old-space-size=4096` passed 310 of 311 in
  510.37 s. The four coastal shard comparisons that failed in the first
  run passed in this run. The only remaining failure was an ArrayBuffer
  allocation error in the coastal cliff test. An unmodified standalone
  `node --test test/landscape/berlenga-beach.test.js` then passed.
- Per architect override no full suite, waterfront or dense benchmarks.
  No browser, rebake or commit.

### Round 7

**Salt pans and public gardens**

- Salt-stage colours use the existing pond coordinates. Each pan has an individual seed and a weaker shared evaporation stage across four neighbours. Feeder water varies from green to ochre, with warmer salmon crystallisers in harvest season. These are visual inferences at all three salinas, not a survey of water chemistry. Dikes, white heaps and huts retain their R6 geometry. Salt roughness now tends towards 0.64, the reflected highlight is narrower in angular extent than the old two-term glint and the reflection retains more of the brine tint. Rice still uses 0.095.
- L0 garden coverage requires both a named park polygon and baked park landcover. Paths and ponds use existing ground geometry only. Beds follow walk tangents and mapped garden areas, with three flower colours. Walks, mapped trees, buildings and shores constrain planting. Nested woodland retains trees without flowers. The denser mapped tree inventory at Cristal gets less infill than the woods at Serralves. Individual planting positions and species are illustrative. Fine edges still inherit the 4 m cover resolution.
- The worker writes garden markers to existing grass mask channels and supplies mapped tree coordinates for the prop filter. On tile admission the plugin replaces synthetic tree filler in those cells, retaining mapped trees. It expands up to 540 render instances inside the remaining 4,608 ceiling. Existing worker placement counts are unchanged. Reused opaque models use variants 45–49. High thinning ranges are 60–160 m for beds and 125–325 m for trees. The Coimbra QA scatter plan fell from 121,497 triangles in the intermediate version to 65,868.

**Evidence**

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r7.json --fix --out test/landscape/r7-poses.json` found no bad poses and moved none. The three salt views reuse R5 absolute altitudes. The five park views are about 30 m above local terrain.

`node test/landscape/rural-angle.mjs --round7 --proof` compares the R6 working tree reconstructed from a35b1ce and rural-r6.json with R7 in native ANGLE High. [Comparison](../../test/landscape/r7/comparison.png) in camera order, R6 left and R7 right. [Eight full static scene captures](../../test/landscape/r7/) at 1280 × 720 include areas, roads, water, buildings and props, with tree filtering per arm. Other modules use approximate static shading. No live sky or traffic. Nadir diagnostics isolate landscape at the target. Each percentage counts pixels with at least one absolute RGB channel change of 1/255 or more, including lawn colour changes. The final explicit salt roughness branch is equivalent to the conditional expression used for capture.

| Camera | Full % | 10 m % | 50 m % | 200 m % | Full scatter tris / draws | Paired GPU delta p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Aveiro | 65.213 | 81.750 | 87.608 | 40.763 | 2704 / 5 | +0.014 / +0.510 |
| Figueira | 54.284 | 73.927 | 49.428 | 54.511 | 9128 / 3 | +0.008 / +0.040 |
| Castro Marim | 67.362 | 82.990 | 87.604 | 43.329 | 7164 / 5 | +0.010 / +0.125 |
| Estrela | 75.325 | 100.000 | 91.299 | 30.120 | 23925 / 6 | −0.004 / +0.789 |
| Gulbenkian | 69.607 | 92.177 | 84.663 | 48.885 | 19071 / 6 | −0.034 / +0.250 |
| Palácio de Cristal | 46.916 | 83.350 | 81.347 | 32.805 | 21511 / 7 | +0.017 / +0.848 |
| Serralves | 71.633 | 89.835 | 69.394 | 45.109 | 53469 / 6 | +0.241 / +0.612 |
| Coimbra | 88.348 | 100.000 | 100.000 | 52.005 | 65868 / 8 | +0.080 / +0.961 |

The automatic proof timers on the shared machine exceed the +0.2 ms paired p95 target on six views. The busiest scatter plan is Coimbra. Its full-scene p95 moved from 2.237 to 2.397 ms, but its paired p95 was +0.961 ms. Performance acceptance remains open for the architect's quiet-machine run.

**Checks**

- Module run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/landscape/*.js" test/ground/terrain-shader.test.js` passed 309/311 in 381.81 s. Both failures were the same shader source assertion via render.js and index.js. Preserved the original 0.34 fallback expression in a separate branch. Both invocations then passed with `--test-name-pattern="engine worker transfers"`.
- Final targeted run of render.js, rural-r7.test.js, cover-compile.test.js and ground/terrain-shader.test.js passed 22/22 including nine new tests. The initial module run preceded the final woodland and distance adjustments. The focused run covers both, including mapped-water exclusions, deterministic counts and High selection. Landscape adds 24,121 tokens and two loops. Composed terrain reaches 116,956 characters of 117,000.
- No full suite, waterfront or dense benchmark, browser, rebake or commit.

### Round 8

**Backshores, maritime pines and salt marsh**

- Mapped sand and beach surfaces, shore geometry, channel paths and water remain unchanged. The new L0 planting list uses baked dune, scrub and pine cells and excludes obstacles, steep or low ground and the first six 4 m cells around mapped water in the tile. On mapped beach polygons the additional plants require at least ten cells of water clearance, elevation of 3.2 m and scrub or pine within four cells. These habitat rules infer a backshore from the available raster and polygons. They do not locate individual plants or reconstruct tides.
- Wind-bent marram (estorno) uses drifts of three to five opaque tufts with dark bases and straw tips. Low evergreen scrub fills some gaps. Pine rows retain their roots and species. The first 88 m beside sand get shorter and more asymmetric with exposure, tapering the effect between 30 and 45 m elevation. This affects both the individual trees and the more distant crowns. Distances are tile-local, so edges spanning a tile boundary may receive less detail.
- In the Aveiro and Formosa lagoon regions only, the existing tidal field controls darker, mottled silt margins. Halophyte cushions require at least 1.65 m of clearance from the reconstructed banks and channel floor. Regional selection uses 29 and 33 km projected radii around the two lagoon systems plus existing tidal-marsh classification. No water materials or W356 sources changed.
- Worker group counts and categorical masks remain unchanged. A Uint16 list of eligible cell indices is expanded once on tile admission, with at most 1,152 additional instances within the existing 4,608 ceiling. Grass and scrub reuse the existing High scatter budget. The v8 dune regression now checks the new list independently and retains the original SHA-256 for the old payload.

**Proof**

All seven absolute-altitude views passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r8.json --fix --out test/landscape/r8-poses-final.json` without changes. The Aveiro fly camera looks across water.

`node test/landscape/rural-angle.mjs --round8 --proof` compares the R7 working tree reconstructed from 7bd443b and rural-r7.json to R8. [Comparison](../../test/landscape/r8/comparison.png) in camera order, R7 left and R8 right. [Seven static full-scene captures](../../test/landscape/r8/) at 1280 × 720 include real areas, paths, buildings, water and props with the same forest prop filter in both arms. The native harness approximates other materials, including the mapped sand colour from ground/styles.js. No live sky, traffic or dynamic ocean. The three nadir heights isolate landscape at the target. Each percentage counts pixels with at least one absolute RGB channel change of 1/255 or more.

| Camera | Full % | 10 m % | 50 m % | 200 m % | Full scatter tris / draws | Paired GPU delta p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Guincho | 1.957 | 4.549 | 0.906 | 0.086 | 73366 / 8 | +0.032 / +0.157 |
| São Jacinto | 2.468 | 5.030 | 1.555 | 0.113 | 65184 / 5 | +0.027 / +0.035 |
| Leiria | 35.097 | 9.421 | 39.487 | 28.648 | 133984 / 6 | +0.051 / +0.060 |
| Tróia | 26.389 | 44.115 | 43.005 | 33.346 | 117170 / 7 | +0.098 / +0.116 |
| Costa da Caparica | 15.423 | 16.833 | 13.290 | 1.078 | 31474 / 9 | +0.015 / +0.026 |
| Ria Formosa | 52.475 | 75.476 | 46.495 | 73.186 | 13698 / 2 | +0.013 / +0.023 |
| Ria de Aveiro | 67.651 | 81.988 | 68.285 | 69.049 | 20544 / 2 | +0.023 / +0.033 |

The biggest High scatter plan is Leiria. The automatic ANGLE proof timers stayed within +0.2 ms paired p95 in this final run, with +0.157 ms at Guincho the largest delta. These shared-machine samples are indicative. The architect handles independent performance validation. Marram has its strongest effect at 10–50 m. The two open dune views retain very little changed area at 200 m.

**Checks**

- `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/landscape/*.js" test/ground/terrain-shader.test.js` initially passed 325/327 in 391.72 s. The dune fixture included the new site list in its historical digest. The Douro crop readback also checks a Sado control, which detected the initial global change to marsh silt. Splitting the new list check and restricting the new marsh treatment to the two lagoon regions resolved both. Shorter local GLSL scalar names keep the combined source under budget.
- Targeted rerun of crop-season, rural-r8, marsh, cultural-landscape, cover-compile and terrain-shader passed 25/25. The final rural-r8 file passed 9/9 after adding two negative controls for open beach and unrelated tidal marsh. Final shader checks measured 24,173 added tokens, two loops and 116,748 composed characters. No full suite, waterfront or dense benchmark, browser, rebake or commit.

### Round 9

**Islands, Douro benches and roadside trees**

- L0 grass and garden polygons must pass Ground's `islandInterior(area, roads)`. Twenty-four opaque turf wedges use the existing terrace mesh, with a closed edge and the same centre/rim elevation interpolation as the Ground soil fan. The lawn uses 90% of the usable radius. Shrubs remain below 0.7 m. Only an unoccupied island with at least 9 m usable radius gets a single 3.25 m olive at its centre. Existing mapped points suppress additional bushes and trees. These are geometric sight-line precautions, not a road-safety simulation.
- The Régua–Pinhão corridor retains the worker's directed 4 m elevation contours and paired terrace/vine positions. The render plan raises the schist faces and their vines together by 36 cm, extends tread depth by 16% and broadens the vine canopy. High retains geometry to 1,280 m subject to visibility, streaming and the existing triangle limit. Benches beyond 415 m rank after near scatter and consume at most 29% of the budget. The season-dependent distant ground treatment carries the remaining contour pattern and preserves winter colour. Covelinhas dropped from 150,000 triangles during development to 58,788 and retained its trees.
- The local OSM snapshot contains 20,381 natural=tree_row ways. The raw way tag is absent from v10, but pipeline/bake/features.js already converts them to seven-metre PT.TREE samples with IDs of the form -1-hash32(way,index). The runtime uses this ID range, neighbouring sample spacing and a parallel surface road with 1.25–12 m verge clearance. It keeps roots, species, counts and yaw, varying crown spread with clearance and reducing random height differences. Ordinary positive IDs and municipal survey IDs are excluded. There is no separate national row index or extra tree geometry. Very short fragments without an adjacent sample on the same tile can be missed. The two test locations also check IDs against their actual source ways.
- No worker instance count or tile format changes. Optional roadside metadata travels with the landscape payload. The prop filter restores its original matrices and bounds on release.

**Proof**

All seven absolute-altitude cameras passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r9.json --fix --out test/landscape/r9-poses.json`. Douro views are 300, 600 and 1,000 m above local terrain.

`node test/landscape/rural-angle.mjs --round9 --proof` compares the R8 working tree reconstructed from 368d1e3 and rural-r8.json with R9. [Comparison](../../test/landscape/r9/comparison.png) in JSON order, R8 left and R9 right. [Seven full static frames](../../test/landscape/r9/) include buildings, roads, areas, water and separately filtered props. The high Douro cameras load a wider terrain neighbourhood. These are 1280 × 720 native ANGLE High captures with approximate static shading outside Landscape, without live traffic or sky. Nadir diagnostics isolate Landscape, including the tree prop batches on the two row views. Percentages count pixels with at least one absolute RGB channel change of 1/255 or more.

| Camera | Full % | 10 m % | 50 m % | 200 m % | Full scatter tris / draws | Paired GPU delta p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Évora | 10.945 | 95.609 | 5.500 | 0.339 | 46255 / 6 | +0.096 / +1.053 |
| Leiria | 3.335 | 17.052 | 0.645 | 0.041 | 18200 / 8 | −0.048 / +1.123 |
| Régua | 30.619 | 32.127 | 29.790 | 24.586 | 71052 / 3 | +0.084 / +0.354 |
| Covelinhas | 42.276 | 32.943 | 24.835 | 21.699 | 58788 / 4 | +0.041 / +0.691 |
| Pinhão | 33.758 | 28.144 | 18.100 | 13.673 | 43500 / 2 | −0.222 / +2.280 |
| Alentejo row | 14.165 | 72.251 | 8.910 | 1.867 | 103283 / 4 | +0.064 / +0.084 |
| Oeste row | 8.713 | 79.227 | 4.365 | 0.989 | 41456 / 3 | −0.018 / +0.372 |

The automatic shared-machine proof timings exceeded +0.2 ms paired p95 on six views. Pinhão had the widest spread, with absolute p95 going from 11.596 to 8.851 ms but paired p95 reaching +2.280 ms. Performance acceptance remains open for the architect's quieter run.

**Checks**

- Initial module run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/landscape/*.js" test/ground/terrain-shader.test.js` passed 327/329 in 279.12 s. Composed source reached 117,117 characters in that run. It was below budget on recheck. The December Douro control exposed a colour shift from year-round darkening. The extra contrast now follows leaf cover.
- The targeted rerun of crop-season, vineyard, render.js, cover-compile and terrain-shader passed 21/21. Landscape added 24,023 tokens and two loops. Composed terrain reached 116,560 characters. The eight new rural-r9 tests and four targeted Ground/Props checks also passed. No full suite, waterfront or dense benchmark, browser, rebake or commit.

### Round 10

**Salt works and Douro**

- The brown object was the timber store, a folded greenhouse profile on a dike crossing. Its 5.2 × 3.3 m footprint overhung the narrow terrain bands. The opaque earth landing is 10 × 6.3 m at the base design dimensions, with a battered edge, 39 cm freeboard above the local terrain and a neighbouring harvest cone. Other heaps sit on smaller 22 cm high crossings. Selection charges each landing and its load together. The seasonal white cones have ten facets. The roof is lighter and the boards remain timber. No water edits.
- The existing contour geometry gets a battered face, a dark toe, a lit schist band and a darker planting strip. Beyond the near geometry, separately integrated 21% face and 23% shadow bands use the existing 4 m elevation period. The projected vine cover reaches 53% on Douro treads before grazing adjustment. Summer contrast follows leaf growth. When a step is smaller than one pixel the filter preserves the mean rather than resolving individual courses.

**Mountain cover**

- L0 mainland render admission uses the original deterministic anchors and worker counts. Regional envelopes in projected tile coordinates, land cover and elevation are proxies for species. No individual botanical survey is implied.
- Serra da Estrela has spreading evergreen juniper above 1,500 m on scrub and granite blocks on dry scrub above 1,350 m within three mask cells of water. The new rocks use the existing granite seat sampler and two-axis tilt. The shoreline test is local to the tile and can miss the opposite side of a tile boundary. It does not infer a geological origin for every water body.
- In the Gerês, selected rocky outcrops above 750 m use rounded granite and the humid forest above 420 m mixes shorter broad oaks with existing pines and tall trees. Forest oaks use the same distance handoff to canopy as the other stems. Marão and Montemuro above 780 m use world-space patches of heather and gorse with seasonal pink and yellow tips.

**Proof**

All eleven absolute-altitude poses passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w357-r10.json --fix --out test/landscape/r10-poses-final.json`. Folgosa Velha and Remostias are 300 and 1,000 m above local terrain respectively.

`node test/landscape/rural-angle.mjs --round10 --proof` compares the R9 working tree (9401654 plus rural-r9.json) with R10 in native ANGLE High at 1280 × 720. [Comparison](../../test/landscape/r10/comparison.png) follows camera order, R9 left and R10 right. [Eleven full static frames](../../test/landscape/r10/) include terrain, water, areas, roads, buildings and filtered props sharing depth. Non-landscape shading is approximate and there is no live traffic or sky. Nadir diagnostics isolate Landscape at 10, 50 and 200 m. The threshold is a change of at least 1/255 in any RGB channel.

| Camera | Full % | 10 m % | 50 m % | 200 m % | Full scatter tris / draws | Paired GPU delta p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| aveiro-salt | 0.859 | 20.034 | 1.432 | 0.535 | 4162 / 5 | 0.003 / 1.281 |
| figueira-salt | 1.363 | 20.040 | 1.613 | 0.689 | 14816 / 4 | 0.024 / 0.173 |
| castro-marim-salt | 2.113 | 20.046 | 2.016 | 0.597 | 10248 / 5 | 0.017 / 0.069 |
| estrela | 0.506 | 1.285 | 0.520 | 0.265 | 90618 / 12 | 0.002 / 0.730 |
| lagoa | 1.398 | 6.976 | 2.004 | 0.453 | 77584 / 7 | 0.018 / 0.045 |
| geres | 1.227 | 3.386 | 1.720 | 1.946 | 105416 / 8 | -0.002 / 0.104 |
| mata | 38.644 | 100.000 | 14.154 | 17.923 | 149984 / 9 | 0.114 / 1.538 |
| marao | 2.262 | 2.590 | 1.973 | 1.374 | 149976 / 3 | 0.043 / 1.328 |
| montemuro | 3.274 | 3.776 | 2.064 | 1.104 | 132624 / 2 | -0.003 / 0.261 |
| folgosa | 34.628 | 39.680 | 20.984 | 11.580 | 150000 / 7 | 0.106 / 1.332 |
| remostias | 61.741 | 24.447 | 15.069 | 14.375 | 43500 / 2 | -0.653 / 7.855 |

Across all 44 High plans the largest scatter counts were 150000 triangles and 12 draws. The full-frame paired p95 exceeded the +0.2 ms target on 7 cameras in this shared-machine proof. Performance acceptance remains open pending the architect's isolated measurement.

**Checks**

- Module run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/landscape/*.js" test/ground/terrain-shader.test.js` passed 342/342 in 335.80 s. The round-specific tests were added separately during this run.
- After the contour and forest handoff adjustments, 33/33 passed across rural-r10, crop-season, vineyard, render, cover-compile and terrain-shader. Landscape added 24,089 tokens and two loops. Composed terrain reached 116,597 characters.
- After final granite seating and distant broadleaf adjustments, 28/28 passed across alpine-granite, render, woodland and rural-r10 including all 12 round-specific checks. No full suite, waterfront or dense benchmark, browser, rebake or commit.

### Greenery Round 1

- Landscape uses a world-aligned 0.86 m jittered lattice and the shared hash for opaque tufts, flower clusters, shrubs and ferns. The renderer keeps four reusable instance batches. High ranges vary by plant between 36 and 59 m. The final 13 m fade uses root-relative scale, and a saturated batch shortens its fade to the retained radius. Positions and plant traits stay fixed as the camera moves. Low accepts 34% of the High candidate density and uses a 25–41 m range. Wind bends growth above each root using the engine time, speed and direction uniforms.
- Lawns are short and relatively even with clover and daisies in patches. Mapped walks and garden beds guide low box and flower borders. Tree roots stay clear while the surrounding ground gets underplanting. Humid woods and Madeira scrub support ferns. Azorean and Minho swards are taller. Southern summer grass dries toward ochre, with sparse Algarve verges and rock-rose or lavender patches. Heather and gorse use separate bloom windows. In Minho, the residential raster can span open plots. The local rule admits patchy grass in clearings and respects mapped hardscape and building footprints.
- Road widths, sidewalks, mapped hard areas, water, buildings and crop interiors constrain the planting. The tile worker sends feature outlines and lines only. The client generates roots for nearby L0 tiles, sampling the tile elevation and limiting placement on steep ground. Field, garden and species placement is inferred from mapped cover and geometry. The existing crop and terrain mask bytes stayed stable in the regression fixtures.

**ANGLE evidence**

The first run used `node test/landscape/greenery-angle.mjs --baseline` before changes to Landscape. The final paired run used `node test/landscape/greenery-angle.mjs`. Both covered all 14 supplied poses dated 21 June 2026. Camera coordinates and headings come from the supplied file. Where altitude or pitch is omitted, the probe uses 1.85 m above local terrain and a pitch of −0.10 radians.

GPU timing used native ANGLE at 2560 × 1440 on the RTX 5080, with 24 alternating pairs of four frames. The original identical-arm reference was noisy, with up to +1.439 ms paired p95 in Serralves. The final comparison uses a fixed static scene with shared terrain, roads, water, buildings, props and scatter for both arms. The greenery program shares runtime geometry, placement and wind/fade code. Its lighting is a lightweight approximation of the live client. The largest measured paired p95 was +0.239 ms on São Miguel, also the densest view at 8,304 plants. The module caps and resolution-specific measurements apply to this probe. Live-engine GPU timing is for the architect’s isolated run.

The PNG readbacks are 1280 × 720. Changed pixels have at least one absolute RGB channel difference of 1/255 or more. The Algarve roadside shows minor changes at the supplied position. Both airborne views submitted zero greenery. The supplied Gerês pose faces mapped humid forest, where ferns dominate the change.

[Captures](../../test/landscape/greenery-r1/) · [Initial timings](../../test/landscape/greenery-r1/baseline.json) · [Final paired metrics](../../test/landscape/greenery-r1/comparison.json)

| Camera | Initial p50/p95 ms | Paired before → after p50/p95 ms | Paired delta p50/p95 ms | Pixels changed % | Plants / triangles / draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| lisboa-parque-eduardo-vii | 0.996/2.363 | 1.101/1.143 → 1.243/1.313 | 0.144/0.198 | 0.196 | 5589 / 76971 / 3 |
| lisboa-estrela-garden | 1.297/1.610 | 1.366/1.447 → 1.458/1.579 | 0.090/0.217 | 0.812 | 3922 / 65586 / 3 |
| porto-serralves | 0.906/1.676 | 0.826/0.856 → 0.951/0.954 | 0.126/0.133 | 0.634 | 4513 / 69507 / 4 |
| coimbra-botanico | 0.931/1.184 | 0.914/1.027 → 1.106/1.112 | 0.190/0.201 | 2.453 | 6898 / 102694 / 4 |
| sintra-pena-woods | 1.670/2.170 | 1.105/1.135 → 1.168/1.196 | 0.065/0.084 | 0.090 | 2262 / 41544 / 2 |
| geres-meadow | 0.526/0.598 | 0.527/0.641 → 0.577/0.664 | 0.048/0.133 | 0.485 | 1894 / 37128 / 2 |
| minho-fields | 0.607/0.731 | 0.610/0.775 → 0.638/0.764 | 0.043/0.132 | 0.286 | 1926 / 23112 / 1 |
| alentejo-montado | 0.642/0.834 | 0.639/0.647 → 0.812/0.817 | 0.172/0.187 | 0.436 | 6135 / 75862 / 3 |
| alentejo-wheat-air | 0.668/0.730 | 0.616/0.621 → 0.612/0.619 | -0.003/0.004 | 0.000 | 0 / 0 / 0 |
| algarve-roadside | 0.845/1.045 | 0.800/0.845 → 0.799/0.872 | 0.008/0.061 | 0.014 | 30 / 672 / 2 |
| azores-pasture | 0.304/0.330 | 0.302/0.325 → 0.533/0.555 | 0.231/0.239 | 4.421 | 8304 / 103428 / 2 |
| madeira-levada | 0.456/0.462 | 0.463/0.470 → 0.477/0.482 | 0.013/0.020 | 0.168 | 513 / 20556 / 2 |
| douro-vineyards-air | 0.795/0.894 | 0.807/0.864 → 0.809/0.971 | 0.006/0.135 | 0.000 | 0 / 0 / 0 |
| janeiro-de-baixo-ground | 0.762/1.023 | 0.750/0.904 → 0.793/0.883 | 0.043/0.089 | 0.399 | 1516 / 18192 / 1 |

**Validation**

The following files each ran in a separate `node --test test/landscape/<file>` process. The final run passed 91/91 with zero skips.

| File | Passed |
| --- | ---: |
| greenery.test.js | 6 |
| render.js | 11 |
| rural.test.js | 8 |
| rural-r7.test.js | 9 |
| rural-r8.test.js | 9 |
| rural-r9.test.js | 8 |
| rural-r10.test.js | 12 |
| marsh.test.js | 8 |
| woodland.test.js | 2 |
| forests.test.js | 17 |
| cover-compile.test.js | 1 |

The marsh shader test scopes the lookup count to Landscape so Ground can sample the mask independently. It continues to compare the original marsh payload bytes after removing the separate greenery feature index. Tests cover determinism across tile order and anchor movement, planting exclusions, June bloom, distance fade under a saturated budget, quality scaling and the streamed plugin lifecycle.

### Greenery Round 2

- Restored the existing park tree path. The earlier rural garden pass reclassified park cells, suppressed procedural Props instances across those cells and drew a separate set of simplified ornamental trees and shrubs. The renderer no longer reads garden replacement metadata. The forest and crop filters keep their existing purpose. The former garden generator now lives in a test fixture for the historical rural captures.
- Verified identical tree counts and instance transforms against the unfiltered Props input inside the three mapped park outlines. The current v10 fixtures contain 331 trees in Estrela, 1,347 in Serralves and 1,067 in Coimbra. The tests compare the inventory and transforms directly so unrelated future Props improvements can change the input.
- Mapped garden footprints admit individual stems from the flower mesh, with cream, coral and violet drifts and separate bloom windows. The v10 area codec conflates flowerbeds and grass. The explicit OSM flowerbed at Estrela is recovered by its verified source ID 1303727349. Its soil and bevelled stone kerb follow the clipped footprint and sample the terrain. Verified ornamental garden polygons such as the Roseiral and Parterre Lateral in Serralves and the Jardim Sensorial in Coimbra supply planting limits. They retain their ground cover and tree inventory. The original Coimbra review pose has no separately mapped bed in the near range. Use the extra sensory-garden pose to see the mapped plantings.
- High adds three deterministic passes of finer grass inside the base lattice. The shortest pass fades between 18 and 25 m depending on the stem. The other fine passes fade between 22 and 34 m, with a 13 m smooth size transition into every cutoff. Low retains a single pass. Humid Gerês floor density is higher and suitable Algarve verges use more of the strip beyond the mapped road and sidewalk. Dry pine woodland keeps the previous root count and height profile. Tests exercise continuity, deterministic placement, synthetic local density floors of 3 roots per square metre in lush grass, 1.6 in humid woodland and 1.3 in southern verges, and the absence of shrub volumes in the mapped flowerbed.
- Re-exported TERRACE_RISE from a dependency-free module. This resolves the top-level initialization cycle exposed when Ground turf imports fields before the terrain module is ready.

**ANGLE evidence**

`node test/landscape/greenery-angle.mjs` runs the 14 original review poses and three mapped-garden detail poses dated 21 June 2026. Captures use the normal Props near geometry inside 95 m. Static lighting approximates the client. Before and after share the restored park inventory, terrain and all other scene geometry. The paired delta therefore measures the added 3D plant layer and bed edging. Square-metre density checks are synthetic. Counts within 12 m in the table are actual selected grass roots measured in three dimensions. Pixel differences use a 1/255 RGB-channel threshold and measure vegetation against the restored scene. [Captures and GPU metrics](../../test/landscape/greenery-r2/)

| Camera | Plants | Grass roots within 12 m | Triangles / draws | Changed pixels % | GPU p95 before → after ms | Paired p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| lisboa-parque-eduardo-vii | 9506 | 470 | 105600 / 2 | 0.222 | 1.227 → 1.442 | 0.177 |
| lisboa-estrela-garden | 6694 | 1186 | 78380 / 3 | 0.525 | 1.341 → 1.539 | 0.215 |
| porto-serralves | 9180 | 192 | 106938 / 3 | 0.065 | 1.198 → 1.405 | 0.320 |
| coimbra-botanico | 11395 | 378 | 137191 / 3 | 1.957 | 1.109 → 1.370 | 0.324 |
| sintra-pena-woods | 4165 | 236 | 56850 / 2 | 0.090 | 1.230 → 1.275 | 0.150 |
| geres-meadow | 6118 | 443 | 76380 / 2 | 0.908 | 0.542 → 0.718 | 0.182 |
| minho-fields | 4010 | 392 | 40100 / 1 | 0.311 | 0.596 → 0.691 | 0.135 |
| alentejo-montado | 8327 | 1083 | 94996 / 2 | 6.453 | 0.812 → 1.094 | 0.352 |
| alentejo-wheat-air | 0 | 0 | 0 / 0 | 0.000 | 0.893 → 0.798 | 0.133 |
| algarve-roadside | 461 | 34 | 5881 / 2 | 0.060 | 0.874 → 0.863 | 0.062 |
| azores-pasture | 16589 | 1784 | 175903 / 2 | 4.731 | 0.308 → 0.793 | 0.475 |
| madeira-levada | 557 | 0 | 20770 / 2 | 0.168 | 0.465 → 0.480 | 0.024 |
| douro-vineyards-air | 0 | 0 | 0 / 0 | 0.000 | 0.826 → 0.828 | 0.016 |
| janeiro-de-baixo-ground | 1586 | 68 | 15860 / 1 | 0.314 | 0.755 → 0.801 | 0.056 |
| estrela-mapped-flowerbed | 2978 | 9 | 38670 / 3 | 4.841 | 1.293 → 1.394 | 0.186 |
| coimbra-sensory-garden | 8410 | 382 | 94640 / 2 | 0.192 | 1.096 → 1.317 | 0.296 |
| serralves-parterre | 3820 | 96 | 63940 / 3 | 0.737 | 1.216 → 1.296 | 0.085 |

Within this native static-scene test, São Miguel remains the densest camera. It goes from 8,304 planned plants in Round 1 to 16,589 in Round 2, using 175,903 triangles in two added draw calls. Paired GPU p95 rose by 0.475 ms in that view (absolute p95 0.308 to 0.793 ms), the largest paired increase across the run. The drawing budget was +2 ms. The local plant-count increases are visible in the open Azores and Gerês views. The Algarve road pose still covers mostly hardscape and planted verges only change 0.060% of the image. The test-specific detail probes selected 92 blooming clusters for the Estrela flowerbed, 539 for the Coimbra sensory garden and 620 for the Serralves parterre.

**Validation**

Run each row separately as `node --test test/landscape/<file>`. The final sequence passed 96/96 with zero failures and zero skips. The full suite, waterfront and dense benchmarks were outside this round's validation.

| File | Passed |
| --- | ---: |
| greenery.test.js | 8 |
| park-trees.test.js | 3 |
| render.js | 11 |
| rural.test.js | 8 |
| rural-r7.test.js | 9 |
| rural-r8.test.js | 9 |
| rural-r9.test.js | 8 |
| rural-r10.test.js | 12 |
| marsh.test.js | 8 |
| woodland.test.js | 2 |
| forests.test.js | 17 |
| cover-compile.test.js | 1 |

### Greenery Round 3

- Added a near sward around Portela de Leonte. A jittered 43 cm world lattice uses a low, spreading mesh between existing grass clumps. The pass is limited to mapped open cover and clearings in humid mixed forest around Leonte, with road, water and building exclusions. A 13 m fade and a bounded instance selection taper the layer into the existing sward. Early summer flowers add yellow, white and purple near the ground, with bracken at mapped vegetation edges. The older Gerês review view is retained as a control.
- Added deterministic spring and early summer flower patches along eligible mapped country roads and crop boundaries. The root bands begin beyond the carriageway and sidewalk. Shape and bloom windows distinguish poppies, crown daisies, white umbels and viper's bugloss. Southern verges dry to ochre in summer. In the north, ferns and blackberry foliage occur intermittently on the outer bank. Species are procedural regional choices, not an inventory of individual mapped plants.
- Added vegetation around the low walls already present in Landscape scatter. Damp north and central walls receive moss and grass at the foot and occasional ivy or bramble foliage across the face. Algarve and Alentejo walls support sparse prickly pear and agave. Wall placement uses the submitted wall dimensions and grade. Tall walls, salt landings, park areas and hard surfaces are excluded. The vegetation does not replace the stone geometry.
- Park tree inventory and the approved Azores sward remain on the existing path. The new synthetic test compares those plans with the rural pass both enabled and disabled.

**ANGLE evidence**

`node test/landscape/greenery-angle.mjs --round3` uses five new absolute-altitude poses plus the previous Gerês control, at the dates in `test/landscape/greenery-r3-cameras.json`. Both sides of the comparison share the same static terrain, roads, Props and wall plans. The reference keeps the Round 2 plant layer with the new rural pass disabled. The probe uses the runtime plant geometry and fade with approximate static lighting. Measurements use 2560 × 1440 High on the RTX 5080 with 24 alternating pairs of four frames. PNGs are 1280 × 720. Changed pixels exceed 1/255 in at least one RGB channel. [Paired captures and timings](../../test/landscape/greenery-r3/)

| Camera | Grass roots within 12 m before → after | Plants after | Triangles / draws after | Changed pixels % | GPU p95 before → after ms | Paired p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| geres-meadow-leonte | 1568 → 3456 | 19116 | 259541 / 7 | 18.417 | 1.263 → 1.436 | 0.330 |
| minho-country-lane | 1095 → 1095 | 7513 | 86736 / 6 | 1.160 | 1.049 → 1.097 | 0.068 |
| alentejo-road-edge-may | 252 → 252 | 5312 | 64759 / 4 | 0.504 | 0.889 → 1.237 | 0.412 |
| algarve-barrocal-wall | 0 → 0 | 255 | 4254 / 3 | 0.571 | 1.037 → 1.066 | 0.096 |
| beira-schist-village-edge | 349 → 356 | 3571 | 70859 / 6 | 2.255 | 1.144 → 1.219 | 0.166 |
| geres-meadow | 443 → 2029 | 12758 | 189500 / 4 | 16.696 | 0.752 → 0.963 | 0.268 |

Leonte is the densest view at 19,116 planned plants. Its absolute GPU p95 rose from 1.263 to 1.436 ms and paired p95 rose by 0.330 ms against the +2 ms budget. The highest paired p95 in the group was +0.412 ms in the May Alentejo pose. In Leonte, the count within 12 m rose from 1,568 to 3,456. Most pixel changes occur in the meadow and its earlier control view. The country lane, walls and roadside flowers are localised edits. In the Algarve image, a blue-green agave sits in front of the limestone wall and prickly pear pads appear beside the tree on the left. The pose checker found no camera inside a building or below terrain. Its forward collision heuristic reports hits on five low views aimed at slopes, verges or walls. The saved views keep those close compositions, which were inspected in the readbacks.

**Validation**

Run each row separately as `node --test test/landscape/<file>`. The final sequence passed 115/115 with zero failures and zero skips. Live-client performance, the full suite and the waterfront and dense benchmarks were outside this round's validation.

| File | Passed |
| --- | ---: |
| rural-greenery.test.js | 3 |
| greenery.test.js | 8 |
| park-trees.test.js | 3 |
| render.js | 11 |
| rural.test.js | 8 |
| rural-r4.test.js | 16 |
| rural-r7.test.js | 9 |
| rural-r8.test.js | 9 |
| rural-r9.test.js | 8 |
| rural-r10.test.js | 12 |
| marsh.test.js | 8 |
| woodland.test.js | 2 |
| forests.test.js | 17 |
| cover-compile.test.js | 1 |

### Greenery Round 4

- The Três Castelos report came from the near-camera greenery pass. Its previous eligibility logic saw the decoded cover and admitted some roots near roads even where Ground rendered paving. The model now uses Ground's repaired landcover and frontage paving, the existing hard class raster, the projected indexed triangles of paved roads, car parks, kerbs, platforms and sand, and building footprints and colliders. There is no crack exception in this pass.
- A plant keeps at least 0.5 m from a protected surface, plus room for its own footprint and sway. The frontage clearance includes bilinear paint support. A tile edge needs adjoining coverage before it can accept a crossing plant envelope. Ground receives an independent working copy of the raster for this calculation, including when the decoded bytes are a Node Buffer. Repeat-build tests continue to compare the original worker mask and scatter.
- Narrow clipped hedge segments and flowering shrubs follow mapped walks inside mapped parks. South-facing regional selections use oleander and hibiscus. The northern and Azorean selections use hydrangeas. Rose plants are confined to verified OSM flowerbed outlines, including the Estrela bed and the named Roseiral of Jardim José do Canto. Each new ground plant goes through the same hard-surface exclusion. The park Props inventory remains the source of trees.
- The clearance fixture samples real Ground outputs. Portimão had 1,699 hard-mask probes and 461 old roots inside the new clearance. Baixa had 1,324 probes and 37 conflicting old roots. Cascais had 331 probes and 160 conflicting old roots, with 1,005 valid roots on adjacent natural ground after the fix. No submitted plant failed the post-change paving or sand probes. Tests also cover polygon holes, the half-metre mesh clearance and a streamed tile seam.
- The park tree regression files again retained 331 trees in Estrela, 1,347 in Serralves and 1,067 in Coimbra with their original matrices.

**ANGLE evidence**

`node test/landscape/greenery-angle.mjs --round4` renders ten paired poses at the dates and absolute altitudes in `test/landscape/greenery-r4-cameras.json`. Both sides share Ground and Props geometry. The reference keeps the Round 3 rural layer with the new clearance and urban planting disabled. The native static-scene timing uses High at 2560 × 1440, with 24 alternating pairs of four frames. PNGs are 1280 × 720 and show the same poses. Pixel changes exceed 1/255 in at least one RGB channel. [Paired captures and timings](../../test/landscape/greenery-r4/)

| Camera | Plants before → after | Triangles / draws after | Changed pixels % | GPU p95 before → after ms | Paired p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| portimao-tres-castelos | 461 → 0 | 0 / 0 | 0.058 | 2.805 → 2.427 | 1.437 |
| lisboa-baixa-paving | 39 → 0 | 0 / 0 | 0.000 | 2.037 → 1.793 | 0.156 |
| cascais-conceicao-beach | 68 → 47 | 470 / 1 | 0.000 | 0.851 → 1.100 | 0.096 |
| estrela-mapped-roses | 2978 → 2354 | 33018 / 5 | 0.441 | 1.795 → 1.459 | 0.144 |
| parque-eduardo-vii-hedge | 9933 → 9893 | 128988 / 4 | 11.182 | 1.711 → 1.646 | 0.268 |
| faro-garden-shrubs | 1963 → 1916 | 58575 / 6 | 5.247 | 1.401 → 1.400 | 0.335 |
| ponta-delgada-hydrangeas | 14216 → 14174 | 176478 / 4 | 1.597 | 1.474 → 1.973 | 0.748 |
| ponta-delgada-mapped-rose-garden | 16044 → 14777 | 213902 / 4 | 6.383 | 1.378 → 1.446 | 0.454 |
| leonte-clearance-control | 19116 → 18745 | 255357 / 7 | 4.121 | 1.851 → 1.879 | 0.481 |
| azores-pasture-clearance-control | 16589 → 16572 | 175444 / 2 | 0.067 | 0.904 → 1.208 | 0.321 |

The densest pose, leonte-clearance-control, submitted 18745 plants with an absolute p95 of 1.879 ms and a paired p95 delta of 0.481 ms. The largest paired delta was 1.437 ms at portimao-tres-castelos, within the +2 ms budget for this run. In the static proof, some texture-only paving remains coloured like grass. Clearance verification uses the actual worker paint masks and Ground meshes. The Azorean Roseiral keeps its grassy ground between its planted pockets.

**Validation**

Run each row separately as `node --test test/landscape/<file>`. The final sequence passed 121/121 with zero failures and zero skips. Live-client measurements, the full suite and the waterfront and dense benchmarks were outside this round's validation.

| File | Passed |
| --- | ---: |
| greenery-clearance.test.js | 6 |
| greenery.test.js | 8 |
| rural-greenery.test.js | 3 |
| park-trees.test.js | 3 |
| render.js | 11 |
| rural.test.js | 8 |
| rural-r4.test.js | 16 |
| rural-r7.test.js | 9 |
| rural-r8.test.js | 9 |
| rural-r9.test.js | 8 |
| rural-r10.test.js | 12 |
| marsh.test.js | 8 |
| woodland.test.js | 2 |
| forests.test.js | 17 |
| cover-compile.test.js | 1 |

#### Greenery Round 4 integration follow-up (batch 122)

- The clipped hedge mesh now has uneven foliage lobes, lighter leaf tips and raised sections along the bottom ring. It retains the instanced batch and 80 triangles per segment. Its maximum horizontal model radius is 0.7393 before sway, inside the existing 0.75-width clearance envelope. At Parque Eduardo VII the native High/2560×1440 probe compiled the shader and submitted 9,893 plants, 128,988 triangles and four draws. The paired GPU p95 delta against the Round 3 reference was +0.129 ms. This compares the whole Round 4 treatment with Round 3, not the hedge meshes in isolation.
- The three vineyard failures were exact payload comparisons. Their cover masks, crop rows and scatter matched after isolating the two near-field greenery fields. Detail builds still transfer both fields through the worker. Direct scatter calls retain the original enumerable payload and can request the greenery fields lazily. A structured-clone check confirmed identical greenery features and clearance bits from both paths. All three paving and sand replays still rejected the same 461, 37 and 160 conflicting roots, respectively.
- Rossio reproduces with HEAD Landscape and passes with HEAD Props. Switching only the Props tree selectors back to the original species restores 523 tree draws from 530, at or below the 523-draw limit. Current tree triangles are 1,820,520 against the cap of 1,860,000.
- Lajedo reproduces with HEAD Landscape and passes with HEAD Props. Field batches are identical in both controls. Existing Props add one draw and 3,028 triangles, for 111 draws and 131,350 triangles against the 129,000-triangle cap. The street-site change accounts for 1,624 of those added triangles in the isolated comparison.
- Figueira also reproduces with HEAD Landscape. The Life worker produces no ride for the target tile. For source road 253788342 it finds a 239.72 m run, then rejects it because the midpoint is 530.34 m from the shoreline used by the planner, beyond the 132 m limit. The rejection precedes instance submission. Props, Ground and Life source files and budgets were outside this change.
- Validation ran each Landscape file separately with `node --test`, including `render.js`, for 361 passes and zero failures across 65 files. The Cabo Girão timing case was excluded from the recorded run. The separate integration results were vineyard 5/5, montado 3/4, island fields 15/16 and coastal Life 5/6. HEAD source snapshots and the isolated diagnostics are in `tools/qa/tmp-W357/`. The repository-wide suite and dense and waterfront performance benchmarks were excluded.

#### Props integration follow-up (W357)

- Lisbon's unconfirmed legacy jacaranda codes share the existing broadleaf batch outside the Avenidas and Belém mix. Mapped corridor exceptions and confirmed specimens keep their models. Rossio fell from 530 to 501 tree batches with 1,845,620 triangles. The centre has 328 trees. All 24,364 source tree transforms across 138 v8 tiles matched the pre-change Props build.
- Lajedo's added cost was 1,624 triangles from seven baskets and 1,404 from street lamps. Simplifying the modern lamp head profile, service hardware and buried foot reduced its near mesh from 154 to 88 triangles while retaining its footprint, illuminated diffuser and far mesh. All Props and field instances stay in place. The camera submits 111 draws and 128,776 triangles.
- Serial Props validation passed `montado.test.js` (4/4) and `island-fields.test.js` (16/16). The first run of all 23 Props files passed 137 tests and included the dense test bundled in `build.test.js`. An explicit filtered rerun of that file passed its other five checks. No repository-wide suite or waterfront benchmark was run.

#### Street detail on High and Ultra (W357 tiers1)

- Existing Props instance batches select a more detailed near mesh when a tile mounts on High or Ultra. Plane trees, jacarandas and oaks use smoothly joined taper rings, roots, forks and separated crown lobes. Palm fronds use open leaflets along each arch. The existing seasonal and shadow materials keep their attributes, and the far proxies and placement payloads remain unchanged.
- Near benches gained arm supports and slat fasteners, bollards gained a cap, lamp heads gained a thin housing rim while retaining the emissive mask, waste baskets gained lid supports, and shelters gained framing and highlights against the existing tinted panes. Tree planters and detailed stone walls gained segmented coping. Hedge and flowering shrub batches reuse the same roots and clearance envelopes, with folded foliage tips at the higher tiers.
- High and Ultra keep the enlarged geometry budgets without multiplying Landscape visibility distances or density. The previous range profiles preserve the dry-stone and wheat transition bands and the Sintra flyover's stricter draw limit. Low and Medium use the original meshes and settings. The street pass introduces no doorstep scatter because the existing doorstep plantings and seating belong to Decor.
- The two affected Props assertions that pinned High geometry counts were rebased numerically. Draw-call, Low and Medium, sampler and shader limits were kept. The standalone Piedade digest in `wave19.test.js` still diverges in the separate Ground and coastal cliff builder, before any of these tier changes run.
- The [14 street camera pairs](../../test/landscape/tiers1/report.md) use the ANGLE static-scene replay at 2560×1440. The maximum measured p95 values for r43 were 1.588 ms High and 2.293 ms Ultra. For r48 they were 3.104 ms High and 2.396 ms Ultra. For r49 they were 1.126 ms High and 3.335 ms Ultra. Both arms submit the same draw count at every pose. These results measure the static scene and do not establish end-to-end client frame time.

##### Lugarinho and Faro street review

- The Lugarinho foreground consists of the existing clipped-hedge and flowering-shrub batches. High and Ultra now use smooth overlapping lobes across these batches and the smaller ground-cover shrub batch. Unchanged flower geometry sits over deeper greenery with progressively darker foot vertices. A sampler-free, derivative-faded leaf pattern breaks up the lobe faces. The separate detail material applies only to these batches on High and Ultra. The Low and Medium mesh buffers, placement masks, shader path and existing clearance envelopes are unchanged.
- Faro infers Algarve-style palms and a litter bin from mapped Hospital de Faro roundabout, Avenida Cidade de Hayward and footway geometry. The two inset palms stand in raised soil planters on the existing paved furniture strip. One ground-rooted palm sits on grass beside the roundabout and keeps the full hard-surface setback. The v10 and v11 Ground mesh checks reserve 1.4 metres at planter centres, and 1.25 metres at other roots and fixtures. Road and path landcover, conflicting areas and existing mapped or inferred hardware block placement. The palms and bin reuse their local Props families. The east tile adds one planter batch.
- The [14 street camera pairs and focused inspection](../../test/landscape/tiers2/report.md) timed the static ANGLE scene at 2560×1440. Per-set p95 maxima (High/Ultra) were 1.576/2.420 ms in r43, 1.987/2.650 ms in r48, and 1.098/1.265 ms in r49. The original Faro framing shows both planters and their palm silhouettes. The tighter inspection also shows the bin. Faro submitted three more visible replay draws, including the planter and newly visible existing Props families. The other 13 prescribed views kept their draw counts. Full-client frame time remains unmeasured.
- Serial `node --test` runs covered 24 Props files (139 passed) and 65 Landscape files (361 passed). The existing Piedade coastal mesh digest accounts for the two reported failures, the failing child and its parent. Dense Props, island-field warm timing and coastal cliff timing cases were excluded by name. No caps needed rebasing.
- Final validation ran each file separately with `node --test`. Props passed 137 checks in 23 files. Landscape passed 361 checks in 65 files and reported two failures from the single Piedade subtest and its parent. The dense Props and island-field warm timing checks and the cliff timing check were excluded by test name. No repository-wide suite or waterfront benchmark was run.

##### Housing-estate courtyards

- Props uses existing OSM grass and garden polygons between apartment blocks, genuine building holes, and conservative U-shaped or facing-block envelopes where no court polygon was mapped. Polygon seeds give stable sparse placements. Mapped trees retain their positions and reduce the inferred count. Mapped footways and playgrounds keep their existing representations. The belt around every facade is at least four metres beyond the fitted base. The planner also reserves mapped paths, entrance points, the axis into a U-shaped court, existing props and the Ground hard-surface cover.
- High and Ultra add mature regional trees, low clusters in existing foliage families, benches alongside qualifying mapped footways and occasional cars fitted inside mapped parking polygons. Low and Medium admit smaller prefixes of the tree plan. Species and furniture reuse instance families already resident in the tile. This limits the available species and excludes benches where the tile has no compatible existing batch. Free-standing clothes-lines are outside this pass.
- The approved Faro approach tiles retain their existing placement and draw profile. Court generation introduces no model batch keys or limits. The static proof culls Props individually, so existing batches with new visible instances can still submit a draw. The [four ANGLE camera pairs](../../test/landscape/estate-courts/report.md) report both the unchanged unculled batch keys and the visible submissions, with static GPU timings at 1440p.
- The final serial Props run passed 147 checks across 25 files with dense and warm build timing tests excluded. It includes eight courtyard checks and both original Faro checks. Three directly touched Landscape fixtures passed 34 checks. No budgets were rebased.

### Estate courtyards Round 2 (W357)

- Large courtyards now receive a second additive planting pass on High and Ultra. It targets about 2.5 times the original per-court tree cap (21 trees per court), with clusters of three to seven trees, a tree line along the nearest mapped path and a five-shrub bed flanking the court entrance. The original pass and its buffers are untouched, so Low and Medium keep their exact prefix. On Bela Vista v10 (tile 35/-573) the plan grows from 19 items on Low and 27 on Medium to 81 on High, of which 67 are trees and 14 shrubs. Every placement keeps the four-metre facade belt, mapped paths, entrance points, existing props and the Ground hard cover clear.
- Draw families, batch keys and budgets are unchanged: courtyard items only enter batches the tile already emits.
- The far-tree LOD rework was not delivered in this round. Extending the @far tree mesh on High and Ultra changes `models[key + '@far'].geometry`, which the existing `test/props/models.test.js` pins as identical across quality tiers, and tagging species on the far mesh changes `aTreeSurface`, which `test/props/crown-outline.test.js` and the fringe test also pin. The brief did not authorise rebasing those tests, so the drafted shader cross-fade and `far === 2` tree variants were reverted rather than left unreachable. A future round needs an explicit decision on those pinned assertions, or a separate far-LOD key wired in `client/engine/render.js`.
