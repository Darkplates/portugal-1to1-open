# W05 Buildings

The baker classifies OSM footprints by functional tags, measured geometry, period, density and shared walls. Explicit height, roof, finish and colour tags take precedence. Inference uses the shared ID hash to select levels, roof defaults and regional finishes. The worker emits typed-array buffers grouped by material. Main-thread materials use the Three.js standard lighting, shadow, fog and colour-space pipeline.

## Public API

`shared/archetypes.js`

- `classifyBuilding(feature, ctx = {}) → { archetype, style, material, roofShape, roofHeight, roofDirection, height, minHeight, levels, facadeColor, roofColor, flags }`. The feature fields are `{ id, tags, rings, area, perimeter, centroid: [x, y] }` in zone metres. The context fields are `{ zone, lat, lon, density, sharedWallRatio, hasShops }`. Optional `landmark` and `outlineHasParts` supply flags when the caller has already made those decisions.
- `estimateLevels(archetype, style, area, seed) → number`. Returns a deterministic integer estimate of above-ground floors.
- `floorHeights(archetype, style, area = 0, seed = 0) → { floor, ground }`. Nominal upper and ground floor heights in metres for both baking and facade placement.
- `hash32(...ints) → uint32`. Re-exported from `shared/hash.js`.

`shared/regions.js`

- `styleAt(zone, x, y) → STYLE` and `styleAtLonLat(lon, lat) → STYLE`.
- `defaultTreeSpecies(style, lc) → TREE`. Explicit landcover overrides precede regional vegetation defaults.
- `isCostaNova(lon, lat) → boolean`. Used by the classifier to select timber in the lagoon-front mask.
- `STYLE_PALETTES[style]` supplies `facadeColors` as weighted `[rgb, weight]` pairs, `trimColors`, `frameColors`, `roofColors`, `azulejoProbability`, `balconyType`, `floorHeight`, `groundFloorHeight`, `bayWidth`, `windowWidth`, `windowHeight`, `chimneyType`, `roofDefault` and `facadeTreatment`. Colours are sRGB integers. Window dimensions are fractions of a facade bay and storey.

`client/buildings/`

- `build.js` exports `buildBuildings(tile, opts = {}) → MeshBuffers[]`. It accepts `{ detail: 0|1|2, level, time, detailCenter?: [tileX, tileY], detailRadius?: number }`. L0 defaults to detail 1 and higher levels to detail 0. Detail 2 applies extras and roof normal relief to the chosen tile, or to footprints with a vertex within the specified radius of `detailCenter` when supplied. The default radius is 150 m. UVs are in metres from the start of each original wall and from `groundZ`. The output keys are `bld.facade`, `bld.roof.tile`, `bld.roof.flat`, `bld.detail` and `bld.glass`. Detail 1 can emit four groups. RGB buffer colours are linear bytes.
- Facade attributes are `aStyle`, `aArch`, `aSeed`, `aFloorH`, `aGroundFloorH`, `aBayW`, `aColor`, `aFlags`, `aWallW`, `aFinish`, `aRoofline` and `aDetail`. `aColor` holds linear float RGB. The tile-roof batch includes `aRoofDetail`.
- `materials.js` exports `createBuildingMaterials(ctx) → Record<string, THREE.MeshStandardMaterial>`. It uses the shared `ctx.uniforms.uNight` reference. Standard lights and `scene.fog` drive the other lighting inputs. The Three.js import is resolved by the browser import map.
- `polygon.js` exports `triangulatePolygon(ring, holes = []) → { points, indices } | null` for direct geometry checks. `points` contains 2D coordinate pairs with counter-clockwise triangle indices.
- `catalogue.js` exports `createCatalogue(spacing) → Building[]` for the preview. It emits all 744 style and archetype pairs in enum order.

## Regional and geometry decisions

- The regional masks follow representative built fabric. Historic neighbourhoods take priority over city rings and suburban belts. Mainland rural transitions follow approximate coastal, mountain and interior limits. The archipelagos use zone-wide styles. The masks are hand-authored appearance boundaries.
- Baixa uses ochre, straw and muted pink plaster, limestone surrounds, regular tall bays, a 4.5 m ground floor, and occasional mansards with dormers. Alfama uses smaller irregular openings and faded plaster. Bairro Alto and Ribeira get more azulejo, while Porto uses narrow bays and granite surrounds. Avenidas Novas adds Deco fins and projecting bay slabs. Aveiro uses patterned tile and curved heads, with painted timber stripes selected separately on the Costa Nova frontage.
- Minho and the granite Beira use regular exposed masonry. The schist belt has thinner dark courses and dark roof tiles. White Alentejo houses use a painted barra, low-pitch gables and wide chimneys. Algarve homes often use flat terraces with a raised platibanda and pierced chimney stacks. Madeira uses warm plaster, red roof tile and dark trim. The Azores use white limewashed walls with dark basalt corners. Modern styles use subdued rendered finishes, enclosed balcony bays, aluminium-toned frames and occasional service units.
- The classifier interprets `roof:levels` as roof storeys above the tagged building levels. It chooses the later year for date ranges and the midpoint for a century. Bearing is clockwise from north. `roof:orientation=across` derives a slope direction from the footprint. Colour parsing accepts opaque CSS names and hex.
- Ear clipping bridges holes into a single boundary using visible segments. Invalid inner rings are omitted individually where the outer footprint remains simple. Rectangular and near-rectangular envelopes are clipped to the actual footprint and wall edges receive matching roof breaks. Cone, dome and onion profiles taper inward from the measured perimeter. Complex topologies use a deck at the tagged total elevation, with a lowered deck and inset parapet when the offset is valid.
- Top elevations exclude decorative projections such as chimneys and dormer caps. Raised parts use `groundZ + minHeight` and ground-bearing walls extend below `baseZ`. The worker respects the landmark, parent-outline and underground skip flags. L2 mass blocks use the engine's existing separate path.

## Run

```powershell
node --test test/buildings/
node test/buildings/benchmark.mjs
node test/buildings/baked-tile.mjs data/tiles-lisbon-flat
```

The baked-tile check is read-only and reports a skip when baked data is absent. The preview uses generated buildings and supports region and archetype selection, orbit, LOD and day/night controls. Serve it at `http://localhost:8080/buildings/preview.html` with the project server. The page resolves Three.js and OrbitControls from the pinned 0.170.0 CDN import map.

## Measured validation

Node v24.19.0 on the Windows workspace.

| Check | Result |
|---|---|
| W05 tests | 113 passed, including 58 classifier cases, 30 geographic fixtures, all 14 roof shapes, courtyards, attribute contracts, catalogue LODs and transferable buffers |
| Shared, engine and bake tests | 47 passed |
| Detail-1 synthetic worker tile | 1,500 buildings, 31,616 triangles, 4 material groups, 3,738,298 buffer bytes |
| Synthetic worker timings | 32.56 ms cold, 11.34 ms median, 14.19 ms p95 and 14.32 ms max across 20 measured warm builds after 5 warmups |
| Lisbon baked data scan | 5,632 L0 tiles, 595 with buildings, 87,328 buildings, 3,423,757 triangles and 363,803,773 aggregate buffer bytes. All emitted positions and normals were finite. |
| Densest Lisbon tile | `0/0/-170/-207.bin.gz`, 924 buildings, 40,064 triangles, 4 groups, 4,239,030 buffer bytes and 34.44 ms for the mesh build in the scan |
| Engine payload smoke test | The densest Lisbon tile produced 4 building batches and transferred successfully in the engine's worker payload |
| Preview grid | 744 buildings, with 14,376, 17,704 and 52,104 triangles at details 0, 1 and 2 respectively |

## Limitations and integration

- The regional boundaries and architectural defaults are hand-authored approximations. Buildings with missing OSM tags use contextual estimates. Straight-skeleton roofs, fully glazed interiors and street-level photographic matching are outside this model.
- The available Lisbon bake uses flat terrain. Tests with non-zero and independent ground and base elevations exercised the vertical contract. A Lisbon run with the actual terrain store remains pending.
- CPU geometry and shader-hook integration passed. Browser shader compilation and visual review remain unverified. Headless Chromium GPU initialization was denied in the workspace, and the required Three.js distribution was unavailable offline. Hardware frame-rate validation also remains pending.
- The current engine tile worker requests detail 1 for L0 tiles. The catalogue exercises detail 2. Live near-camera detail requires the engine to request detail 2 and supply the camera position in tile-local metres.

## Enum requests

The current enums cover the module. Costa Nova uses `STYLE.AVEIRO_NOUVEAU` with `MAT.WOOD` for the timber frontage treatment.

## Wave 3

The facade materials read the W19 atlas lazily on uniform upload. The worker selects a
ceramic family from the W24 profile weights and a motif from that family using independent
hashes of the building seed. Every wall of a qualifying building uses the same motif.
Whole-wall fields are used in the nineteenth-century Lisbon profiles and the Porto profile.
The historic Ovar, Peso da Régua and Lamego masks reuse the W24 industrial and Porto
townhouse profiles. These are small geographic priors with borrowed W24 rates. The sources
establish that tiled fronts exist there and provide no comparable probability of coverage.
Aveiro retains the W24 Art Nouveau friezes and uses the industrial family as a full-wall
repeat. Explicit azulejo material selects a field. Blue-and-white narrative motifs fit inside
their panel, and the industrial relief is painted in the atlas. Openings, surrounds, plinths
and cornices draw above the ceramic layer. The atlas-free case uses the W05 procedural
ceramic treatment and paint eligibility, with the new filtering and adjacent trim, openings
and roof style. The W19 texture offsets, repeat and lifetime remain owned by W19.

Palettes, bays, floor heights, window profiles, wall finishes, swatches and roof options now
come from `shared/style-data.js` at near detail. The render profile table uses one nearest-filtered
float texture shared by the glass and opaque facade materials. Old tiles resolve a profile
using their existing style, archetype and material and, for the small ceramic districts, their
position. Valid explicit tags win in the classifier. A bounded BGRI interval contained within an
appearance era can suggest that era. Broad bins can support historic attached massing, and a
census floor estimate can move the housing estimate by at most one storey. LiDAR needs at
least three paired samples, at least 60% coverage and consistency with the inferred envelope.
CAOP limits local variant selection. The classifying code excludes tagged parts, landmark
replacements and specialized uses from experimental height priors. A census- or LiDAR-based
height retains `BF.HEIGHT_ESTIMATED`.

The shader derives pixel footprints from continuous metre coordinates before branching.
Periodic rails, shutter slats, grilles, cladding and trim use analytic box coverage. Broad window
and shop grids blend towards their average colour when their period approaches two pixels.
The atlas shader filters inside the selected cell and resolves to its measured linear mean
under minification. A single compact material pass handles each of the far facades, far
pitched roofs and flat roofs. Far facades retain the legacy paint and roof palette for
continuity. Far roof tile relief is represented by its fully minified tint.

### Public API additions

```js
// shared/regions.js
styleProfile(style, era = null, variant = '') // -> StyleProfile
localCeramicVariant(zone, x, y, lon?, lat?, municipality?) // -> variant string or ''

// shared/archetypes.js
buildingStyleProfile(archetype, style, era = null, variant = '') // -> StyleProfile
floorHeights(archetype, style, area = 0, seed = 0, profile?) // -> { floor, ground }
estimateLevels(archetype, style, area, seed, profile?) // -> number
roofOptionFor(profile, seed, shape = null, allowMansard = true) // -> roof option or undefined
nominalRoofRise(shape, span, option, seed) // -> metres
classifyBuilding(feature, ctx = {}) // existing fields, optional appearanceEra and appearanceVariant
// ctx.bgri?: { epoch, floorsEst }, ctx.caop?: { freguesia, municipality, parishCode, municipalityCode },
// ctx.lidar?: { height, coverage, samples }

// client/buildings/appearance.js
selectAzulejo(profile, seed, material, arch) // -> [motifOrdinalPlusOne, placementCode]

// client/buildings/pattern-filter.js
periodicLine(coordinate, halfWidth, footprint, enabled = true) // -> coverage in [0, 1]
// coordinate, halfWidth and footprint are expressed in periods. footprint is a full pixel width.
```

`buildBuildings(tile, opts = {})` accepts W21's `styleRuralBuildings(renderTile)` result directly.
For L0, it also accepts the optional appearance strings on in-memory building records.
`bld.facade.far`, `bld.roof.tile.far` and `bld.roof.flat` use Float32 XYZ, signed Int8 XYZ normals,
linear RGB `Uint8Array` and the existing Uint32 indices. They omit UVs and custom attributes.
The standard shader normalizes the packed direction. The facade material decodes `aColor` and
`aLegacyPaint` from unnormalized linear RGB bytes. Its Uint16 `aAppearance` components are
profile row, swatch/visibility bits, motif ordinal plus one, and placement. These are worker
payload details. The codec and the STYLE and ARCH IDs have no changes.

### Run and validation

```powershell
node --test test/buildings/
node test/buildings/benchmark.mjs
node test/buildings/baked-tile.mjs data/tiles-lisbon-flat
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `/buildings/preview.html` on the local server. Append `?aa=0` for unfiltered
patterns or `?aa=1` for the default filter, `?azulejo=0` for the procedural fallback,
`?tiles=1` for the baked Camões tile, or `?selftest=1` for the render self-test.

Node v24.19.0. The comparison used the same old PTT1 tiles for both builds, four warm-up
passes and nine measured passes per window. It measures the sum of building buffer
`byteLength` values including indices. Timings cover CPU builds on predecoded tiles. L0
uses 25 tiles starting at (-174, -209) and detail 1. L1 uses 64 tiles starting at
(-47, -56) and detail 0. Both windows retain the same triangle counts.

| Stream | Before bytes/vertex | After bytes/vertex | Before bytes incl. indices | After bytes incl. indices | Reduction |
|---|---:|---:|---:|---:|---:|
| L1 facades | 73 | 18 | 113,095,768 | 34,358,208 | 69.6% |
| L1 pitched roofs | 36 | 18 | 13,192,752 | 7,431,420 | 43.7% |
| L1 flat roofs | 35 | 18 | 11,598,530 | 7,052,016 | 39.2% |
| L1 buildings total | | | 137,887,050 | 48,841,644 | 64.6% |
| L0 flat roofs | 35 | 18 | 19,998,817 | 11,778,246 | 41.1% |

Median L1 CPU build time for the full window fell from **456.68 ms to 284.73 ms**.
Median L0 time increased from **161.32 ms to 217.89 ms** as the worker resolved more
appearance fields. The synthetic 1,500-building detail-1 tile produced 31,616 triangles,
four batches and 3,423,404 bytes, with a 16.45 ms median and 21.70 ms p95 over 20 warm
worker builds. A read-only scan of all 5,632 legacy L0 tiles covered 87,328 buildings and
3,423,757 triangles. Every emitted position and normal was finite.

The CPU periodic-line test preserves mean coverage across the sampled footprints and
reaches zero output variance at half a period per pixel. Node tests exercise lazy atlas
binding and removal, deterministic choices, profile and OSM precedence, signed coordinates,
compact vertex layouts and W21 rural overrides. The building suite and ten adjacent suites
passed 285 tests. The local server returned HTTP 200 on all eight preview requests, and
the baked Camões endpoint decoded into 759 buildings. L1 buffer topology and distant paint inputs
were checked on the same legacy inputs. WebGL shader compilation, visual equivalence at
L1 distances and GPU timings remain unverified in a browser.

### Research

- Lisbon and the regional proportions, weights and palettes follow the [W24 style bible](../../research/architecture/STYLE_BIBLE.md).
- Ovar's municipal programme documents the surviving nineteenth- and twentieth-century fronts. [Municipality of Ovar](https://www.cm-ovar.pt/pt/menu/2880/azulejo.aspx)
- Porto's colour plan and the Douro Museum's Régua route informed the Porto and Douro placement. [Porto colour plan](https://portaldomunicipe.cm-porto.pt/documents/20122/285710/Brochura_Plano%2Bde%2Bcor.pdf/eadcc06a-caee-aa4b-d98b-2678cb036724#page=15) · [Douro Museum route](https://www.museudodouro.pt/books/plano-atividades-orcamento-2025/download/plano-atividades-orcamento-2025.pdf#page=125)
- Aveiro documents tiled upper walls and Arte Nova friezes and fields integrated with stone. [Museu da Cidade](https://museusdeaveiro.cm-aveiro.pt/museu-da-cidade/o-museu) · [Aveiro built heritage study](https://www.cm-aveiro.pt/cmaveiro/uploads/document/file/10611/3_estcaraterizacaosistemaurbano_201911.pdf#page=93)
- Shader integration references. [GLSL ES derivatives and explicit texture sampling](https://www.khronos.org/files/opengles3-quick-reference-card.pdf) · [Three.js r170 texture upload](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLTextures.js)

### Integration requests

- W29 can pass the W21 return value directly and upload `normals` using the input typed array.
  The compact material accepts the engine's existing unnormalized BufferAttribute.
- W03/W27 can preserve the optional appearance selected by the classifier in the PTT1
  BUILDINGS record, following the W24 proposal below. Until then, explicit dates and
  BGRI evidence can affect baked dimensions, while the renderer uses its legacy geographic
  and archetype fallback for per-building appearance after a decode.
- Run the preview self-test and visually compare `?aa=0` and `?aa=1` through the game
  integration browser. The L0 timing increase and the atlas shader should also be profiled
  in Baixa with the GPU target hardware.

### Enum requests

- No new STYLE, ARCH or MAT IDs. Request W24's optional BUILDINGS appearance byte for
  exact era and named variant rendering after the bake. Reserve 0 for existing tiles, 1–6
  for the published era order and 16–42 for the 27 W24 variant strings under an explicit
  versioned mapping. The renderer currently consumes strings when supplied in memory.

## Wave 4

Perspective interpolation of constant wall attributes caused the ground-floor speckle.
The shader used those floats for shop flags, bay dimensions and seeded detail decisions.
Rounding a flag before decoding its bit removed a small part of the artifact. Changing
only the old shader's constant wall varyings to `flat` removed the artifact in the
controlled grazing view, with the original geometry, materials and filters. Metre UVs
retain perspective interpolation and the shader measures their pixel footprint before
any divergent branches. The final shader uses integer flag decoding and integrates
periodic masks in the nearest period. This also fixes a separate cancellation case in
the old prefix integral at small projected footprints. The GLSL interpolation contract
specifies the provoking vertex for `flat` inputs. [GLSL ES 3.00, §4.3.9](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=57)

Ground-floor entry bays use a horizontal sill at the interpolated terrain grade at
each bay centre. Storefronts require the existing shop flag or explicit commercial
archetypes. Residential doors, glazing, stone reveals and sill highlights share the
wall shader. Seeded frontage layout varies entrance bay, door dimensions and trim.
Courtyard walls and raised parts keep windows and omit inferred ground entrances.
The soco or painted barra follows the local grade using the regional profile. Lisbon
retains the high ground storey and heavy stone surrounds. Porto and Madeira use
darker plinths and trim. Olhão's terrace profile draws a subdued panelled parapet
band. Costa Nova retains the board stripes and Aveiro, Ovar, Régua and Lamego retain
the W19/W24 ceramic application. The baked catalogue preview now draws and frames
the actual baked terrain.

### Interfaces

```js
buildBuildings(tile, opts = {}) // -> MeshBuffers[], existing keys and opts
createBuildingMaterials(ctx) // -> Record<string, THREE.MeshStandardMaterial>
facadeVariant(building, tile, ring, area, arch, style) // -> known variant ID or ''
periodicLine(coordinate, halfWidth, footprint, enabled = true) // -> coverage in [0, 1]
```

The near worker mesh replaces `aSeed` with `aSeedGrade`, an unnormalized `Uint16Array`
with three components. Its first component is the existing 16-bit seed. The other
two are centimetres relative to `groundZ`, biased by 32768, for the two ends of the
original wall. Split roof profiles carry the same endpoints. `aRoofline` is an
unnormalized `Uint16Array` with 2 cm steps relative to `groundZ` and a bias of 16384
units. These replace the old near-mesh fields at the same byte cost and use the
existing matching worker/material pair. The highest bit in the facade's `aFlags`
is mesh-private and suppresses ground access. The far streams still use 18 bytes
per vertex. Mesh grouping and PTT1 retain their existing layouts.

In-memory classifier `appearanceVariant` takes precedence. Optional in-memory
`building.caop` scopes the fallback when supplied. For PTT1 records with no variant,
the fallback checks the geographic mask against the footprint's vertex mean. It
requires an eligible flat, low residential building in the small Olhão core or a
small wooden house in Costa Nova. The ceramic districts keep their existing local
masks. A read-only national L0 sample found zero persisted appearance strings in
all five tiles. The selector assigned 1,584 of 1,996 buildings to `olhao-terrace`,
60 of 74 to `costa-nova-palheiro`, 106 of 179 in Ovar to `lisbon-azulejo`, and 104 of
207 in Régua and 52 of 76 in Lamego to `porto-townhouse`. These counts measure
eligibility heuristics and are separate from seeded ceramic motif coverage.

### Captures and validation

```powershell
node --test test/buildings/
node --test --test-concurrency=1 test/buildings/ test/shared/ test/style-data/ test/engine/ test/ground/
node test/buildings/benchmark.mjs
node test/buildings/capture.mjs
node server/server.mjs --port 8344 --tiles data/tiles-v2
```

The capture uses the actual facade/glass material hooks and L0 building meshes in
an offscreen OpenGL ES 3.0 framebuffer. Installed Firefox ANGLE used Direct3D 11
on the RTX 5080. It compiled and rasterized the old and new shaders with the r170
GLSL prefix conventions, flat diagnostic lighting and no atlas, shadows or detail
geometry. Synthetic capture cameras face a Baixa wall at 82° from its normal in
the horizontal plane. The solar direction is fixed at 14:30 local on 14 June 2026.
Resolution is 960 × 540 and all views use high/detail 1. The outlier check counts
red-channel pixels on the left half that differ by more than 20 byte values from
each of four neighbours, when the neighbours themselves span at most five values.

| Distance | Isolated pixels before | Isolated pixels after | PNGs |
| --- | ---: | ---: | --- |
| 2 m | 3,833 | 0 | [Before](../../test/buildings/evidence/2m-grazing-before.png) · [After](../../test/buildings/evidence/2m-grazing-after.png) |
| 20 m | 1,563 | 0 | [Before](../../test/buildings/evidence/20m-grazing-before.png) · [After](../../test/buildings/evidence/20m-grazing-after.png) |
| 150 m | 173 | 0 | [Before](../../test/buildings/evidence/150m-grazing-before.png) · [After](../../test/buildings/evidence/150m-grazing-after.png) |

The 20 m probes held all other inputs fixed on commit `70d4497`. Rounding and
masking `HAS_SHOPS` alone gave 1,511 outliers. Replacing the periodic filter alone
gave 1,562. Marking the constant facade varyings flat gave zero, isolating the
dominant mechanism. [Flag probe](../../test/buildings/evidence/20m-grazing-flags-probe.png) ·
[Filter probe](../../test/buildings/evidence/20m-grazing-filter-probe.png) ·
[Flat varying probe](../../test/buildings/evidence/20m-grazing-metadata-probe.png)

| Street view, eye at 1.8 m | Latitude, longitude | Triangles | Building bytes | PNGs |
| --- | --- | ---: | ---: | --- |
| Rua Augusta, Lisbon | 38.710280, −9.137530 | 9,529 | 778,262 | [Before](../../test/buildings/evidence/rua-augusta-before.png) · [After](../../test/buildings/evidence/rua-augusta-after.png) |
| Rua de São Miguel, Alfama | 38.711064, −9.129228 | 12,459 | 1,116,390 | [Before](../../test/buildings/evidence/alfama-before.png) · [After](../../test/buildings/evidence/alfama-after.png) |
| Praça da Ribeira, Porto | 41.140525, −8.613076 | 6,504 | 594,006 | [Before](../../test/buildings/evidence/ribeira-before.png) · [After](../../test/buildings/evidence/ribeira-after.png) |
| Rua Direita, Monsaraz | 38.443323, −7.380673 | 3,904 | 383,966 | [Before](../../test/buildings/evidence/monsaraz-before.png) · [After](../../test/buildings/evidence/monsaraz-after.png) |
| Rua de Santa Maria, Funchal | 32.648084, −16.902540 | 6,117 | 542,188 | [Before](../../test/buildings/evidence/funchal-before.png) · [After](../../test/buildings/evidence/funchal-after.png) |

Each pair uses the same building selection, terrain and camera. Four streets use
`data/tiles-v2`. The Ribeira L0 file was absent, so the capture used the current
baker in memory with the `data/features-v2` bucket and Copernicus terrain store,
round-tripped through PTT1. No source data was written. Review at these positions
showed clearer window reveals in Baixa and Ribeira, more distinct adjacent houses
in Alfama, a continuous graded barra in Monsaraz and darker thresholds in Funchal.
The native set is a diagnostic facade render. The full browser catalogue and game
pipeline still need a live session. Installed Edge returned its version, then the
GPU subprocess failed with `0xC0000022` before navigation. The local server returned
HTTP 200 for the preview, its checked modules and the 237,856-byte Camões tile.

Node v24.19.0 passed 206 building, shared, style-data, engine and ground checks. The new
cases cover float32 filter cancellation, split-wall grade packing, courtyard and
raised-part access, variant precedence and PTT1 fallbacks. For 1,500 synthetic
buildings, both versions emitted 31,616 triangles, four groups and 3,423,404 bytes.
The warm worker median/p95 were 23.14/29.12 ms before and 16.20/20.30 ms after, over
20 measured runs each. Other Wave 4 workers were active on this machine. These
timings establish the developer budget on the fixture and do not measure game FPS.
All five real street pairs used exactly the same triangle and buffer-byte counts.

### References and limits

- The shopfront and upper-floor proportions for Baixa and the historic commerce
  in Alfama and Zona Velha match the published building uses. Porto's colour plan
  documents granite surrounds and contrasting socos. Monsaraz's virtual survey
  identifies the painted streetscape on Rua Direita. [Lisbon municipal survey](https://bmpesquisa.cm-lisboa.pt/ords/app_bm.download_my_file?p_file=1118#page=7) ·
  [São Miguel, Visit Lisboa](https://www.visitlisboa.com/pt-pt/sobre-o-turismo-de-lisboa/associados/sao-miguel-d-alfama) ·
  [Porto colour plan](https://portaldomunicipe.cm-porto.pt/documents/20122/285710/Brochura_Plano%2Bde%2Bcor.pdf/eadcc06a-caee-aa4b-d98b-2678cb036724#page=15) ·
  [Monsaraz municipal survey](https://www.cm-reguengos-monsaraz.pt/visita-virtual-a-monsaraz-com-os-10-valores-da-sustentabilidade/) ·
  [Zona Velha, Visit Madeira](https://www.visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/passeios-publicos/zona-velha/)
- The Olhão fishing quarter documents white terrace volumes and geometric
  parapets. Ílhavo's municipality documents the wooden palheiros. The current
  geometry retains the baked roof shape and dimensions. [Olhão, Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/olhao) ·
  [Ílhavo heritage study](https://www.cm-ilhavo.pt/cmilhavo2020/uploads/document/file/8974/patrimonio__2013_.pdf#page=38)
- The facade shader illustrates recesses without modelling interiors. The
  threshold uses a straight grade between two samples just outside each wall.
  Narrow steps, abrupt height changes, pavement offsets and tile-edge relief can
  diverge from this approximation. Building-wide commerce metadata locates
  plausible bays. It cannot identify an exact surveyed storefront or entrance.

### Integration requests

- Carry the classifier's approved appearance code through the PTT1 bake and
  codec before pursuing exact CAOP-dependent rendering. Keep the existing
  fallback to support older tiles. Supply verified facade or POI-to-frontage
  anchors if they become available. Verify the browser and GPU performance
  with the full atlas and render pipeline when the Chromium launch is working.
- Consider municipality-scoped Tavira and Faro variants only with local
  historic-core and building-type evidence. Tavira's surveyed examples combine
  pilasters, platibandas and mixed terrace or four-sided roofs. Faro's historic
  centre has documented parapet, eave and cantaria types. Preserve explicit roof
  tags and avoid applying parapets across either municipality. [Museu Municipal de Tavira](https://museumunicipaldetavira.cm-tavira.pt/sites/default/files/Original%20Cat%C3%A1logo%20Cidade%20e%20Mundos%20Rurais_0.pdf#page=171) ·
  [University of Algarve, historic Faro survey](https://sapientia.ualg.pt/server/api/core/bitstreams/9e4b5a05-4be1-4adb-9236-f9b7d737c867/content#page=91)
- Pilot pierced chimney variants in the documented historic fabric of Alte,
  Salir and Querença in Loulé. Measure stack heights from verified examples
  before adding a taller distribution. In Ponte de Lima, use named and surveyed
  agricultural compounds to confirm the granite casa de lavoura type and its
  dependencies before turning the examples into a local prior. [Loulé villages, Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/alte-salir-e-queren%C3%A7a) ·
  [Património Cultural, agricultural ensemble in Sá](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=8546128)

### Enum requests

None. The access bit is internal to the transient mesh. The named variants reuse
the existing W24 profile IDs and the pending appearance-code mapping.

## Wave 6

The reported Ribeira camera exposes two overlapping building shells. At output pixel
`(100, 225)` in the diagnostic render, the front walls of OSM ways `1079535133` and
`239020089` intersect the camera ray at 4.309810 m and 4.309813 m, respectively. The
same wall endpoints appear in the v3 features. The smaller building has two mapped
storeys. The larger one is Muro da Ribeira, with an inferred height. The renderer gives
the measured wall priority on matching, co-oriented outer edges whose vertical ranges
overlap. A near-mesh bit in `aAppearance.w` applies a two-millionths clip-depth offset
to the estimated face. It leaves wall positions, UVs and the ceramic placement unchanged.
Opposite-facing adjoining walls and disjoint elevations keep their normal depth.

The shop grille is a second source of high-frequency contrast. Its 26 mm vertical bars
repeat every 170 mm and mask both glazing and emission. The shared box coverage now
fades the grille, balcony bars and horizontal roller/shutter slats to their duty cycle
over roughly 5.7 to 4 pixels per period. At close range the box still resolves the
original width. Residential entries use a single central seam. Garage/shed archetypes
use small utility openings and have no dedicated ground-floor slat path. Distant floor
and bay detail blends into a continuous wall/average-opening surface before unstable
per-bay predictions. The fully minified branch skips the opening, sash and balcony work.
Shader cornices are isolated horizontal bands and already integrate their screen-space
width. The diagnostic captures showed no separate repeated cornice artifact. Optional
detail-2 geometry and W19's upper-storey physical shutters are outside this result.

The facade materials still resolve `ctx.services.azulejo` lazily. Readable W19 canvases
produce one sRGB mip layer per motif. The shared atlas remains available for `?aa=0` and
readable metadata without a CPU canvas. Unwrapped metre UV derivatives drive
`textureGrad`, while repeat and panel coordinates stay inside the selected layer. Motif
layer copies preserve the W19 texel orientation and inset. The facade material pair
owns the derived 128 × 128 × 36 texture (2,359,296 base bytes, 3,145,680 bytes for the
full chain). W19 retains ownership of the source CanvasTexture and its UV transforms.
Missing atlas services use the existing procedural ceramic path. Unreadable replacement
textures use the original atlas rects and a conservative fade when minified.

The worker consumes `building.appearanceCode?: number` using W57's shared codebook.
A valid variant selects its complete profile. A valid era selects that band's regional
profile. Both drive near detail and the base paint and roof palette in the compact L1
stream. The existing explicit material and colour precedence and the baked dimensions
remain in effect. Absent, zero and unknown values retain the v3 fallback, including
in-memory appearance strings at L0. No new vertex stream or material batch is required.

### Interfaces and verification

```js
buildBuildings(tile, opts = {}) // -> MeshBuffers[], existing keys and opts
createBuildingMaterials(ctx) // -> Record<string, THREE.MeshStandardMaterial>
periodicLine(coordinate, halfWidth, footprint, enabled = true, limit = 0.5) // -> coverage in [0, 1]
```

Coordinates, half widths, footprints and the limit are in periods. The footprint is the
full pixel width. The filter starts its extra fade at `0.7 * limit` and reaches the duty
cycle at `limit`. Wave 6 uses `0.25` for narrow bars and retains `0.5` for ordinary bands.

```powershell
node --test test/buildings/
node test/buildings/benchmark.mjs
node test/buildings/capture.mjs --wave6
```

The diagnostic used `d1ce5ab` as the baseline, the unchanged national v3 tiles and a
synthetic high-frequency atlas in W19's layout. It compiled and rasterized the actual
facade/glass hooks with GLES 3.0 on ANGLE D3D11 (RTX 5080), at 960 × 540 and high/detail 1.
Dusk views use 4 December 2026 at 17:30 civil time and a fixed diagnostic emission and
light level. Day views use 14 June 2026 at 14:30 civil time. Counts are isolated red-channel
pixels in the left half, using the same four-neighbour rule as Wave 4. Topology and
worker buffer sizes were identical for each pair.

| View | Before | After |
|---|---:|---:|
| Reported Ribeira camera | [22,137](../../test/buildings/evidence/wave6/ribeira-reported-dusk-before.png) | [21](../../test/buildings/evidence/wave6/ribeira-reported-dusk-after.png) |
| Ribeira at 50 / 150 / 300 m | 862 / 5 / 4 | 0 / 0 / 3 |
| Baixa at 50 / 150 / 300 m | 0 / 0 / 7 | 0 / 0 / 6 |
| Funchal at 50 / 150 / 300 m | 0 / 10 / 1 | 0 / 11 / 2 |
| Synthetic 82° grazing view at 2 / 8 / 20 / 50 / 150 / 300 m | 0 / 223 / 428 / 294 / 244 / 0 | 0 / 0 / 2 / 0 / 0 / 0 |

The grille-only probe left the reported camera at 22,137. The final shader with the
depth offset disabled yielded 21,609 there. This isolates overlapping wall faces as
the cause of that camera's large unstable area. The grilles remain legible on the
resolved central shop front. At the distance test locations, the old motif sampling
and bay detail produced obvious interference at the Ribeira. Baixa and Funchal had
few isolated pixels in either version. The count is a diagnostic proxy for speckle,
and the atlas substitute stresses the filter without reproducing W19 artwork.

GPU cost counted at the injected shader source is four explicit `textureLod` samples
per visible atlas motif fragment before and one `textureGrad` after. Trilinear
hardware filtering determines the underlying texel work. Fully minified opening
fragments skip all sill, shutter and rail computations. Depth priority adds one
threshold, two multiplications and one addition per near-facade vertex in source.
There are no new draws. No full-browser per-pass timing was obtained. Edge launched
via the isolated QA helper, which reported GPU access denied (`0xC0000022`) and cleaned
up its profile. The GLES fixture omits the integrated sky, post-processing, real
Canvas artwork and the separate geometry for neighbouring tiles. Local overlap
priority covers matching L0 endpoints, including split roof walls. Partial, cross-tile
and equal-priority overlaps remain for the source/topology path.

Node v24.19.0 passed all 127 building checks. A loopback server returned HTTP 200
for the preview, five scripts and the 237,172-byte Ribeira response (565 buildings).
On that decoded tile, 25 alternating warm worker-builder calls per version went from
22.56/30.22 ms median/p95 to 25.45/39.54 ms while other Wave 6 workers were active.
That comparison measures CPU meshing. The synthetic 1,500-building benchmark still
emits 31,616 triangles, four groups and 3,423,404 bytes, with warm median/p95 of
23.74/30.54 ms in the final run. All suite entry points passed at test concurrency 2
with 1,089 passes and one skip for missing raw DEM input in 182.91 s. Bare `node --test`
also discovered standalone helper scripts and reported 1,285 passes, one skip and seven
failures outside the building paths. These were `audio/native.mjs`,
`engine/profile-browser.mjs`, `events/browser.mjs`, the ground p95 benchmark (50.35 ms),
`heritage/audit-walls.mjs`, `life/measure-wave6.mjs` and `qa/browser.test.js`, which was
present during the parallel run. The explicit test-entry run avoided the standalone tools
and passed the ground budget under lower concurrency.

### Integrated camera replay

Use the v3 server, `/?manual=1`, High, 960 × 540 at 100% render scale, vertical FOV 51°.
Each row gives the `__game.teleport(lat, lon)` start, the fixed camera eye and the aim
point. Triples are latitude, longitude and absolute elevation in metres. After the
teleport has resolved, place the eye in fly mode and aim at the given target. The
close Ribeira camera looks slightly up from the waterfront and keeps the shop
grille and the overlapping wall in view. For previews use `/buildings/preview.html`
with `?tiles=1&selftest=1`, `?azulejo=0` for procedural ceramics and `?aa=0` for the
unfiltered repeat patterns.

| Location and civil time | Teleport (lat, lon) | Camera eye (lat, lon, m) | Aim (lat, lon, m) |
|---|---|---|---|
| Ribeira, 4 Dec 17:30 | 41.1405, −8.6125 | 41.1405, −8.6125, 8.7932325 | 41.1405882, −8.6124828, 11.59 |
| Ribeira, 50 m, 4 Dec 17:30 | 41.1405251, −8.6130756 | 41.1402584, −8.6135501, 21.3651694 | 41.1405251, −8.6130756, 15.3651694 |
| Baixa, 150 m, 14 Jun 14:30 | 38.71028, −9.13753 | 38.7094739, −9.1388983, 44.4698515 | 38.71028, −9.13753, 26.4698515 |
| Funchal, 150 m, 14 Jun 14:30 | 32.6480844, −16.9025401 | 32.6472881, −16.9038182, 36.8851074 | 32.6480844, −16.9025401, 18.8851074 |

For a reproducible browser pose, import `project` from `/shared/geo.js`, then project
eye and aim with `project(__game.player.zone, lon, lat)`. Set `player.mode = 'fly'`
and `player.{e,n,h}` to the eye. With `de`, `dn`, `dh` the aim minus eye, set yaw to
`Math.atan2(-de, dn)` and pitch to `Math.atan2(dh, Math.hypot(de, dn))`. Set the date
in the HUD and call `__game.setTime(17.5)` or `__game.setTime(14.5)` as specified.
Call `__game.step(1, 0)` repeatedly while the L0 tiles load. The capture command
prints the remaining 50 m and 300 m camera coordinates for each city.

### References

- [GLSL ES 3.00, derivatives and textureGrad](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=110)
- [Three.js r170 array texture and sRGB upload paths](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/webgl/WebGLTextures.js)
- [W24 appearance proposal](../../research/architecture/NOTES.md) and [W57 codebook](../../shared/appearance-code.js)

### Integration requests

- Compare the supplied poses with the full W19 Canvas atlas, integrated dusk lighting
  and normal game output. Confirm the performance cost on the target GPU.
- Consider the mapped `historic=citywalls` + `layer=-2` overlap at Muro da Ribeira in
  the bake/heritage path. Preserve the exposed wall and measured neighbouring building
  while resolving layered overlap, including partial edges and tile boundaries.

### Enum requests

`Building.appearanceCode?: number` at PTT1 BUILDINGS byte offset 55, unsigned 8-bit,
codebook version 1. Code `0` or an absent/unrecognized value uses the legacy fallback.
Codes `1–6` follow `ERA_BANDS` and `16–42` select the explicit variant table in
`shared/appearance-code.js`. W57's decoder and classifier now supply this contract. The
code is independent of ARCH, STYLE, MAT and BF and carries through L0 and L1. The depth
priority bit is private to the building mesh.

## Wave 8

The facade shader filters shop grilles, shutter and roller slats, balcony bars, and window
mullions with a tent footprint in the continuous wall coordinates. The footprint has unit
area. Fine repeats reach their duty cycle at four pixels per period, ahead of the two-pixel
Nyquist limit. The grille has its own dark iron colour and blocks window emission. A resolved
shop still shows individual bars. The fallback azulejo blends to the area-weighted colour
of one tile, including the grout. Repeating atlas motifs converge to the 1×1 mip for their
individual layer. Narrative panels keep their clamped sampling. The existing `?aa=0`
preview switch bypasses the pattern filters.

### Regional audit

The audit used the existing catalogue, named locations resolved through the shared style
lookup, and v6 national tiles. The renderer uses the baked archetype, measured shell, and
explicit colours and materials. The new choices are procedural in the absence of more
specific surface or decoration data.

| Region | Finding and change |
|---|---|
| Minho and Porto | Guimarães selects granite masonry. Porto's narrow historic profile selects granite surrounds, wrought-iron balconies and W19 azulejo families. Stone courses in the Guimarães sample are regularised and the standard shell has no local timber upper storey. |
| Trás-os-Montes | Undated Rio de Onor selected the general granite profile. Eligible unclassified homes in Rio de Onor and Guadramil now use the schist profile. Montesinho retains granite and gains a seeded slate option. The masks cover 165, 125 and 150 m from the respective OSM settlement anchors. Regional slate uses flat, staggered courses in the existing pitched batch. |
| Beiras and Costa Nova | The Beira granite and schist profiles select different masonry. Schist gains varied lengths and staggered thin courses, and the seeded clay/slab roof options now both reach the renderer. At Costa Nova, 42 of 51 nearby buildings in the sampled v6 tile selected the striped timber profile. |
| Lisbon | Baixa selects the Pombaline grid from its baked archetype. Alfama selects the hillside profile, with irregular bays and pastel render. Explicit azulejo and era-specific ceramic profiles remain available. Baixa includes baked contemporary records, so the grid treatment covers the Pombaline shells. |
| Alentejo | Whitewashed houses and Évora's historic profile already selected a barra. The barra now reads as a stronger continuous band with its existing ochre and blue palette where applicable. Eligible low houses use a wide, tapered hearth chimney at detail 1. |
| Algarve | The existing painted platibanda and inset açoteia are present on the corresponding profiles and roof shapes. Selected low houses now have a limewashed stack with open slots at detail 1. Tavira's surveyed mix of terrace and tiled roofs is represented using the baked roof shape. |
| Madeira | The traditional profiles now draw fully coloured volcanic-stone corners and surrounds against pale render. Existing clay hips and bright wall colours remain visible. Santana and modern profiles use their own treatments. |
| Azores | Traditional profiles now draw dark basalt quoins, surrounds and a plinth against limewash. The 26 named Terceira impérios are handled by the island landmark registry. Generic residential profiles do not infer ceremonial buildings. The existing explicit `terceira-imperio` profile and landmark mask passed the profile test. |

Sources for the local variations and materials are the [Montesinho park field survey](https://www.mdpi.com/2075-5309/14/8/2321),
[Rio de Onor municipal survey](https://www.cm-braganca.pt/cmbraganca2020/uploads/writer_file/document/1233/Carateriza__o_Rio_de_Onor.pdf#page=1),
[Montesinho traditional architecture survey](https://uwe-repository.worktribe.com/index.php/OutputFile/14544318#page=8)
and [Cerdeira rehabilitation survey](https://cm-lousa.pt/wp-content/uploads/2019/01/Projeto_ERU_Cerdeira.pdf#page=16).
The placement and vocabulary for the remaining regions follow the [W24 style bible](../../research/architecture/STYLE_BIBLE.md),
[Guimarães heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=75003),
[Tavira municipal survey](https://museumunicipaldetavira.cm-tavira.pt/sites/default/files/Original%20Cat%C3%A1logo%20Cidade%20e%20Mundos%20Rurais_0.pdf#page=169)
and [Angra municipal record for the Império dos Remédios](https://angradoheroismo.pt/wp-content/uploads/2018/07/Ata-da-2.a-Sessao-da-AMAH-de-30-04-2025.pdf#page=41).

### Interfaces and limits

```js
buildBuildings(tile, opts = {}) // MeshBuffers[], existing keys and opts
createBuildingMaterials(ctx) // Record<string, THREE.MeshStandardMaterial>
fineRepeat(coordinate, halfWidth, footprint) // [0, 1], JS reference for the GLSL filter
```

`fineRepeat` takes periods as units, with the half width in `[0, .25]` and the footprint
equal to the full pixel width. The near pitched mesh reuses `aRoofDetail` bits 1 for clay
relief, 2 for slate and 4 for untextured limewash on the chimney. The flat batch already
uses vertex colour. Each stack needs a convex roof footprint with adequate clearance and
no courtyard. The bake still supplies the roof shape. Slate shading applies to the actual
pitched faces, while difficult outlines may reach the existing flat-roof fallback. A pitched
rendilhado adds 60 triangles and a hearth stack adds 28. The cap is 180 stacks per tile,
adding at most 10,800 triangles. The stack coordinates are inferred rather than surveyed.
The floor and bay layout still follows the generic shell where there is no mapped frontage.

### Verification

```powershell
node --test test/buildings/
node test/buildings/benchmark.mjs
node test/buildings/capture.mjs --wave8
node test/buildings/capture.mjs --wave8 --procedural
```

Node v24.19.0 passed all 131 focused checks. The new tests exercise phase and duty cycle,
13 geographic style/archetype cases, explicit material and colour precedence, slate
across LODs, regional chimney sizes, raised parts and the dense-tile cap. Read-only L0
builds of the eight camera tiles in each of v5 and v6 produced finite positions and
normals. The Rio de Onor tile yielded 2,748 schist facade vertices and 239 slate roof
vertices in both datasets.

The whole suite ran once with
`node --test --test-concurrency=2 'test/**/*.js' 'test/**/*.mjs'`. It finished in
175.12 s with 1,574 passes, three failures and one skip for absent raw Copernicus
TIFFs. The failures were outside W82. Two island landmark tests hit a missing
`THREE.Path` constructor in the Convento da Esperança fixture. The landmark
placement audit had 547 survey controls for 597 registry entries.

At 0.18 periods per pixel, a quarter-pixel motion changed a representative grille mask
by 0.130 RMS before and 0.094 RMS after over 4,096 phases. Mean ink stays at 0.154.
The native capture compiles and draws the production facade, glass and roof hooks using
ANGLE/D3D11 on an RTX 5080, 960 × 540, High/detail 1. It compares with commit `78438ca`.
The fixed dusk door at the v6 Ribeira pose shows a resolved grille and returns the same
isolated red-channel outlier count before and after (6 with the stress atlas and 0 with
procedural ceramics). Moving high-contrast bars were assessed by the phase test.
At 50 m and 82° grazing with procedural azulejo, the isolated-pixel count falls from
19 to 12. The diagnostic uses a flat lighting approximation, plus facade emission at
dusk. The atlas mode uses a synthetic high-frequency pattern in the W19 layout. The
live browser's lighting, W19 artwork, decor, landmarks and GPU frame rate still need
verification in the integrated game.

| Detail-1 input | Triangles before → after | Material batches | Transfer bytes before → after |
|---|---:|---:|---:|
| Synthetic 1,500-building Lisbon tile | 31,616 → 31,616 | 4 → 4 | 3,423,404 → 3,423,404 |
| Ribeira v6 | 20,337 → 20,337 | 4 → 4 | 1,863,760 → 1,863,760 |
| Évora v6 | 37,566 → 42,606 | 3 → 3 | 3,543,156 → 3,966,516 |
| Tavira v6 | 27,256 → 33,976 | 4 → 4 | 2,401,216 → 2,890,096 |
| Synthetic 1,500-building forced Algarve eligibility, cap reached | 31,616 → 42,416 | 3 → 3 | 3,423,404 → 4,244,204 |

The synthetic Lisbon worker measured 14.27 ms median / 17.73 ms p95 before and
19.61 ms median / 26.80 ms p95 after in separate 20-run samples. Other Wave 8 workers
were active, so this timing comparison combines the code change and machine load.
The new build was within the 40 ms warm p95 budget on that fixture.

### Integrated camera replay

Use the v6 server at `/?manual=1`, High, 960 × 540 or larger, 51° vertical FOV,
Clear Nortada and time scale 0. Use the date and civil time in each row. Call
`await __game.teleport(lat, lon, { exact: true })` and step as tiles arrive. Apply
`mode: 'fly'`, `h`, `yaw` and `pitch` to `__game.player` after teleport.
Angles are radians. Set the date in the HUD, call `__game.setTime(hour)` and
`__game.step(1, 0)`. Angle zero looks north.

| View | Date and local time | Latitude, longitude | h (m) | yaw | pitch |
|---|---|---|---:|---:|---:|
| Ribeira, Cais da Ribeira, lit shop grille | 2026-12-04 17:30 | 41.1405000, −8.6125000 | 5.80 | −0.15215 | 0.15039 |
| Guimarães, Rua de Santa Maria, granite facades | 2026-06-14 14:30 | 41.4439473, −8.2927816 | 199.09 | −0.37742 | 0.10687 |
| Alfama, Rua de São Miguel, pastel narrow houses | 2026-06-14 14:30 | 38.7110640, −9.1292280 | 20.00 | −1.34569 | 0.08082 |
| Évora, Rua 5 de Outubro, ochre barras | 2026-06-14 14:30 | 38.5713594, −7.9080294 | 308.46 | 1.80769 | 0.10691 |
| Tavira, Rua da Liberdade, pierced chimney | 2026-06-14 14:30 | 37.1253122, −7.6503228 | 15.60 | −0.03835 | 0.09301 |
| Funchal, Rua de Santa Maria, dark cunhais | 2026-06-14 14:30 | 32.6480844, −16.9025401 | 13.89 | −2.04659 | 0.10690 |
| Angra, Rua Francisco de Ornelas, basalt trim and Império dos Remédios | 2026-06-14 13:30 | 38.6536395, −27.2150393 | 40.05 | −0.85712 | 0.06198 |
| Rio de Onor, Rua da Igreja, schist and roof profiles | 2026-06-14 14:30 | 41.9400890, −6.6156723 | 724.00 | 0.66340 | −0.29989 |

At the Ribeira, move horizontally across the frontage in small increments and retreat
until the grille becomes subpixel. Check the lit centre opening, adjacent azulejo wall
and their transition under the live render pipeline. At Tavira, check the light chimney
over the low red roof, left of the postwar block. At Angra, inspect the registered
Império separately from the surrounding residential wall finishes.

### Integration requests

- Replay the Ribeira pose and movement with the live W19 atlas and dusk rendering to
  verify the visual report. The native v6 frame did not reproduce a strong door
  artifact at the exact eye above.
- Preserve surveyed covering and frontage metadata if it becomes available. It can
  distinguish old slate roofs from later clay repairs and support mixed granite/timber
  buildings in Guimarães. Assess the complex-roof fallback separately before applying
  more inferred slate coverage to irregular northeastern footprints.

### Enum requests

None.

## Wave 10

### Audit of the v7 tiles

| Place | Before this change | Current rendering |
|---|---|---|
| Funchal, Sé and Rua dos Murças | The three nearest sampled shells use `MADEIRA / MODERN_APARTMENT / AUTO`, with no appearance code. The render fallback picked the post-war apartment profile, which uses grey trim (`#aaa49a`, `#858580`) and has no volcanic-stone surround. Rua dos Murças is a pedestrian sett way and used the island-wide basalt sett material. | The qualifying shells keep the baked archetype and use pale limewash with charcoal-grey cantaria. Rua dos Murças uses traditional pebble paving. |
| Funchal, Rua de Santa Maria | By the camera, terraced and detached houses used the existing Madeiran rendered house profile. Its dark stone trims were present. Painted shutters and iron balconies had 26% and 24% building-level probabilities, before the bay-level selection. The unhewn cobblestone tag on way 449220689 bakes as sett, so the street used the same material as Rua dos Murças. | Stronger basalt surrounds, larger green or brown shutters and more iron balconies. The paved lane uses a dark field of rounded pebbles with pale floral outlines. |
| Ponta Delgada, Portas da Cidade | The adjacent generic and terraced houses used the existing Azorean limewashed house profile and basalt surrounds. Island kerbs and setts already used basalt. The square polygon used the default diagonal calçada, and the crossing pedestrian ribbon was sett. | Bright limewashed walls, near-black surrounds and pale limestone with dark stars on the pedestrian surface. |
| Angra, Rua Direita | Baked styles were Azorean. Townhouses used the same limewash as Ponta Delgada, while undated apartments such as OSM 859405893 used the post-war fallback. Some unraised entries decoded with a `minHeight` of 0.00023 m from the tile height quantisation. Rua Direita itself is a sett residential street. | A mix of pale, ochre, pink, light green and blue walls with basalt surrounds and iron balconies. The vehicular road keeps its setts. Sidewalks and pedestrian surfaces in the centre use an interlaced diamond pattern. |

The three appearance districts use hand-drawn convex polygons in the appropriate projected
zone. They are approximations of the built fabric. Eligible residential shells, civic
buildings, shops and hotels get the traditional frontage within each district. The heuristic
preserves tagged paint and materials, named variants, contemporary archetypes and dated
post-war profiles. Near-zero decoded offsets up to 5 mm within the district's tile window
count as ground contact. Clay colour follows the existing pitched geometry and explicit
roof colour. Existing distant batches use the selected paint at detail 0. The shader adds
the cantaria, shutters and ironwork at near detail using the existing facade vertices.

The road worker selects the new surface for mapped pedestrian and footway ribbons with
stone-compatible surfaces, plus generated sidewalks near the same streets. The selection
uses the local fragment midpoint at district boundaries. Streets and mapped plazas share
the existing `gnd.calcada` material. The fragment shader selects polygon paving by the
same district boundaries using zone coordinates. Both the stone pitch and the metre-scale
motifs fade to their area means at four pixels per period. The shader uses the town origin
before interpolating metres, so pattern phase is continuous across tiles and origin rebases.
W83's road and area pool attributes still reach the existing lighting hook.
The Funchal district contains the mapped Adro da Sé, the central Avenida Arriaga
promenade and both Largo do Pelourinho pedestrian polygons (459563278 and 699782410).

At the reported Funchal walking arrival, all 81 sampled landcover cells in a 36 m window
are `DEFAULT`. The mapped grass areas in that tile start about 55 m away. A read-only
probe of the Rua dos Murças pavement found terrain above the old ribbon at 584 of 3,078
sampled interior points, with a maximum intrusion of 9.36 cm. Sampling the terrain at
both pavement edges and allowing 9 cm of lift cleared all 3,078 probes with the same
18 ribbon triangles. The measurement covers the paved width on the decoded L0 terrain.
The browser replay should distinguish exposed land outside the mapped paving from that
terrain piercing.

### Interfaces

```js
islandTownAt(zone, e, n) // district | undefined, coordinates in zone metres
islandTownInTile(tile) // district | undefined, using the tile's projected bounds
islandFacadeProfile(building, tile, ring, arch, style, era, variant) // StyleProfile | undefined
islandPavingVisibility(periodsPerPixel) // [0, 1], CPU reference for the GLSL fade
patchIslandPaving(material, player) // returns the same gnd.calcada MeshStandardMaterial
```

`buildBuildings(tile, opts = {})` and `buildRoads(tile, opts = {})` retain the
`MeshBuffers[]` return format. The existing `aGroundStyle` field carries local render
IDs 9–11. The tile adapter spreads the building material map after the ground
map. `createBuildingMaterials(ctx)` uses that integration point to provide the
extended `gnd.calcada` material alongside its existing facade and roof materials
when the game supplies a player. This lets the existing paved-area and lighting
paths share the material using the current worker ownership boundaries. The factory
constructs the ground material set once more at startup and disposes its unused
materials before they compile. PTT1 tiles remain compatible.

### Research

- The Madeiran geological survey describes rounded volcanic pebbles and pale sedimentary
  stones. The regional archive documents their use in floral and geometric ornament.
  The tourism photographs show the narrow paved lanes and the pedestrian avenue.
  [Regional survey photographs](https://geodiversidade.madeira.gov.pt/images/fotorreportagem_23_24/Cal%C3%A7ada_Madeirense.pdf#page=11)
  · [Regional archive](https://ahm-abm.madeira.gov.pt/index.php/ahm/article/download/113/132/474#page=72)
  · [Visit Madeira, Zona Velha](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/passeios-publicos/zona-velha/)
  · [Visit Madeira, Avenida Arriaga](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/passeios-publicos/avenida-arriaga/)
  · [Funchal stone surrounds, photographic catalogue](https://commons.wikimedia.org/wiki/Category:Trachybasalt_door_frames_in_Funchal)
- The Ponta Delgada photographs show the contrast between the pale paving and dark stone.
  The municipal design study distinguishes limestone paving around the monuments from the
  darker basalt streets. [Visit Azores photograph](https://azoresphotos.visitazores.com/site/show/1526)
  · [Atelier Baum design study](https://atelierbaum.com/project/ponta-delgada/)
- The Angra municipality records the coloured façades and iron balconies of Rua Direita
  and the woven geometry of Praça Velha. The tourism guide includes photographs of the streets.
  [Municipal architectural guide](https://angrosfera.cmah.pt/publi/publicacoes/livros/Angra-CidadeTransatlantica.pdf#page=28)
  · [Municipal photo guide](https://angradoheroismo.pt/wp-content/uploads/2019/07/angra_do_heroismo_6_questoes.pdf#page=2)

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/ test/ground/ test/render/ test/render/night-lighting.test.js test/ground/waterfront.test.js
node test/buildings/wave10-audit.mjs data/tiles-v7 76fb55d
node test/buildings/wave10-shaders.mjs
```

Node v24.19.0 passed 202 focused checks, including the waterfront suite. The ANGLE/D3D11 fixtures linked the live
facade, glass and calçada hooks on an RTX 5080, including the W83 night hook.
They use a lightweight shader harness. The isolated browser preflight
failed on `Win32_Process: Access denied` before launch. Integrated visual
validation and GPU frame rate remain host checks.

The four matching island L0 tiles decoded from each of v5, v6 and v7. Their
building and road buffers produced 208,497, 208,459 and 208,463 finite vertices
respectively. Root automatic discovery produced no test output after 75 seconds.
The explicit full-suite run below finished in 249.63 s with 1,709 passes,
three failures and one skip for absent raw Copernicus TIFFs.

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The three failures are in `test/landscape/cliffs.test.js`, outside the owned
paths. Its cliff patch requires a regular-grid terrain buffer, while the
concurrent waterfront split adds vertices. The same four cliff tests passed
with only `client/ground/terrain.js` loaded from `4955f88` in memory.

The v7 audit runs 35 measurements per predecoded tile after 10 warmups,
at High/detail 1, using the previous code in `76fb55d` for comparison. Roads
and areas are counted after worker mesh merging. The timing columns are p95
CPU milliseconds for buildings and roads respectively. Shared machine load
varied between samples.

| Tile | Building triangles before → after | Building batches | Paving and ground-structure triangles | Road and area batches | Building p95 before → after | Road p95 before → after |
|---|---:|---:|---:|---:|---:|---:|
| Funchal Sé / Murças `1/0/-20/-44` | 24,752 → 24,752 | 4 | 32,818 | 7 | 17.04 → 13.44 | 5.07 → 4.84 |
| Funchal Santa Maria `1/0/-19/-44` | 16,298 → 16,298 | 4 | 23,847 | 8 | 11.54 → 8.63 | 3.80 → 3.40 |
| Ponta Delgada `4/0/-47/41` | 5,663 → 5,663 | 4 | 18,317 | 8 | 3.26 → 2.86 | 1.68 → 1.78 |
| Angra `3/0/132/1` | 14,196 → 12,696 | 4 | 26,043 | 10 | 6.27 → 5.89 | 1.93 → 1.81 |
| Lisbon Camões `0/0/-172/-207` | 27,717 → 27,717 | 4 | 41,437 | 9 | 13.42 → 12.62 | 3.83 → 3.75 |
| Synthetic Lisbon (1,500 buildings) | 31,616 → 31,616 | 4 | — | — | 15.76 → 17.82 | — |

Angra's reduction comes from treating decoded near-zero offsets as ground
contact, which drops the raised-part soffits. The new paving styles apply
to 11,894 road/sidewalk vertices at the Sé tile, 7,002 at Santa Maria,
5,370 at Ponta Delgada and 5,526 at Angra. A v7 plaza uses the same material
and evaluates its district per fragment.

### Integration requests

Replay against the v7 server in `/?manual=1`, High, 4 December 2026 at 11:00
local, Clear Nortada, with time scale 0. Set the date in the HUD. Use
`__game.teleport(lat, lon, { exact: true, mode, h })`, wait for the landing
tile, then set the yaw and pitch and call `__game.step(1, 0)`. Walking
height is ground contact. The walking eye is another 1.68 m above it.

| View | Latitude, longitude | Mode | h (m) | yaw | pitch |
|---|---|---|---:|---:|---:|
| Funchal, Avenida Arriaga facing the Sé | 32.6480320, −16.9093300 | walk | 19.20 | −1.409 | −0.08 |
| Funchal, Rua dos Murças at the reported snap | 32.6477393, −16.9083856 | walk | 15.85 | −1.374 | −0.05 |
| Funchal, Rua de Santa Maria east along the lane | 32.6480844, −16.9025401 | walk | 12.09 | −1.583 | −0.05 |
| Funchal old town aerial | 32.6480000, −16.9080000 | fly | 150 | −1.571 | −0.50 |
| Ponta Delgada, Praça Gonçalo Velho Cabral facing Portas da Cidade | 37.7392600, −25.6680200 | walk | 4.66 | 0.954 | −0.10 |
| Angra, Rua Direita looking uphill from the sidewalk | 38.6548586, −27.2187432 | walk | 15.69 | 0.202 | 0.00 |

The original walking repro uses `__game.teleport(32.6478, -16.9084, { mode: 'walk' })`
so W81 picks the lane. At 21:30, repeat Rua de Santa Maria and the Portas
square to review the warm pools on both paving types. At 11:00, retreat
along the street and look across the paving at a grazing angle to review
the stone-scale transition.

### Enum requests

None.

## Wave 14 (W109)

The reported Barredo gap is on the mapped escarpment by the Escadas do
Barredo and beside the Horta da Lada. The surrounding mapped buildings
reach the building batches. Monsanto's sparse coverage is already present
in the December 3, 2026 OSM extract. Its 11 landmark replacements have
matching authored building parts. The regression fixture exercises the
existing bake, codec and renderer at both sites.

### Barredo, Porto

The 80 m disk centred at 41.1410° N, 8.6122° W contains 118 building
records in `features-v4` by polygon area centroid. The brief's 119 is
reproducible using the arithmetic mean of the outer ring vertices. That
measure adds way 226606036. The same 118 IDs are in tile `0/0/-79/319`
in v5, v6, v7 and v8. All 118 produce indexed facade vertices in the
full worker tile batch. None is flagged as a landmark, a part outline or
underground. The regional subset produces 4,391 building triangles in
three batches at detail 1. The full v8 tile has 565 building records and
produces 19,926 building triangles in four batches. The builder iterates
over the entire tile building list. The sampled regional roofs all
clear the baked terrain at their footprint centroids by more than 2 m.

CPU rays from the reported fly camera intersected the front faces of the
v8 High-preset worker terrain, waterfront and generic building meshes.
The centre ray hits terrain at 41.1412862° N, 8.6117451° W and 28.56 m
ASL. That point is outside mapped building footprints, about 7 m from
mapped cliff way 239135441 and 8 m from a vertex of the Escadas do Barredo
way 210551805. At yaw 0.15 and the original pitch, the hit is inside OSM
allotment 226828711, Horta Biológica Lada. At the original yaw and pitch
−0.22, the first hit is the roof of building 210736434 on Rua da Lada.
This identifies the open slope in the centre and the surviving houses
below it. The municipal surveys separately confirm the Escadas do Barredo
and Senhora das Verdades escarpments over the Ribeira tunnel and the urban
allotment beside them. [GO Porto, escarpment works](https://goporto.pt/portefolio/estabilizacao-de-escarpas-do-barredo-e-verdades_1)
and [Câmara Municipal do Porto, Horta da Lada](https://ambiente.cm-porto.pt/hortas/horta-da-lada).

### Monsanto

An independent read of building-tagged ways and relations from the
local PBF (Geofabrik replication sequence 4988) found exactly the 16
closed building ways in the 150 m disk at 40.0385° N, 7.1150° W. There
were 27 closed building ways in the 400 m disk and no building-tagged
relation with a way member in the scanned local window. A fresh bbox
extraction took 25.13 s and recovered the same 16 IDs in the smaller
disk. The existing national feature extract and all four tested tile
versions contain those IDs. The 150 m control lies in `0/0/169/81`.
Five buildings reach the generic batch and the other 11 match building
parts by ID in `aldeia-de-monsanto`, including the Torre do Relógio.
When the landmark registry entry is absent, the worker emits the
generic facades for all 16. The landmark inventory and the PBF together
show a source-coverage gap. The real village's total footprint count
was not measured. [Património Cultural, Aldeia de Monsanto](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74233).

### Verification

`test/buildings/regional-coverage.test.js` compares the IDs selected
geometrically from the source buckets and decoded PTT1 tiles. It checks
indexed facade geometry in the full worker batch with the live landmark
registry and the rural appearance adapter. The test also checks the
replacement IDs against the authored parts and exercises the missing
landmark fallback. The archived tiles default to v8. Set
`PT1TO1_TEST_BUILDING_TILES` to check a different tile set.

```powershell
node --test test/buildings/regional-coverage.test.js
node --test --test-concurrency=1 'test/buildings/index.js' 'test/buildings/regional-coverage.test.js' 'test/bake/*.js'
node pipeline/bake/run.mjs --features data/features-v4 --terrain data/terrain-v6 --enrich data/enrich --out pipeline/bake/.wave14-w109-barredo --zone 0 --bbox '-8.6133,41.1403,-8.6112,41.1417' --threads 1
$env:PT1TO1_TEST_BUILDING_TILES = 'pipeline/bake/.wave14-w109-barredo'
node --test --test-name-pattern 'Barredo' test/buildings/regional-coverage.test.js
Remove-Item Env:PT1TO1_TEST_BUILDING_TILES
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --bbox '-7.124,40.032,-7.108,40.045' --threads 2 --out pipeline/bake/.wave14-w109-monsanto
```

Node v24.19.0 passed 193 focused checks in 25.53 s. The fixture
passed both sites independently on v5–v8. A fresh regional Barredo pilot
produced 274 tiles and 8,932,215 compressed tile bytes over one L2 cell
in 19.52 s, with 28,569 shared classifications and zero fallbacks.
The new L0 tile retained all 118 tested footprints and facades. The
pilot output was used for verification.
The isolated detail-1 building benchmark measured 36.48 ms cold,
13.82 ms median and 16.57 ms p95 on 1,500 buildings, with 31,616
triangles in four batches. In the full suite, the same benchmark
measured 46.03 ms cold, 15.88 ms median and 20.34 ms p95.

The full Node suite ran once with two test processes. It explicitly
selected the 88 files using `node:test` under `test/`, `client/`,
`pipeline/`, `shared/` and `tools/`, plus the building benchmark.
It finished in 161.40 s with 1,662 passes, five failures and two
skips for unavailable Copernicus TIFFs. Both coverage cases passed.
The water-shader test reported unresolved `coastSurfaceOccupancy`
and `coastVectorDistance` in two runs through the test entry points.
The other three failures were the Ribeira and Ribeira das Naus
timing cases and their parent assertion in the waterfront suite.
The isolated rerun used
`node --test --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js`
while other Wave 14 work was active. Its 30 ms limit applies to the CPU
batch p95. Four sites exceeded the limit in that rerun.

| v7 waterfront control | Full-suite CPU p95 (ms) | Isolated CPU p95 (ms) |
|---|---:|---:|
| Ribeira | 31.17 | 36.50 |
| Ribeira das Naus | 36.33 | 39.17 |
| Cais do Sodré | 23.50 | 33.83 |
| Gaia | 7.83 | 10.50 |
| Aveiro | 26.00 | 33.83 |

### Integration requests

Replay the original Porto camera, a second camera exposing the mapped
rooftops below the escarpment, and the original Monsanto camera in v8.
Use High, 21 June 2026, clear weather and time scale 0. The ray test
covers CPU terrain and buildings. Browser pixels, lighting, vegetation
and the full landmark scene were outside this verification.

```json
[
  {"name":"barredo-escarpment","lat":41.1395,"lon":-8.6110,"mode":"fly","h":60,"yaw":0.3,"pitch":-0.15,"time":11,"wait":30},
  {"name":"barredo-roofs","lat":41.1395,"lon":-8.6110,"mode":"fly","h":60,"yaw":0.45,"pitch":-0.22,"time":11,"wait":30},
  {"name":"monsanto-village","lat":40.039,"lon":-7.115,"mode":"fly","h":820,"yaw":3.14,"pitch":-0.3,"time":12,"wait":30}
]
```

For a future historic-village coverage pass, use surveyed municipal
footprints or DGT CartTop `Edifício` polygons where suitable coverage
and redistribution rights can be verified. Retain the source ID,
licence and survey date. Transform to zone metres and reconcile
against OSM and landmark footprints by spatial overlap. Audit attached
row houses, rock shelters and terraces individually. Preserve mapped
buildings, and feed supplemental footprints through the current bake
with explicit heights when surveyed and regional estimates otherwise.
Compare coverage against orthophotography before publishing the pilot.
COS settlement polygons can guide the scope of the audit. They give
land use at parcel scale. [DGT CartTop, Edifício](https://www.dgterritorio.gov.pt/recart/CONSTRU%C3%87%C3%95ES/Edificio.html)
and [DGT COS specifications](https://geo2.dgterritorio.gov.pt/cos/ET/COS-Serie2-EspecificacoesTecnicas.pdf).

### Enum requests

None.

## Wave 15 (W114)

The facade shader derives pixel footprints from continuous wall coordinates
before branching. The tent filter keeps the coverage of each repeat equal to
its duty cycle under minification. The 74 mm shutter and roller slats fade
between about 4.5 and 3.1 pixels per period, preserving contrast on resolved
nearby shutters. Shop grilles and vertical balcony bars reach their mean by
4.8 pixels per period. Fine masonry, boarding, quoin and ceramic joints use
earlier cutoffs than broad cladding and trim. The curtain-wall material
filters the mullions and spandrels together and uses their uncovered area
for glazing and emission. Door seams and window muntins spread their pigment
over the opening as their projected stroke shrinks from about two pixels to
1.4 pixels. Grilles still affect both the visible surface and night emission.

Procedural ceramic fields drop their joint and motif contrast as the tile
repeat becomes undersampled. Readable atlas repeats use explicit gradients
and converge to the 1×1 mip for that motif. Atlas replacements without a
readable layer use the existing neutral ceramic colour once their base
texels become undersampled. Non-repeating panels in readable layers keep
clamped mipmapped sampling. The preview's `?aa=0` still bypasses the pattern
filters. These changes apply in the facade fragment shaders and use the
existing mesh attributes, draw batches and PTT1 tiles.

The v8 Boavista camera's approximate CPU sight lines intersect modern
apartment facades at about 20–60 m. Those estimates use baked footprints and
wall heights, and the 95 m camera altitude is above sea level. The GLES tests
isolate the shader patterns from the facade geometry and scene lighting.
[GLSL ES 3.00, derivatives and explicit-gradient sampling](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf#page=110)
and [GPU Gems, High-Quality Filtering](https://developer.nvidia.com/gpugems/gpugems/part-iv-image-processing/chapter-24-high-quality-filtering).

### Interfaces and verification

```js
createBuildingMaterials(ctx) // -> Record<string, THREE.MeshStandardMaterial>
fineRepeat(coordinate, halfWidth, footprint, limit = 0.25) // -> coverage in [0, 1]
```

`fineRepeat` uses periods as units and takes the full pixel width as its
footprint. The transition to mean coverage runs from `0.7 * limit` to `limit`.

```powershell
node --test --test-concurrency=1 test/buildings/ test/buildings/regional-coverage.test.js test/buildings/wave15.test.js
node --test test/buildings/benchmark.mjs
node test/buildings/wave10-shaders.mjs
```

Node v24.19.0 passed 140 focused tests in 3.19 s. The two regional coverage
checks passed on each of v5, v6, v7 and v8. The standalone shader smoke test
linked the facade, glass and calçada hooks with ANGLE/D3D11 on an RTX 5080.
Its launcher now passes the current ANGLE harness arguments.

The new fixture rasterizes the fine masks from the actual facade GLSL on
ANGLE/D3D11. It uses three subpixel phases and a 67° vertical field of view at
a simulated 1080-pixel viewport height. Energy is the mean squared second
difference of the linear 8-bit mask, reported at the worst phase. The bound is
`0.001` at each of 30, 60 and 120 m for each of the four masks. The reference
run at `7201ad9` fails the bound. The current run passes and retains each
repeating mask's expected mean to within 0.01.

| Distance | Shutter slats before → after | Shop grille before → after | Ceramic joints before → after | Door seam before → after |
|---|---:|---:|---:|---:|
| 30 m | 0 → 0 | 0.040375 → 0 | 0.056856 → 0 | 0.008444 → 0 |
| 60 m | 0 → 0 | 0 → 0 | 0.001304 → 0 | 0.005222 → 0 |
| 120 m | 0 → 0 | 0 → 0 | 0 → 0 | 0.001694 → 0 |

At 8 m the minimum peak-to-trough coverage over the three phases is 1.00 for
the slats, 1.00 for the grille, 0.64 for the joints and 1.00 for the door
seam. At 15 m the shutter rises from 0.00 to 0.82. Set
`PT1TO1_TEST_FACADE_REFERENCE=7201ad9` when running the fixture to reproduce
the reference failure and diagnostic readings.

The isolated detail-1 worker benchmark measured 41.01 ms cold, 13.77 ms
median and 17.91 ms p95 on 1,500 buildings. The full-suite run measured
56.83 ms cold, 22.14 ms median and 24.52 ms p95. Both emitted 31,616
triangles, four batches and 3,423,404 transfer bytes. This benchmark covers
CPU meshing.

The full Node suite ran 97 explicit entries with two test processes after
automatic discovery stalled without a report. It finished in 219.77 s
with 1,716 passes, five failures and two skips for unavailable raw
Copernicus TIFFs. All W114 checks passed. The failures were the four slow
controls and their parent assertion in `test/ground/waterfront.test.js`.
The 30 ms CPU batch p95 limit was exceeded at Ribeira (39.17 ms), Ribeira
das Naus (41.67 ms), Cais do Sodré (31.33 ms) and Aveiro (33.83 ms).

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs')
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=2 @suiteFiles
```

### Integration requests

Replay [wave15-W114.json](../../tools/qa/cameras/wave15-W114.json) with v8
in the integrated client at High quality. The Boavista entry exactly matches
the Wave 13 pose. The two Ribeira entries show the elevated report and the
earlier close dusk control. The capture tool uses the manual page's default
date of 21 June 2026 on a fresh profile. For the original Ribeira dusk
lighting, set the HUD date to 4 December 2026 and replay at 17:30 local.

```powershell
node tools/qa/capture.mjs http://localhost:8080 tools/qa/cameras/wave15-W114.json client/buildings/.wave15-captures
```

Integrated browser appearance, W19's authored artwork in the scene and GPU
frame cost remain unverified. The native fixture checks facade pattern
coverage. It does not evaluate depth overlap, geometric decor or shadows.

### Enum requests

None.

## Wave 16 (W118)

Closed rollers now cover the sash and glazing inside the opening. The facade
shader evaluates the 74 mm repeat against the larger of the two continuous
wall-metre pixel footprints. It uses the Wave 15 tent filter and the same
0.32-period cutoff, retaining 43% mean slat coverage. The conservative
footprint flattens the slats when the sides of the panel are foreshortened.
[Screen-space footprints and antialiasing](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-27-advanced-high-quality-filtering).

The baked Boavista camera also exposes co-oriented duplicate walls. The
left outline `830092050` shares a frontage with part `975674096`, and the
right outline `226058099` shares frontages with part `975674068`. Both sides
of each pair have mapped storey counts. They therefore received equal depth
in Wave 15. The worker now prefers the mapped part when matching co-oriented
edges with overlapping vertical ranges at the same height provenance. It
keeps Wave 6's mapped-height preference over estimated heights. Matching
uses the existing centimetre edge keys and 5 cm vertical overlap threshold.
The existing clip-depth offset marks the lower-priority facade vertices.
The match covers complete coincident edges within one tile. Differently
segmented edges, equal-priority duplicates and coplanar roof surfaces are
outside this rule.

`buildBuildings(tile, opts = {}) → MeshBuffers[]` and
`createBuildingMaterials(ctx) → Record<string, THREE.MeshStandardMaterial>`
keep their existing signatures. The implementation uses the existing
facade depth-bias flag and the existing PTT1 building flags.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/ test/buildings/regional-coverage.test.js test/buildings/wave15.test.js
node --test test/buildings/benchmark.mjs
node test/buildings/wave10-shaders.mjs
```

Node v24.19.0 passed all 142 focused checks. The three regional tests passed
against v5, v6, v7 and v8. The two Boavista pairs mark 8 and 32 outline
vertices respectively. Both pairs had zero marked vertices in Wave 15. The
full Boavista L0 tile `0/0/-83/323`, at High/detail 1, has 572 building
records, 20,980 building triangles, four batches and 1,804,480 transfer bytes
in both versions. ANGLE/D3D11 on an RTX 5080 linked the facade, glass and
calçada shader hooks.

The new GLES fixture projects a post-war Porto apartment panel at 67°
vertical FOV and a simulated 1080-pixel viewport height. It renders the live
facade albedo shader, including the window grid and sash, at three subpixel
phases. Energy is the mean squared second difference along both axes in the
linear 8-bit panel interior. Each entry is the maximum across the three
phases. The bound is 0.00002. Readback resolves to 87/255 at every distant
phase, within one byte of the analytic mean.

| Distance | Head-on, W114 → W118 | 60° off-normal, W114 → W118 | 75° off-normal, W114 → W118 |
|---|---:|---:|---:|
| 30 m | 0.000609 → 0 | 0.001395 → 0 | 0.000035 → 0 |
| 60 m | 0.001362 → 0 | 0 → 0 | 0 → 0 |
| 120 m | 0 → 0 | 0 → 0 | 0 → 0 |

At 15 m, oblique energy goes from 0.001016 and 0.001576 at 60° and 75°
to zero. Resolved head-on slat contrast in the Wave 15 mask fixture stays
at 1.00 at 8 m and 0.82 at 15 m. The final opaque panel's corresponding
linear albedo ranges are 0.063 and 0.051. To run the regression against the
previous implementation, set `PT1TO1_TEST_FACADE_REFERENCE=1e0f754` and run
the new case in `test/buildings/wave15.test.js` with
`--test-name-pattern 'GLES closed rollers'`. The reference run fails the
energy bound.

The Boavista pose was also replayed offscreen through the existing
`FacadeCapture.cs` rasterizer with the actual v8 tile, the exact 95 m pose,
1280 × 720, 67° vertical FOV, High/detail 1 and 21 June noon sunlight.
All three variants use the same simplified lighting. The depth-only pass
uses the current worker and Wave 15 material. Energy is the mean squared
horizontal and vertical second
difference of the displayed RGB luma. Pixel coordinates start at the top
left. The crops include the natural edges and details of each facade.

| Boavista crop (x, y pixels) | W114 | Depth only | W118 |
|---|---:|---:|---:|
| Left, [280, 490) × [90, 276) | 0.021546 | 0.003172 | 0.003172 |
| Right, [971, 1150) × [100, 620) | 0.008228 | 0.001143 | 0.001134 |

Depth ordering accounts for most of the measured change in those two
crops. The isolated panel fixture measures the independent shader effect.
The offscreen replay uses a single tile with building and terrain meshes
and omits the integrated scene's shadows, post-processing and decor.

The isolated detail-1 worker benchmark on 1,500 buildings measured 38.07 ms
cold, 12.92 ms median and 17.46 ms p95, emitting 31,616 triangles in four
batches and 3,423,404 transfer bytes. In a separate alternating in-process
comparison against `1e0f754` (8 warmups, 30 measured runs per version),
dense-fixture median/p95 changed from 11.96/17.92 ms to 12.03/16.13 ms.
Boavista median/p95 changed from 8.74/11.01 ms to 8.79/11.30 ms.

The full Node suite ran 97 explicit entries with two test processes. It
finished in 143.17 s with 1,723 passes, four failures and two skips. All
building tests passed. The dense worker benchmark measured 38.60 ms cold,
13.05 ms median and 18.08 ms p95 under suite load. Outside the owned paths,
the inland-shore warm pigment case, the Monsanto cloud energy case, and the
Ribeira das Naus timing control and its parent failed. The timing control
reported 31.17 ms p95 against its 30 ms limit. The isolated timing rerun
reported 33.67 ms p95 for Ribeira das Naus. The other four waterfront
controls passed in isolation.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs')
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=2 @suiteFiles
```

### Integration requests

Replay [wave16-W118.json](../../tools/qa/cameras/wave16-W118.json) on the v8
server at High quality. The Boavista camera matches the defect report.
Use 21 June 2026 for the noon comparison and 4 December 2026 for the
Ribeira dusk controls at 17:30 local. The clean manual capture uses
21 June by default. Set the date in the HUD for the December comparison.
Integrated browser appearance and GPU frame time still require host
verification.

### Enum requests

None.

## Wave 18 (W129)

The L0 building worker supplements sparse rural settlement raster cells with
inferred houses. Every footprint stays within `LC.RESIDENTIAL` or `LC.BUILTUP`.
The shared classifier supplies the regional terraced house profile and roof
options. Frontages span 5–9 m and follow the nearest eligible lane within 30°.
Houses have one or two storeys, sample the same terrain as the walls, and use
a 7.5–12.5 m depth. The tile key, road geometry and house position seed the
placement and appearance.

Placement excludes mapped footprints and landmark replacements, road and rail
widths with sidewalks and ballast shoulders, walls, water and reserved vector
areas such as squares, gardens and car parks. The settlement check covers each
cell intersected by the whole rotated footprint. Tests compare against
neighbouring tile records and transformed Centro replacement model footprints.
Both mapped and inferred facades use the existing material batches. A pitched
roof can introduce its ordinary material batch on a tile that previously had
only flat roofs.

### Coverage calibration

The baseline measures the union of decoded building footprints, including
those owned by neighbouring tiles, on 1 m sample centres within each 150 m
disk. The denominator is the settled portion of that disk. The three
well-mapped historic town centres measure 55–74%. The lower-density regional
references show why a town-centre target would overfill these villages.

| Regional reference | Mapped coverage |
|---|---:|
| Castelo Novo / Idanha-a-Velha / Belmonte (granite) | 22.0% / 26.8% / 31.7% |
| Mosteiro / Pampilhosa da Serra / Oleiros (schist region) | 25.5% / 30.7% / 38.2% |
| Terena / Monsaraz / Castelo de Vide (Alentejo) | 24.0% / 28.0% / 53.3% |

The chosen conservative rural band is 21–34%, with a 30% per-tile target
for infill. It starts only when the tile and the 100 m neighbourhood around
a candidate have less than 16% mapped coverage. A 280 m window with at
least 21% mapped coverage protects a more complete local settlement.
The worker approximates the mapped union with four probes per 4 m raster
cell. Tiles need at least 1,000 m² of settlement, and at most 60% of their
area can be marked settled. Candidate neighbourhoods need at least 500 m²
of settled ground. The cap is 192 houses and 3,200 frontage slots per tile.
Clearance, sparse lane mapping, steep terrain and tile edges may limit how
close a site gets to the target.

| v8 site | Settled area (m²) | Mapped footprint (m²) | Coverage before → after | Inferred house centres in disk / sampled tiles |
|---|---:|---:|---:|---:|
| Monsanto | 39,360 | 1,970 | 5.01% → 28.55% | 136 / 241 |
| Piódão | 28,795 | 1,413 | 4.91% → 21.73% | 78 / 96 |
| Marvão | 36,366 | 5,606 | 15.42% → 16.65% | 6 / 17 |
| Sortelha | 9,720 | 3,777 | 38.86% → 38.86% | 0 / 104 |
| Évora centre | 58,779 | 43,644 | 74.25% → 74.25% | 0 / 0 |
| Óbidos | 44,242 | 24,355 | 55.05% → 55.05% | 0 / 0 |
| Guimarães | 61,333 | 39,821 | 64.93% → 64.93% | 0 / 0 |
| Rossio | 29,913 | 23,008 | 76.92% → 76.92% | 0 / 0 |

The regional references guide density, with the original render profiles
supplying the finishes. The published surveys describe Monsanto and
Sortelha's granite, Piódão's steep schist terraces and Marvão's narrow
walled streets and whitewashed houses. [Monsanto field guide](https://aldeiashistoricasdeportugal.com/wp-content/uploads/2024/08/Folheto-Monsanto-2022.pdf)
· [Sortelha field guide](https://aldeiashistoricasdeportugal.com/aldeia/sortelha/)
· [Piódão field guide](https://aldeiashistoricasdeportugal.com/aldeia/piodao/)
· [Marvão municipal inventory](https://www.cm-marvao.pt/wp-content/uploads/2021/08/010_patrimnio-arquitetonico-arqueologico-natural-e-botanico.pdf#page=33)

### Public API and provenance

```js
planBuildingInfill(tile, { level = tile.level, synthetic = true, neighbours = [], landmarkFootprints = [] } = {})
// -> Building[] with userData.synthetic = true
buildBuildings(tile, opts = {}) // existing MeshBuffers[] with the additional infill options above
buildingInfillStats(meshes) // -> { syntheticBuildings } for one tile
visibleBuildingInfillStats(world) // -> { syntheticBuildings } for visible L0 tile roots
```

`neighbours` accepts decoded L0 tiles in the same zone. `landmarkFootprints`
accepts `{ring, holes?}` in the current tile's local metres. The current worker
feeds the local decoded records by default. Inferred records stay in memory
and carry `BF.HEIGHT_ESTIMATED`. Mixed worker meshes carry
`userData.synthetic = true`, `stats.syntheticBuildings` and an `aSynthetic`
attribute. Zero identifies mapped vertices. A positive tile-local ordinal
identifies an inferred house across its facade, roof and any detail geometry.
The facade batch contributes the house count once. The existing Three.js
material render hook marks mixed render meshes in `userData`; the count is
also available through `ctx.services.buildings.stats()`. The tile schema and
building material keys are the existing ones.
[Three.js r170 material hook](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js#L1527-L1535)

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/ test/buildings/regional-coverage.test.js test/buildings/wave15.test.js test/workers/
node test/buildings/benchmark.mjs
node test/buildings/infill-audit.mjs --timing
```

Node v24.19.0 passed 155 focused checks, including the existing ANGLE
facade checks, and 14 checks per archived bake on v5, v6 and v7. The
independent triangle intersection audit found zero overlaps with mapped
buildings, roads, water or checked landmark footprints across the four
village windows. The fixtures also checked deterministic output, tile-edge
inputs, terrain contact, transfer and visible count semantics.

The High/detail-1 comparison uses existing v8 tiles and the rural appearance
adapter, with six warmups and 30 interleaved runs per variant. The baseline
passes `synthetic: false` to the same builder. Draws count
emitted building material batches summed across the tiles in each disk's
bounding box. The counts measure the worker output.

| Four-tile window | Triangles before → after | Building draws before → after |
|---|---:|---:|
| Monsanto | 603 → 4,459 | 11 → 12 |
| Rossio | 105,579 → 105,579 | 15 → 15 |

The busiest Monsanto tile built in 6.21 ms median and 9.38 ms p95 after
infill, with 2,801 triangles in three batches. At the Rossio, the timed
candidate medians were 10.49–23.00 ms. One candidate p95 reached 53.89 ms
on the tile whose paired median changed from 10.25 to 10.49 ms. The
isolated 1,500-building fixture returned 31,616 triangles in four batches,
3,423,404 transfer bytes, and 16.76 ms median / 24.22 ms p95. A first
isolated attempt recorded an 83.42 ms p95 under intermittent machine load.
The repeat recorded 27.45 ms p95 on that fixture, 2.42–18.83 ms on
the three active Monsanto tiles and 14.52–24.82 ms at the Rossio.

The full suite ran 108 explicit entries at concurrency 2 in 301.26 s.
It recorded 1,782 passes, two skips for absent Copernicus data and 12
failures outside the W129 paths. All building checks passed. The dense
building fixture measured 31.10 ms p95. The other failures included the
Lisboa v4 replacement-ID audit, allocation failures in the older Centro
replacement and landscape checks, and ground benchmarks. The dense
ground timing reached 60.15 ms p95. Waterfront CPU batch p95 was
39.17 ms at Ribeira, 44.33 ms at Ribeira das Naus, 41.67 ms at Cais do
Sodré and 36.33 ms at Aveiro, against 30 ms at each site.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs')
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=2 @suiteFiles
```

### Camera replay and limits

[wave18-W129.json](../../tools/qa/cameras/wave18-W129.json) provides eight
views, near and far at each village, for 21 June 2026 at 14:30 local
time with clear weather. All eight pass the capture schema, and the
eye heights clear the sampled DEM by 34.20–165.30 m.

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave18-W129.json logs/qa/wave18-W129
```

The generated houses represent plausible gaps in the available street
fabric. Their exact positions, ownership and historical appearance are
inferred. The inference operates on local windows, so a sparse neighbourhood
can qualify even when the average for a named village is within the regional
band. The worker currently uses a 12 m inset for L0 tiles. An unusually
large footprint owned by another tile can extend farther than the inset.
Feed adjacent records to the provided clearance interface when available.
The engine's walking colliders currently come from the baked footprint
payload. The browser capture and GPU performance still need host validation.

### Integration requests

- Replay the eight supplied cameras at High quality on v8. The regional
  samples and draw counts above are CPU checks.
- When neighbour footprint halos are available, pass them into
  `buildBuildings(tile, { ...opts, neighbours, landmarkFootprints })`. The
  worker can also call the L0 building builder on settled, road-bearing
  tiles whose decoded building array is empty. The planner already accepts
  such tiles when they carry a town, village or hamlet label.
- The engine can surface `ctx.services.buildings.stats()` in the HUD or in
  `__game.stats()`. The renderer preserves the inferred flag at material
  draw time. If walking collision is wanted for inferred houses, use the
  same planned records when packing the base tile colliders.

### Enum requests

None.

## Wave 19 (W135)

### Porto street houses

The legacy historic Porto style defaults to the 1880–1930 row of
`eras(porto, porto, portoTile, portoTile, apartmentBlock, modern)`. Its
2.35 m bay width and tall-sash proportions still went through the generic
window grid on every wall. At live L0 detail, the railings were painted on the
wall and the additional geometry path never ran. A separate roof issue
dominated the roofscape. In the 150 m Ribeira sample, 44 of 107 eligible house
records emitted a pitched roof before this change, although all 107 stored
pitched roof shapes. The convex roof fitter had rejected the rest.

The historic Porto era rows now use a lime-render and azulejo palette, with
granite quoins, window surrounds and ground floors. The window system puts
one, two or three axes on small exposed fronts, keeps tall French doors on
the first upper floor, and gives some of the uppermost storeys shorter
sashes. A 16 m index of the mapped tile footprints checks each frontage
against nearby building volumes. The shader draws masonry, render wear,
atlas tiles, sash layouts and arched shops. Paved plazas and suitable
commercial frontages qualify for repeated granite arches. The openings
are shaded recesses in the facade surface and retain its collision.

Ground-floor trade depends on baked shop flags or the plaza rule. Where the
source supplies explicit paint, rendering keeps its hue and caps its sRGB
saturation around 0.33. Profile choices and projected balconies are seeded
per building. Low quality retains the shader treatment and pitched
silhouettes. The other L0 presets also submit granite balcony slabs and iron
railings and sample room for a chimney, dormer or skylight on suitable roof
planes. Those forms are expanded into the existing tile-roof material batch.
The worker's building route consumes mesh buffers. Graphics API instancing
requires the worker to forward building instance buffers and the adapter to
register their models.

On eligible concave or courtyard houses the renderer clips the triangulated
footprint against shared pitched-roof planes. The resulting surfaces follow
the external and courtyard walls and keep the stored peak elevation and
gable or hip family. Explicit flat roofs keep their decks. The classifier
recognizes narrow, deep attached lots and infers three to six storeys when
the tags and height priors leave the count unknown. Tagged measurements,
specialist uses and dated modern profiles keep their existing precedence.

Design references include documented granite trim, 0.5 m projecting stone
sacadas, iron guards and continuous ceramic facade fields. The palette
and weathering represent those materials procedurally.
[FEUP facade survey, sections 2.4.2–2.4.5](https://sigarra.up.pt/feup/pt/pub_geral.show_file?pi_doc_id=264255#page=13)
· [Porto architectural style study](../../research/architecture/STYLE_BIBLE.md)

### Interfaces and validation

`buildBuildings(tile, opts = {}) → MeshBuffers[]` accepts its existing
options and reads `opts.quality` for the Porto L0 projections. The three
low bits of the existing facade placement word carry the ceramic code.
The next five bits identify the Porto treatment, exposed frontage, running
balcony, projected balcony and arcade. Bit 8 carries the coincident-wall
priority. The roof stream adds the Marselha surface bit to the existing
`aRoofDetail` attribute. These worker buffer values are ephemeral.
`classifyBuilding(feature, ctx = {})` keeps its existing API and return fields.

```powershell
node --test --test-concurrency=1 test/buildings/ test/buildings/regional-coverage.test.js test/buildings/wave15.test.js test/buildings/wave19.test.js test/buildings/benchmark.mjs
node --test --test-concurrency=1
```

In the v8 Ribeira regression disk, 104 of 104 historic townhouse records
emitted pitched roofs. 66 (63.5%) had projected balconies, 26 qualified for
the arcade treatment, and the emitted facade buffers held 19 sRGB base
colour samples under the 0.34 saturation bound and seven window-row counts
from two to eight. The synthetic fixture exercises three to six such rows
and two and three bays. The native ANGLE/D3D11 test measured linear
luminance 0.034 at the arch crown's centre against 0.475 at the outer
stone, and 0.040/0.062 at the low/high points of an upper opening against
0.446 at the pier. That test renders the production facade shader in a
local offscreen fixture. A separate native roof probe rendered a
256 × 256 test slope through the production material hook. Marselha
samples spanned red channel values 63–96 at 8-bit precision, and the
unpatterned fittings stayed at 82.

The High-quality comparison against `2380aea` uses each L0 tile intersecting
a box extending 150 m on each axis from the national-tour pose. Both sides
run the rural style adapter, restore the procedural shells for landmark
records and use detail 1. Draws count emitted building material batches
before view-frustum or render-pass culling.

| Site | L0 tiles | Building draws before → after | Triangles before → after | Transfer bytes before → after |
|---|---:|---:|---:|---:|
| Ribeira | 1 | 4 → 4 | 22,004 → 46,787 | 2,018,706 → 4,609,802 |
| Rossio | 4 | 15 → 15 | 108,105 → 108,105 | 9,391,226 → 9,391,226 |
| Monsanto | 2 | 6 → 6 | 4,585 → 4,585 | 624,511 → 624,511 |

Across 15 control tiles at Alfama, Baixa, Coimbra, Boavista, Rossio and
Monsanto, every building buffer matched its baseline after resolving profile
texture row numbers to their contents. All four Ribeira tilesets v5–v8
decoded and built finite meshes in four batches. The focused run passed 160
tests, including the ANGLE fixture and the isolated dense tile budget.
The dense 1,500-building Lisbon benchmark emitted 31,616 triangles in four
draws and 3,423,404 transfer bytes. Its isolated median and p95 were
19.51 and 26.45 ms, with a 49.97 ms cold run. A separate real-v8 worker
payload transfer preserved all four building batches and their bounds,
alongside 565 packed colliders.

The real Ribeira detail-1 build had a median of 18.63 → 29.63 ms and p95 of
31.43 → 49.21 ms across 30 interleaved calls per version after eight warmups.
That run overlapped national test discovery and other workers on the host.

Automatic discovery at the repository root was interrupted after about
ten minutes of scanning before the runner reported tests. The explicit
serial run below finished in 363.96 s. It ran 113 entries, with 1,842 passes,
two skips and four failures. All building checks passed. The dense Lisbon
benchmark measured 17.56 ms median and 21.55 ms p95 in the full run. Failures
were confined to `test/ground/`: dense L0 p95 37.75 ms, waterfront CPU
batch p95 31.33 ms at Ribeira and 31.17 ms at Ribeira das Naus, and the
waterfront parent test.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suiteFiles
```

### Camera replay and limitations

The five [W135 cameras](../../tools/qa/cameras/wave19-W135.json) pass the
complete QA camera schema. The four Porto views cover the original quay,
the Barredo rooftops from Gaia, the river-facing houses in Miragaia, and the
columns, arches and balconies at street level on Rua das Flores. The street
camera sits 1.69 m above the v8 terrain. The other views sit 14.00–72.73 m above
the baked surface. Alfama is the comparison view. All use clear Nortada
weather on 21 June 2026.

The frontage heuristic sees mapped volumes in the owning tile. A shared
wall across a tile edge can still receive openings. The material and roof
details convey the local typology from the mapped form, with individual
articulation inferred where source tags are sparse. Integrated appearance
and frame time require a host capture under the Wave 5 browser rule.

### Integration requests

- Replay all five camera poses on v8 at High and compare the projected
  balcony silhouettes, roofscape and granite arches. Check the Alfama
  control against the same settings on the baseline.
- For GPU instancing, extend the building worker call to forward both mesh
  and instance batches and register reusable balcony and roof fitting
  templates through the engine model registry. The current render path
  keeps one shared roof-material group carrying those details.

### Enum requests

None.

## Wave 20 (W139)

The v8 Ribeira tile already classifies many broad outlines as
`ARCH.HISTORIC_TOWNHOUSE`. Some civic and institutional shells have the same
historic profile but had been gated out of the Porto facade path. The path now
covers both groups, with granite pilasters, sills and cornices, tall windows,
and iron balconies at the first upper floor. Low quality uses facade shading
for the balconies. The other L0 presets also project selected granite slabs
and iron railings into the existing detail batch.

The frontage check intersects a line 16 cm outside each wall with nearby
mapped footprints. It separates covered lengths from exposed lengths, so a
partial party wall and the windows along its open extension can share an
outline. Courtyard walls also receive windows where exposed. A street or quay
front at least 20 m long, or aligned with an outline at least 2.5 times as
long as it is deep, can split into 5–8 m apparent plots where the open length
allows it. Each plot has a seeded paint or masonry tone and its own cornice
elevation, with adjusted storey heights. The original footprint and roof
envelope remain continuous. The Porto roof fallback now also fits pyramidal,
mansard and skillion planes to triangulated footprints with notches or
courtyards. The selected roof form follows the baked geometry fields.
The design follows the
materials and frontage precedents in the
[Porto style study](../../research/architecture/STYLE_BIBLE.md#porto-coimbra-evora-sintra-and-belem)
and [FEUP facade survey](https://sigarra.up.pt/feup/pt/pub_geral.show_file?pi_doc_id=264255#page=13).

### Interfaces

```js
buildBuildings(tile, opts = {}) // -> MeshBuffers[]
// opts.infillPlan?: Building[]
// opts.neighbours?: DecodedTile[]
```

The builder uses a supplied plan as-is, including an empty array, and calls
`planBuildingInfill(tile, opts)` when the plan is absent. W137 can use the
same plan for colliders and geometry. Optional L0 neighbours in the same zone
also inform the party-wall test. The additional Porto facade bit uses the
existing finish word in `aAppearance`. The facade colours and cornice levels infer the
articulation of aggregated outlines. A sliver under 1.15 m stays as trim.
Streamed tiles without a neighbour halo only see party walls recorded in
their own footprint data.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/ test/buildings/regional-coverage.test.js test/buildings/wave15.test.js test/buildings/wave19.test.js test/buildings/wave20.test.js test/buildings/benchmark.mjs
```

Node v24.19.0 passed all 165 focused tests in 15.22 s. The tests cover partial
party walls, a 0.48 m alley, a translated neighbour, 5–8 m plot divisions,
complex roofs, and identical buffers with an internally computed or supplied
infill plan. The native ANGLE/D3D11 test measured linear luminance 0.051 at a
block window, 0.446 at the pier and 0.450 at the same window position on a blind
party wall. The isolated 1,500-building Lisbon benchmark returned 31,616
triangles in four batches, 3,423,404 transfer bytes, and 20.72 ms median /
26.12 ms p95 against the 40 ms p95 budget. A separate Ribeira L0 probe decoded
all four bakes v5–v8 and built finite meshes in four batches per bake.

The paired comparison with `880206c` uses each v8 L0 tile intersecting the
300 m square centred on the named camera, the High preset at detail 1,
the rural appearance adapter and procedural fallback shells for landmark
records. The measurements count geometry before view and render-pass culling.

| Site | L0 tiles | Building draws before → after | Triangles before → after | Transfer bytes before → after |
|---|---:|---:|---:|---:|
| Ribeira quay | 1 | 4 → 4 | 46,787 → 49,037 | 4,609,802 → 4,868,766 |
| Ribeira bridge | 4 | 14 → 14 | 109,037 → 111,965 | 10,269,176 → 10,596,720 |
| Rossio | 4 | 15 → 15 | 108,105 → 108,105 | 9,391,226 → 9,391,226 |
| Monsanto | 2 | 6 → 6 | 4,585 → 4,585 | 624,511 → 624,511 |
| Miragaia | 2 | 8 → 8 | 46,615 → 51,344 | 4,532,290 → 5,005,442 |
| Rua das Flores | 2 | 8 → 8 | 150,741 → 155,590 | 14,825,592 → 15,386,138 |
| Barredo from Gaia | 2 | 7 → 7 | 69,011 → 71,109 | 6,563,294 → 6,803,998 |

All arrays matched the baseline at Alfama, Baixa, Coimbra, Rossio and
Monsanto (13 tiles). The Ribeira quay tile went from 1,217 to 2,012 exposed
facade runs. The block treatment covered 617 of the latter. The shared-host
Ribeira Node replay used 10 warmups and 40 measured builds per version in
alternating order. It measured 49.57 → 53.05 ms median and 60.87 → 60.86 ms p95.
The measurements exclude tile reads, transfer, GPU upload and draw time.

The full serial run used 117 explicit entry points and finished in 420.89 s.
It recorded 1,870 passes, two skips for missing raw Copernicus TIFFs and three
failures in the waterfront terrain suite. The Ribeira and Ribeira das Naus
checks each reached 33.83 ms CPU batch p95 against 30 ms, and their parent
reported the two failures. All building checks passed. The dense Lisbon
benchmark recorded 21.01 ms median and 28.84 ms p95 in the full run. The
Monsanto worker test verified the shared plan, geometry and packed colliders.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

The [four W139 cameras](../../tools/qa/cameras/wave20-W139.json) match the
Wave 19 Ribeira, Miragaia, Rua das Flores and Alfama camera positions. Each
passes the complete QA schema with at least 1.69 m clearance above the v8
terrain. Compare at High quality on 21 June 2026 in clear Nortada weather.
Inspect the larger shells beside the older narrow houses, the first-floor
sacadas, and roof silhouettes. The native fixture checks the production
facade shader. Integrated browser framing, lighting and GPU timings require a
host replay under the Wave 5 browser rule.

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave20-W139.json logs/qa/wave20-W139
```

### Enum requests

None.

## Wave 21 (W143)

### Ribeira pixel trace

The audit projects the original 1280 × 720, 67° vertical-FOV, 21 June
12:30 High camera and intersects the actual built, front-facing L0
triangles. It walks the source-index ranges of the building batches, including
roofs and details, and reports the nearest hit for every three-pixel sample
in `[900, 1270) × [210, 300)`. It includes building ID, tile-local footprint,
style, archetype, material, flags, height, baked roof, selected profile, wall
width, and opening cutoff. It uses the engine's rural appearance adapter,
including the heritage wall preparation from W64. Terrain, landmarks and
other mesh families are outside this building trace.

All 3,720 rays hit a building, covering 47 records, with 3,286 facade hits.
The frontage gate suppressed openings in 2,676 facade samples before the
change and 82 afterwards. The table gives the strongest formerly blind
records. They all use `PORTO_HISTORIC`, `HISTORIC_TOWNHOUSE` and the
*Porto tiled townhouse* profile. All twelve already had pitched roofs. The
test checks the listed coordinates hit those same IDs, below their cornices
and above their newly encoded wall cutoffs.

| OSM way | Material | Flags | Height (m) | Pitched form | Hit samples | Tested pixel |
|---:|---|---:|---:|---|---:|---|
| 226828689 | AUTO | 16 | 24.40 | Hipped | 690 | 1149, 243 |
| 226828727 | CONCRETE | 18 | 16.57 | Gabled | 339 | 1116, 288 |
| 704953599 | AUTO | 16 | 20.99 | Hipped | 263 | 1236, 267 |
| 459637349 | AUTO | 16 | 17.82 | Hipped | 243 | 1059, 279 |
| 210737715 | AUTO | 48 | 15.98 | Hipped | 203 | 990, 228 |
| 226828721 | AUTO | 18 | 20.59 | Hipped | 188 | 1203, 267 |
| 459633866 | AUTO | 18 | 17.77 | Hipped | 184 | 969, 273 |
| 704953602 | AUTO | 18 | 17.49 | Hipped | 178 | 933, 273 |
| 210549011 | AUTO | 18 | 17.34 | Hipped | 177 | 927, 273 |
| 226828718 | AUTO | 16 | 20.72 | Hipped | 176 | 1191, 267 |
| 459633864 | AUTO | 16 | 17.52 | Hipped | 169 | 993, 279 |
| 210736435 | AUTO | 16 | 20.58 | Hipped | 84 | 1266, 273 |

For example, the 226828689 footprint in L0 `-79/319` is
`[(238.24,288.37), (240.06,276.08), (245.81,276.51), (243.98,289.07)]`
to baked centimetre precision. The 12.42 m and 5.77 m walls were both marked
blind. The diagnostic now reports the neighboring tops as relative cutoffs of
16.63 m and 8.50 m on those walls, against a 22.96 m eave. One contributor to
the lower cutoff is the granite shell of the Muro da Ribeira, OSM 239020089
(`historic=citywalls`, `layer=-2` in features-v4). Its heritage render
copy tops out near 14.18 m ASL. Other pieces share ground-level walls with
ordinary shorter houses. The earlier CPU probe returned a boolean for each
occupied horizontal interval, and the shader used it to suppress openings
up to the roof.
[Municipality of Porto, Plano de Melhoramentos](https://www.cm-porto.pt/os_planos_do_porto/plano-de-melhoramentos-1784)

The street index now retains a top elevation in each occupied interval. Overlaps
take the maximum top. Eligible upper spans retain opening rows and receive the
granite cornice treatment. The shader clips apertures and their far-field
average against the encoded cover. Fully backed spans keep the blind material.
This keeps measured heights, stored roof shapes, geometry ownership and the
legacy wall preparation. The existing fitted roof and Marselha stream handles
all twelve target records.

### Évora and Alentejo

The old profile had regular small bays. Its plinth and trim varied less in value
than the desired painted bands, and many concave tile roofs fell back to
parapets. The historic domestic profile adds continuous ochre or yellow barras,
painted window surrounds and corner bands, asymmetric window axes, varying
sills and opening proportions, stone sills, dark grilles and occasional iron
balconies. Square-facing walls can get filtered arcade recesses from the baked
plaza polygons and the neighbouring wall-height check. The arches and balconies
use the facade material. These are appearance cues in the existing shell, with
no new walk-through passage geometry.

The common town treatment uses distinct ochre-dominant weights in Évora, Beja,
Estremoz, Elvas, Monsaraz and Mértola. The five core ranges are authored around
baked place labels. Other Alentejo buildings with historic evidence in the
settled land-cover classes can use the general town palette. The classifier
uses the town profile for future inference and keeps roof and height tags.
The v8 renderer recovers the appearance from the existing record and
location. It fits clipped roof planes to complex footprints, uses canal-tile
shading and places tall limewashed stacks inside usable roof wings. Stack
geometry remains in the original roof batch and capped at 180 per tile.
Modern eras, specialist forms and named appearance variants retain their
profiles.
[UNESCO, Historic Centre of Évora](https://whc.unesco.org/en/list/361/)
· [Municipality of Évora, Praça do Giraldo](https://www.cm-evora.pt/locais/praca-do-giraldo/)
· [Regional style study](../../research/architecture/STYLE_BIBLE.md#litoral-oesteribatejo-alentejo-and-algarve)

### Interfaces

```js
buildBuildings(tile, opts = {}) // -> MeshBuffers[]
// opts.onGeometry?: (building, meshKey, firstIndex, endIndex) => void
// Optional audit callback. The index range is half-open and per material batch.
alentejoTownProfile(style, e, n, settledHistoric = false) // -> StyleProfile | undefined
alentejoTownBuilding(archetype, material, era) // -> boolean
```

In the transient facade stream, the seven high bits of the placement word store
Porto's wall cover as a fraction of eave height in 1/127 increments. The low
placement and existing coincident-depth flags keep their meaning. Canal tiles
use one new roof surface bit. The profile rows and wire enums are separate,
and the PTT1 schema is unchanged.

### Verification

```powershell
node test/buildings/wave21-audit.mjs --baseline
node test/buildings/wave21-audit.mjs
node test/buildings/wave21-audit.mjs --compare
```

The paired geometry run compares base `5e9cc08` and this patch using the
same v8 tiles, High/detail 1, the engine appearance adapter, and the full L0
tiles intersecting a 300 m square around each national-tour camera. Draws are
building batches submitted before visibility and render-pass culling.

| Site | L0 tiles | Draws before → after | Triangles before → after | Transfer bytes before → after |
|---|---:|---:|---:|---:|
| Ribeira quay | 1 | 4 → 4 | 49,037 → 49,043 | 4,868,766 → 4,869,726 |
| Évora | 2 | 6 → 6 | 74,385 → 62,735 | 6,872,852 → 7,595,560 |
| Rossio | 4 | 15 → 15 | 108,105 → 108,105 | 9,391,226 → 9,391,226 |
| Monsanto | 2 | 6 → 6 | 4,585 → 4,585 | 624,511 → 624,511 |

The extra Évora bytes reflect textured L0 roof streams and chimneys. Clipped
pitched roofs replace many more heavily triangulated parapet decks. All
building arrays matched at Alfama, Baixa, Coimbra, Rossio and Monsanto.

The street audit casts perpendicular rays up to 26 m from the baked road
segments at 1.65, 4.5, 8.5 and 12.5 m above the DEM. It counts unique historic
facade runs that the rays see and excludes the gable band, subgrade geometry
and spans too narrow for a bay. Porto went from 44 to 4 windowless sampled runs
out of 325. The four remaining samples are on two completely backed walls
(1079535132 and 704953610) and two walls seen below the neighboring roof
cutoff (210555180 and 704953603). The exposed crop fixture covers all twelve
identified records. Alfama had 0/664 windowless runs before and after;
Baixa 0/437; Coimbra 0/10. The Coimbra sample covers only the historic
street walls hit within the camera-centred window.

The focused Node 24.19.0 run passed 228 checks across buildings, style data
and heritage. A further 15 checks passed after the settled historic fallback
was added. Native ANGLE/D3D11 rendered the production facade shader. The
exposed upper opening measured luminance 0.051 against a 0.546
screened lower arch. The Évora test measured linear RGB bytes (145,72,12) on
the base barra and (150,75,12) at the corner, against (217,207,188) on
limewash. The grille's red channel varied from 4 to 10 across the dark glass.
The arcade and pier returned red values 9 and 223 respectively. The
isolated dense Lisbon benchmark emitted 31,616 triangles in four batches,
3,423,404 transfer bytes, and measured 32.27 ms median / 39.51 ms p95 on
the shared host. Real Ribeira v5, v6, v7 and v8 all emitted four finite batches.

The full serial suite took 502.86 s and reported 1,891 passes, two skips
for unavailable Copernicus TIFFs and six failures outside W143. Four
waterfront sites exceeded the 30 ms p95 limit (Ribeira 33.83 ms, Ribeira
das Naus 36.50 ms, Cais do Sodré 31.33 ms and Aveiro 33.83 ms), and their
parent reported their failures. Cabo Girão cliff preparation measured
88.02 ms p95 against 55 ms. All buildings checks passed in the full run.
The dense Lisbon benchmark measured 22.95 ms median / 27.67 ms p95 there.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suiteFiles
```

### Integration requests

Replay the six [W143 cameras](../../tools/qa/cameras/wave21-W143.json) at
High on v8 under the Wave 5 browser rule. All six pass the complete camera
schema. The Giraldo and Rua João de Deus eye heights clear the DEM by
1.70 m and 1.68 m. The Évora aerial and Monsaraz clear it by 24.65 m and
31.62 m. Inspect the original Ribeira crop, the Giraldo arcade-facing side,
the street barras and grilles, and the tall stacks from the two aerial
views. Integrated WebGL appearance and GPU timings require a host replay.

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave21-W143.json logs/qa/wave21-W143
```

### Enum requests

None.

## Wave 22 (W149)

### Minho historic centres

The baker and the render worker use the same townhouse eligibility rules. The
centres are metric catchments around historic streets and squares in Braga
(280 m), Guimarães (270 m), Viana do Castelo (235 m), Ponte de Lima (175 m),
Barcelos (210 m) and Valença (200 m). With land cover available, settlement
and paved classes qualify and explicit non-urban classes are excluded. The
existing bake classifier supplies geography. The old-tile render path also
samples the building's landcover cell.

Apartment, retail and contemporary shells can become historic townhouses with
25–320 m² of footprint and up to five storeys. A measured height without a
storey tag uses a 3.65 m ceiling per storey for eligibility. A recorded year
after 1950, concrete, glass or metal, or a coded period of 1960 or later
excludes the record. For older tiles the mixed 1930–1960 band is kept on the
existing archetype when it covers a would-be conversion. The classifier uses
the exact year and keeps block-wide census periods out of the selected
townhouse appearance code. The legacy shell keeps its original
footprint, total height, storey count, explicit colours and pitched roof.
A converted flat roof gets a deterministic slope, using at most 21% of its
original height. Explicit roof tags win in the bake. A v8 flat roof stores
the resolved shape. The features-v4 check found five tagged roofs among
the 402 conversions, all already pitched. The check matched all 402 source
IDs, with no start_date tags in that set.

Render profiles add limewash, muted ochre and pastels, exposed granite
and seeded azulejo fields. Their openings use dressed granite surrounds,
quoins and cornices. The mesh adds double eaves, wrought-iron balconies
and timber sacadas to exposed faces in the existing roof batch. In Guimarães,
a frontage by Largo da Oliveira, Praça de São Tiago or Rua de Santa Maria
can have a recessed ground storey below its upper floors. Its arches have
openings, reveals, piers, a soffit and a backing wall. Fit and party-wall
checks constrain the recess to 0.70–0.95 m within the footprint. In the
185 m Guimarães sample, 15 records gained an arcade, with 54–194 additional
roof-batch triangles per record. Navigation retains the baked footprint
through the shallow recess.

The granite ground storey, timber upper construction and sequence of
medieval squares follow the [UNESCO property description](https://whc.unesco.org/en/list/1031/)
and [nomination dossier](https://whc.unesco.org/uploads/nominations/1031.pdf#page=3).
The town catchment in Braga follows the [medieval circuit](https://visitbraga.travel/highlights/monumentos/cerca-urbana-medieval/).
The anchor positions, named frontage geometry and footprint controls use
local OSM via features-v4 and tiles-v8.

### Rain haze

A 2 px ray grid at the national Braga rain pose, within x 1100–1278 and
y 160–188, sampled terrain occlusion from the High-preset tile leaves.
The nearest buildings after that rejection were:

| Mesh | Sample hits | Eye distance |
|---|---:|---:|
| L2 fallback.blocks, walls | 106 | 5.14–12.69 km |
| L2 fallback.blocks, roofs | 2 | 8.035–8.050 km |
| L1 bld.facade.far | 54 | 4.32–4.91 km |
| L1 bld.roof.flat | 10 | 4.33–4.96 km |
| L1 bld.roof.tile.far | 12 | 4.43–4.53 km |

The two L1 roof materials are standard materials and already run the same
Sky aerial LUT and world-distance height fog as the terrain. The L2 blocks
have ochre vertex colours on both walls and roofs. Their generic Lambert
material bypassed the standard-material Sky patch and used FogExp2 over view
depth. The Buildings adapter now supplies the original Lambert lighting
with the terrain's aerial and local fog transport during rain. The change
fades with shared wetness and fog density, is at full strength in the
Atlantic front, and leaves dry materials on the stock path. It binds the
same shared fog height, base, density and LUT objects that Sky assigns to
the terrain. The L1 roof materials, mesh colours and fog path are unchanged.

A native ANGLE/D3D11 test compiled the production hooks with a common constant
aerial-LUT fixture and an oblique ray from 245 m ASL to a sample at 150 m.
The table reports RGB bytes for the same incoming ochre radiance. At the
rain preset the two transport paths match at every tested distance.

| Distance | Former L2 rain | Updated L2 rain | Terrain rain | Former / updated L2, dry |
|---:|---|---|---|---|
| 4.4 km | 151, 46, 19 | 132, 91, 90 | 132, 91, 90 | 153, 43, 15 |
| 5.2 km | 151, 47, 21 | 129, 94, 95 | 129, 94, 95 | 153, 43, 15 |
| 9.0 km | 146, 54, 32 | 121, 104, 110 | 121, 104, 110 | 153, 43, 16 |
| 12.6 km | 141, 63, 45 | 115, 111, 120 | 115, 111, 120 | 153, 44, 16 |

### Interfaces

```js
minhoTownCentre(style, e, n, cover?) // -> { name, lat, lon, e, n, radius } | undefined
minhoTownArchetype(archetype, material, { area, levels, year, era }) // -> ARCH | undefined
minhoTownProfile(material, seed) // -> StyleProfile
minhoTownAppearance(building, tile, ring, area) // -> { centre, arch, profile, roofShape?, roofHeight? } | undefined
createBlockMaterial(THREE, ctx) // -> THREE.MeshLambertMaterial
```

The build options, mesh schema and PTT1 wire format stay compatible. The
three facade profile rows are appended, preserving the previous row indices.

### Verification

```powershell
node test/buildings/wave22-audit.mjs d2b860c
$ownedTests = @(rg -l 'node:test' test/buildings test/shared -g '*.js' -g '*.mjs' | Sort-Object)
node --test --test-concurrency=1 @ownedTests test/buildings/benchmark.mjs
```

The centre counts exclude replaced landmarks, outlines and underground records
and use the vertex-mean centre of each L0 footprint.

| Centre | Renderable records | Modern, retail or contemporary | Converted | Total town profiles |
|---|---:|---:|---:|---:|
| Braga | 563 | 278 | 194 | 411 |
| Guimarães | 193 | 76 | 45 | 116 |
| Viana do Castelo | 644 | 163 | 146 | 515 |
| Ponte de Lima | 218 | 22 | 17 | 189 |
| Barcelos | 42 | 0 | 0 | 18 |
| Valença | 35 | 0 | 0 | 18 |

The paired audit builds all L0 tiles intersecting a 300 m square around the
centre or the control camera, using the engine appearance adapter at High,
detail 1, and tiles-v8 in both versions. Draw counts measure material batches
before visibility and render-pass culling.

| Site | Tiles | Draws before → after | Triangles before → after |
|---|---:|---:|---:|
| Braga | 4 | 16 → 16 | 60,017 → 85,078 |
| Guimarães | 4 | 14 → 14 | 29,996 → 39,485 |
| Ribeira quay | 1 | 4 → 4 | 49,043 → 49,043 |

All building buffers matched byte-for-byte at the Ribeira, Évora, Alfama,
Baixa, Coimbra, Boavista and Pinhão. The centre tile in each of Braga and
Guimarães independently built four finite batches on each of v5, v6, v7
and v8. The final focus run passed 231 checks in 26.68 s on Node 24.19.0. Its
isolated dense Lisbon benchmark emitted 31,616 triangles in four batches,
3,423,404 transfer bytes, and measured 19.45 ms median / 25.82 ms p95.

The full serial run recorded 1,903 passes, two skips for unavailable raw
Copernicus TIFFs and four failure entries in 415.50 s. All Buildings tests
passed. The dense Lisbon benchmark measured 17.46 ms median and 22.16 ms
p95. The Ground drawdown test expected adjacent shader chunks after a
landscape insertion. The Ribeira and Ribeira das Naus waterfront tests
measured 33.83 and 31.33 ms CPU p95 against 30 ms, also failing their parent.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles test/buildings/benchmark.mjs
```

### Integration requests

Replay the [six W149 cameras](../../tools/qa/cameras/wave22-W149.json) in High
on the integrated render host using the Wave 5 browser rule. The Braga Sé,
Largo da Oliveira and Ponte de Lima eye poses clear the baked terrain by
1.65 m each and lie outside the mapped building footprints. The clear
aerial poses expose roof pitch and eaves. Inspect the front at the Largo
and the additional façades towards Praça de São Tiago in the aerial. Compare
the original rain pose's upper-right crop and the national-tour views
Boavista, Coimbra and Pinhão on the two builds. The integrated browser
frames and GPU timings are pending.

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave22-W149.json logs/qa/wave22-W149
```

### Enum requests

None.

## Wave 23 (W150)

### Historic centres

The baker and render worker share the W149 eligibility rule across 48
named centres. The geographic anchors are compact, metric appearance
catchments around streets, historic cores and squares, independent of
legal protection boundaries. Coverage includes the nine priority centres,
the remaining district-capital cores, mainland historic villages, Madeira
and the Azores. Coimbra Alta, Alfama, Aveiro, Elvas, Tavira, Setúbal, Porto
and Évora keep their existing regional rules. Braga and Viana keep their
Wave 22 treatment.

Housing candidates keep the Minho limits of 25–320 m² and up to five floors.
A 360 m² retail exception applies near Largo da Oliveira. Explicit
non-urban landcover, modern materials (concrete, glass or metal), an exact
year after 1950 and a dated 1960-or-later appearance reject conversion.
On an old tile, the ambiguous 1930–1960 era needs a historic flag to
support a conversion. Height-only input uses the W149 ceiling of 3.65 m
per inferred floor. Churches, landmarks, parts, underground records and
parent outlines are outside the historic-centre appearance rule. Civic
buildings, hotels and offices can qualify for historic treatment up to
four floors and 600, 420 and 320 m² respectively. Civic buildings and
hotels retain their functional archetypes. The square's civic cap includes
the public building with a 552.2 m² attached footprint.

Lagos uses Algarve limewash, a stone-trim profile with taller openings,
iron guards and the existing shutter, chimney and platibanda recipe.
Algarve roof options retain both tiled hips and flat açoteias. The inland
cases reuse their granite, Trás-os-Montes, Centro Litoral, Oeste/Ribatejo
and Alentejo profiles. Castelo Branco uses Beira granite in its old core.
Explicit colours stay in use. The fresh classifier honours explicit roof
shapes, including flat, while older tiles encode the resolved shape
without its provenance. A features-v4 join found two explicitly flat
Lamego roofs among the converted records sampled there. They pick up an
inferred pitch on v8 and can keep their flat shapes in a fresh bake.

Both civic records and the Hotel da Oliveira now use the Minho frontage
and acquire sobrados. Their baked heights stay intact. All five retail
records in the 45 m window have no OSM height tag and carry old render
heights equivalent to 5.5 m per floor. When an otherwise eligible
record with known floors has more than 4.8 m per floor plus 0.5 m of total
height, the regional profile supplies a height estimate. In this sample
the 353.1 m² four-storey retail record changes from 22.00 to 15.74 m.
The worker does not rewrite decoded heights or their colliders.

### Giraldo galleries

The planner tests named square frontage and parallel OSM footway fragments
named `Arcadas`. They mark the covered side. Each gallery replaces the
ground-storey front wall with pier, arch, reveal and soffit geometry. It
adds end returns and a facade-material shopfront at the back. The baked
ground supplies continuous pavement. The recess fits within the shell,
with courtyard and headroom checks. Supported depths are 3.1, 2.8 and
2.5 m. Geometry is generated from baked footprints and public-space
features at runtime.

The v8 Giraldo window produced 12 galleries and 38 open bays, all 3.1 m
deep without neighbouring tile input. An eye ray at the replay pose
passes through the first arch and hits the rear shopfront at 10.10 m.
Fixture rays hit the piers and upper shell at the original wall line.
The actual Guimarães facade bases rise 2.81 m on each civic record and
2.90 m on the hotel.

### Interfaces

```js
historicCentreAt(style, zone, e, n, cover?, candidates?) // -> HistoricCentre | undefined
historicCentresNearTile(zone, e, n, size) // -> HistoricCentre[]
historicCentreEvidence(centre, e, n) // -> { minho, square }
historicCentreArchetype(arch, material, { area, levels, year, era, historic?, minho?, square? })
// -> ARCH | undefined. HistoricCentre has name, style, zone, lat, lon, e, n, radius, civicRadius?
historicCentreHeightDisagrees(height, levels) // -> boolean
historicCentreProfile(centre, material, seed, e, n) // -> StyleProfile
historicCentreAppearance(building, tile, ring, area, candidates?)
// -> { centre, arch, profile, height?, roofShape?, roofHeight? } | undefined
giraldoSites(tile, neighbours?) // -> { plaza(x, y), covered(edge) }
giraldoGallery(ring, holes, sites, street, building, ground, storey, eave, sampleGround?)
// -> { a, b, ux, uy, len, back, depth, ceiling, bays, span, pier, rise, spring, reveal } | undefined
buildBuildings(tile, { onOpenGallery?: (building, gallery) => void, ...opts } = {}) // -> MeshBuffers[]
```

The planner returns tile-local east and north coordinates and absolute
ceiling and spring heights. Mesh payloads and PTT1 remain compatible. The
facade profile texture appends one row.

### Coverage audit

These are renderable L0 v8 footprints from every tile intersecting a 200 m
circle, counted by the vertex-mean position of each valid footprint. The
method differs from the headline tally in the brief. Modern counts
`MODERN_APARTMENT`, `RETAIL_BOX`, `CONTEMPORARY` and `OFFICE`. Reclassified
counts the records that leave those groups.

| Centre | Records | Modern before → after | Reclassified | Modern share |
|---|---:|---:|---:|---:|
| Viseu | 318 | 133 → 24 | 109 | 42% → 8% |
| Leiria | 211 | 76 → 27 | 49 | 36% → 13% |
| Lamego | 94 | 69 → 23 | 46 | 73% → 24% |
| Lagos | 281 | 91 → 38 | 53 | 32% → 14% |
| Tomar | 56 | 14 → 12 | 2 | 25% → 21% |
| Guarda | 106 | 21 → 10 | 11 | 20% → 9% |
| Chaves | 180 | 34 → 18 | 16 | 19% → 10% |
| Óbidos | 239 | 39 → 13 | 26 | 16% → 5% |
| Beja | 472 | 63 → 25 | 38 | 13% → 5% |

Tomar's residual comprises 12 footprints of about 1,232–5,743 m². Lamego's
23 residuals exceed the area cap, with five also exceeding the storey cap.
Their scale makes a townhouse inference weak. The numbers represent the
distribution of model archetypes rather than a construction-date survey.

The audit also counts each configured radius. Guimarães changes from 31
to 30 across 270 m and from 2 to 1 within 45 m of the square. In the latter
window, three civic and hotel shells gain Minho profiles while retaining
their functional archetypes.

| Additional centre | Modern before → after | Additional centre | Modern before → after |
|---|---:|---|---:|
| Braga | 84 → 84 | Alcobaça | 41 → 8 |
| Viana do Castelo | 17 → 17 | Batalha | 7 → 1 |
| Ponte de Lima | 5 → 5 | Castelo Branco | 37 → 30 |
| Barcelos | 0 → 0 | Portalegre | 39 → 19 |
| Valença | 0 → 0 | Estremoz | 23 → 10 |
| Trancoso | 73 → 41 | Mértola | 16 → 9 |
| Almeida | 9 → 2 | Marvão | 7 → 1 |
| Belmonte | 13 → 6 | Monsaraz | 2 → 0 |
| Castelo Mendo | 0 → 0 | Castelo de Vide | 23 → 7 |
| Castelo Novo | 5 → 3 | Faro | 22 → 12 |
| Castelo Rodrigo | 1 → 0 | Olhão | 35 → 11 |
| Idanha-a-Velha | 6 → 5 | Silves | 13 → 8 |
| Linhares da Beira | 18 → 13 | Sintra | 1 → 0 |
| Marialva | 0 → 0 | Funchal | 37 → 15 |
| Monsanto | 0 → 0 | Angra do Heroísmo | 51 → 26 |
| Sortelha | 1 → 0 | Horta | 17 → 6 |
| Piódão | 0 → 0 | Ponta Delgada | 10 → 9 |
| Bragança | 0 → 0 | Santarém | 2 → 1 |
| Vila Real | 8 → 3 | Mafra | 1 → 1 |

### Geometry budget and validation

The paired audit compares against `3c68998` on v8, with High and detail 1,
building every L0 tile intersecting a 300 m square around the camera
through the engine appearance adapter. Draws count CPU material batches
before frustum culling or shadow passes.

| Window | Tiles | Draws before → after | Triangles before → after |
|---|---:|---:|---:|
| Viseu, Sé at eye height | 2 | 8 → 8 | 42,401 → 39,907 |
| Viseu, Sé aerial | 4 | 14 → 14 | 74,360 → 71,866 |
| Lagos | 4 | 13 → 13 | 72,058 → 71,449 |
| Leiria | 2 | 6 → 6 | 30,918 → 30,358 |
| Guimarães | 4 | 14 → 14 | 39,485 → 40,491 |
| Giraldo | 4 | 12 → 12 | 140,570 → 143,298 |
| Ribeira quay | 1 | 4 → 4 | 49,043 → 49,043 |

The Ribeira, Alfama, Coimbra, Aveiro, Elvas, Setúbal, Tavira, Braga and
Viana buffers matched byte-for-byte, as did Monsanto's and an Évora
historic tile outside Giraldo. In Viseu 81 formerly flat roofs became
pitched within 200 m. The pitched mesher replaces the flat roof decks
and parapets in those cases.

On Node 24.19.0, the Buildings and Shared suites passed 239 checks
in 24.89 s. The compatibility smoke test decoded and built the centre
tiles at L0 and L1 in Viseu, Lagos, Guimarães and Giraldo on v5, v6, v7
and v8. All 32 builds emitted finite positions and normals.

The standalone 1,500-building Lisbon benchmark emitted 31,616 triangles
in four batches, with 3,423,404 transfer bytes. It measured 49.04 ms
cold, 15.94 ms median and 20.56 ms p95. The full serial run measured
18.54 ms median and 25.51 ms p95 on the same benchmark. The suite passed
1,923 checks in 395.50 s with two raw Copernicus TIFF cases skipped. Its
two failure entries are the same Ground waterfront benchmark and its
parent. The Ribeira p95 measured 31.17 ms against the 30 ms limit. All
Buildings checks passed.

```powershell
node test/buildings/wave23-audit.mjs 3c68998
node test/buildings/benchmark.mjs
$ownedTests = @(rg -l 'node:test' test/buildings test/shared -g '*.js' -g '*.mjs' | Sort-Object)
node --test --test-concurrency=1 @ownedTests test/buildings/benchmark.mjs
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles test/buildings/benchmark.mjs
```

### Sources

- Anchor and geometry measurements use local OSM features-v4 and tiles-v8,
  © OpenStreetMap contributors (ODbL). [Turismo de Portugal, Viseu](https://www.visitportugal.com/pt-pt/destinos/centro-de-portugal/73755)
- The Lagos catchment follows the intra-mural core. The local ironwork
  reference documents metal elements on its historic fronts. [Municipality of Lagos urban rehabilitation map](https://cm-lagos.pt/areas-de-atuacao/urbanismo/reabilitacao-urbana/planta-area-reabilitacao-urbana)
  · [Municipality of Lagos, architectural ironwork](https://www.cm-lagos.pt/municipio/noticias/10124-patrimonio-de-lagos-destacado-em-revista-internacional)
- The village inventory documents vernacular stone and typical two-storey
  fabric. The Óbidos inventory treats the castle and urban ensemble together.
  [Aldeias Históricas inventory](https://aldeiashistoricasdeportugal.com/wp-content/uploads/2024/03/REFERENCIAL-AHP_ANEXO-B.pdf#page=10)
  · [Património Cultural inventory for Óbidos](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70427)
- Official historic core references include granite and schist works
  in Castelo Branco, the designation of Angra and Tomar's convent in
  its urban context. [Municipality of Castelo Branco heritage works](https://www.cm-castelobranco.pt/municipe/noticias/detalhe-noticia/?id=20686)
  · [UNESCO World Heritage List for Portugal](https://whc.unesco.org/en/statesparties/pt/)
  · [UNESCO tentative entry for Mértola](https://whc.unesco.org/en/tentativelists/6209/)
- Guimarães frontage references describe its timber and iron balconies and
  stone arcades. Évora's medieval walking itinerary follows the covered
  shopping galleries under the arches. [Turismo de Portugal, Guimarães](https://www.visitportugal.com/pt-pt/destinos/porto-e-norte/73742)
  · [Municipality of Évora medieval route](https://www.cm-evora.pt/wp-content/uploads/2020/06/planta-medieval-10.pdf#page=2)

### Integration requests

Replay the [seven W150 cameras](../../tools/qa/cameras/wave23-W150.json)
in High with v8 using the Wave 5 browser rule. The eye poses clear the DEM
by 1.65 m and hit granite in Viseu, a Lagos frontage, the Minho civic
profile in Guimarães and the recessed Giraldo shopfront. Integrated WebGL
appearance and GPU timings remain pending.

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave23-W150.json logs/qa/wave23-W150
```

The engine's `buildingColliders` emits one vertically continuous prism for
the whole footprint. The walk capsule still hits this prism at Giraldo.
To allow walking and teleporting into the recess, consume the same gallery
plan in the L0 hot and cold collider paths. At ground level replace the
frontage edge `a → b` by `a → back[0] → back[1] → b` and add a rectangular
prism for each pier, using the intervals around `i * span` clipped to the
edge and the `reveal` depth. Keep the original footprint above the arcade
ceiling. The spring is high enough for the walk capsule, so the curved
reveal can remain visual. Cover movement through an opening and against
a pier and the rear shop wall, including the cold teleport path.

### Enum requests

None.

## Wave 24 (W152)

`planBuildingArcades(tile, opts = {})` exposes the render-derived L0 arcade
plans. `buildBuildings(tile, { onArcades, ...opts })` can hand the same plan
to the tile worker as it emits the geometry. Giraldo galleries also emit
`onOpenGallery`. The [engine notes](../engine/NOTES.md#wave-24-w152)
describe frontage selection, plan fields, test results and camera replay.

### Integration requests

See the engine notes for the three interior camera replays.

### Enum requests

None.

## Wave 25 (W155)

The shared arcade planner still supplies the same frontage and collision
volumes. Giraldo and Alentejo bays have whitewashed barrel-vault soffits
and plaster returns. The low edge of the vault follows the existing arch
rise constraint and leaves at least 2.2 m above the planner's highest
sampled gallery grade. Sobrado ceilings have a timber board pattern and
Porto arcades have a granite slab finish. The extra faces reuse the existing
roof material groups. The rear Giraldo shop frontage retains its doorway
and glazing shader treatment with a pale wall tint.

The Giraldo fixture checks white downward-facing geometry, .52 m of vault
relief, ground clearance and the original upper collider datum. The
[municipal archive](https://arqm.cm-evora.pt/index.php/pt-afcme-aps-1007-3)
and [Évora's walking itinerary](https://www.cm-evora.pt/wp-content/uploads/2020/06/planta-medieval-10.pdf#page=2)
document the covered shopping galleries. Camera and suite details are in the
[character notes](../characters/NOTES.md#wave-25-w155).

On the three real v8 tiles containing the Wave 24 arcade cameras, the High
builds retained their 3, 4 and 4 mesh groups respectively. Triangle counts went
from 37,624 to 39,158 at Giraldo, 17,291 to 17,957 at Guimarães and 47,037
to 47,057 at Porto. The 1,140, 248 and 572 corresponding collider records
were deeply equal to those from e0e3741.

### Integration requests

None.

### Enum requests

None.

## Wave 27 (W159)

### National audit

`node test/buildings/urban-audit.mjs data/tiles-v8` reports all 764 city and
town labels. Every index record matched a decoded L0 `PT.PLACE_LABEL` point.
The audit measures the building footprint union at 1 m sample centres on
`LC.RESIDENTIAL` and `LC.BUILTUP` within 300 m. It includes adjacent owners
and courtyard holes. Street density is the clipped length of public streets
from primary through pedestrian, excluding service, tunnels and area edges,
per hectare of the disk.

The rule selects 279 centres (49 cities and 230 towns) with at least
50,000 m² of settled land, at least 140 m of street per hectare and less than
25% mapped coverage. The 9,199-byte generated catalogue records the OSM
centre and a population rank. It stays below a 16 KiB startup budget and
contains no block or building geometry. Street and footprint inputs remain
the ordinary decoded tiles. Regenerate the catalogue using
`node test/buildings/urban-audit.mjs data/tiles-v8 --centres`.
[OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)

| Lowest coverage | Mapped coverage | Street metres per hectare | Settled m² |
|---|---:|---:|---:|
| Vale de Santarém | 0.00% | 157.1 | 197,100 |
| Moita dos Ferreiros | 0.00% | 147.5 | 137,292 |
| Ervedosa do Douro | 0.06% | 150.1 | 148,936 |
| Vilar dos Prazeres | 0.21% | 152.7 | 180,126 |
| Sanfins do Douro | 0.22% | 255.4 | 207,744 |
| Amiais de Baixo | 0.28% | 274.6 | 219,856 |
| Fontes | 0.32% | 140.6 | 126,243 |
| Campelos | 0.34% | 200.5 | 194,961 |
| Fermil de Basto | 0.38% | 170.4 | 133,221 |
| Glória do Ribatejo | 0.38% | 179.4 | 250,796 |
| Souto | 0.40% | 225.6 | 157,501 |
| Caria | 0.51% | 177.8 | 157,126 |
| Alfarelos | 0.61% | 183.3 | 205,910 |
| Murtosa | 0.76% | 171.3 | 208,073 |
| Pampilhosa do Botão | 0.88% | 141.9 | 150,569 |
| Vila Nova de Tazem | 0.96% | 189.0 | 204,717 |
| Alvite | 1.00% | 218.8 | 239,585 |
| Turcifal | 1.04% | 170.7 | 158,476 |
| Silveira | 1.07% | 144.9 | 165,433 |
| Caramulo | 1.12% | 185.7 | 176,084 |

### Urban planner

The Santarém camera tile (`0/0/-94/-94`) has 21 buildings, 156 line
records and 11,565 of 16,384 settled cells (70.59%). The rural planner
returns before it evaluates mapped footprint or frontage because its
settled-area ceiling is 60%.

Within the audited catchments, a 4 m working grid labels blocks by street
barriers. A candidate row follows a mapped street on that block's side.
Named and wide pedestrian links can supply frontage evidence. Narrow plots
follow the street bearing, with two to four storeys and two to three
predominating away from the core. The existing regional classifier supplies
the render style and roof options. Depth changes with grade, usable space
and the need for a setback at the back. A block stops at a 67% planning
target and is protected if its initial mapped coverage is at least 38%.
The target falls within the earlier well-mapped reference range of 55–74%
(Óbidos, Guimarães and Évora). It applies to candidate blocks. The wider
300 m metric also includes protected spaces and streets without enough
enclosure, clearance or grade for a terrace.

| v8 city | Street metres per hectare | 300 m coverage before | Single-tile mode | Shared halo |
|---|---:|---:|---:|---:|
| Santarém | 237.7 | 11.26% | 36.38% | 44.83% |
| Cartaxo | 218.5 | 7.60% | 39.40% | |
| Torres Novas | 275.0 | 7.31% | 33.50% | |
| Évora | 344.8 | 67.82% | 67.82% | |

The two Santarém runs produced 386 and 482 houses across the four tiles,
respectively. The independent polygon check found zero intersections with
road surfaces, mapped buildings, reserved open space or surveyed landmark
footprints. Four Évora tiles retain byte-identical building buffers.
Santarém's full 300 m window still falls short of 55%, including with the
shared halo. The inferred plots are plausible placements, and the audit
does not establish the real missing footprints.

A separate 4 m probe on the eligible block interiors in the Santarém
window found 32 blocks with at least 400 m² of settled land inside the disk.
Eighteen reached the 55–74% band with the shared halo. A 12,128 m² block
near `(−47988, −47824)` went from 2.77% to 64.91%. The largest
block, with 24,704 m² of settled land, went from 4.15% to 42.10%.

```js
planBuildingInfill(tile, { level?, synthetic?, neighbours?, landmarkFootprints? } = {})
  // -> Building[] in owner-tile coordinates, with userData.synthetic = true
urbanCentresForTile({ zone, x, y }) // -> [zone, easting, northing, rank][] | undefined
```

The existing worker and cold teleport entry points consume the same planner
and the same arcade evidence as a mapped building. Cross-boundary houses
have one owner, selected by their footprint centre. When both sides pass the
same decoded halo, street fragments of the same way join at their original
ends before the row is divided. The seam fixture checks one footprint
straddling a negative tile edge, the same 0.17 m joint as the adjacent bays,
unique IDs, cross-edge collision and identical cold and packed-collider
teleport results. Synthetic ordinals use Uint16 only in groups where the
highest ordinal exceeds 255. With no halo, footprints keep a 24 m margin at
unavailable edges. A mapped footprint that extends more than 24 m from
another owner can require the halo for a guaranteed clearance check.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/index.js test/buildings/*.test.js test/heritage/index.js test/heritage/wave27.test.js
node test/buildings/wave27-benchmark.mjs
node test/heritage/wave27-audit.mjs
node test/heritage/wave27-shader.mjs
```

The Santarém and Óbidos spot checks passed on v5, v6, v7 and v8. The
[camera set](../../tools/qa/cameras/wave27-W159.json) includes the original
Santarém and Óbidos survey views, Cartaxo's Rua Mouzinho de Albuquerque,
Torres Novas's Rua Tenente Valadim and a close Óbidos wall view. All poses
use High for the intended replay, 21 June 2026 and clear weather. The file
passes the capture schema, and the two new street cameras use baked
ground plus 1.65 m. The headless browser capture remains a host check.
See the [heritage notes](../heritage/NOTES.md#wave-27-w159) for the wall tests.

The building benchmark used Node v24.19.0, High/detail 1 and v8, with
`11662b2` and the candidate in the same process. It alternated the order
for 20 pairs of 12-build batches after 10 warmups. Times below are
milliseconds per build under shared machine load, including the planner
and geometry emission. Ratios are medians of the paired ratios.

| L0 tile | Draws before → after | Triangles before → after | Wall p50 before → after | Wall p95 before → after | Wall ratio | Thread CPU p50 before → after | Thread CPU p95 before → after | CPU ratio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Santarém `-94/-94` | 3 → 3 | 1,156 → 5,202 | 1.17 → 17.96 | 1.73 → 20.76 | 14.68× | 1.25 → 16.92 | 1.33 → 19.50 | 12.75× |
| Baixa `-171/-207` | 4 → 4 | 31,711 → 31,711 | 29.17 → 32.01 | 31.21 → 34.80 | 1.10× | 28.67 → 31.33 | 31.25 → 33.92 | 1.09× |

Santarém's camera tile has 289 inferred houses and transfers 654,228
building bytes (was 98,748). The Baixa buffers are byte-identical at
2,735,196 bytes, with no urban planner invocation. Its measured time was
higher in this run. Both candidate wall p95 measurements are within the
40 ms building worker budget.

The six Wave 27 regressions passed in isolation and in the full run.
Repository-root test discovery spent over five minutes scanning the data
tree without reporting a test. The complete source suite then ran once
with 168 explicit JS and MJS entries at concurrency one in 572.12 s.
It reported 2,138 passes, two skips and three failed entries. The
failures were the 30 ms ground waterfront budget at Ribeira and Aveiro
(both 31.33 ms CPU batch p95) and the enclosing test. They were outside
the W159 paths.

### Integration requests

- The normal stream and cold teleport currently omit the optional
  `neighbours` field. In the worker and in cold teleport, use
  `urbanCentresForTile` to prepare a common decoded L0 context for every
  affected centre. Resolve the 348 m square around the centre plus the
  surrounding footprint owners, and supply it through the existing
  `buildingRequest.neighbours` field before planning. Supply surveyed
  replacements through `landmarkFootprints` when their model extends
  beyond a baked footprint. This activates the continuous cross-tile rows
  in live streaming and keeps their cold teleport colliders consistent.
- Replay the supplied cameras through the isolated host capture tool.

### Enum requests

None.

## Wave 27 (W162)

### Settlement scale

Rank 0 uses one- and two-storey houses. Seeded frontage boundaries divide
each street run into individual plots. Whole gaps alternate with groups
of one to four bays. Detached bays have wider side clearance and more
setback. Shorter house bodies leave room behind the street frontage. The
roof seed selects a gable or hip, the ridge axis for gables and 0.64 m of
eave variation. A yard is reserved if it fits on eligible settled land at
a suitable grade. Its low boundary walls and occasional beds use the
existing flat-roof batch. These are decorative, with an opening on one side,
and are omitted at detail 0. Walking and driving collision use the house
footprints.

The existing style classifier supplies the regional finishes. The widths,
depths and terrain clearances are planning parameters inferred from the
regional forms. They describe the usual size before clipping and placement.

| Rank-0 form | Nominal frontage | Nominal house depth | Rear space | One-storey seed share |
|---|---:|---:|---:|---:|
| Ribatejo and Alentejo, low plastered houses with mostly street-parallel ridges | 9.2 m | 8.5 m | 7 m | 82% |
| Trás-os-Montes and the Douro, compact stone houses with an upper dwelling over a ground storey | 6.8 m | 10.5 m | 5 m | 20% |
| Beira Granite, compact granite houses | 6.8 m | 10.5 m | 5 m | 38% |
| Beira Litoral, narrow and deeper plastered houses, often detached, with a yard behind | 6.5 m | 12 m | 9 m | 70% |

Regional references include the surveys of the Glória traditional house,
the Alentejo ground-floor house, the upper dwelling and storage floor in
Provezende, and the Murtosa house with its rear *eira*.
[Cadernos do Território](https://www.cm-salvaterrademagos.pt/images/Ficheiros%20Linkados/CdT02_Final.pdf#page=9)
· [Glória parish museum](https://www.jf-gloria-granho.pt/patrimocio-gloria-casa-museu)
· [Alentejo regional tourism](https://alentejoturismo.pt/arquitetura-alentejana/)
· [Museu de Lamego/CITCEM, 5th conference proceedings](https://museudelamego.gov.pt/investigacao/atas-de-conferencias/)
· [SIPA, Casa da Murtosa](https://vocabs.rossio.fcsh.unl.pt/pub/tesauro-sipa/pt/page/c_fa54eb6d)
· [University of Beira Interior, Murtosa house survey](https://ubibliorum.ubi.pt/entities/publication/78bb9282-61c9-41fd-84a5-724f7e837a11).

The rural calibration band is 21–34%, from the mapped reference villages
and 1 m coverage measurements in Wave 18 (W129). The village planner
targets the upper end, 34% of eligible settled block area, and reserves
gaps and space behind each house. Full 300 m disks can come in below that
band because they also include land beyond the eligible frontages. The
67% compact-block target and the W159 parcel geometry still apply at
ranks 1 and 2. Rank 1 uses two or three storeys within 170 m and two at
the edge. Rank 2 allows four within 155 m.

### Interfaces

```js
planBuildingInfill(tile, { level = tile.level, synthetic = true, neighbours = [], landmarkFootprints = [] } = {})
  // -> Building[] with userData.synthetic = true
urbanCentresForTile({ zone, x, y }) // -> [zone, easting, northing, rank][] | undefined
buildBuildings(tile, opts = {}) // -> MeshBuffers[], honours opts.infillPlan
```

Inferred village houses may carry `userData.yard = { ring, grades, back }`.
The Float32 ring is owner-local, the four grades are metres above sea level,
and `back` identifies the rear edge by corner index. The yard stays in the
same owner and participates in the same clearance search, including when
its corners cross to an available neighbour. The representation needs no
tile codec or worker protocol change.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/village-infill.test.js test/buildings/wave27.test.js
node test/buildings/measure-village-infill.mjs data/tiles-v8
```

The v8 audit uses the W161-sized decoded halo for both planners and
measures the union of mapped and inferred house footprints on the settled
land inside a 300 m disk. Counts cover its intersecting L0 owners. The
independent polygon audit found zero intersections between inferred
houses or yards and checked road surfaces, mapped buildings, reserved open
spaces or surveyed landmark footprints in the four village windows.

| Centre | Coverage W159 → W162 | Inferred houses W159 → W162 | Median storeys W159 → W162 | W162 single-storey houses | W162 yards |
|---|---:|---:|---:|---:|---:|
| Glória do Ribatejo | 47.86% → 14.29% | 779 → 482 | 2 → 1 | 394 (81.74%) | 392 |
| Ervedosa do Douro | 25.96% → 12.06% | 310 → 277 | 3 → 2 | 59 (21.30%) | 190 |
| Murtosa | 50.14% → 17.09% | 682 → 472 | 2 → 1 | 329 (69.70%) | 356 |
| Caria | 43.77% → 19.42% | 509 → 450 | 2 → 2 | 170 (37.78%) | 325 |
| Santarém | 44.83% → 44.83% | 482 → 482 | 3 → 3 | 0 | 0 |
| Cartaxo | 42.82% → 42.82% | 599 → 599 | 3 → 2 | 0 | 0 |
| Torres Novas | 38.14% → 38.14% | 399 → 399 | 3 → 2 | 0 | 0 |

The High/detail-1 benchmark uses Node v24.19.0 and compares W159
(`4397ceb`) against W162 in the same process, alternating 20 pairs of
eight-build batches after ten warm-ups. It times planning and mesh emission
with decoded neighbours already available. Absolute milliseconds below
were measured under shared desktop load. Ratios are per-pair medians.

| L0 owner | Wall p50 before → after | Wall p95 before → after | Wall ratio | Thread CPU p50 before → after | Thread CPU p95 before → after | CPU ratio |
|---|---:|---:|---:|---:|---:|---:|
| Glória do Ribatejo `0/0/-86/-136` | 28.26 → 22.44 | 33.01 → 25.33 | 0.761× | 27.25 → 21.50 | 31.38 → 23.50 | 0.789× |
| Santarém `0/0/-94/-94` | 46.59 → 45.65 | 72.04 → 90.52 | 1.005× | 44.88 → 45.00 | 56.63 → 54.75 | 1.000× |

Glória emits 12,394 triangles and 1,030,872 bytes, up from 6,302 triangles
and 829,692 bytes with the smaller houses and new yard geometry combined.
Its three building batches are unchanged. Santarém emits 5,664 triangles,
717,456 bytes and three batches in both versions. Its build with a decoded
halo exceeds 40 ms under the measured load in both versions.

The building run passed 225 checks, including the dense benchmark at
27.43 ms p95. The final targeted run passed 13 checks covering village
placement, the W161 worker seam, cold teleport and the concurrent W163
cache integration. The W163 tests were added after full-suite discovery.

Read-only checks on v5, v6 and v7 built 265 village houses and 12,394
triangles in the Glória owner, and 322 houses and 5,664 triangles in the
Santarém owner, at each version. The positions were finite and the houses
stayed within their rank's storey range.

The full source suite ran 141 entries at concurrency one in 509.76 s.
It recorded 1,989 passes, two skips for unavailable inputs and five failed
entries. All five are outside Buildings. The four Ground waterfront
controls exceeded the 30 ms CPU batch p95 limit, and their enclosing test
also failed. Ribeira measured 33.83 ms, Ribeira das Naus 31.33 ms, Cais do
Sodré 31.33 ms and Aveiro 36.50 ms. The full-suite dense Buildings p95 was
32.44 ms.

### Integration requests

Replay the [six camera poses](../../tools/qa/cameras/wave27-W162.json) in the
isolated host browser at High on v8 on 21 June 2026 at 11:00 with clear
Nortada. Camera schema validation passed. The four aerials are 110.00 m
above sampled terrain. The two street-centreline heights are 1.65 m above
terrain on OSM ways 368846359 and 192903385. The geometry audits and height
probes were run in Node. Browser captures remain a host check.

### Enum requests

None.

## Wave 27 (W165)

`planUrbanBuildingInfill(tile, options = {})` produces the eligible owner
slices of an urban neighbourhood in one pass. Each map key is `zone/0/x/y`.
`planBuildingInfill(tile, options = {})` still returns the requesting
owner's houses and supports the existing rural path. The
[worker notes](../workers/NOTES.md#wave-27-w165) document the pool relay,
compatibility guards, measurements and exact-output checks.

### Integration requests

See the linked worker notes.

### Enum requests

None.

## Wave 28 (W171)

### Settlement height rule

Buildings now limit ordinary inferred storeys before resolving the facade,
roof and arcade geometry. The cap applies to records marked
`BF.HEIGHT_ESTIMATED` in the compatible bakes. It preserves the footprint,
ground and base elevations, roof shape and rise, and scales only the eave
height above ground by the ratio of new to old storeys. This also supplies
the storey count used to lay out facade openings. Churches, towers,
fortifications, landmark replacements, building parts, elevated shells,
underground features and outlines with parts are outside the ordinary
building rule. Decoded records are immutable inputs to the pass.

| Settlement evidence | Maximum estimated storeys |
|---|---:|
| W159 rank 0, or a village or hamlet label | 2 |
| A small town with low mapped coverage | 3 |
| A small or unlabelled historic centre within 120 m of a mapped city wall | 2 |
| Cities and dense urban fabric | Original estimate |

The [2021 INE census table](https://www.cm-albufeira.pt/sites/default/files/RepositorioDocumentos/2024/22edificios-por-localizacao-geografica-tipos-edificio-e-dimensao-de-pisos.pdf#page=1)
shows that 2,941,142 of 3,274,252 Portuguese buildings built for one or two
dwellings had one or two storeys (89.83%). In Paderne, 2,005 of 2,037
buildings of this type had one or two storeys (98.43%). The
[Castelo Mendo heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73023)
records two storeys as its dominant residential type. The
[Monsaraz municipal survey](https://www.cm-reguengos-monsaraz.pt/wp-content/uploads/2024/03/Folheto-Monsaraz-210x297_PT_novembro26_web.pdf#page=2)
documents two-storey buildings in the walled core. The three-storey
town cap follows the [IHRU/IGESPAR low massing category](https://www.patrimoniocultural.gov.pt/static/data/patrimonio_imovel/inventario/kit02.pdf#page=28).
The values are upper limits for procedural estimates. The census figures
include urban and rural buildings.

Catalogue ranks take precedence over coincident OSM labels. The reach is
300 m (400 m for cities). Established city styles and nearby city centres
take precedence over rural labels. Where an OSM rural label overlaps a town
or urban neighbourhood, the dense urban fabric can retain its original
height. For this gate and the town and wall cases, the 240 m local window
uses W166's footprint share of settled land and street evidence. It requires
25% settled cells, 6% street cells and a street within 64 m in both axes.
The dense threshold is 23% mapped coverage near a centre and 45% without a
centre. A suburb, neighbourhood or quarter label on its own supplies urban
context. A wall is proximity evidence and can be an incomplete line.
Historic flags and regional styles help qualify that evidence. No new
country-scale asset is loaded.

The owner tile and any decoded neighbours already provided by the caller
supply labels and walls. Density is owner-local, including when a window
touches an edge. On L1, label evidence is generally absent, so the existing
catalogue and city walls provide the available signals. L2 blocks still use
the baked massing. New standalone collider heights and source tags are
outside the owned client builder.

W159/W162 preserve street alignment, deterministic plot ownership and the
existing seeded floor ranges. An inferred plot can lower its planned storeys
and eave where its nearest ordinary mapped neighbour on the same side of the
street was capped within 34 m. The rule uses the same resolved mapped heights
as the renderer, with up to 0.4 m of eave variation and a 2.4 m per-storey
floor on the eave ceiling. When the street has no capped reference, the
existing planned massing is used.

```js
settlementBuildings(tile, neighbours = []) // Building[], reuses the original array when possible
settlementHeightContext(tile, neighbours = []) // (building, x, y) => maximum storeys or Infinity
settlementDensity(tile) // (x, y) => { coverage, streetEvidence } | undefined
buildingCentre(building) // [tileLocalX, tileLocalY], footprint bounding-box centre
placeScale(kind) // PLACE enum value -> 0 | 1 | 2 | undefined
settlementReach(rank) // reach in metres
nearestSettlement(centres, x, y) // nearest { x, y, rank, ... } in reach, or undefined
```

### National v8 audit

`node test/buildings/settlement-height-audit.mjs data/tiles-v8 data/features-v4`
read 76,751 of 76,812 addressed L0 tiles in 48.90 s and evaluated 25,632
settlement labels. The list includes cities, towns, villages, hamlets,
suburbs, neighbourhoods and quarters. The audit verified 25,629 underlying
baked labels and kept all index records in the denominators. Each footprint
is assigned to the nearest centre in reach, so overlapping windows do not
count it twice. Runtime results in the table use the ordinary owner-only
input and can differ from the index assignment at tile edges. OSM place
kinds can be misleading in conurbations. The JSON identifies local coverage
and whether it meets the urban street and coverage thresholds used for
comparison. Data attribution goes to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

| Settlement group | Labels | Labels with assigned buildings | Est. 3 | Est. 4 | Est. 5+ | Unflagged 3 | Unflagged 4 | Unflagged 5+ | Height changes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| city | 110 | 110 | 4,755 | 2,065 | 4,903 | 888 | 820 | 908 | 122 |
| rank 2 | 10 | 10 | 113 | 66 | 165 | 25 | 31 | 41 | 0 |
| rank 1 | 53 | 53 | 270 | 125 | 326 | 21 | 33 | 80 | 151 |
| town | 375 | 367 | 2,121 | 1,630 | 4,224 | 492 | 1,028 | 644 | 504 |
| rank 0 | 216 | 214 | 660 | 468 | 1,126 | 106 | 60 | 152 | 2,159 |
| village | 3,500 | 2,956 | 3,886 | 2,683 | 6,979 | 560 | 509 | 910 | 7,288 |
| suburb | 267 | 258 | 2,789 | 1,908 | 3,150 | 1,801 | 1,603 | 1,889 | 18 |
| neighbourhood | 6,070 | 5,173 | 19,556 | 14,612 | 28,873 | 6,332 | 6,244 | 7,936 | 276 |
| hamlet | 14,997 | 8,939 | 4,736 | 3,225 | 8,311 | 481 | 359 | 549 | 10,119 |
| quarter | 34 | 33 | 139 | 110 | 98 | 61 | 36 | 55 | 5 |

In the rank-0, village and hamlet groups, all 3,686 unflagged buildings with
at least three storeys had a local OSM height or storey tag. There were no
unflagged defaults in that population. All 19,566 adjusted records in those
groups were matched in the local source and had no `height`,
`building:levels` or `levels` tag. The other settlement groups account for
1,076 further estimated changes within the audit windows. Tag provenance
was checked exhaustively for the three smaller settlement groups.

The 20 highest estimated cases in the three smaller groups are sorted by
storey count, height, then OSM ID. A dash denotes an unnamed building.
Alvalade and Penha de França are Lisbon districts and keep their full
height. Montalegre's Torre da Rainha and Manhufe's tower keep their
architectural massing. The two highest distinct settlements among ordinary
adjusted buildings are Almeida and Vila do Conde, in the parish of Valoura
and municipality of Vila Pouca de Aguiar (CAOP 2025).

| Rank | Settlement | Scale | Building | OSM ID | Before | Height (m) | After |
|---:|---|---|---|---:|---:|---:|---:|
| 1 | Alvalade | village | Edifício Via Roma | 410598186 | 6 | 23.60 | 6 |
| 2 | Alvalade | village | — | 410598194 | 6 | 23.60 | 6 |
| 3 | Alvalade | village | — | 705093013 | 6 | 23.60 | 6 |
| 4 | Alvalade | village | — | 708516279 | 6 | 23.60 | 6 |
| 5 | Alvalade | village | — | 772148355 | 6 | 23.60 | 6 |
| 6 | Alvalade | village | — | 291744651 | 6 | 23.35 | 6 |
| 7 | Alvalade | village | — | 705093014 | 6 | 23.35 | 6 |
| 8 | Alvalade | village | — | 987156812 | 6 | 23.18 | 6 |
| 9 | Alvalade | village | — | 705094737 | 6 | 23.01 | 6 |
| 10 | Alvalade | village | — | 485845390 | 6 | 22.49 | 6 |
| 11 | Montalegre | rank 0 | Torre da Rainha | 809916467 | 6 | 21.35 | 6 |
| 12 | Manhufe | hamlet | Torre da Casa de Manhufe | 1474439847 | 6 | 21.35 | 6 |
| 13 | Almeida | rank 0 | Casa General João Dantas da Cunha | 491949668 | 6 | 20.91 | 2 |
| 14 | Macieira | hamlet | — | 1066737304 | 6 | 20.91 | 6 |
| 15 | Vila do Conde | hamlet | — | -20326734 | 6 | 20.90 | 2 |
| 16 | Valoura | village | — | -20321369 | 6 | 20.90 | 2 |
| 17 | Penha de França | village | — | -19820594 | 6 | 20.90 | 6 |
| 18 | Vendas Novas | hamlet | — | -18774282 | 6 | 20.90 | 2 |
| 19 | Montalegre | rank 0 | — | -18469999 | 6 | 20.90 | 2 |
| 20 | Montalegre | rank 0 | — | -18467589 | 6 | 20.90 | 2 |

The 20 highest unflagged cases use the same ordering. Mapped records can be
legitimately tall, as in metropolitan Alvalade or the Tróia resort. Seven
records in the three groups have a tagged height per storey outside the
audit's 1.9–5.5 m screening range. The IDs are 96315913, 828361889,
529130987, 1107132862, 778389698, −1388352 and −275363. The strongest
contradictions are Madalena (5 m for 15 storeys), Belém (3 m for 6) and
Souto (30 m for 3). The ratio is a source review signal.

| Rank | Settlement | Scale | Building | OSM ID | Storeys | Height (m) | Source tags |
|---:|---|---|---|---:|---:|---:|---|
| 1 | Portela | village | Concórdia | 180864351 | 21 | 71.60 | `building:levels=21` |
| 2 | Alvalade | village | — | 379681977 | 20 | 68.25 | `building:levels=20` |
| 3 | Buarcos | village | Edifício Cristal Mar | 1067571832 | 18 | 61.55 | `building:levels=18` |
| 4 | Olivais | village | — | 310704616 | 15 | 51.50 | `building:levels=15` |
| 5 | Alvalade | village | — | 425388542 | 15 | 51.50 | `building:levels=15` |
| 6 | Alvalade | village | — | 425388544 | 15 | 51.50 | `building:levels=15` |
| 7 | Alvalade | village | — | 425467202 | 15 | 51.50 | `building:levels=15` |
| 8 | São João da Talha | rank 0 | — | 162976344 | 15 | 45.00 | `height=45`, `building:levels=15` |
| 9 | Troia | hamlet | Tróia Design Hotel | 145038757 | 15 | 44.15 | `building:levels=15` |
| 10 | São Domingos de Benfica | village | — | 412542526 | 15 | 43.00 | `height=43` |
| 11 | Madalena | village | — | 96315913 | 15 | 5.00 | `height=5`, `building:levels=15` |
| 12 | Alvalade | village | — | 425467205 | 14 | 49.50 | `building:levels=14` |
| 13 | Carmo | hamlet | — | 1264485596 | 14 | 47.15 | `building:levels=14` |
| 14 | Flamenga | hamlet | — | 729676978 | 14 | 43.70 | `building:levels=14` |
| 15 | Alvalade | village | — | 291744642 | 13 | 46.35 | `building:levels=13` |
| 16 | Alvalade | village | — | 291782437 | 13 | 45.99 | `building:levels=13` |
| 17 | Fonte Nova | hamlet | Ria Palace | 493890135 | 13 | 44.05 | `building:levels=13` |
| 18 | Carmo | hamlet | — | 1264485595 | 13 | 42.95 | `building:levels=13` |
| 19 | Portela | village | — | 166334577 | 13 | 40.85 | `building:levels=13` |
| 20 | Portela | village | — | 166334578 | 13 | 40.85 | `building:levels=13` |

Monsaraz's camera tile `0/0/128/-266` contains 134 flagged buildings
among 138. OSM way 135069840 has only `building=yes` and falls from five
storeys and 18.05 m to two storeys and 9.26 m. Its detail-0 roof top falls
from 338.62 to 329.83 m above sea level. The L1 owner has the same result
on v8. All 134 estimated buildings in the L0 camera tile are within two
storeys after the pass. Dom Nuno (way 330588644) is 19.85 m and six storeys
in the bake because the source explicitly contains `building:levels=6`.
The [municipal description](https://www.cm-reguengos-monsaraz.pt/locais/casa-d-nuno-by-horta-da-moura-turismo-de-habitacao/)
documents two storeys. The mapped record is preserved pending source correction.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js'
node test/buildings/settlement-height-audit.mjs data/tiles-v8 data/features-v4
node test/buildings/settlement-height-benchmark.mjs data/tiles-v8 3848fca
node test/buildings/settlement-height-benchmark.mjs data/tiles-v8 3848fca --include-planning
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}' 'client/**/*.test.js' 'client/**/*.test.mjs'
```

The targeted Buildings suite passed 235 checks in 23.36 s. It replays
the roof-top check on v5–v8, protects explicit and specialized heights,
and checks a two-storey infill frontage against a capped five-storey
fixture on the same side of the street. High/detail-1 mesh buffers for
the Baixa, Boavista and Coimbra controls match `3848fca` byte for byte.
Direct paired probes also matched detail 0 and 2 at those three owners.

The serial full source suite ran in 725.59 s. It reported 2,212 passes,
two skips for unavailable inputs and five failed entries. Ground's dense
L0 p95 was 35.75 ms and the Ribeira waterfront CPU batch p95 was 31.33 ms,
both against 30 ms. The Ribeira parent also failed. The two worker
benchmark comparisons failed against older whole-payload baselines. A
one-pair replay of each showed differences in `instances` at Baixa and
Santarém. No Buildings test failed.

With the W161 halo, Santarém has 482 inferred buildings (222 two, 232
three and 28 four storeys). Glória do Ribatejo has 482 (394 one, 88 two)
and Ervedosa do Douro has 277 (59 one, 218 two). No mapped volume in those
three 300 m owner sets required a height cap. The W159/W162 footprint,
coverage, yard and seam tests all passed. The separate affected fixture
checks the height handoff where the reference is actually capped.

High/detail 1, Node 24.19.0, shared-machine timings. The two variants
alternate in one process after 10 warmups, over 16 pairs of eight builds.
Wall and thread CPU columns show p50/p95 milliseconds. The ratios are
medians of paired samples. The short Coimbra CPU times approach the
Windows accounting granularity, so the wall ratio is the better control
for that case. The first table uses precomputed infill plans, as in the
warm W165 path.

| L0 owner | Wall before → after | CPU before → after | Paired wall / CPU |
|---|---|---|---|
| Monsaraz | 3.511 / 4.689 → 3.818 / 6.136 | 3.875 / 5.875 → 3.875 / 5.875 | 1.124× / 1.000× |
| Baixa | 19.880 / 23.122 → 20.432 / 23.250 | 19.500 / 23.375 → 19.625 / 21.500 | 1.027× / 1.000× |
| Boavista | 16.466 / 17.362 → 16.193 / 18.146 | 15.625 / 17.625 → 15.625 / 17.750 | 0.980× / 1.000× |
| Coimbra | 3.182 / 3.568 → 3.331 / 3.736 | 2.000 / 4.000 → 3.875 / 4.000 | 1.031× / 1.938× |
| Santarém | 5.549 / 6.468 → 5.741 / 6.639 | 5.875 / 7.750 → 5.875 / 6.000 | 1.019× / 1.000× |
| Glória | 6.508 / 7.165 → 6.488 / 7.130 | 5.875 / 7.875 → 5.875 / 7.875 | 1.004× / 1.000× |
| Ervedosa | 2.687 / 2.975 → 2.677 / 2.867 | 2.000 / 4.000 → 2.000 / 4.000 | 0.976× / 0.938× |

| L0 owner, inclusive of uncached planning | Wall before → after | CPU before → after | Paired wall / CPU |
|---|---|---|---|
| Santarém | 28.048 / 31.795 → 27.261 / 31.455 | 27.375 / 31.250 → 27.375 / 31.250 | 0.971× / 0.936× |
| Glória | 18.894 / 20.759 → 18.898 / 21.663 | 19.500 / 21.500 → 17.625 / 19.625 | 0.990× / 1.000× |
| Ervedosa | 10.229 / 13.574 → 10.396 / 16.214 | 9.875 / 13.625 → 9.750 / 17.625 | 0.994× / 1.000× |

The Monsaraz L0 build emits 6,170 triangles and 671,386 bytes, up from
6,132 triangles and 668,194 bytes, with three material groups in both
runs. Its candidate wall p95 is 6.14 ms. All seven candidate mesh build
p95s are below 40 ms, as are the three inclusive planning measurements.
The other six owners have identical mesh counts and transfer sizes.

The [four replay cameras](../../tools/qa/cameras/wave28-W171.json) pass
the complete capture schema. They use 21 June 2026 at 11:00, clear Nortada,
and are intended for High. The street poses use baked terrain plus 1.65 m.
The Monsaraz aerial is 88.20 m above its local ground sample. The Almeida
and Vila do Conde poses are on mapped road centre lines, 26.29 m and
26.54 m from their targets, with plan-view sightlines checked against other
baked building footprints. Almeida's target falls from 20.91 to 9.24 m
and Vila do Conde's from 20.90 to 9.23 m. Browser images remain a host check.

### Integration requests

- Replay the four cameras with the isolated host capture runner. Dom Nuno
  is expected to retain its current silhouette until its mapped source is
  corrected through the normal OSM and bake workflow.
- On the next bake, pass settlement scale and nearby historic/wall evidence
  into the height classifier before L1 simplification and L2 massing.
  Keep explicit height/storey provenance distinct from inferred height. In
  the current shared classifier, `HEIGHT_ESTIMATED` may also be set when a
  historic-centre rule reconciles inconsistent explicit tags. Future bakes
  need to distinguish that case before applying a settlement cap.
- If upper solid-collider heights are used in a future airborne query,
  consume the same resolved mapped heights in cold and streamed colliders.
  The current standalone solid colliders retain baked upper elevations;
  the visual and cold arcade planners use the same capped geometry, and
  walking footprints remain the same.

### Enum requests

None for v5–v8.

## Wave 28 (architect)

`villageYard` no longer draws the six flat vegetable-bed plates inside W162 yards. They read
as raised green slabs at eye level (`gloria-yard-eye`). The Props horta pass (W169) and the
W164 settled-ground finish now draw the beds. The yard walls are unchanged.

## Wave 29 (W174)

### Settlement vernacular

The L0 and L1 building mesh and arcade paths keep the W171 storey cap and
select an existing regional residential profile for eligible inferred
apartment shells. Madeira uses pale and ochre render, dark stone surrounds
and painted timber shutters. The Azores use the existing limewash, basalt
quoins and surrounds, and cantaria cornice. Mainland village styles use
their established terrace or historic-townhouse profiles. Near facade
attributes and distant facade colours both use the selection. The pass
retains the footprint, roof inputs and explicit surface colours and
materials. It reuses the existing shader rows and material keys.

On the mainland the W171 catalogue, labels, walls and coverage gate
supply the settlement scale. In the islands, the place anchors supply
300 m village and hamlet catchments and 500 m town catchments, including
across L0 owner boundaries and at L1. They use the W171 two- and
three-storey limits, respectively, and retain any stricter cap already
applied. Island cities retain their original render forms within 800 m
of a city label. Mainland city anchors protect the same 400 m core
used by W171 even when the owner does not carry the point. The asset
rounds to whole metres and uses a 1 m mainland safety margin. Away from
anchor coverage, locally available W171 evidence can still qualify a
settlement. The reach is an approximation to the settlement footprint.

The anchor module contains 700 place points from the v8 place index,
including 146 mainland city points. Its 17,729 on-disk bytes and 5,151
gzip bytes fit a 20 KiB raw asset budget. This is a static label index
with no building geometry, site-specific profile choices or per-owner
mesh cache. Attribution belongs to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

An eligible estimated garage or industrial shed has a total height cap
of `min(12 m, 3.2 m + 0.02 × net footprint area in m²)`. This is a
procedural rule. A 40 m² outbuilding is allowed 4 m. Increasing the area
allows more clearance, and the original height is used whenever it
already fits. The roof rise scales with the total above-ground height.
The cap applies in villages and small towns. Explicit heights, elevated
parts and landmark replacements retain their existing handling.

`BF.HEIGHT_ESTIMATED` is the available height provenance. The v5–v8
building records have no field for the original `building=*` tag.
An apartment with an explicit storey count or height is protected.
An explicitly tagged apartment whose height is inferred can be
indistinguishable from an inferred apartment on a generic footprint.
The pass preserves named appearance variants and recent appearance eras.

### Interfaces and repeatable checks

```js
renderSettlementBuildings(tile, neighbours?) // Building[], reuses the array when the pass makes no changes
auxiliaryFootprintArea(building) // net square metres for the height-cap screen
auxiliaryHeightLimit(area) // total metres, including roof rise
capBuildingLevels(building, levels) // original Building or a copy with the W171 eave cap
vernacularIslandProfile(style) // existing StyleProfile or undefined
```

`buildBuildings(tile, opts = {})` and `planBuildingArcades(tile, opts = {})`
keep their existing signatures. The render view copies changed records
and carries its residential choice as `facadeArchetype`. The W171 infill
planner continues to consume the W171 height view. Standalone solid
colliders and L2 mass blocks still use baked elevations.

```powershell
node test/buildings/generate-settlement-anchors.mjs data/tiles-v8/places.json
node test/buildings/settlement-vernacular-audit.mjs data/tiles-v8 data/features-v4
node test/buildings/settlement-vernacular-benchmark.mjs data/tiles-v8 c87b005
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js'
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}' 'client/**/*.test.js' 'client/**/*.test.mjs'
```

### Replay

The [five eye-level poses](../../tools/qa/cameras/wave29-W174.json) pass
the complete camera schema. Use the v8 server at High, 21 June 2026 at
11:00, Clear Nortada. The first four retain the survey coordinates and
angles and use baked terrain plus 1.65 m for the flying eye. The fifth
is on Estrada Regional 222 in Canhas, 23.99 m from OSM way 1108190176.
The v8 survey around the Canhas village label found 37 adjusted buildings
within 300 m. A plan-view check found a clear sightline to the chosen way.
The five browser captures are pending on the host.

### National v8 audit

The audit took 53.58 s and decoded 76,751 of 76,812 addressed L0 tiles.
It assigns each footprint to the nearest place in the W171 index window,
300 m for rank 0 and 1 and 400 m for rank 2. Catalogue ranks replace
coincident place ranks. Runtime eligibility comes from the actual
building owner and its local evidence. This accounts for conversions
attributed to some neighbourhood, quarter and suburb labels inside
nearby qualifying towns. The city row has zero W174 changes.

Apartment share means estimated `MODERN_APARTMENT` records divided by
all building records in that group. Auxiliary share means estimated
`GARAGE_SHED` and `INDUSTRIAL_SHED` records above the proposed bound
divided by all estimated records of those two types in the group. The
counts after each slash are actual changes. The last column isolates
the oversized auxiliaries below 40 m² before the rule.

| Settlement scale | Buildings | Estimated apartments (share) / converted | Oversized auxiliaries (share) / capped | Oversized below 40 m² |
|---|---:|---:|---:|---:|
| City | 61,986 | 8,656 (13.96%) / 0 | 550 (10.51%) / 0 | 408 |
| Rank 2 | 1,715 | 269 (15.69%) / 0 | 14 (22.58%) / 0 | 10 |
| Rank 1 | 4,639 | 548 (11.81%) / 48 | 46 (23.23%) / 13 | 32 |
| Town | 69,745 | 7,190 (10.31%) / 734 | 669 (15.76%) / 295 | 531 |
| Rank 0 | 18,718 | 1,805 (9.64%) / 1,659 | 193 (21.73%) / 191 | 160 |
| Village | 208,972 | 11,908 (5.70%) / 6,411 | 3,160 (22.17%) / 2,395 | 2,524 |
| Hamlet | 300,354 | 13,489 (4.49%) / 6,466 | 7,079 (20.45%) / 5,045 | 5,195 |
| Suburb | 52,537 | 5,534 (10.53%) / 11 | 869 (11.09%) / 7 | 618 |
| Neighbourhood | 448,374 | 47,871 (10.68%) / 298 | 7,091 (12.57%) / 178 | 5,105 |
| Quarter | 3,284 | 140 (4.26%) / 1 | 52 (10.26%) / 0 | 32 |
| Total | 1,170,324 | 97,410 (8.32%) / 15,628 | 19,723 (15.87%) / 8,124 | 14,615 |

| Baked style | Buildings | Estimated apartments (share) / converted | Oversized auxiliaries (share) / capped | Oversized below 40 m² |
|---|---:|---:|---:|---:|
| Azores | 54,016 | 1,825 (3.38%) / 1,345 | 2,150 (44.41%) / 1,878 | 2,026 |
| Madeira | 88,359 | 3,474 (3.93%) / 527 | 3,296 (30.43%) / 554 | 3,255 |
| Mainland village styles | 741,114 | 49,118 (6.63%) / 13,756 | 11,808 (20.49%) / 5,531 | 8,182 |
| Oeste/Ribatejo | 147,381 | 11,441 (7.76%) / 3,019 | 3,553 (25.39%) / 1,784 | 2,487 |
| Minho granite | 117,676 | 6,410 (5.45%) / 1,426 | 3,121 (31.48%) / 1,125 | 2,024 |
| Beira granite | 85,483 | 6,020 (7.04%) / 2,336 | 1,517 (20.48%) / 894 | 1,189 |
| Alentejo white | 207,142 | 12,094 (5.84%) / 3,669 | 168 (1.46%) / 62 | 49 |
| Centro litoral | 66,038 | 5,299 (8.02%) / 1,564 | 1,893 (30.14%) / 888 | 1,244 |
| Algarve | 42,989 | 3,753 (8.73%) / 538 | 192 (7.87%) / 61 | 94 |
| Trás-os-Montes | 59,241 | 3,780 (6.38%) / 1,064 | 840 (18.32%) / 403 | 671 |
| Beira schist | 12,539 | 321 (2.56%) / 140 | 443 (35.13%) / 295 | 347 |
| Sintra romantic | 2,625 | 0 (0.00%) / 0 | 81 (29.78%) / 19 | 77 |
| Other mainland styles | 286,835 | 42,993 (14.99%) / 0 | 2,469 (4.84%) / 161 | 1,152 |

Ranked by the original counts. These lists also include city records
that keep their baked height and appearance.

| Rank | Estimated apartments, national | Count | Oversized auxiliaries, national | Count | Estimated apartments, islands | Count |
|---:|---|---:|---|---:|---|---:|
| 1 | Caldas da Rainha (city) | 456 | Bouça Grande (neighbourhood) | 163 | Ribeira Grande (city) | 59 |
| 2 | Arroios (village) | 391 | Almoster (village) | 113 | Matriz (suburb) | 57 |
| 3 | Santos-o-Velho (neighbourhood) | 295 | Gavieira (village) | 89 | Vila Baleira (city) | 56 |
| 4 | Bragança (city) | 268 | Rio Maior (city) | 88 | São Pedro (village) | 45 |
| 5 | Anjos (neighbourhood) | 260 | Cavenca (hamlet) | 64 | Angra do Heroísmo (city) | 44 |
| 6 | Centro histórico (neighbourhood) | 227 | Lidador (neighbourhood) | 56 | Santa Cruz das Flores (town) | 43 |
| 7 | Estrela (village) | 225 | Horta (city) | 46 | Horta (city) | 42 |
| 8 | Campolide (suburb) | 224 | Malveira da Serra (hamlet) | 45 | Vila Franca do Campo (town) | 42 |
| 9 | Olhão (city) | 210 | Alcaria (village) | 44 | Garajau (suburb) | 37 |
| 10 | Vila Nova de Gaia (city) | 210 | Quires (neighbourhood) | 44 | Areia Funda (hamlet) | 35 |
| 11 | Santo Condestável (neighbourhood) | 205 | Várzea (hamlet) | 43 | Amoreira (neighbourhood) | 35 |
| 12 | Viana do Castelo (city) | 194 | Angeja (town) | 42 | Conceição (village) | 34 |
| 13 | Campo de Ourique (village) | 192 | Casais Monizes (hamlet) | 42 | Santa Quitéria (neighbourhood) | 34 |
| 14 | Fundão (city) | 192 | Chãs (village) | 42 | Pontinha (neighbourhood) | 33 |
| 15 | Santa Isabel (suburb) | 188 | Vila do Corvo (town) | 42 | Nossa Senhora do Rosário (village) | 33 |
| 16 | Leiria (city) | 184 | Lagoa do Furadouro (hamlet) | 39 | Rabo de Peixe (town) | 32 |
| 17 | Viseu (city) | 179 | Santa Clara (suburb) | 36 | Santa Cruz da Graciosa (town) | 32 |
| 18 | Pombal (city) | 178 | São Carlos (neighbourhood) | 36 | Amoreiras (neighbourhood) | 31 |
| 19 | Reguengos de Monsaraz (city) | 177 | Lemede (hamlet) | 34 | Nordeste (rank 0) | 29 |
| 20 | Rio Maior (city) | 176 | Arrouquelas (village) | 33 | Palmeira (neighbourhood) | 29 |

All 15,628 converted records in the audit matched an OSM feature in
`data/features-v4`. None had a mapped height or storey count. Of these,
1,522 (9.74%) had `building=apartments` without either type of height
provenance. Their source type cannot be recovered from the current tile.
The Flores camera owner has 25 baked apartment records, of which 24 are
estimated. All 24 draw with the island townhouse row. Way 680774770
retains its mapped apartment type and two storeys. The 30.52 m² electrical
substation (way 1574472425) falls from 7.79 m to 3.81 m.

Across the five camera owners, the facade changes are 24 of 24 estimated
apartments in Flores, 26 of 26 in Madalena, 26 of 26 in Vila Franca do
Campo, 20 of 20 in Graciosa and 8 of 8 in Canhas. The corresponding
auxiliary height changes are 10, 7, 3, 5 and 6.

### Verification

Node 24.19.0 passed 242 of 242 focused tests in 28.67 s. The Flores test
exercised stored tiles in v5, v6, v7 and v8. The codec test exercises
mapped apartments with two storeys, an explicit four-storey building
and an industrial building with mapped height. Separate checks inspect
the emitted basalt and shutter rows, the roof top on small auxiliaries,
and city protection when a place point is outside the tile.

The paired v8 building benchmark uses the Wave 28 baseline `c87b005`,
predecoded tiles, High/detail 1 and alternating measurement order in
one process. After ten warmups per build variant, it measures 16 pairs
of batches with eight builds per batch. These timings are under shared
machine load. The ratios are medians of paired samples. The thread CPU
accounting granularity makes the smallest batches noisy.

| Owner | Wall p50 / p95, ms | Thread CPU p50 / p95, ms | Paired wall / CPU | Triangles |
|---|---:|---:|---:|---:|
| Baixa | 22.149 / 29.847 → 22.600 / 26.762 | 21.500 / 31.250 → 21.500 / 25.375 | 0.997× / 1.000× | 27,717 → 27,717 |
| Boavista | 16.536 / 18.996 → 16.223 / 19.980 | 15.625 / 19.500 → 15.625 / 17.625 | 0.972× / 0.992× | 20,980 → 20,980 |
| Coimbra | 3.423 / 4.043 → 3.352 / 3.894 | 3.875 / 4.000 → 3.875 / 4.000 | 0.994× / 1.000× | 3,855 → 3,855 |
| Funchal Sé | 20.938 / 22.445 → 20.440 / 22.927 | 19.500 / 23.500 → 19.500 / 23.500 | 0.987× / 1.000× | 24,752 → 24,752 |
| Funchal Avenida Arriaga | 22.514 / 28.090 → 22.398 / 25.080 | 21.500 / 25.375 → 21.500 / 25.375 | 1.011× / 0.994× | 21,519 → 21,519 |
| Santa Cruz das Flores | 4.934 / 6.061 → 5.100 / 6.803 | 4.000 / 5.875 → 5.875 / 5.875 | 1.044× / 1.022× | 5,050 → 5,050 |
| Madalena | 6.586 / 8.305 → 6.572 / 7.979 | 7.750 / 9.625 → 5.875 / 7.875 | 0.960× / 0.758× | 8,076 → 7,870 |
| Vila Franca do Campo | 6.556 / 9.530 → 6.636 / 7.582 | 5.875 / 7.875 → 5.875 / 7.875 | 1.000× / 1.000× | 8,782 → 8,657 |
| Santa Cruz da Graciosa | 6.833 / 7.673 → 7.008 / 8.206 | 5.875 / 7.875 → 5.875 / 7.875 | 1.027× / 1.000× | 8,503 → 8,503 |
| Canhas | 2.955 / 3.239 → 2.930 / 3.300 | 3.875 / 4.000 → 2.000 / 4.000 | 0.977× / 0.516× | 3,631 → 3,631 |

All five city-owner buffers were byte-identical across detail 0, 1
and 2. All ten candidate High/detail-1 builders stayed below 40 ms
wall p95 and at three or four material groups, matching the baseline
group counts. The paired wall medians ranged from 0.960× to 1.044×.

The final serial full suite took 777.67 s. It reported 2,246 passes,
two skips for unavailable Copernicus TIFFs and two failures outside the
Buildings module. `test/workers/measure-urban-infill.mjs` and
`test/workers/measure-urban-pool.mjs` reported `instances` payload
differences against their historical baselines, the same comparisons
reported in W171. All current worker arrival-order and yard-streaming
tests passed.

### Integration requests

- Replay the five poses with the isolated host capture runner against
  the same v8 bake. Check the basalt surrounds and eaves in the Azores,
  the Canhas shutters and the 3.81 m substation in Flores.
- In the next bake, preserve explicit building-type provenance alongside
  height provenance. Apply settlement-scale estimates upstream to L0/L1
  records and L2 massing. Keep explicit apartment tags and mapped
  heights when choosing their original archetype.

### Enum requests

None for v5–v8.

## Wave 29 (W180)

### Motorway and trunk setbacks

The village and urban planners now filter their finished house plans against
major-road corridors. Keeping the original plot allocation before filtering
preserves the positions, ordering, seeds and yard records of every surviving
house. Mapped buildings still go through their original path. The filter
works in plan view, using the whole rectangular footprint and the shortest
distance to each finite centreline segment. Adjacent L0 records use their
decoded origins in the same zone. Viaducts count and tunnels supply
connectivity only.

The motorway/IP corridor uses 50 m from the axis or the baked half-width
plus 20 m, whichever is greater. The IC corridor uses 35 m or the baked
half-width plus 15 m. The carriageway width approximates the road-zone
boundary. The statutory sightline and junction zones need separate survey
geometry and are outside the corridor model. This follows the road classes
in the brief. EN and lesser ways retain their ordinary footprint clearance.
[Diário da República, Lei 34/2015, Article 32(8)](https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2015-105652086-105654622)

PTT1 v5–v8 merges five OSM ramp types into `ROAD.LINK` and omits the OSM
road ref. The filter treats decoded `ROAD.TRUNK` as IC. A source
`tags.ref` containing an IP designation selects the IP corridor when
available. Explicit `tags.highway` identifies an annotated high-class
ramp. For decoded ramps it matches shared vertices on the centimetre grid,
then propagates class through connected link ways and clipped fragments of
the same OSM way. Ramps connected only to primary or lower roads retain
their ordinary road clearance. A clipped link whose connection falls
outside the supplied tiles can remain unclassified.

```js
infillRoadFilter(tiles) // -> (owner, houses) => Building[]
planBuildingInfill(tile, { level?, synthetic?, neighbours?, landmarkFootprints? } = {})
  // -> Building[] in owner-tile coordinates
planUrbanBuildingInfill(tile, { level?, synthetic?, neighbours?, landmarkFootprints? } = {})
  // -> Map<string, Building[]> | undefined
```

### Verification

The audit compares baseline `f434bc5` and the candidate with the same v8
decoded inputs. Each target has 25 owner tiles and one extra road and
footprint ring. The independent probe measures each footprint corner to
the nearest motorway/trunk axis. The before/after record comparison
confirms that each candidate plan is an ordered subset of the reference.

| Site | Total houses before → after | In corridor before → after | Nearest corner to axis before → after |
|---|---:|---:|---:|
| A1 at Pombal | 479 → 452 | 27 → 0 | 6.14 → 50.69 m |
| A1 at Vila Franca de Xira | 1,159 → 1,013 | 106 → 0 | 6.83 → 50.00 m |
| Coimbra, IC 3 | 218 → 151 | 67 → 0 | 4.89 → 35.04 m |
| A1 at Albergaria | 1,318 → 1,269 | 49 → 0 | 7.95 → 52.11 m |
| Loulé | 801 → 728 | 73 → 0 | 7.92 → 132.76 m |

Across the five windows, counts within 20 m of a mainline axis went from
145 to zero. A second probe matched the v4 source highway/ref tags by OSM
way ID and also found zero candidate corners inside declared motorway or
trunk ramp corridors. Owner-only calls cleared the mainline corridors in
all five windows. Pombal's counts cover 5×5 tiles; the brief's 16-house
count covers 3×3. The four SHA-256 controls matched at Monsanto (351
houses), Piódão (109), Marvão (33) and Cartaxo (693). Spot checks on v5,
v6 and v7 used nine tiles each at Pombal, Vila Franca and Coimbra, with
zero candidate corners inside the mainline corridors.

The building suite passed 248 of 248 tests in 26.28 s. The corridor
fixtures cover an elevated motorway, a tunnel, a wide carriageway, an IP
ref, a motorway ramp chain across a negative tile seam, a primary-only
link, and an adjacent road whose pavement stops outside the candidate's
tile. The dense building benchmark measured 23.79 ms wall p95.

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node test/buildings/motorway-infill-audit.mjs f434bc5 data/tiles-v8 --timing
```

The full serial source suite ran once with 159 entry files. All W180
tests passed. The runner reported seven failures outside the W180 paths.
Four v7 waterfront CPU batch p95 measurements exceeded 30 ms (Ribeira
33.83 ms, Ribeira das Naus 31.17 ms, Cais do Sodré 31.33 ms and Aveiro
33.83 ms), and their parent test also failed. The other failures were
the Low preset material budget for Praça da República in Tomar and the
canvas texture assertion in the Lisboa landmark materials test.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 --test-reporter=dot @suiteFiles
```

### Performance under load

Node v24.19.0 alternated the order of baseline and candidate in the same
process, on predecoded data. Each site used eight paired warm-up batches and
24 measured pairs of 16 builds. Times are milliseconds per plan. Ratios
are the median per-pair candidate/baseline times.

| Tile | Wall p50 before → after | Wall p95 before → after | Wall ratio | Thread CPU p50 before → after | Thread CPU p95 before → after | CPU ratio |
|---|---:|---:|---:|---:|---:|---:|
| Pombal `-93/52` | 4.20 → 4.47 | 13.34 → 12.74 | 1.038 | 3.88 → 3.94 | 4.94 → 6.81 | 1.016 |
| Vila Franca `-145/-154` | 30.51 → 31.35 | 55.68 → 59.50 | 1.062 | 27.38 → 29.25 | 36.13 → 35.13 | 1.034 |

The paired wall medians were 3.8% and 6.2% higher under load. The
corresponding absolute median differences were 0.27 ms and 0.84 ms.

### Integration requests

- Replay [the four camera poses](../../tools/qa/cameras/wave29-W180.json)
  at High on v8 on 21 June 2026 at 16:00 through the isolated host capture
  runner. All four pass the complete camera schema. The Coimbra position
  is on the IC 3 at Ponte Rainha Santa Isabel, as confirmed by the baked
  line and source ref for OSM way 641678768. The Coimbra and Vila Franca
  poses were moved 10 m and 12 m respectively to the carriageway axis and
  placed 1.65 m above its baked line elevation. The Marvão control reuses
  the Wave 30 street pose at 1.65 m above the local terrain. Browser
  capture remains a host check.
- Supply road evidence at rural tile edges outside the audited urban
  centres. The planners already consume the adjacent decoded tiles, but
  the stream and cold teleport automatically fetch this halo only for
  the urban-centre path. A rural owner by itself can see its own roads
  and ramps, and has no access to an axis contained wholly in an
  unavailable neighbour. Keep streaming and cold collision preparation
  on the same road input.
- Preserve motorway/trunk link provenance and IP/IC route references in
  a future tile bake so detached ramp fragments and IP-class trunks can be
  classified from their own record.

### Enum requests

None.

## Wave 30 (W183)

### Shopfronts at night

The facade shader lights the top of each shop window more strongly than the
floor. Two rows of 1.34 m shelf sections at 1.08 m and 1.60 m repeat across
the opening with 0.16 m gaps. A 0.90 m high, 1.06 m wide counter repeats
at 1.45 m intervals with a small per-bay offset. The lower shelf sits
0.14 m above the counter tops, keeping the silhouettes separate in
projection. The original shelf and counter overlapped in projection and
grew with the glazing because both used pane fractions. The shelves now
reduce local emission by up to 16% and the counters by up to 22%.

The existing per-bay seed varies lamp colour between warm and neutral white,
light output and closing time. The silhouettes use the facade's analytic
footprint filter behind the glazing and grille masks. At distances that
blend individual bays into the facade mean, the mean shop emission follows
the same estimated open and dim shares. The effect runs in the existing
facade pass with the existing geometry and textures.

`createBuildingMaterials(ctx)` keeps its signature. Its facade shader reads
the material-local `uBldHour`, a decimal civil hour from `ctx.settings.date`
and `ctx.player.zone` using the engine's `civilTime(instant, zone)`.
The conversion is cached by minute and zone. This covers clock changes,
paused time, daylight saving time and teleports to the Azores. Standalone
callers without a simulation date use 17:00. The existing `uNight` still
sets the light level and fades in closed-shop roller shutters.

Most unclassified bays close between 19:00 and 20:15. About one eighth
use a late schedule from 21:39 to 23:27, as do commercial bays in the
`HOTEL` archetype. The transition spans 14.4 minutes around each close.
The model starts reopening between 08:30 and 09:00. At full closure, 41%
of bays go dark, 37% drop a shutter and 22% keep 20% of their open display
light. These are authored distributions. The facade payload carries
`HAS_SHOPS`, arch and bay metadata. The baked tiles can carry typed food
points separately. The material has no point-to-bay binding, venue type or
opening hours, so the late share stands in for unclassified evening trade.
Daytime roller choices and upper-floor emission retain their existing paths.

### Verification

The CPU test sampled 10,000 bay seeds. At 21:36, 11.86% were fully open,
35.90% dark, 32.38% fully shuttered and 19.24% dim, with the remaining
0.62% in transition. At 23:00 the shares were 1.94%, 39.23%, 35.50% and
21.91%, with 1.42% in transition. The tests bound those shares, check the
clock in three zones and verify a ceiling-to-floor light ratio above 3.
At 1.50 m and 4.50 m, the CPU reference counts three and nine silhouette
elements respectively, using dimensions from the shader. It checks the
1.60 m width cap, separation between elements and 75–90% emission
retention at fully covered points.

`node test/buildings/shop-lighting-readback.mjs adc4936` rendered the exact
Rua Augusta camera at 1280 × 720 with the two relevant v8 L0 building tiles
and the baseline and current shaders. Native ANGLE/D3D11 on an RTX 5080
used the project's Filmic function, sRGB encoding, a fixed exposure gain of
1.85 and a diffuse fill approximation. The probe used `uNight = 0.89879`,
derived from the sun elevation at 21:36 on 21 June 2026.

| Sample | Pixels | Baseline mean Y′ | W183 mean Y′ | Baseline SD | W183 SD |
|---|---:|---:|---:|---:|---:|
| Brightest retained display | 472 | 201.99 | 139.16 | 1.92 | 25.43 |
| Largest closed display | 62,336 | 210.24 | 63.40 | 1.02 | 1.89 |

All channels stayed below 255 in the retained display. The displayed Y′
values are 8-bit readbacks from the isolated fixture. The integrated frame
includes scene lighting, bloom, grading and auto-exposure. The architect
will verify the updated interiors in the Porto and Braga night captures.

At `uNight = 0`, the before and after RGBA buffers match byte for byte.
Their SHA-256 is `7e0f2e0807fc043ecc9b748289bc496918b48f6e718f37429de3cbac1ec85bd5`.
At dusk 60,684 resolved upper-window samples also match byte for byte.
The Node shader census found 7 → 7 building program signatures. The native
fixture linked 3 → 3 programs and rendered 8 → 8 draws per frame. The
material keys and vertex layouts match the baseline.

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js'
node --test --test-concurrency=1 test/render/index.js 'test/render/*.test.js'
node test/buildings/shop-lighting-readback.mjs adc4936
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles test/buildings/benchmark.mjs
```

The Buildings and Render suites passed 251 and 42 tests respectively on
Node 24.19.0. The full serial source suite ran 160 entry files in 579.65 s.
It recorded 2,119 passes, two skips for missing Copernicus TIFFs and three
failure entries. Ribeira and Cais do Sodré each measured 31.17 ms CPU
batch p95 against the 30 ms limit in the v7 waterfront terrain, roads and
areas benchmark, also failing their parent test. The Buildings worker
benchmark measured 26.45 ms wall p95. All five camera poses pass the
complete QA schema.

### Integration requests

- Replay [the five camera poses](../../tools/qa/cameras/wave30-W183.json)
  with v8, High and Clear Nortada. Inspect the left arched display in
  Porto and the two-pane display in Braga at 23:00. Compare the Rua Augusta
  glazing and exposure at 21:36 with the survey and replay the 16:00 control.
- To give mapped cafés and restaurants their own hours, pass a food-service
  class from matched L0 commerce points into the facade bay metadata. Use
  only confidently matched bays. `PT.POI_FOOD` and its optional subtype
  can classify a venue. The baked points do not carry opening hours.

### Enum requests

None.

## Wave 29 (W185)

The L0 building worker sorts the tile's finite `PT.POI_FOOD` points by
easting. For each rendered footprint it binary-searches the expanded
bounding box and checks only points within that box. A point on or inside
the footprint, or at most 3 m from an outer or courtyard wall, marks the
building. The segment-distance test follows concave walls and rounds
corners. A point deep inside a courtyard stays outside the footprint.

`buildBuildings(tile, opts = {}) → MeshBuffers[]` and
`createBuildingMaterials(ctx) → Record<string, THREE.MeshStandardMaterial>`
keep their signatures. `foodVenueMatcher(points = [])` returns
`(outer, holes) → boolean` for cleaned tile-local arrays of `[x, y]` pairs,
or `undefined` when the tile contains no usable food points.
`FOOD_VENUE_FINISH` is bit 10 of the existing `aAppearance.y` Uint16 word.
All eight `aFlags` bits are occupied by the baked building flags and
`NO_GROUND_ACCESS`. The match adds zero bytes to the worker or GPU
payload. The builder reads the current tile's points and uses the existing
storefront eligibility and opening layout.

Marked storefronts use a per-bay close between 23:00 and 01:00 local
civil time. At midnight the clock continues through 24:00. The hotel
archetype retains its W183 schedule even with a food point. Retail keeps
19:00–20:15 and 3.125% of unclassified bays retain the W183 late schedule.
One bay in 32 gives unmapped venues a small residual under the 4% cap.
This share is an authored allowance. The W183 shelf, counter, ceiling
falloff, shutter and dim-display paths still apply. The food lamp mix
reduces power from 0.24–0.41 to 0.15–0.26 and shifts the visible colour
toward amber. The minified facade mean follows the same schedule and tint.

The source bake folds bar, pub, restaurant, fast food and food court into
the same subtype. Café (`attr = 2`), tasca (`6`) and some other shop
subtypes survive, and names are optional. A name can suggest a bar but
names and subtypes give no consistent basis for later bar hours. The same
authored schedule applies to all food points. Tiles carry neither real
opening hours nor the bay occupied by each tenant, so mixed-use premises
share the building's schedule. A node near two footprints can mark both.
Matches are local to the owning L0 tile. A point across a tile edge or on
a footprint without an existing commercial facade may have no visible
effect. [PTT1 point attributes](../../shared/TILE_FORMAT.md#points-7)
· [Bake mappings](../../pipeline/bake/mappings.js)
· [Commerce subtype mapping](../decor/poi.js)

### Measurements

The Node 24.19.0 benchmark compared baseline `96db9dc` and the candidate on
the same decoded v8 inputs in one process under current machine load.
High/detail 1, six warm-up batches per version and 20 alternating pairs of
12 builds. Timings are ms/build. Each ratio is the median paired
candidate/baseline value.

| v8 L0 site | Wall p50/p95 before → after | Paired wall ratio | Thread CPU p50/p95 before → after | Paired CPU ratio |
|---|---:|---:|---:|---:|
| Ribeira `0/0/-79/319` | 42.15/48.25 → 44.67/49.69 | 1.008× | 41.67/46.92 → 44.25/48.25 | 1.029× |
| Baixa `0/0/-171/-207` | 34.62/36.48 → 35.77/36.75 | 1.038× | 35.17/36.50 → 35.17/36.50 | 1.000× |

Ribeira had 118 food points and 167 marked rendered footprints, 108 with
baked `HAS_SHOPS`. Baixa had 232 points and 197 marked footprints, 181
with baked `HAS_SHOPS`. Both have four building batches and retain exactly
their original mesh buffers after masking the new bit. Ribeira has
47,057 triangles and 4,705,068 bytes. Baixa has 31,711 triangles and
2,735,196 bytes. The two tiles also built with v5, v6 and v7 input.

### Verification

The synthetic tile exercised an interior café and a retail point, food
points 2 m and 6 m outside the footprint, an exact 3 m match, a diagonal
near miss, concave and courtyard walls, and a non-finite point. At
22:30 the matched café bay was fully lit and the retail bay was closed.
At 21:36, 2.73% of 10,000 unclassified bay seeds were at least 99% open
(W183: 11.86%). At 23:00 that share was 0.39%. For marked food bays 100%
were fully open at 22:30, 44.70% were at least 99% open at midnight and
all had closed by 01:15. The five settlement mesh digests retain the
original references and mask only the new finish bit.

The isolated ANGLE/D3D11 test on RTX 5080 linked 3 → 3 programs, drew
8 → 8 batches and counted 7 → 7 building program signatures. The Rua
Augusta day readback matched the W183 SHA-256
`7e0f2e0807fc043ecc9b748289bc496918b48f6e718f37429de3cbac1ec85bd5`.
All 60,684 resolved upper-window samples and both reported dusk shop
samples retained the W183 readback values. A second ANGLE probe reused
the renderer on the Rua da Atalaia pose at 22:30 against `15a07cb`. It
tagged resolved shop apertures from the finish bit before applying the
roller and found 391,003 matched food-aperture pixels. Their mean 8-bit
display luma went from 82.27 to 111.67 at fixed exposure. The pose had no
resolved retail apertures in the probe, and had 7 draws in both renders.

Buildings passed 254 tests in 26.14 s, with zero skips. The 1,500-building
synthetic benchmark measured 23.12 ms wall p95 in isolation and 20.58 ms
in the full run. The full serial source suite ran 161 entry files in
512.76 s. It reported 2,125 passes, two skips for unavailable raw
Copernicus TIFFs and four failure entries, all in Ground timing checks.
The dense L0 CPU batch p95 was 31.25 ms against 30 ms, and passed alone
at 19.50 ms. The v7 waterfront budget measured 31.33 ms at Ribeira and
41.67 ms at Cais do Sodré; both sites measured 31.33 ms in isolation
and still exceeded 30 ms. The waterfront parent is the fourth failure.

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node test/buildings/shop-lighting-readback.mjs adc4936
node test/buildings/food-venue-benchmark.mjs 96db9dc data/tiles-v8
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suiteFiles test/buildings/benchmark.mjs
```

### Integration requests

Replay [the four camera poses](../../tools/qa/cameras/wave30-W185.json)
on the browser-capable host, at High with v8. The three 22:30 views cover
Rua da Atalaia, Rua das Flores and Rua Ferreira Borges. The 19:00 control
uses the W183 Rua Augusta pose. All four passed the complete QA schema.
Rua da Atalaia was placed on the v8 pedestrian centreline 1.65 m above
the baked road, facing north toward mapped points including Bombar,
Aché Atalaia Bar & Tapas and A Cultura Do Hamburger. The Porto and
Coimbra poses reuse the Wave 19 and Wave 25 cameras, respectively.
Integrated browser appearance and exposure remain host checks.

### Enum requests

None.

## Wave 30 (W192)

### Dense building benchmark

`node test/buildings/benchmark.mjs` builds the existing 1,500-building Lisbon
fixture at L0, detail 1, in one Node worker. The geometry limits are
120,000 triangles and four material groups. The report retains the original
cold measurement and the median, nearest-rank p95 and maximum over the
20 samples after five warm-up builds. Use the wall p95 diagnostic to
track the 40 ms architectural target.

The regression gate compares the candidate with the complete builder
import graph at the starting revision
`3c81b0d9909208c0aa35538b4711f8e54b7411aa`. It loads the tracked
`client/` and `shared/` sources from local Git into a temporary directory
and cleans it up after both variants finish. The builder options and
synthetic tile are identical. Each variant builds 26 times before the
comparison. One round runs 16 alternating pairs of eight builds. Clear
passes can finish after one round and possible regressions require a
second round. Borderline results can consume three rounds. Each comparison
uses the candidate/reference wall median and pooled thread CPU ratios.
The benchmark fails for timing when both ratios exceed their thresholds,
1.055 for wall time and 1.02 for CPU time.

The wall median limits the effect of a preempted build. The CPU check
requires extra execution time as well. On this host the thread CPU
accounting tick is about 15.6 ms, so the benchmark samples CPU time once
per batch and pools the batches. It prints wall median and p95 plus CPU
mean and batch p50/p95 in ms/build for both variants. This relative gate
detects increased work on the fixture while controlling for shifts in
machine load. Keep the revision pinned across waves and record the
accepted cost and absolute timings whenever the reference is advanced.
The fixture exercises CPU mesh generation and excludes browser rendering,
tile reads and decoding.

[Node.js thread CPU usage](https://nodejs.org/download/release/v24.19.0/docs/api/process.html#processthreadcpuusagepreviousvalue)
· [Windows thread timing](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getthreadtimes)

### Reproduction

```powershell
node test/buildings/benchmark.mjs
node test/buildings/benchmark-load.mjs
node test/buildings/benchmark-load.mjs 0
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node --test --test-concurrency=1 --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The benchmark needs Node 24, Git with the pinned revision locally available,
and `tar`. The process returns exit 1 for a limit breach and lists the
reasons in `failures`. The load runner runs five normal trials and one
trial at each of +10% and +20%, for each requested number of busy threads.
It prints the machine CPU utilisation and verifies that injected trials
fail specifically for timing. To run one injection directly, set
`PORTUGAL_BUILDINGS_SLOWDOWN` to the percentage for that process. The
injection adds busy work to timed candidate builds and carries excess
elapsed time into the next build. The historical wall diagnostic is taken
before the injection.

`withArchivedRevision(revision, tempPrefix, benchmark) → Promise<T>`
passes the archived root URL to an awaited callback that returns `T`.
`measurePairedRound(variants, samples, { batchSize, pairCount, injection })
→ Promise<void>` appends ms/build to each variant's `{ cpu, wall }` arrays.
Variants supply `freshTile()` and `run(tile)`. Candidate-only injection
uses a mutable `{ fraction, target, spent }` record.
`percentile(samples, p) → number` uses nearest rank for `0 < p ≤ 1`.
`total(samples) → number` sums samples. The Buildings and Waterfront
benchmarks share these helpers. Waterfront uses its original six-build
batches, 20 pairs per round and existing ratio decision.

### Load matrix

The 21 trials ran on Windows with Node 24.19.0 and a Ryzen 7 7800X3D
(16 logical processors). Three-second process samples before and after each
group showed Counter-Strike 2 and BentoCam Studio as the largest CPU users.
Discord and Edge WebView2 were also active. The zero-worker group therefore
represents background desktop load. Host CPU is the mean utilisation over
each benchmark invocation, including startup and extraction. Desktop load
varied between groups.

The fixture produced 31,616 triangles, four material groups and 3,423,404
mesh bytes in every trial. All 15 normal trials passed after 128 timed
builds per variant. Historical wall timings below are in milliseconds.

| Busy threads | Host CPU | Pass | Cold | Median | p95 | Max |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 55.8–71.0% | 5/5 | 65.83–77.00 | 21.54–26.27 | 28.45–35.23 | 30.19–37.45 |
| 2 | 77.7–85.6% | 5/5 | 69.78–82.96 | 23.79–27.77 | 31.43–36.55 | 32.07–37.66 |
| 4 | 74.1–79.0% | 5/5 | 66.86–79.98 | 20.80–27.73 | 28.34–36.67 | 30.82–38.64 |

| Busy threads | Wall ratio | CPU ratio | Candidate CPU mean (ms/build) | Candidate CPU batch p50 (ms/build) | Candidate CPU batch p95 (ms/build) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 0.9638–1.0181 | 1.0012–1.0446 | 19.04–21.10 | 19.50–21.38 | 21.50–25.38 |
| 2 | 0.9749–0.9937 | 0.9587–1.0335 | 19.78–21.96 | 19.50–21.50 | 23.38–29.38 |
| 4 | 0.9665–1.0026 | 0.9662–0.9989 | 19.28–20.74 | 19.50–19.63 | 23.50–25.38 |

All six injected trials failed for timing alone after 256 timed builds per
variant. The measured wall delay rounded to the requested percentage in
each trial.

| Busy threads | Injected delay | Host CPU | Wall ratio | CPU ratio |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 10% | 63.3% | 1.1280 | 1.1464 |
| 0 | 20% | 60.4% | 1.2112 | 1.2238 |
| 2 | 10% | 81.7% | 1.0764 | 1.1110 |
| 2 | 20% | 71.1% | 1.2074 | 1.1886 |
| 4 | 10% | 77.5% | 1.1066 | 1.1131 |
| 4 | 20% | 83.7% | 1.2018 | 1.2491 |

### Suite validation

The focused Buildings suite passed 254 checks in 36.70 s. The isolated
Waterfront budget passed all five controls and its parent test in 46.93 s.
The benchmark passed both in the Buildings suite and in the full
repository suite under desktop load.

| Run | Cold / median / p95 / max wall (ms) | Wall ratio | CPU ratio | Candidate CPU mean / batch p95 (ms/build) |
| --- | ---: | ---: | ---: | ---: |
| Buildings | 65.76 / 20.07 / 27.00 / 27.26 | 1.0097 | 1.0199 | 18.43 / 21.38 |
| Repository | 69.61 / 21.31 / 26.13 / 26.94 | 1.0200 | 1.0299 | 18.86 / 19.63 |

The serial repository run covered 170 entry points in 583.70 s. It
passed 2,163 checks and skipped two checks for missing raw Copernicus
TIFFs. The sole failure was the native ANGLE wet-ground readback at
`test/ground/wet-surface.test.js:123`. The concurrent snow shader used the
reserved GLSL identifier `patch` in the terrain fragment. The focused
readback passed in 13.96 s after the snow code changed the identifier
to `drift`. The repository suite ran once.

A five-second sample after validation still recorded 15.66 CPU seconds
for Counter-Strike 2 and 7.02 for BentoCam Studio, across their threads.
The five unchanged trials and both injections at true machine idle are
pending a quiet host. The zero-worker trials in the matrix establish
behaviour under the measured desktop load.

### Integration requests

Repeat `node test/buildings/benchmark-load.mjs 0` when the process sample
shows a quiet machine to complete the idle calibration.

### Enum requests

None.

## Wave 30 (W202)

The facade mean now uses the same bay and storey hash as the resolved
windows. Filtered apertures concentrate the output around each selected
window. When a bay approaches one pixel, the shader blends between
successively larger groups, picking each group's representative room by
its existing hash. The group is clipped to the actual wall and a
unit-integral tent spreads the light over the pixel footprint. Evening
thresholds light about 31% of ordinary windows and 23% of curtain-wall
panes. By 03:00 these rates are about 16% and 8%. The building material's
existing civil clock drives the transition and the resolved storefront
schedule.

The L0 mean, compact L1 facade and L2 mass materials suppress warm diffuse
fill over the night transition. L2 uses the tile-local wall plane for a
few aggregate lights, which stay fixed when the floating origin moves.
Roof materials darken and cool progressively from 180 to 660 m using the
same night factor. Emission stays separate from the albedo and uses the
existing atmosphere and bloom path.

### Interfaces and cost

`buildBuildings(tile, opts = {}) → MeshBuffers[]` and
`createBuildingMaterials(ctx) → Record<string, THREE.Material>` retain
their signatures. `createBlockMaterial(three, ctx, uBldHour = { value: 17 })
→ THREE.MeshLambertMaterial` accepts an optional shared civil-hour
uniform. `nightBayCount(width, bayWidth, porto = false, curtain = false)
→ number` takes metre widths. The L1 facade adds `aBldLightMetres`
(three Float32 values for along-wall metres, elevation relative to the
building's ground and the original wall width) and `aBldLightGrid` (four
Uint16 words for seed, bay count with curtain flag, eave height in
centimetres and two storey heights in decimetres). Geometry, colour
payloads, material keys and the PTT1 layout retain their existing formats.

Thirty L0 and L1 payload comparisons at the Ribeira, Coimbra and Funchal on
v5, v6, v7, v8 and v10 matched the baseline SHA-256 after excluding the two
new attributes. The v10 L1 examples add 1,919,120 bytes in Porto,
1,453,760 in Coimbra and 408,640 in Funchal, at 20 bytes per facade vertex.
The three L1 tiles retain 70,130, 52,561 and 15,258 triangles respectively
and three material groups each. All sampled L0 payloads retain their
byte counts. Storey heights are quantised and baked L1 wall simplification
can merge or shorten an edge. In those cases the compact layout represents
the simplified wall and occupancy may differ from the detailed wall.

### Native ANGLE readback

`node test/buildings/night-city-readback.mjs 03dcf9e` draws a seeded
270-house strip on ANGLE/D3D11 (RTX 5080), High geometry, 1280 × 720, 67°
vertical FOV and two horizontal pixel phases. It uses the live material
hooks, with fixed cool fill, Filmic and exposure 1.85. It links the
facade, curtain-wall, far roof and L2 block programs. ANGLE reported
X4000 for the existing L2 aerial LUT helper. The table gives
display-space Rec.709 luma on the 0–255 scale at 22:00 and the percentage
of wall pixels with luma above 115.

| Mesh | Distance | Mean before → after | p99 before → after | Lit before → after | Lit at 03:00 |
|---|---:|---:|---:|---:|---:|
| L0 facade | 300 m | 91.62 → 88.28 | 222.94 → 223.02 | 14.85% → 10.98% | 5.12% |
| L0 facade | 450 m | 100.15 → 87.31 | 215.57 → 222.94 | 21.70% → 14.15% | 6.96% |
| L0 facade | 600 m | 111.86 → 63.34 | 129.10 → 227.46 | 75.30% → 7.06% | 3.47% |
| L0 facade | 800 m | 112.45 → 66.48 | 120.61 → 207.93 | 70.09% → 9.79% | 4.96% |
| L0 facade | 2,000 m | 116.11 → 76.53 | 120.61 → 206.00 | 74.41% → 17.21% | 8.95% |
| L1 facade | 300 m | 102.03 → 72.26 | 103.77 → 231.97 | 0% → 5.40% | 2.52% |
| L1 facade | 800 m | 102.08 → 75.34 | 103.77 → 211.57 | 0% → 8.85% | 4.52% |
| L1 facade | 2,000 m | 102.14 → 78.86 | 104.48 → 206.64 | 0% → 12.25% | 6.31% |

Across the five L0 distances, the mean linear emissive readback retains
87.4–118.2% of the baseline. This measures material radiance before
display mapping. The L1 roof mean at 600, 800 and 2,000 m goes from
50.37 to 28.88, 28.62 and 28.62. All ten noon framebuffers are
byte-identical. The fixture retains seven building program signatures,
one L0 draw and two L1 draws.

At 800 m the isolated submission and GPU completion sample for 256
repeated night draws measured 0.0056 → 0.0083 ms/draw for the L0 facade.
Both L1 batches together measured 0.0229 → 0.0219 ms. These are offscreen
strip measurements including driver submission. Full-frame High timing
and exposure are integration measurements.

The Rua Augusta ANGLE shopfront control passed separately. The day
readback retains the W183 SHA-256
`7e0f2e0807fc043ecc9b748289bc496918b48f6e718f37429de3cbac1ec85bd5`.
All 60,684 resolved upper-window samples at 21:36 and the reported
shopfront display statistics match the W183 control.

### Node validation

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node --test --test-concurrency=1 test/buildings/wave15.test.js
node test/buildings/night-city-readback.mjs 03dcf9e
node test/buildings/shop-lighting-readback.mjs adc4936
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @suite test/buildings/benchmark.mjs
```

Node 24.19.0 passed 255 of 256 focused checks in 144.20 s. The ANGLE
roller test reached its existing 30 s process timeout while the separate
night readback was running. The isolated Wave 15 file passed all five
checks in 19.84 s, including the roller check in 5.51 s. The dense
1,500-building fixture retained 31,616 triangles, four groups and
3,423,404 bytes. The focused run measured 37.09 ms wall p95 and paired
ratios of 0.8809 wall and 0.9944 thread CPU against the pinned reference.

The full serial source suite passed 2,217 checks in 894.78 s, with no
failures and two skips for missing raw Copernicus TIFFs. The roller check
passed in 5.46 s during that run. The same dense Buildings benchmark
measured 33.88 ms wall p95, with paired ratios of 1.0013 wall and 1.0325
thread CPU, passing the existing two-metric regression gate.

### Integration requests

Replay the three defect poses from
[`wave30-night-cities.json`](../../tools/qa/cameras/wave30-night-cities.json)
with tiles v10, Clear Nortada, High and 21 June 2026.

| Pose | Latitude | Longitude | Height ASL | Yaw | Pitch | Civil time |
|---|---:|---:|---:|---:|---:|---:|
| `funchal-night` | 32.642 | −16.91 | 250 m | 0 | −0.15 | 22:00 |
| `coimbra-night` | 40.205 | −8.431 | 110 m | −0.97 | −0.12 | 22:00 |
| `porto-ribeira-night` | 41.1385 | −8.6094 | 90 m | 0.66 | −0.22 | 22:30 |

Use the Funchal pose at noon as the daytime control and fly along the
same bearing during one night replay to exercise L0 and L1 replacement.
Check the full-frame High timing alongside the colour and exposure
comparison. Wet-surface reflection proxies in
`client/ground/wet-surface.js` still use a fixed 0.69 threshold for their
L0 upper-floor sources. Have the Ground owner share the civil-hour
threshold in `bldRoomThreshold` for rain reflections after midnight.

### Enum requests

None.

## Wave 30 (W207)

### Facade paint and roof trim

`facadePaint(rgb, { variant, source, id } = {}) → number` takes a packed
24-bit sRGB facade colour. It maps common CSS swatches to authored paint
colours and softens out-of-gamut hex colours with an affine transform that
keeps hue. The saturation ceilings are 0.50 and 0.70 for
`costa-nova-palheiro`. The value ceiling is 0.93 for chromatic paint.
Whites, greys and pale off-whites (S ≤ 0.125) retain their brightness.
Already admissible colours keep their exact bytes. The classification and
tile data are unchanged.

Near and far facades share the authored swatch, including the legacy
colour attribute and the tagged paint used by Porto plots. The far path
still applies its existing seeded tone. Porto still applies its stricter
desaturation. The 15 source exceptions are a sparse national provenance
lookup from `features-v4`, checked against both ID and baked colour.
Three recover a second component of white, including two `blue;white`
ways (1530821071 and 1530821084). The other 12 recover a hex spelling
whose RGB equals a keyword. Direct callers may supply a raw `source`;
future tiles with RGB alone must fall back to the exact CSS swatch match
unless the bake supplies provenance. The white component sets the
plaster base for compound paint and retains a mapped ceramic finish.
`facadePaintSource(rgb, id, source) → string | undefined` resolves that
provenance. `hasWhitePaintComponent(source) → boolean` detects the white
secondary tag before the builder selects the facade material.

Yellow maps to ochre #E2C473, blue to slate blue-grey #647E9C,
red to iron-oxide red #A45B54, orange to warm earth #CC9569,
coral to salmon #CF917E, fuchsia/magenta to old rose #B77B94,
pink to pale rose #E1B4B3, aqua/cyan to blue-green #89B6AF,
lime to yellow-green #9CA86E, green to olive #77865A and brown
to earth brown #916A57. These are game swatches inspired by Portuguese
render, limewash and trim, without a claim about a surveyed building's
exact paint sample. [Tarouca municipal colour provisions, article 84](https://diariodarepublica.pt/dr/detalhe/aviso/14040-2010-2785815)
and [traditional facade colour provisions in Aviso n.º 1757/2012](https://diariodarepublica.pt/dr/detalhe/aviso-extrato/1757-2012-922049).

The daytime far mean keeps the storey rhythm on grazing walls. In the
horizontal minification branch the derivative determinant measures the
footprint across a row, after removing perspective shear along the wall.
The branch averages across the bays, then filters the rows as they become
subpixel. The existing night mean emission, resolved window pattern,
ground-floor logic and curtain-wall branch keep their own paths.

Minho eave courses, detail-2 clay courses and historic cornices now have
downward-facing soffits. The lower Minho trim top is buried beneath the
upper clay soffit and the wall, so it shares the interface without adding
coplanar triangles. The trim remains below the clay, and the roof keeps
front-side culling. `buildBuildings(tile, opts = {}) → MeshBuffers[]` and
`createBuildingMaterials(ctx) → Record<string, THREE.MeshStandardMaterial>`
keep their interfaces.

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node test/buildings/paint-audit.mjs data/tiles-v10
node test/buildings/capture.mjs --wave30-paint c858a44
```

The v10 Guimarães scan found 11 yellow render records for 10 distinct
IDs across the four requested tiles, including two pieces of the same
relation −3423738. Every emitted L0 near colour sample at details 1 and
2 had sRGB S ≤ 0.50. The front-face-only ray test aimed at the measured
soffit positions from 1.7 m above the local terrain, at offsets of 0.5,
1, 2 and 4 m. It tested the owning shell and roof, so neighbours could
not hide a leak. Every measured underside was within 1% of its course
footprint.

| v10 L0 tile | Eave courses | Rays | Sky before → after | Roof triangles before → after |
|---|---:|---:|---:|---:|
| 0/0/−27/384 | 194 | 7,760 | 6,801 → 0 | 8,043 → 8,237 (+2.41%) |
| 0/0/−27/385 | 58 | 2,320 | 1,910 → 0 | 4,260 → 4,318 (+1.36%) |

The native ANGLE/D3D11 readback on RTX 5080 linked the production
facade and roof shader hooks with back-face culling, a fixed light and
a 960 × 540 target. The eye is 1.7 m high and 1.8 m off axis at a
four-storey Minho facade extending from 15 to 75 m. The plain plaster
control uses #E0D9CC. The reference mask selects fully glazed pixels from
the same production opening layout with footprint filtering off.

| Readback | Before | After |
|---|---:|---:|
| Facade pixels with S > 0.60 and V > 0.60 | 33,222 | 0 |
| Plain plaster control above the same thresholds | 0 | 0 |
| Mean pane chroma / paint chroma, 12,980 pane pixels | 4.47% | 5.65% |
| Paint contribution after subtracting the plaster control, relative to paint chroma | 2.07% | 1.51% |
| Pane-to-wall luma gap near 60 m, 8-bit | 0.25 | 10.81 |
| Sky pixels in the projected soffit band | 1,763 | 0 |
| Lip covered across 15–60 m | 72/181 (39.8%) | 181/181 (100%) |

The synthetic capture used two building batches and 138 → 146 triangles.
A warmed 256-repeat draw probe measured 0.0139 → 0.0119 ms for the
facade and 0.0586 → 0.0022 ms for the roof in one run. The final run
measured 0.0102 → 0.0080 ms for the facade and 0.0030 → 0.0046 ms for the
roof. Native timings fluctuate at this scale. Across three post-filter runs the
largest increase of the summed facade and roof timing was 0.002 ms.
This isolates the shader draws. Full-frame High timing on the integrated
renderer remains a host check.

The final focused suite passed 263 tests in 39.62 s. The 1,500-building Lisbon benchmark
retained 31,616 triangles, four groups and 3,423,404 bytes. Under desktop
load it measured 27.71 ms historical wall p95. Against the pinned W192
reference in the same process, the wall ratio was 0.9576 and the pooled
thread CPU ratio was 0.9593. The v8 Baixa, Boavista and Coimbra buffer
checks stayed byte-identical. Direct comparison against `c858a44` in
Funchal found changes only in the paint attributes of two Sé facades
and one Avenida Arriaga curtain wall, so those two mesh digests now use
the updated colours.

### National v10 paint audit

The final swatch audit scanned 655,989 L0 tiles and 2,264,547 buildings
in 539.29 s. Of 5,907 explicit facade colours, 603 raw baked RGB values
exceeded both S 0.60 and V 0.60. Zero did after mapping, including the
palheiro variants. The brief's 528 count already applies the old Porto
muting, while the 603 here uses the raw tile fields.

| Most frequent input | Records | Mapped output |
|---|---:|---|
| #FFFFFF | 2,169 | #FFFFFF |
| #808080 | 209 | #808080 |
| #FFFF00 | 190 | #E2C473 |
| #FFFFE0 | 165 | #FFFFE0 |
| #F5F5DC | 162 | #F5F5DC |
| #EFF0E0 | 73 | #EFF0E0 |
| #FFC0CB | 70 | #E1B4B3 (66), #E5ACB6 (4 literal hex) |
| #FCEEC7 | 69 | #E7DAB6 |
| #D3D3D3 | 68 | #D3D3D3 |
| #FF7F50 | 67 | #CF917E |

The extract audit confirmed all 15 provenance exceptions. The three
white-secondary source IDs produced six white plaster facade ranges
in the two v10 owner tiles, including four shells of relation −11793202.

### Serial repository suite

The full source suite ran once with `--test-concurrency=1` on the shared
worktree, covering 187 source entry points plus the W192 benchmark. It
passed 2,229 checks in 657.64 s, skipped two raw Copernicus TIFF checks and
reported 14 failures outside Buildings. The Ribeira ground gate failed
at 1.159× wall and 1.051× thread CPU, also failing its parent. Nine
native Ground, Landscape, Life and Render checks could not compile
`AngleSmoke.cs` because their source lists lacked `ProfileDarkSky`. Two
Sky horizon tests called a stale 11-argument `Run` overload. The remaining
Sky assertion expected 30,000 stars and received 180,000. The full-suite
Buildings benchmark passed at 27.87 ms wall p95, with paired wall and CPU
ratios of 0.9959 and 0.9501. The Buildings entry points in that run
preceded the final material check for white-secondary paint.

### Integration requests

Replay the brief's exact Oliveira camera at 41.44308, −8.29362 in walk
mode. Use High, Clear Nortada, 10 June 2026 at 12:00, yaw 0 and pitch 0.
The v10 ground sample is 194.364 m ASL, giving an eye height of 196.064 m.
The similarly named entry in `wave30-north.json` is at 41.4430, −8.2935
with pitch 0.03 and can serve as the second angle. Capture the integrated
frame-time delta at High on the host. No browser process was run for
W207.

When a future bake can carry colour-tag provenance without a format
break, let the client read it instead of the sparse compatibility
lookup. The existing RGB cannot distinguish a keyword, a matching hex
value or a discarded secondary colour on its own.

### Enum requests

None.

## Wave 30 (W217)

### Praça do Comércio

The L0 planner aligns building edges with the directed outline of OSM way
677181958. It joins the centimetre-scale jogs around mapped piers into a
frontage, fits the recess inside the footprint and rejects courtyard
intersections. Only the square-facing walls enter this rule. The Arco da
Rua Augusta and the mouths of Rua do Ouro and Rua da Prata divide the
north into four runs. On the east wing, the two owners of the same building
boundary share one 5 m recess across their join. The northwest and
northeast return runs lie on the two corner blocks north of the side-wing
street mouths. The arcades reach the two riverside tower junctions. The
square- and river-facing tower elevations have individual portals. Existing
covered approaches lead to doors into the towers, including the western
stair, so the two higher tower footprints retain their portal façades and
solid interiors.

The published heritage register and the city describe three modular wings
with round arches on square stone piers and mezzanines above. The
conservation study describes natural lioz and vault finishes close to the
stone colour. The historic description and the City of Lisbon's museum brief
also distinguish the covered tower access from the tower doors. These are
references for the modeled forms and materials.

- [Património Cultural, Baixa Pombalina, description and photographs](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70275)
- [Boletim Municipal, architectural description of Praça do Comércio](https://bmpesquisa.cm-lisboa.pt/ords/app_bm.download_my_file?p_file=3971#page=9)
- [Daniela Álvaro Chagas, Cor e conservação, field study of Terreiro do Paço](https://www.academia.edu/104151652/Cor_e_conserva%C3%A7%C3%A3o_as_interven%C3%A7%C3%B5es_crom%C3%A1ticas_no_Terreiro_do_Pa%C3%A7o)
- [City of Lisbon, Torreão Poente design competition terms, §3 and ground-floor plan](https://encomenda.oasrs.org/media/2025/06/tp-anexo-i-pp.pdf)
- [O Panorama, 1841, page 4, description of the Torreão Nascente entrances](https://hemerotecadigital.cm-lisboa.pt/obras/opanorama/1841/N192/N192_master/N192.pdf#page=4)

The repeating west and east pillar footprints in the local OSM extract
give centre spacings of about 4.55 m and pier faces about 1.15–1.32 m wide.
The pitch interval used for verification is 4.4–4.8 m at the median, with
1.15–1.55 m for the median full pier. The 5–7 m crown and 4–6 m recess
are working ranges inferred from the proportions and plan. The profile
uses a semicircle, 1.35 m typical piers, a 1.68 m reveal and a 5 m target
recess. Wider terminal piers take their extent from the mapped footprint.
The profile leaves space for lioz
piers, shaded vaults and recessed shops below the existing upper façade.
It uses existing material groups and the W152 walk collision contract.

| Wing | Runs | Bays | Modelled length | Surveyed frontage, excluding openings |
|---|---:|---:|---:|---:|
| North | 4 | 29 | 144.63 m | 143.02 m |
| East | 2 | 28 | 131.79 m | 131.82 m |
| West | 1 | 28 | 132.63 m | 132.31 m |

The modelled lengths include fitted ends at the stepped pillar outlines.
The bay pitch is 3.42–5.89 m, median 4.54 m. The median full pier is 1.35 m,
the crown is 6.15 m over each sampled outside grade and each recess is 5 m.
All 85 bay centre lines clear a 0.32 m radius, 1.80 m tall capsule
at 0.2 m probe intervals.
Three simulated walks travel 33.60 m along the galleries and finish
3.50–3.53 m into the square. The east walk crosses the joined building
boundary. Cold teleport and packed worker colliders produce the same
precise gallery arrivals. The site has seven fronts in v7–v10. On the
tested v5 and v6 tiles, the building builder uses its fallback because the
baked square outline does not identify this frontage.

### Explicit roof paint

The normaliser works in packed sRGB with the baked roof colour. It keeps
credible slate, zinc, clay, concrete and bitumen swatches byte-identical
(ΔE00 = 0 for those inputs). It steers bright red and orange pitched roofs
towards regional fired clay, blue and other high-chroma pitched roofs
towards slate or zinc, and flat roofs towards concrete or bitumen. Seeded
hue, saturation and value variation keeps commonly repeated inputs from
turning into one swatch. The roof and its eaves use the same guarded colour.
The tiles do not carry a distinct roof-material tag for verified glazed or
painted roofs. The guard therefore uses the same saturation limit for all
baked explicit colours.

The national audit decoded 2,264,547 building records in 92,998 of
655,989 v10 L0 tiles. It audited the 17,098 explicit roof colours with a
baked roof type other than NONE. At the requested threshold
`S > .75 && V > .60`, the total drops from 3,146 to zero. The guard emits
zero vivid colours under either pitch branch across the same inputs.
All 6,984 warm pitched records remain within 10°–28°. Exact RGB is
preserved for 9,556 records. The distributions contain 337 input colours
and 6,571 output colours. The most common inputs are `#808080` (5,054),
`#f56f42` (2,673), `#d3d3d3` (2,330) and `#ff0000` (1,510).
The pitched `#f56f42` group produces 2,254 output colours. The most
frequent outputs are `#808080` (5,054), `#d3d3d3` (2,330),
`#8a8a87` (331), `#8f4532` (261) and `#b5533c` (259).
Coimbra way 340306920 in tile 0/0/-49/116 emits a flat roof with the
guarded concrete swatch `#a39783`, from the explicit `#ff00ff`.

### Interfaces and verification

```js
terreiroSite(tile, neighbours = []) // -> { fronts(building), pillars, frontageMetres } | undefined
terreiroFrontages(planned, pillars, geometry, gradeAt) // -> TerreiroFront[]
roofPaint(rgb, { pitched, style, seed = 0 } = {}) // -> packed sRGB number
roofHSV(rgb) // -> { h, s, v }, degrees and fractions
```

The existing `buildBuildings(tile, opts = {})` and
`planBuildingArcades(tile, opts = {})` interfaces carry the Terreiro
fronts. A front supplies the existing `a`, `b`, `ux`, `uy`, `len`,
`edgeIndex`, `ceiling`, `depth`, `back`, `bays`, `span`, `pier`,
`reveal` and `piers` values. It includes `wing` and `openings`, an
array of `{ from, to, start, end, grade, spring }` in frontage metres
and absolute heights. The round arch rise is half the clear width.

```powershell
node --test test/buildings/comercio-arcades.test.js test/buildings/roof-paint.test.js
node test/buildings/verify-building-finish.mjs --v8-only ffcd59d
node test/buildings/verify-building-finish.mjs data/tiles-v10 ffcd59d
node test/buildings/audit-roof-paint.mjs data/tiles-v10
node test/buildings/benchmark.mjs
$suite = @(rg --files test -g '*.js' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-reporter=tap --test-concurrency=1 @suite
```

Regression tests and audit entry points live with Buildings under the
Wave 29 ownership table. The v10 control windows cover Comércio, Rossio,
Giraldo and adjacent Alentejo, Ribeira, Guimarães, Coimbra and Batalha.
The baseline comparison covers 63 tile builds and 25,252 rendered records
including the windows' overlapping tiles. The 12 Giraldo fronts, one
Alentejo front, two Porto fronts and 20 Guimarães fronts retain their
plans and geometry digests. The seven Comércio arcade records account
for the geometry changes. Every other digest change is colour-only and
belongs to a record with an explicit roof colour.

The five v8 city hash fixtures in `settlement-heights.test.js` retain their
positions, indices, normals, UVs, auxiliary attributes, material keys and
arcade plans byte for byte where applicable. The v8 audit rebuilds the same
tiles with the roof colour guard bypassed and recovers the complete original
buffers. Boavista and Coimbra also retain their colours. The three refreshed
references account for these colour byte changes:

| Fixture | Identical position bytes | Identical index bytes | Changed colour bytes | OSM ways |
|---|---:|---:|---:|---|
| Baixa | 650,532 | 332,604 | 42 | `242696115` |
| Funchal Sé | 575,376 | 297,024 | 687 | `181539600`, `181539634`, `181539648`, `448507376`, `1533713856`, `181539656` |
| Funchal Avenida Arriaga | 499,212 | 258,228 | 306 | `366596532` |

The Comércio tile build was timed on Node 24.19.0 at High/detail 1 under
shared desktop load, with 240 samples per version alternated against
`ffcd59d`. The two builds each return four material groups.

| Metric | Baseline | W217 |
|---|---:|---:|
| Triangles | 8,524 | 15,394 |
| Mesh buffer bytes | 790,658 | 1,018,394 |
| Wall median | 7.25 ms | 7.96 ms |
| Wall p95 | 11.15 ms | 12.68 ms |
| Mean thread CPU | 8.00 ms | 8.60 ms |

Wall time increases by 9.8% at the median and 13.8% at p95. The dense
1,500-building benchmark passes with 31,616 triangles, four groups,
3,423,404 bytes, 18.05 ms median and 21.11 ms p95. Its paired wall and CPU
ratios against the benchmark's fixed reference are 0.9881 and 0.9582.

Before integration, the focused arcade and roof run passed 13 checks,
including the engine's existing arcade tests. The Buildings entry points
passed 265 checks and failed the three v8 whole-buffer snapshots.
The earlier serial repository run covered 198 entry points in 633.27 s. It
passed 2,311 checks, skipped two, and reported five failures. The
failures were the same three v8 snapshots and the Ribeira waterfront
timing test plus its parent. At Ribeira the paired wall median ratio
was 1.113 and the CPU ratio was 1.086 against the W181 reference. The
dense Buildings benchmark passed in that run. Re-running the waterfront
file in isolation, the four other poses passed and the Ribeira again
failed its ratio gate at 1.079 wall and 1.068 CPU. This benchmark measures
Ground terrain, roads and areas. Its input files and build paths match
the W217 baseline.

### Integrated camera replay

Use High, 15 May 2026, `clear_nortada`, `?manual=1` and
`__game.teleport(lat, lon, { exact: true })`. Allow at least 35 seconds
for stream warm-up. Heights are metres above sea level.

| Pose | Lat | Lon | h | Yaw | Pitch | Time |
|---|---:|---:|---:|---:|---:|---:|
| comercio-eye | 38.7080000 | −9.1365000 | 4.697 | 0 | 0 | 17:00 |
| comercio-east-wing-eye | 38.7076000 | −9.1372000 | 5.192 | −1.57 | 0 | 11:00 |
| comercio-east-wing-towards-tower | 38.7084621 | −9.1357071 | 6.916 | −2.852 | 0 | 11:00 |
| comercio-north-gallery | 38.7084787 | −9.1366360 | 10.625 | −1.273 | 0 | 17:00 |

Use fly mode for fixed camera heights. Use walk mode at
`comercio-north-gallery` to check the arcade spawn. Use
`batalha-south-60m` in `wave30-landmarks.json` and `coimbra` in
`tour-national.json` for the roof survey. `baixa-noon`, `rossio-eye`,
`evora` and `ribeira-quay` are visual controls. The architect captures
these poses. W217 used CPU mesh and movement tests.

### Integration requests

Replay the integrated cameras above for the visual check. The three
full-buffer v8 references in `test/buildings/settlement-heights.test.js`
use the audited guard output.

| Fixture | New SHA-256 |
|---|---|
| Baixa | `62b545a70de1a75a6987dec88160bed6d4503742c36b68591eb28079d5973852` |
| Funchal Sé | `1ce2fc3cd2a13c47ffde94cd9f2c069f7cf41b083a8918d5d7ca33dfd042acc3` |
| Funchal Avenida Arriaga | `86ab6526e52ca10f75055482fe51964ec109897390ffc9030aba0b025b960d61` |

### Enum requests

None.

## Wave 30 (W223)

### Diagnosis and implementation

The streamed L0 worker requests detail 1. The historic cornice and eave
boxes in `extras` require detail 2. At `baixa-noon`, disabling those boxes
at baseline `74e1542` reproduced every pixel of the L0 render. Replacing
only the pale horizontal parapet cap colour with the deck colour removed
the bright edge in the supplied crop. Suppressing the façade shader's
cornice bands changed the walls but reproduced the bright cap pixels.

The 20 cm parapet cap and the 8–18 cm eave and cornice boxes now shade
towards a dark edge when their screen-space footprint is too small to
resolve. The shader estimates metres per pixel from view-space
derivatives. The trim transition covers 40–95% of the trim width per
pixel and eases in between 28 and 55 m of camera range. Existing trim
shape and close appearance are retained. The trim uses opaque, continuous
shading with the existing depth and material batches.

Pitched clay receives a separate 0.40 m course signal aligned with the
down-slope UV. It takes over as the fine two-axis tile relief resolves to
its mean, then fades to zero contrast between 0.14 and 0.20 m per pixel
along the slope. Warm flat fallback decks receive weathering without
courses. A seeded 64 × 64 RG8 patina texture supplies mip-filtered soot
and pale lichen. Building IDs set the age variation and each pitch's
aspect offsets the field. Lisbon and historic Porto get the darkest
range, and the Algarve stays paler. The age input is procedural and is
biased by a historic flag or an available old building era. It represents
wear on clay, since the tiles carry no roof installation date. Slate,
Minho, and Trás-os-Montes retain their existing roof surface finish.
The weathering works on the guarded base colour and reduces chroma.

Chimneys and trapeiras in `extras` also required detail 2. Eligible
Pombaline L0 pitched roofs with at least four storeys now emit fitted
accents in the existing tile roof draw at detail 1. The municipal survey
describes the ground storey and three upper storeys of this type. The
dormers have three clay slopes and align to a
row at one per two or three bays, where the roof accepts their footprint.
The chimney keeps the existing profile probability and fits inboard.
The municipal survey documents the two- or three-bay rhythm and the
three-sided clay caps. Placement is procedural for buildings without a
mapped roof part and the survey supplies no per-building position or
observed chimney count.

- [Câmara Municipal de Lisboa, Baixa Pombalina architectural typologies, §1](https://informacao.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_07_tipologias_arquitetonicas_construtivas.pdf#page=1)

### Interfaces

```js
buildBuildings(tile, opts = {}) // MeshBuffers[]
createBuildingMaterials(ctx) // map of the existing material keys
roofWeatherCode(id, seed, style, color, slate, flags = 0, era) // number
roofSlopeCode(code, nx, nz) // number
roofTrimFade(distance, pixelMetres, thicknessMetres) // 0..1
roofCourseVisibility(pixelMetres) // 0..1
weatheredRoofColor(base, amount, age, soot, lichen, course = 0) // linear RGB
```

`bld.roof.tile`, `bld.roof.flat` and `bld.detail` carry the new
unnormalized scalar `aRoofFinish` as a Uint16Array. Zero selects the
original finish, 1–255 encode trim width in centimetres, and values from
256 encode the material profile, slope aspect and building seed. The two
roof materials share the 8,192-byte base texture and its mipmaps. Both
release it through the material disposal hooks. Geometry keys, the tile
codec, the base paint from W217 and the façade program are unchanged.
The audit compares each existing mesh range's vertex data, indices,
paint and legacy attributes before any new fixture triangles. The full
Comércio arcade plans compare equal. Four existing city geometry hashes
stay identical when the new shade attribute is excluded. The Baixa
hash now includes the Pombaline fixture geometry.

### Measurements

ANGLE/D3D11 on RTX 5080, 1280 × 720, vertical FOV 67°, High/detail 1,
v10 geometry, exact `baixa-noon` camera at 12:30 on 21 June 2026.
The readback renders production Buildings shader hooks with diagnostic
lighting and depth, using indexed draws. Terrain, landmarks, atmospheric
post-processing and shadows are outside this harness. The cap mask has
141 bright changed pixels in the 220 × 110 review crop. Dash contrast
is the RMS adjacent-column change in peak cap excess relative to the
deck-colour ablation. Values are 8-bit luma units.

| Variant | Dash contrast | Mean bright cap excess | Luma SD across visible pitched roof pixels |
|---|---:|---:|---:|
| Baseline | 56.29 | 89.18 | 10.68 |
| Detail-2 boxes disabled | 56.29 | 89.18 | 10.68 |
| Parapet cap painted as the deck | 0.00 | 0.00 | 10.68 |
| Façade cornice shader bands disabled | 56.29 | 89.18 | 10.68 |
| Fixture geometry only | 56.29 | 89.18 | 11.03 |
| W223 | 7.16 | 10.68 | 11.85 |

The 1.7 m close fixture with detail-2 cornice geometry has 16,700 visible
detail pixels and zero differ from baseline. Disabling the boxes changes
all 16,700. The actual Rua Augusta eye-level render changes 4 distant
pitched-roof pixels out of 921,600, with no changed façade pixels.
The paired ANGLE query ran 120 indexed frames per variant in one context,
after warm-up and in ABBA order. Draws stayed at 40. The GPU p50 was
0.1321 → 0.1569 ms and p95 was 0.1432 → 0.1721 ms (+0.0289 ms).
The post-suite repeat measured p95 0.1421 → 0.1718 ms (+0.0297 ms).
The earlier paired run with accents on shorter roofs measured +0.0400 ms
at p95. Unpaired runs fluctuated substantially under desktop load.

Node 24.19.0 paired 160 builds per variant using decoded v10 tiles with
their L0 halos, detail 1, High, and a pre-resolved empty infill plan.
Absolute times were measured under desktop load. All groups stayed at
four per tile.

| Control (L0) | Triangles before → after | Wall p50 before → after | Wall p95 before → after | Mean thread CPU before → after |
|---|---:|---:|---:|---:|
| Baixa `-171/-207` | 31,711 → 32,725 | 16.37 → 16.90 ms | 19.30 → 21.51 ms | 16.51 → 17.48 ms |
| Alfama `-170/-207` | 34,337 → 34,337 | 15.83 → 16.21 ms | 20.66 → 21.03 ms | 16.02 → 16.99 ms |
| Camões `-172/-207` | 27,717 → 29,609 | 12.66 → 13.41 ms | 17.23 → 16.13 ms | 13.19 → 13.76 ms |
| Comércio `-171/-208` | 15,394 → 15,562 | 4.65 → 4.73 ms | 5.64 → 5.95 ms | 4.99 → 4.78 ms |

The first final run measured wall median increases of +3.2% and +2.4%
for Baixa and Alfama, and mean thread CPU increases of +5.8% and +6.0%.
The second 160-build paired run measured wall median increases of +5.3%
and +1.6%, and mean thread CPU changes of −1.5% and 0.0%. Pooling the
equal-size runs gives mean thread CPU increases of +1.9% and +2.9%.
The Baixa wall p95 moved +11.5% in the first run and −6.4% in the
repeat. The +5% margin in individual runs remains load-sensitive.
The numbers of Pombaline records receiving accents are 37 of 53
rendered pitched records at Baixa, 65 of 89 at Camões, and 7 of 7 at
Comércio.

The dense 1,500-building benchmark passes in isolation with 31,616
triangles, 4 material groups, 3,492,080 buffer bytes and 13.55 ms paired
candidate wall p95. Against its pinned `3c81b0d` reference the isolated
wall-median ratio is 1.0328 and the mean thread CPU ratio is 1.0583.
An earlier suite attempt stopped at this benchmark before the four-storey
gate. It reported ratios of 1.1179 and 1.1523.

The final focused Buildings run passed 275 of 275 checks in 24.90 s.
The final serial repository suite finished in 591.77 s with 2,446
passes, zero failures and two skips. The dense Buildings benchmark
passed in the suite with wall and CPU ratios of 0.9905 and 0.9904 and
17.24 ms candidate wall p95. All five waterfront timing controls passed.

### Reproduction

```powershell
node test/buildings/roofscape-readback.mjs 74e1542
node test/buildings/roofscape-audit.mjs 74e1542
$suite = @(rg --files test/buildings -g '*.js' | Sort-Object)
node --test --test-concurrency=1 @suite
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

### Integration requests

Capture these v10 views at High for the integrated lighting and
composition check. The ANGLE readback above is the Buildings-only pass.
Use the Braga rain pose as a northern palette control. The underlying
flat fallback on non-pitchable footprints still uses its existing shell,
so those roofs receive no slope or trapeiras.

```json
[
  {"name":"baixa-noon","lat":38.7098,"lon":-9.1446,"h":155,"yaw":-1.35,"pitch":-0.29,"time":12.5,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"alfama-golden","lat":38.7104,"lon":-9.1310,"h":110,"yaw":-1.20,"pitch":-0.18,"time":20,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"braga-rain","lat":41.5510,"lon":-8.4280,"h":245,"yaw":1.48,"pitch":-0.36,"time":13,"wait":35,"mode":"fly","date":"2026-12-04","weather":"atlantic_front"},
  {"name":"coimbra","lat":40.2050,"lon":-8.4310,"h":110,"yaw":-0.97,"pitch":-0.12,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"lisboa-rua-augusta","lat":38.709703,"lon":-9.136801,"h":19.27,"yaw":1.859,"pitch":0.02,"time":11,"wait":60,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"ribeira-bridge","lat":41.1385,"lon":-8.6094,"h":90,"yaw":0.66,"pitch":-0.22,"time":20.2,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 30 (W242)

### Regional appearances

The existing PTT1 appearance codes now select six vernacular profiles during
classification. At runtime, a packed variant wins. The renderer can also
resolve profiles from the name, archetype and landcover on existing tiles.
It leaves the full-detail landmark replacements to the landmark renderer.

Untagged church and chapel walls in Madeira, the Azores, the Alentejo and
the Algarve now use limewash. The island profile limits basalt to quoins,
frames and trim. The southern profile uses ochre, yellow or blue for the
window and door dressings and the lower painted band. Northern granite
remains the wall material. Explicit wall materials and colours retain
their existing precedence. Two rows were appended to the existing facade
palette texture. The far material reuses the same base wall colour.

| Catalogue variant | Classification evidence | Sample | v10 rendered | Source reclassification |
|---|---|---|---:|---:|
| `alentejo-monte` | Small, low detached dwellings in sparse Alentejo terrain. Settlement cover or terraced construction vetoes the prior. | Monsaraz plain | 5 | 5 |
| `sao-miguel-chimney` | The same rural envelope on São Miguel. Santa Maria is outside the geographic window. | Ribeira Grande farm fringe | 1 | 18 |
| `terceira-imperio` | A small one-storey building on Terceira named Império, with the original accents accepted. Paint and a coloured frontispiece distinguish the ceremonial building. | Angra | 0 | 0 unclaimed, 3 named footprints already claimed |
| `minho-solar` | A Minho manor supported by the name Solar or the OSM manor tag, with a matching footprint and storey count. | Ponte de Lima | 1 | 3 |
| `funchal-quinta` | An older named quinta in Funchal with the massing of a principal house. | Funchal, Ilhéus | 7 | 7 |
| `santana-thatch` | A small house in the Santana district with a thatch, straw or reed roof tag, or a typical-house name. The two unclaimed v10 IDs are backed by `roof:material=thatch` in features-v4. | Santana | 2 | 2 unclaimed, 5 already claimed |

Each row counts a 3 × 3 L0 window. The source probe joins the same tile
footprints with the local features-v4 buckets and derives neighbourhood
density from a 100 m radius. It is a classification replay with measured
local landcover and approximate density, and it omits the bake's shared-wall
and census inputs. The Terceira count follows landmark ownership. The
catalogue and the codec-to-mesh fixture exercise the procedural Império.

### Geometry and roofs

Algarve stacks keep the existing roof batches and begin at the fitted roof
surface. Their shafts rise 1.61–1.85 m above the highest sampled contact,
with a thin cap and four pierced lozenge panels. The central mullions leave
open apertures. The final stack uses the same 60 triangles as the former
live-detail Algarve stack. Alentejo chimneys use a wide, tapering white
body aligned to a fitted eave or gable wall, with a short neck and cap.
A São Miguel hearth or a monte can bring the base down into an attached
wing where its exterior strip is clear. Houses with raised parts or
unsupported roofs keep their existing shell.

The rural northern stair uses a side-wall run, stone treads and an upper
landing. The casa de balcão token adds a timber porch rail. Placement
checks neighbouring building walls, mapped roads and the exterior grade.
An Olhão flat terrace can carry an inset roof lookout and low parapet.
The landmark-scale Santana silhouette uses the existing gabled solver,
a low eave and a thatch branch in the tile roof material. Every new
accent uses an existing material group.

In Tavira the historical core prior selects hipped roofs for eligible
untagged footprints. The renderer clips two or three room-sized hips
against supported compact outlines, with a shared eave valley at each
join. The published v10 samples rendered 208 such roofs. Courtyards,
concave plots and shapes outside the supported fit use the existing roof
solver. The mainland slate prior is deterministic in Terra Fria and
Barroso. Montalegre's sample had 69 slate-covered roofs. Explicit roof
paint still wins. The existing slate treatment and its texture are reused.

The roof shader adds a condition for the thatch surface bit. The thatch
finish uses the existing program, attribute, material and samplers.
The compact far roof uses the selected base tint.

### Interfaces and repeatability

```js
classifyBuilding(feature, ctx = {}) // existing Building attributes and appearance codes
regionalChurchProfile(archetype, style) // StyleProfile | undefined
regionalVernacularVariant(evidence) // existing variant identifier or ''
taviraTesouraSite(zone, e, n, style, archetype, area, levels, era, material) // boolean
northernSlateShare(zone, e, n, style) // number in [0, 1]
tesouraRoof(points, direction, eave, rise, hasHoles) // pitched geometry with a room count, or null
buildBuildings(tile, opts = {}) // existing MeshBuffers[]
createCatalogue(spacing, { regional = false } = {}) // Building[], with six optional examples
```

The `evidence` fields are `zone, e, n, style, archetype, area, levels,
era, name, material, landcover, density, sharedWallRatio, historic,
roofMaterial`. The profiles use the existing PTT1 layout and codebook.
`aRoofDetail` value 32 marks thatch on the near pitched-roof batch.
Use **Regional variants** in the standalone Buildings preview to select
the six fixtures.

```powershell
node --test --test-concurrency=1 'test/buildings/*.js'
node test/buildings/vernacular-audit.mjs --source
node test/buildings/vernacular-audit.mjs --parity
node test/buildings/vernacular-audit.mjs --budget
node test/buildings/roofscape-readback.mjs ae94f48 --parity
node --test --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Geometry evidence and replay

The figures are the detail-1 High building submission in the v10 3 × 3 L0
window centred on each pose, including its landscape appearance input and
infill. Eye and aerial views sharing latitude and longitude have the same
geometry window. Draws count the non-empty worker material batches. The
actual visible draw count depends on camera culling, streaming and shadow
passes. The pinned Buildings reference is `ae94f48`.

| Pose group | Triangles before → after | Draws before → after |
|---|---:|---:|
| Monsaraz plain, eye and aerial | 9,542 → 9,342 | 17 → 17 |
| Alte, eye and aerial | 13,211 → 13,211 | 25 → 25 |
| Tavira, eye and aerial | 127,445 → 129,143 | 29 → 29 |
| Montalegre, eye and aerial | 46,025 → 46,933 | 25 → 25 |
| Praia da Vitória, eye and aerial | 12,400 → 12,400 | 33 → 33 |
| Ribeira Grande, eye and aerial | 60,216 → 60,216 | 26 → 26 |
| Igreja de Nossa Senhora da Lagoa, eye and aerial | 14,021 → 13,651 | 21 → 21 |
| Igreja de Nossa Senhora da Conceição, eye and aerial | 60,216 → 60,216 | 26 → 26 |
| São Miguel hearth, eye | 17,479 → 17,523 | 20 → 20 |
| Santana thatch, eye | 27,150 → 27,150 | 27 → 27 |
| Funchal quinta, eye | 71,285 → 71,285 | 30 → 30 |
| Ponte de Lima solar, eye | 38,906 → 38,906 | 24 → 24 |
| Olhão mirantes, aerial | 172,629 → 179,679 | 28 → 28 |

The largest increase is 4.08% in the Olhão window. The Funchal v8
building ranges change on nine churches or chapels across the Sé and
Arriaga tile controls. Their triangle counts are identical. Baixa,
Boavista and Coimbra retain their existing payload hashes.

The camera heights below use the v10 terrain facet at each exact
latitude and longitude, plus 1.70 m or 60 m. Centre and 0.45 m perimeter
probes pass the footprint test in all the surrounding L0 tiles. The
largest terrain variation over a 2 m probe was 0.782 m at the Monsaraz
farm track. The church cameras target unclaimed way 135069838 and
way 543339526.

```json
[
  {"name":"monsaraz-plain-eye","lat":38.43814992,"lon":-7.38545617,"h":253.085,"yaw":-0.6429,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"monsaraz-plain-aerial","lat":38.43814992,"lon":-7.38545617,"h":311.385,"yaw":-0.6429,"pitch":-1.1361,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"alte-eye","lat":37.23641556,"lon":-8.17675927,"h":207.512,"yaw":-2.253,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"alte-aerial","lat":37.23641556,"lon":-8.17675927,"h":265.812,"yaw":-2.253,"pitch":-0.875,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"tavira-eye","lat":37.12649637,"lon":-7.65047886,"h":5.817,"yaw":2.3551,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"tavira-aerial","lat":37.12649637,"lon":-7.65047886,"h":64.117,"yaw":2.3551,"pitch":-0.7298,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"montalegre-eye","lat":41.82474007,"lon":-7.78996853,"h":982.619,"yaw":1.4371,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"montalegre-aerial","lat":41.82474007,"lon":-7.78996853,"h":1040.919,"yaw":1.4371,"pitch":-0.7134,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"praia-da-vitoria-eye","lat":38.7327489,"lon":-27.06457935,"h":19.585,"yaw":-1.4848,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"praia-da-vitoria-aerial","lat":38.7327489,"lon":-27.06457935,"h":77.885,"yaw":-1.4848,"pitch":-0.6417,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"ribeira-grande-eye","lat":37.82099084,"lon":-25.52320566,"h":28.265,"yaw":0.3201,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"ribeira-grande-aerial","lat":37.82099084,"lon":-25.52320566,"h":86.565,"yaw":0.3201,"pitch":-0.8284,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"monsaraz-nossa-senhora-da-lagoa-eye","lat":38.4430369,"lon":-7.38071165,"h":322.26,"yaw":-0.94,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"monsaraz-nossa-senhora-da-lagoa-aerial","lat":38.4430369,"lon":-7.38071165,"h":380.56,"yaw":-0.94,"pitch":-1.1361,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"ribeira-grande-nossa-senhora-da-conceicao-eye","lat":37.82054575,"lon":-25.52416618,"h":30.945,"yaw":-0.7069,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"ribeira-grande-nossa-senhora-da-conceicao-aerial","lat":37.82054575,"lon":-25.52416618,"h":89.245,"yaw":-0.7069,"pitch":-1.1361,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"sao-miguel-hearth-eye","lat":37.81315929,"lon":-25.51204596,"h":61.512,"yaw":2.8379,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"santana-thatch-eye","lat":32.80241507,"lon":-16.87943704,"h":456.227,"yaw":-0.6329,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"funchal-quinta-eye","lat":32.64542239,"lon":-16.92254467,"h":74.147,"yaw":2.881,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"ponte-de-lima-solar-eye","lat":41.77012111,"lon":-8.57669047,"h":21.248,"yaw":2.0354,"pitch":0.11,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"olhao-mirantes-aerial","lat":37.02639609,"lon":-7.84238795,"h":66.692,"yaw":1.1375,"pitch":-0.7839,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"}
]
```

### Sources

- Municipal description of Tavira's multiple hipped roofs and ceramic
  tiles. [Tavira PDM diagnostic volume III, pp. 29–30](https://cm-tavira.pt/site/wp-content/uploads/2021/04/Estudos-de-Caracterizacao-e-Diagnostico-da-Revisao-do-PDM-de-Tavira-%E2%80%93-Vol.-III.pdf#page=29)
- Survey plates and descriptions of Olhão's flat terraces, lookouts and
  stairs. [Olhão Municipal Archive](https://arquivo.cm-olhao.pt/index.php/informationobject/browse?mediatypes=137&sf_culture=en&showAdvanced=1&sort=endDate&sortDir=asc&subjects=2052&topLod=0)
- São Miguel's lime-and-basalt walls and raised external hearths.
  [Azores spatial planning landscape survey](https://ot.azores.gov.pt/Unidades-Paisagem-Ficha.aspx?id=77) and [Iscte study of the oven, hearth and chimney system](https://iscte-iul.pt/thesis?thesis_id=10682)
- Granite and schist architecture with a mixed slate and clay roof
  tradition across Montesinho. [ICNF landscape and built heritage survey](https://resources.natural.pt/uploads/additional-information/2019/06/12/08/Msm1aTmOfwIWzjc2.pdf#page=28)
- Northern exterior stairs and the historic range of chimneys in the
  Alentejo and the Algarve. [National Archaeology Museum, Leite de Vasconcelos](https://www.museunacionalarqueologia.gov.pt/wp-content/uploads/Hist-Museu-Etnologico-Port-1893-1914COMP.pdf#page=74)
- A documented Minho manor with an exterior stair and upper landing.
  [Património Cultural, Solar dos Bertiandos](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=73838)
- Steep roof, local thatch and red, blue and white boards at Santana.
  [Visit Madeira architectural description](https://visitmadeira.com/en/where-to-go/madeira/north-coast/santana/casas-de-santana/)

### Validation

The focused serial Buildings suite passed 282 checks in 104.20 s.
After the final wing and stair clearance changes, the eight W242
fixtures passed separately in 0.50 s. The suite includes packed
appearance, roof controls, the 180-stack cap and day and night shader
hooks. The new fixtures also check the Algarve aperture and central
mullion by probing the face, the hearth offset and its street clearance,
positive placement for all six variants, and the same Tavira roof
coverage at L0 and L1.

The following is the existing Ground-only v7 gate against W181. Numbers
are paired wall p50 and mean thread CPU ratios, measured under desktop
load. Each site measured 396 first builds per variant in both runs.

| v7 Ground control | Isolated run 1, wall / CPU | Isolated run 2, wall / CPU |
|---|---:|---:|
| Ribeira | 0.974 / 1.014 | 1.013 / 1.024 |
| Ribeira das Naus | 0.996 / 0.996 | 1.058 / 1.022 |
| Cais do Sodré | 1.024 / 1.004 | 1.029 / 1.054 |
| Gaia | 0.975 / 0.945 | 0.958 / 0.952 |
| Aveiro | 0.983 / 0.933 | 1.015 / 1.011 |

Run 1 passed 7 of 7 in 241.12 s. Run 2 passed 5 of 7 in 227.28 s.
Ribeira das Naus and its parent gate failed in run 2. Its paired wall
ratio exceeded 1.055 and its CPU ratio exceeded 1.02. The test executes
only Ground terrain, roads, areas and mesh merge.

All five controls passed during the resumed serial suite. In the table's
order, the wall and CPU ratios were
0.997 / 1.057, 1.001 / 0.991, 1.009 / 1.028, 0.929 / 0.997 and
0.953 / 0.949. The budget test took 219.86 s.

The Buildings-only audit used the same five waterfront locations in v10.
It alternated the pinned and candidate builders in one process, with
160 timed builds per variant, High/detail 1, decoded L0 tile and halo,
and an empty pre-resolved infill plan. Absolute timings reflect desktop
load during these runs.

| v10 Buildings control | Wall p50, ms before → after | Wall p95, ms before → after | Mean thread CPU, ms before → after | CPU ratio |
|---|---:|---:|---:|---:|
| Ribeira | 90.98 → 92.83 | 122.36 → 131.25 | 63.48 → 67.38 | 1.061 |
| Ribeira das Naus | 17.22 → 17.73 | 31.01 → 33.50 | 14.45 → 14.65 | 1.014 |
| Cais do Sodré | 26.09 → 25.92 | 50.21 → 46.06 | 21.38 → 19.64 | 0.919 |
| Gaia | 33.73 → 34.64 | 66.55 → 61.07 | 25.99 → 26.06 | 1.002 |
| Aveiro | 36.76 → 37.46 | 61.73 → 58.56 | 27.44 → 28.81 | 1.050 |

Ribeira exceeded the +5% Buildings CPU allowance by 1.14 percentage points
in the first run. Its wall median increased by 2.04%. A second paired
160-build run measured 60.35 → 60.55 ms mean thread CPU (ratio 1.003)
and wall p50 62.86 → 62.29 ms (ratio 0.991). Pooling the two CPU runs
gives a ratio of 1.033. The single-run result was load-sensitive.

The interrupted serial suite reported a native Porto façade fixture
failure. That fixture passed in isolation in 4.82 s on ANGLE/D3D11
after the host resumed.

The final serial suite on the `0b62b72` working tree completed in
2,152.68 s with 2,587 checks, 2,583 passes, two failures and two skips.
All Buildings checks passed. The dense benchmark emitted 31,616
triangles in four groups, with 3,492,080 buffer bytes. Its paired wall
and CPU ratios were 1.0187 and 1.0427 against `3c81b0d`, based on 128
builds per variant. Candidate wall p50/p95 were 35.75/60.34 ms under
desktop load.

The two failures were in Landmarks. The placement fixture has 647
entries for a registry of 649, and regeneration reports missing
survey controls for `forte-de-santo-alberto-do-pessegueiro` and
`forte-de-nossa-senhora-da-queimada`. The two skips require raw
Copernicus TIFF inputs.

The native parity replay against `ae94f48` passed on ANGLE/D3D11
with an RTX 5080. Each 1280 × 720 comparison had zero different
pixels at Baixa noon, Rua Augusta street level and the close eave
fixture. Baixa retained 40 draws. The 120 paired GPU queries
measured p50 0.1616 → 0.1619 ms and p95 0.2034 → 2.5956 ms.
An earlier probe before the Baixa chapel correction measured
p95 0.4624 → 0.4376 ms. These are native fixture timings under
desktop load.

### Limits

The slate weights of 45% in Terra Fria and 27% in Barroso are authored
priors for eligible roofs. The Tavira room widths are inferred from the
footprint. PTT1 v10 carries roof shape, rise and colour. Variant coverage
on the v10 sample depends on the available names, landcover and the two
source-backed Santana IDs. A later bake can retain additional variant
assignments from the source tags using the existing codebook.

The stairs, porch rails, projected hearth wings and rooftop lookouts
are visual fixtures. Collision follows the original building footprint.
The numerical checks use Node geometry and the existing native shader
fixtures. Integrated composition and GPU timing are pending the
architect's browser pass.

### Integration requests

Capture the High v10 poses above with the project QA runner. In Angra,
the existing landmark models retain the sampled named Impérios. Use the
Regional variants preview for the procedural Império fixture.

### Enum requests

None.

## Wave 30 (W255)

### Limewashed façades

The Serpa crop hits way 970877271 in v10 tile `0/0/91/-374`. It is a
`building=yes` footprint rendered as an Alentejo whitewashed town house
in `bld.facade`. The open wall between the windows shows a roughly
26 cm sawtooth along the wall in the w32 image. The High street cascade
has 2.54 cm light-plane texels there. The ray from the wall to the sun
has a dot product of 0.057 with the wall normal. This projects one of
those texels to approximately 26 cm along the façade. The earlier w31
pattern is wider, in line with its 5.76 cm first cascade texels.

The native depth-map replay reproduced the w32 rib phase in Serpa using
plain shaded geometry. The generic receiver-plane filter floors the
sun-facing dot product at 0.08. This under-corrects the tap depths on a
wall at grazing incidence, causing taps to classify the wall itself as a
blocker. A diagnostic using the exact slope eliminated the ribs. The
building material now passes the flat view-space wall normal and exact
slope to the existing cascade blend on grazing southern plaster walls
with a facing dot product from 0.02 to 0.08. It keeps the original
shadow maps, tap kernels, depth bias and cascade boundaries. The material
hook wraps the cascade call only where the renderer installs it. Stock
Three.js lighting still uses the same standalone material.

Paired 1280 × 720 native ANGLE/D3D11 readback used the v10 meshes, the
High shadow rig, 21 June 2026 at 11:00, and identical caster inputs.
Column means use clear wall strips, excluding trim, apertures and HUD.
The output uses a fixed linear fill and procedural plaster proxy for the
lighting diagnosis. The regular façade's existing limewash albedo,
including the near-range variation, is unchanged in the production
shader. The native control readbacks were byte-identical.

| Camera and crop `[x0,y0,x1,y1)` | Baseline luma SD | Candidate luma SD | Reduction |
|---|---:|---:|---:|
| Serpa `[1060,251,1165,274)` | 6.996 | 0.653 | 90.7% |
| Serpa `[1180,210,1240,239)` | 6.888 | 0.094 | 98.6% |
| Barrancos `[816,315,857,413)` | 6.800 | 0.206 | 97.0% |

A second Barrancos strip at 3.67–3.85 m view depth
(`[1040,218,1080,244)`) preserves the plaster-only column variation
at 0.466 luma units in both runs.

The Barrancos screenshot shows the identified Rua das Fontaínhas 26
façade, way 971800764, close on the right. The checked-in yaw of 1.365
does not frame that wall in the mesh replay. Yaw 0.870 at the same
coordinate reproduces the intended wall and grazing lighting. The replay
uses the measured tile ground + 1.70 m for both street cameras.

### Plaza Madeira

The v10 ray trace identifies OSM relation
[5715069](https://www.openstreetmap.org/relation/5715069), Plaza Madeira,
in tile `1/0/-21/-44`. It accounts for 208 of 276 building ray hits in
the requested crop sampled at 5 px intervals, including 151 wall hits.
Source tags include `building=retail`, `shop=mall`,
`building:material=glass`, `building:colour=#AFEEEE`,
`building:levels=8`, `roof:shape=flat`, `roof:colour=grey`, and
`wikidata=Q10267908`. The baked record is `RETAIL_BOX`, `MADEIRA`,
`GLASS`, 44 m tall, with groundZ 28.32 m, baseZ 22.98 m and a mapped courtyard.
The old full-glass shader used a 1.52 m mullion pitch, whose trim
averages out at the hero distance. L1 used a uniform daytime wall.

The mall now reads as modern mixed cladding. Light grey structural
panels, dark rectangular glazing, broad storey bands and more open
ground-floor bays use metric filtering in the existing near and compact
materials. The GLSL uses the same glazing mask for the façade finish and
night emission. The mapped glass colour contributes a limited tint in
the glazing. Geometry, the opening in the mapped footprint and the
flat roof are retained. The change applies to glass retail shells
through their material and archetype. Non-retail curtain walls continue
to use the original cladding grid.

The national audit checked 115 source glass/mirror building records
against their owner tiles. Two v10 records render with the new finish:
Plaza Madeira and way 1428175259, Ferreira's Design Space, in
`1/0/-23/-43`.

The contractor's portfolio shows the façade panels and skylights.
[Martifer, Dolce Vita Funchal, p. 22](https://www.martifer.com/multimedia/martifer/en/n3FSUOd7-Brochura250117_small.pdf#page=22).
The mall operator confirms the present name and address.
[Plaza Madeira](https://plazamadeira.pt/sobre-nos/).

### Interfaces and repeatability

`buildBuildings(tile, opts = {}) → MeshBuffers[]` and
`createBuildingMaterials(ctx) → Record<string, THREE.MeshStandardMaterial>`
keep their existing APIs. The compact façade's width in
`aBldLightMetres.z` carries a negative sign for glass retail and uses its
absolute value in the shader. The baked tile schema and enum values are
unchanged. All material keys and geometry counts are retained.

```powershell
node test/buildings/lime-shadow-readback.mjs
node test/buildings/retail-glass-readback.mjs
node test/buildings/retail-glass-audit.mjs
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Validation

The Plaza material readback used the documented hero camera and the
target relation's own meshes. The crop has 3,949 L0 and 3,712 L1 façade
samples. Luma p90 minus p10 rose from 0 to 49.91 at L0 and from 0 to
50.20 at L1. The native variants linked, with an FXC X4000 warning for
the candidate curtain shader. This readback uses diagnostic lighting
and omits the surrounding scene and the game's post-process.

The paired geometry survey used each camera's 5 × 5 v10 L0 neighbourhood.
Counts include all building meshes before frustum culling. Baseline
`eef27dc` and candidate match exactly at every site.

| Camera | Draw batches | Triangles |
|---|---:|---:|
| `baixa-noon` | 75 | 427,675 |
| `funchal` | 44 | 109,413 |
| `serpa-eye` | 66 | 98,812 |
| `alfama-golden` | 64 | 332,778 |
| `boavista` | 93 | 315,016 |

The isolated Plaza stays at 2 draws and 156 triangles at L0 and 2 draws
and 22 triangles at L1. The shared material has no additional sampler
or program variant.

The 284 building tests pass with Node 24.19.0 in 49.49 s. Both isolated
waterfront runs pass all 7 reported tests, in 165.75 s and 174.97 s.
Wall p50 ratios against W181 range from 0.966 to 1.024 and 0.972 to
1.040. Pooled thread CPU ratios range from 0.946 to 1.053 and 0.981
to 1.046.

The requested serial repository run reported **2,647 passed, 4 failed
and 2 skipped** (2,653 total, 1,169.44 s). Both skips lacked raw
Copernicus TIFFs. The paired Buildings benchmark passed with wall ratio
1.0384 and thread CPU ratio 1.0261 over 384 builds per variant. The
waterfront gate also passed in the full run.

| Failure outside Buildings | Full-run evidence |
|---|---|
| Dense L0 ground timing | CPU batch p95 31.25 ms against 30 ms. The isolated retry passed at 19.50 ms CPU batch p95 and 18.92 ms wall p95. |
| Machico landmark switching | W248 test expected no replacements before a matching claim and observed the fort and chapel. |
| Landmark placement counts | The audit fixture had 650 origins against the registry's expected 655. |
| Landmark survey regeneration | The regenerated placement fixture differed byte for byte from the existing fixture. |

### Integration requests

Use the High v10 `funchal` pose in `tools/qa/cameras/tour-national.json`
and the `serpa-eye` and `barrancos-eye` coordinates in
`tools/qa/cameras/wave30-street.json`. The Serpa replay uses h 214.768 m,
yaw -1.955 and pitch -0.040. For Barrancos, also capture yaw 0.870,
pitch -0.040 and h 340.537 m. Keep `baixa-noon`,
`alfama-golden` and `boavista` as controls. Integrated captures are
reserved for the architect.

### Enum requests

None.

## Wave 30 (W261)

### Diagnosis and implementation

The 320 m² cap described small town houses only. The v10 polygon behind
the roof in the Guimarães aerial is way `257149957` (12,622 m², mapped as
`building=terrace`). The curved roof in the Lamego crop is way
`122726296` (4,027 m², `building=yes`). The old masks also missed the
survey streets in Viseu Rossio, Viana Praça da República, Tomar, Castelo
Branco, Faro, Vila Real and Funchal Sé. The revised masks add those
frontages and cover Coimbra Baixa, the central Aveiro canal, Elvas,
Setúbal and Tavira. Lisbon, Porto and Évora already have dedicated
typologies. The expanded masks are opt-in for the building worker.
Ground still queries the preceding extents for settled frontage paving.

An eligible old-core outline keeps its footprint, courtyard rings,
building ID and collision. The render worker uses its street-facing
edge, or the longest edge where it finds no parallel street, to align
the pitched tile roofs. The roof surface is swept across the true
outline and its holes. Roof pitches and eaves vary deterministically
within the mapped height envelope. The facade shader separates long
walls into 5–9 m colour and window runs. A short existing wall under
10 m forms one run. Short facets, complex contours or a depleted
triangle allowance use the existing roof with the facade treatment.
The offset between neighbouring roof bays approximates up to one
storey. The per-tile allowance limits additional roof and wall work.
PTT1 carries the resolved roof shape without its tag provenance. For
v10 rows without source tags, the planner treats qualifying roofs as an
appearance inference. A caller that includes an explicit roof shape
tag keeps the mapped roof.
The roof sweep runs at detail 1 or 2. Compact detail 0 uses the regular
roof solver with the same centre appearance classification.
Mapped glazing and explicitly modern materials remain authoritative.
Late-dated and specialised buildings keep their building types.
Contemporary and tower labels alone no longer infer a curtain wall in
the selected centres. This fixes the glazing inferred for Coimbra's
tile-roofed commercial buildings and for the Cubelo-Cisterna tower.

The six- and eight-pane sash uses metric glazing bars and a heavier
meeting rail, with a neutral frame and independent shutter paint.
Northern masonry uses granite surrounds. The Alentejo uses the
smaller six-pane layout. Angra uses a 17 cm nominal basalt plinth,
outer-corner quoins and narrow surrounds. A single entrance serves a
short Angra house even where the facade has several window runs.

Vila Real's primary wall in both reported crops belongs to way
`802212076`, Hospital da Luz, with a near-duplicate hospital outline
`854576224`. A bounded edge index catches partial overlaps and shared
walls across loaded owner tiles. It gives precedence to mapped height
and parts before comparing the top height and OSM ID. Lower-priority
overlapping faces move inwards by 6 cm per competing owner, capped at
18 cm. This separates the actual surfaces in the colour and depth
passes while retaining collision, height and building records.

### Interfaces

```js
historicCentreBays(archetype, material, { area, levels, era, year, estimated }) // boolean
historicCentresNearTile(zone, e, n, size, includeAppearance = false) // HistoricCentre[]
historicCentreLocation(style, tile, ring, candidates?) // { centre, cover, e, n } | undefined
historicCentreAppearance(building, tile, ring, area, candidates?, location?) // existing appearance, optional bays
townRoads(roads?) // spatial query (x, y) => segments | undefined
townRoof(ring, holes, roadsAt, ground, eave, top, seed, triangleLimit) // pitch with townBays | null
partyWallIndex(tile, buildings, neighbours?) // (building, a, b, bottom, top) => inset metres
```

`buildBuildings(tile, opts = {})`, `createBuildingMaterials(ctx)` and
the PTT1 schema retain their interfaces. The facade uses spare bits in
`aAppearance.y`, and the roofs use the current pitched tile batch.

### Verification

```powershell
node --test --test-concurrency=1 'test/buildings/**/*.js'
node test/buildings/town-centre-audit.mjs 56a5f8a --timings
node test/buildings/angra-cantaria-readback.mjs
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

In the Angra front-wall readback, 126,789 of 175,270 above-grade
ground-floor fragments (72.34%) use the ochre plaster, against 53,672
(30.62%) on `56a5f8a`. The probe renders the actual v10 facade
attributes on a normalised elevation, using the production shader in
ANGLE/D3D11. It measures the wall finish independently of direct sun,
street furniture, the church model and post-processing. The existing
curtain shader X4000 diagnostic appeared on both variants. The Vila
Real test checked nine vertically overlapping parallel wall pairs in
the owner tile, with none within 25 mm of coplanarity after the change.

The audit exercises 78 v10 L0 tiles across the 20 survey town windows at
High, detail 1, with decoded neighbours, and compares against `56a5f8a`.
It found 9,695 buildings with the facade break flag and 419 large shells
that changed from a flat roof batch to a pitched batch. The greatest
effective bay run was 10.00 m including unbroken walls just under 10 m.
Inferred curtain wall batches left the audited historic masks. The three
remaining in-mask curtain wall records are all mapped as glass in
Aveiro. The draw counts below are material submissions before culling.
The four national controls matched the baseline SHA-256 for their
building mesh buffers.

| Window | Triangles before → after | Draw batches before → after |
|---|---:|---:|
| 20 survey towns | 1,103,233 → 1,090,088 | 259 → 249 |
| Guimarães | 43,191 → 42,365 | 14 → 13 |
| Lamego | 20,194 → 19,963 | 14 → 13 |
| Coimbra Baixa | 94,682 → 90,509 | 16 → 16 |
| Angra | 40,341 → 40,779 | 15 → 14 |
| Baixa noon | 83,372 → 83,372 | 15 → 15 |
| Alfama golden | 42,852 → 42,852 | 8 → 8 |
| Boavista | 51,426 → 51,426 | 16 → 16 |
| Ribeira quay | 118,484 → 118,484 | 15 → 15 |

The maximum positive per-tile triangle change was 5.59% in Viana.
The paired timings below use 48 builds per variant of each v10 camera
tile, 10 warmups, alternating batch order, with decoded neighbours and
the infill stage omitted. These are elapsed and thread CPU times under
desktop load. A spatial road index replaces the initial per-edge scan,
and near-neighbour rejection reduces the party wall indexing cost.

| Owner tile | Wall p50 ms before → after | Wall p95 ms before → after | Mean thread CPU ms before → after |
|---|---:|---:|---:|
| Guimarães `0/0/-27/384` | 24.11 → 29.93 | 26.54 → 33.20 | 23.44 → 30.25 |
| Lamego `0/0/53/309` | 6.39 → 8.54 | 8.54 → 11.00 | 5.90 → 8.10 |
| Vila Real `0/0/63/353` | 24.99 → 33.33 | 29.02 → 44.58 | 23.38 → 33.25 |
| Funchal Sé `1/0/-20/-44` | 29.89 → 41.34 | 35.17 → 50.10 | 29.67 → 41.63 |
| Baixa `0/0/-172/-207` | 39.53 → 39.78 | 65.85 → 60.76 | 39.40 → 38.73 |
| Ribeira `0/0/-79/319` | 71.03 → 73.37 | 91.61 → 88.06 | 64.46 → 67.38 |

The Buildings suite passed 289 tests in 35.12 s. The later focused run
passed 18 tests in 1.61 s after the edge index optimisation. The two
isolated waterfront runs passed all seven tests in 124.44 and 131.02 s.
Wall p50 ratios against W181 were 0.896–1.021 and 0.960–1.025.

The requested serial repository run reported **2,732 passed, 3 failed
and 2 skipped** (2,737 total, 943.68 s). The dense Buildings benchmark
passed with a wall p50 ratio of 1.0184. The waterfront gate passed
with wall p50 ratios of 0.956–1.027. The run started before the final
appearance-only mask isolation and its additional regression test.
After that isolation, the combined Buildings and Ground street run
passed all 305 tests in 33.41 s. The v10 audit and Angra native readback
were also repeated successfully, and the 20 real-tile compatibility
builds across v5, v6, v7, v8 and v10 all emitted finite meshes and
in-bounds indices. The Tomar Node fixture still failed in isolation.

| Failing check outside the W261 paths | Evidence from the serial run |
|---|---|
| Landmark placement counts | 655 stored origins for 669 registry entries. |
| Landmark survey regeneration | Missing survey controls for 14 registry entries. |
| Tomar v8 paving overlap | Fewer than the required 100 exposed offset samples in the Node height-sampling fixture. |

### References

- Guimarães documents wooden frames and shutters, forged iron and clay tile
  masonry in the historic core. [Municipality of Guimarães, World Heritage record](https://www.cm-guimaraes.pt/municipio/patrimonio-mundial/candidaturas-unesco/2023-centro-historico-de-guimaraes-e-zona-de-couros-patrimonio-mundial)
- The inventory gives examples of white timber sashes with a subdivided
  glass grid and trim. [Municipal Hereditas inventory](https://hereditas.cm-guimaraes.pt/inweb/ficha.aspx?id=1067&ns=215000)
- The Angra guidance distinguishes local stone opening surrounds from
  rendered wall fields. [Azores heritage legislation, page 6](https://www.culturacores.azores.gov.pt/ficheiros/legislacao/2012928161524.pdf#page=6)
- Shape, use and position evidence uses the local v10 tiles and features-v4
  records, © OpenStreetMap contributors (ODbL).

### Integration requests

Capture High on v10 at the two corrected eye poses below and against the
original `tools/qa/cameras/towns-w33.json` references. The eye heights
are 1.74 m above the highest sampled rendered terrain or street facet at
the coordinates. Both have 5.5 m of plan clearance from mapped building
footprints. Use the existing aerials for the Guimarães and Lamego roofs
and the national Baixa, Alfama, Boavista and Ribeira poses as controls.

```json
[
  {"name":"angra-cantaria-w261","lat":38.6544673,"lon":-27.2185975,"h":17.195,"yaw":-1.7621,"pitch":0.08,"time":15,"wait":25,"mode":"fly","date":"2026-06-21"},
  {"name":"vila-real-hospital-w261","lat":41.2958976,"lon":-7.7464032,"h":430.605,"yaw":1.68,"pitch":0.08,"time":15,"wait":25,"mode":"fly","date":"2026-06-21"}
]
```

The blue volumes behind the Angra house belong to the separate
`misericordia-de-angra` landmark replacement (source way `864657082`).
The landmark modeller places windows on the principal facade; the
side and rear volumes in the reported view need openings on their own
walls. The Islands Landmarks owner can add them to the
`angra-misericordia` design in `client/landmarks/ilhas/wave4-buildings.js`.
Keep its claim and pale blue material palette and replay the original
`angra-praca-velha-eye2` pose. W261 requires no rebake.

### Enum requests

None.

## Wave 30 (W261), round 2

### Guimarães roof

Rays through the foreground of the supplied aerial land on OSM way
`257149957`, the 12,621.53 m² terraced footprint in v10 tile
`0/0/-27/385`. It has 88 contour vertices. The courts seen in the
capture are indentations in that contour. The way has no separate
inner rings or building parts. Its two-storey, untagged appearance was
already eligible in round 1. The 1,275-triangle roof-and-wall proposal
exceeded the ordinary allowance and fell back to a single shallow pitch.
The mesh key alone reported this fallback as a pitched roof.

Large, articulated mapped terraces now use a separate tile allowance.
In their sweep, a contour event in another courtyard arm no longer
cuts through a continuous strip on the same roof plane. This fits 30
roof bays into 1,064 triangles, including the raised walls. The 404
pitched roof faces cover the same surveyed area and follow the open
courtyard boundaries. The owner tile adds 721 triangles (+5.60%), and
the four-tile Guimarães window keeps its 13 material submissions.

### Funchal build

The detail-1 base job in dense island cores keeps the regional facade
variation, the party-wall separation and the ordinary pitched
silhouettes. At more than 4,096 outline vertices, only large mapped
terraces get the additional physical roof sweep. The higher-detail
path can still build ordinary roof bays. The Funchal Sé tile has 4,298
outline vertices, and the four-tile window drops 117 triangles while
retaining 14 material batches.

The general build also reuses cleaned outlines within the job. The
edge index limits candidate tests by bearing, retaining the 25 mm
collinearity test. Roof clipping keeps an input contour when the
whole contour passes a clip plane. Trim validation tests nested
contours, and the allocator sizes dense roof and facade buffers from
the mapped vertex count. All preparation is local to one build.

The paired Funchal benchmark alternated batches of four on the same
decoded v10 owner tile and neighbours from the survey. It compared 128
builds per variant after 24 warmups, without the separate infill phase.
The reference was the archived client and shared modules from
`6f4aea3`. The quiet run restricted the benchmark child to logical
CPUs 12 and 13 (Windows affinity mask 12288). Their measured external
occupancy was 6.3% during the comparison, and the whole desktop was
16.3% busy excluding this process.

| Metric | `6f4aea3` | Round 2 | Change |
|---|---:|---:|---:|
| Wall median | 13.868 ms | 14.446 ms | +4.2% |
| Wall p95 | 21.925 ms | 28.341 ms | +29.3% |
| Mean thread CPU | 13.773 ms | 14.539 ms | +5.6% |

### Verification

```powershell
node test/buildings/town-centre-audit.mjs 8d55bda
node test/buildings/funchal-budget.mjs 6f4aea3 --assert-budget
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The v10 Lagos, Vila Real and Angra mesh buffers match the round 1 hashes.
Baixa, Alfama, Ribeira and Boavista also match round 1. The Vila Real
fixture still finds nine overlapping parallel wall pairs and zero
coplanar pairs. The Guimarães regression checks the actual roofs in the
owner tile, including the surveyed area, ridge slopes in both
directions and open courts.

The Buildings suite passed all 291 tests in 34.00 s. Both isolated
waterfront runs passed all seven tests in 108.47 s and 124.54 s. The
paired wall p50 ratios against W181 were 0.964–1.046 and 0.933–1.054.

The full serial run reported **2,757 passed, 2 failed and 2 skipped**
(2,761 total, 1,046.49 s). The dense Buildings benchmark passed with a
wall p50 ratio of 0.9731 and thread CPU ratio of 1.0349. Both failures
report the same Ground waterfront budget check at Ribeira (the subtest
and its parent), with wall p50 ratio 1.062 against the 1.055 limit and
thread CPU ratio 1.048. Ribeira passed in both isolated runs.

### Integration requests

Use the existing `guimaraes-oliveira-air` pose in
`tools/qa/cameras/towns-w33.json` and inspect the same foreground crop
as in `logs/w8-evidence/jp-guimaraes-oliveira-air.png`. Integrated visual
confirmation remains pending. The published v10 tile is sufficient.

### Enum requests

None.

## Wave 30 (W269)

### Schist village materials

The Piódão aerial mixed seeded red clay roofs with the older Beira
stone-slab option. The walls could use broad generic quoins, cornices
and surrounds. The Buildings pass now pairs thin dry-stone courses,
small recessed casements and plank doors with the local roof covering.
The Piódão timber palette favours blue. The other villages use brown.
The slate palette is dark, warm grey. Slabs have staggered side joints,
uneven laps and a fine cleft texture. The filter fades those details to
the base colour as the pixel footprint grows.

Ten circles, anchored to local features-v4 OSM place nodes, identify the
historic building clusters. The geographic mask and existing Beira
schist style both apply. In the table, the percentages are deterministic
fallback weights for eligible untagged pitched roofs. They are visual
inferences. Piódão and Fajão have documented slate roofs. The Talasnal
and Candal heritage inventories describe a predominance of curved clay
tiles, so the Lousã villages retain a majority clay finish with slate
on a subset of houses. Foz d'Égua, Gondramaz and Janeiro de Baixo use
local mixed defaults where the sources do not establish a roof count.

| Village | OSM place node | Radius (m) | Slate fallback |
|---|---:|---:|---:|
| Piódão | 907022125 | 200 | 100% |
| Talasnal | 1109449980 | 125 | 35% |
| Candal | 1444905041 | 115 | 25% |
| Casal Novo | 252862774 | 105 | 30% |
| Chiqueiro | 1444903676 | 100 | 30% |
| Cerdeira | 1444880978 | 115 | 30% |
| Gondramaz | 428749866 | 115 | 30% |
| Fajão | 5638408706 | 160 | 100% |
| Foz d'Égua | 1961270588 | 130 | 85% |
| Janeiro de Baixo | 1686123028 | 175 | 35% |

This is a worker-side appearance choice for small traditional houses and
outbuildings of up to three storeys, including generated infill. Mapped
wall finishes and roof colours take precedence where available. Dates
from 1960, specialised buildings, landmark models and raised parts keep
their existing treatment. Explicit flat roofs keep their shape. Untagged or undated
records can only be classified from their tile metadata and the
settlement context. An existing pitched solver preserves the height
envelope and courts on non-convex footprints. Compact L1 keeps the
slate and stone base colours. The L2 mass blocks remain coarse.

### Interfaces and verification

`buildBuildings(tile, opts = {})` and `createBuildingMaterials(ctx)`
retain their signatures. The worker's `schistVillagesNearTile(tile)`
returns nearby village masks. `schistVillageFinish(building, tile, ring,
area, candidates, era, shape, seed)` returns
`{ profile, slate, canal, roof } | undefined`. The detail-1/2 surface
uses the existing pitched and facade batches, with bit 64 of
`aRoofDetail` and two appended facade profile rows. Both shaders reuse
their existing attributes, samplers and material submissions. Appending
the rows preserves the historic-city profile indices.

```powershell
node test/buildings/schist-village-audit.mjs 97b9e72
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

In the High detail-1 v10 owner builds below, each comparison uses the
same decoded tile, decoded neighbours and infill plan. The roof
denominator is generic buildings with a pitched submission. The area
share is plan-projected area of their upward roof faces, with stacks
excluded. Bespoke landmark models are outside the building batches.

| v10 owner | Slate by roof count before → after | Slate by area | Dry-stone wall buildings | Triangles | Batches |
|---|---:|---:|---:|---:|---:|
| Piódão `0/0/51/121` | 43/89 → 89/91 | 48.23% → 99.61% | 0 → 89 | 1,497 → 1,471 | 3 → 2 |
| Talasnal `0/0/-16/91` | 11/31 → 12/31 | 34.69% → 38.08% | 0 → 31 | 511 → 511 | 3 → 3 |

Piódão's mapped-only slate count was 5/8 → 8/10. Talasnal's was
0/3 → 1/3. Across 80 warm builds per variant, measured wall p50/p95
was 1.163/2.222 → 1.251/2.326 ms in Piódão and
0.385/0.738 → 0.432/0.797 ms in Talasnal under desktop load. Both
are within the 40 ms budget. Thread CPU readings for these short
batches were below the resolution of the Windows timer. The payloads
were 211,212 → 211,719 bytes and 73,303 → 73,303 bytes, respectively.

Eighteen v10 tiles across Monsanto, Sortelha, Belmonte, Castelo Rodrigo,
Monsaraz and Évora produced identical building buffers at details 0,
1 and 2. Ten compatibility builds, the owner tile at Piódão and
Talasnal from v5–v8 and v10, emitted finite positions, in-range indices
and the slate surface. The Building suite passed 294/294 (28.14 s).
All ten v10 village windows emitted at least one dry-stone facade and
one slate roof through the worker's landmark and rural-style inputs.
At Chiqueiro and Gondramaz the sampled slate roofs are infill, because
the sampled mapped houses draw the local clay fallback.

The first isolated Ground waterfront run passed five tests and failed
two (the Cais do Sodré subtest and its parent) in 86.55 s. There the
paired wall ratio was 1.056 against a 1.055 limit, with CPU ratio 1.090.
The second passed all seven tests in 104.97 s. Its wall ratios were
0.949–1.022, including 1.004 at Cais do Sodré. The benchmark builds
Ground terrain, roads and areas without the Buildings pass.
The dense Buildings gate in the serial suite passed against `3c81b0d`
with paired wall and CPU ratios of 0.9489 and 0.9432. The candidate's
wall p50/p95 were 13.95/20.15 ms over 128 builds. The serial waterfront
gate passed with wall ratios of 0.924–1.019.
The full serial run finished in 803.01 s with 2,769 passed, zero
failed and two skipped (the raw Copernicus TIFF fixtures are absent).

The W223 native readback harness, fed the three poses below and their
v10 building meshes with infill, compiled and rendered the candidate
in ANGLE/D3D11 on an RTX 5080. Compared with `97b9e72`, 240,884 facade
pixels changed in the Piódão eye view and 158,796 in the Talasnal eye
view. In the Piódão aerial, 35,766 pitched-roof pixels changed. The
Baixa control matched every RGB pixel. Its paired fixture held 40
draws and measured GPU p50 0.1652 → 0.1671 ms (120 queries per build).
The glass shader emitted the existing X4000 warning in both versions.
This fixture isolates the Buildings materials and meshes from the
game's terrain, lighting and post-processing.

### References

- Piódão's schist, black slate and blue timber are documented by
  [Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/piodao)
  and the [municipality's rehabilitation plan](https://www.cm-arganil.pt/wp-content/uploads/2021/10/R01.Relatorio_PERU_ORU_Piodao.pdf#page=26).
- The national heritage inventory records two-storey schist houses and
  curved tiles in [Talasnal](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=19365922)
  and [Candal](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=19365734).
  The [Lousã municipal classification](https://cm-lousa.pt/autarquia-da-lousa-aprovou-conclusao-do-processo-classificacao-das-aldeias-do-xisto-do-concelho-conjuntos-interesse-municipal/)
  covers the five surveyed Lousã villages.
- [Turismo Região de Coimbra, Fajão](https://visitregiaodecoimbra.pt/roteiros-de-3-dias/pampilhosa-da-serra/aldeia-do-xisto-de-fajao/)
  describes schist walls, timber openings and slate roofs. Its
  [Janeiro de Baixo guide](https://visitregiaodecoimbra.pt/roteiros-de-3-dias/pampilhosa-da-serra/aldeia-do-xisto-de-janeiro-de-baixo/)
  and the [Arganil heritage route](https://www.cm-arganil.pt/evento/visitarganil-a-caminhar-pelos-povos-das-ribeiras-de-piodam-pr2-agn/)
  establish the local stone traditions. Site anchors and the render
  fixtures use local OpenStreetMap data (© contributors, ODbL).

### Integration requests

The current published v10 tiles suffice for W269.
Replay the following poses in High. Ground, road, area and building
mesh probes place the eyes 1.77 m above the highest sampled ground
surface. Plan clearance to mapped and infill building footprints is
8.39 m at Piódão and 8.69 m at Talasnal. Centre rays hit dry-stone
facades of OSM ways `1095158253` (8.60 m) and `973176708` (9.02 m).
The aerial is 110 m over the rendered terrain and hits a slate roof
near frame centre. The original north-west aerial aimed mostly at
the opposite slope. Visual verification in the integrated client is pending.

```json
[
  {"name":"piodao-w269-eye","lat":40.22924231,"lon":-7.82500149,"h":683.779,"yaw":2.90028,"pitch":0.175,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"talasnal-w269-eye","lat":40.0919064,"lon":-8.22583794,"h":508.694,"yaw":2.73398,"pitch":0.175,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"piodao-w269-air","lat":40.22898966,"lon":-7.82566642,"h":783.697,"yaw":-0.86194,"pitch":-0.75,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 38 (W283)

### Round 1 canopy implementation

The L0 building worker places square columns under `ARCH.ROOF_ONLY` records.
It uses the original eave fascia and downward-facing deck as the contact
surface. Each column has four side faces, uses the roof's own material batch,
and adds eight triangles. Pitched-roof batches mark the columns as solid trim
so their sides receive no tile-course pattern. The near facade still exits
before window emission for `ROOF_ONLY`. The far facade keeps `noLights`.

Convex corners use a small inward setback so the full section fits under the
soffit. Edge intervals are up to 4 m for masonry, timber and small carports,
6 m for generic metal shelters, or 8 m for fuel station decks. Interior grid
points are considered only where both spans between the perimeter rows are
over 12 m. Columns stay out of courtyard holes. Their bases follow individual
faceted terrain samples. The worker considers neighbouring L0 tiles for
cross-boundary ground, walls, mapped carriageways and road areas. A wall within
0.5 m of the candidate roof edge can carry that edge when it reaches the deck.
A part contained in a wall-bearing footprint uses that parent for support.
The nearest tile edge supplies grade when the adjacent tile is unavailable.

The planner prefers the supplied fuel, carport, wall and roof material tags
and uses a stable building seed to choose section and colour. PTT1 v10 keeps
`ROOF_ONLY`, roof shape, wall material, era where available, and `PT.FUEL`
points. It omits free-form tags and parent IDs. For decoded tiles, a flat deck
over a mapped fuel point or a nearby fuel point and sufficient clearance uses
the light grey steel style. Low flat decks use the carport style. Tile roofs
generally use the masonry palette. The planner infers wall-bearing parent
footprints from containment and elevation. The dimensions are procedural.
For example, the two Aveiras decks keep the baked 3.28 m nominal underside
offset even though a full-size petrol forecourt may have a taller clearance.
L1 uses the existing simplified roof-only representation.

`canopySupportPlanner(tile, neighbours = [], ownerBuildings = tile.buildings ?? [])`
returns `(building, outer, holes, underside) => posts`, where `outer` is a
clean counter-clockwise ring, `holes` are clockwise rings, and `underside` is
the fascia bottom in metres ASL. Each post is
`{ x, y, base, top, ux, uy, width, color }` in tile-local metres, with `base`
and `top` in metres ASL. `buildBuildings(tile, opts = {})` accepts the optional
`opts.onCanopySupports(building, posts, { key, firstVertex, endVertex, firstIndex, endIndex })`
observer. The mesh offsets are half-open and identify the emitted range.

### Faro and Corvo

- **Faro, OSM ways `433056356` and `182814167`, tile `0/0/34/-576`.** The
  left-hand face is the flank of the Sé's medieval belfry. The tower way is
  tagged `building=yes`, `historic=tower`, `man_made=tower`,
  `tower:type=bell_tower` and `name=Igreja da Sé tower`. The decoded fallback
  is `TERRACED_HOUSE`, `AUTO`, two heuristic levels and 7.60 m. The adjacent
  `building=cathedral` way is `CHURCH`, `PLASTER`, and 10.90 m estimated.
  Both records carry `LANDMARK`. The live client inserts the surveyed
  `se-de-faro` model, whose belfry is modelled to 21 m with lioz. At pixel
  `(180, 400)` and `(180, 435)`, the 67° camera rays enter its local x flank
  about 71 m from the eye at roughly 17 m and 12 m above the landmark base.
  The arch and upper openings are model geometry. `faroCathedral` puts its
  two upper openings on local `z1`, while the shot sees the outer side of
  the box. A generic storey grid would misrepresent the belfry.
  [Sé de Faro heritage inventory](https://sedefaro.pt/patrimonio/).
- **Corvo, OSM way `1304102904`, tile `2/0/6/26`.** The 67° camera rays
  through the grey tower at `(567, 304)` and `(577, 304)` hit the way tagged
  `aeroway=tower`, `building=tower`. The decoded `TOWER` uses `AUTO`, five
  estimated levels and 18.00 m because the source has no measured levels
  or height. The worker resolves the façade to `GLASS` and the contemporary
  profile, and both faces submit through `bld.glass`. The visible bands are
  the curtain-wall path. The regional airport operator documents use of
  the tower for AFIS. Retain the specialist volume without a residential
  aperture grid. Any more faithful cab and shaft would be a tower model.
  [SATA Gestão de Aeródromos, 2020 report](https://portal.azores.gov.pt/documents/36626/729805/SATA%2BGA%2BRC%2B2020.pdf/98844e5b-93c0-709c-3a13-e9cadaf5e6d4?t=1627401511597#page=36).

The facade and height paths for both volumes carry through unchanged. The
number of decoded buildings whose opening rules change nationally is zero.

### Round 1 validation and replay

```powershell
node test/buildings/canopy-audit.mjs a6f3e55 --timings
node test/buildings/town-centre-audit.mjs 8d55bda
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The 16 emitted Cais Herculano supports use a 0.42 m square section. Their
terrain samples range from 8.14 to 13.66 m ASL, all meeting the original
14.20 m ASL soffit. Rays to the emitted High L0 terrain triangles found
less than 0.001 cm of centre-foot separation across all 16 posts and all
seven posts under the northbound Aveiras canopy. Automated checks cover
four grounded corners, both roof batches, contact heights, part suppression,
a cross-tile road, a road area, a courtyard, interior spans and emissive
bay suppression. The five existing city digest tests keep their original
hashes by removing only the traced new post ranges before comparing. This
checks the existing walls, roof shell and appearance data. Albufeira's L0
tile also builds 16 posts with finite buffers and in-range indices on v5,
v6, v7, v8 and v10.

The audit built 50 decoded v10 L0 tiles around the five controls (650 m
query radius, tile-rounded bounds, with an adjacent halo). High and detail 1
match the streamed near-building batch. The comparison fixes the decoded
inputs, including neighbouring tiles, and omits synthetic infill. Removing
the new ranges yields byte-identical mesh payloads in all 50 tiles.

| Site | Tiles | Roof-only records / supported | Posts | Max roofs / posts in one tile | Added triangles | Extra draws | Extra bytes |
|---|---:|---:|---:|---:|---:|---:|---:|
| Albufeira, Cais Herculano | 8 | 5 / 5 | 92 | 2 / 43 | 736 | 0 | 42,880 |
| Lisbon, Baixa | 9 | 21 / 20 | 549 | 5 / 354 | 4,392 | 0 | 228,384 |
| Lisbon, Parque das Nações | 12 | 21 / 14 | 384 | 8 / 171 | 3,072 | 0 | 159,744 |
| Porto, Ribeira | 9 | 52 / 41 | 337 | 17 / 151 | 2,696 | 0 | 141,632 |
| A1, Aveiras | 12 | 2 / 2 | 21 | 2 / 21 | 168 | 0 | 8,736 |

Paired builds on the highest-post tile per control used 16 warmups and
96 measured builds per variant, alternating batches in a single process
under desktop and test load. Times are milliseconds. Small batches can read
zero thread CPU at the Windows timer resolution.

| Tile | Wall p50/p95 before → after | Wall ratios | Thread CPU batch p50/p95 before → after | Mean CPU ratio |
|---|---:|---:|---:|---:|
| Albufeira `0/0/-20/-560` | 4.416/6.723 → 4.915/9.780 | 1.113/1.455 | 4.000/5.875 → 3.875/5.875 | 1.064 |
| Baixa `0/0/-173/-208` | 7.956/14.946 → 11.853/20.969 | 1.490/1.403 | 5.875/7.875 → 9.750/13.625 | 1.492 |
| Parque das Nações `0/0/-163/-194` | 0.757/1.480 → 1.773/2.689 | 2.342/1.817 | 0.000/2.000 → 1.875/4.000 | 5.844 |
| Ribeira `0/0/-79/320` | 133.653/181.164 → 143.580/183.967 | 1.074/1.015 | 119.125/140.625 → 127.000/136.625 | 1.041 |
| Aveiras `0/0/-131/-118` | 0.146/0.202 → 0.334/0.459 | 2.283/2.276 | 0.000/1.875 → 0.000/2.000 | 2.133 |

The long shelters and platform sheds dominate the new cost. One 6,788 m²
shelter accounts for 335 of the 354 posts in the busiest Baixa tile. The
Ribeira owner tile already exceeds 40 ms on the pre-W283 code. The W261
town-centre audit keeps its 8% guard on the geometry W261 changes, using
traced post indices to account for the added geometry independently. It
reports the full ratios and checks draw count and the combined L0 triangle
budget. Across 26 windows, the largest raw tile increase is 22.7% in the
Baixa. The sparse Faro control adds 528 triangles in one tile, from 3,618
to 4,146. Both keep their draw counts. The 1,500-building synthetic gate
passed in the integration run at 31,616 triangles and four groups, with
wall p50 ratio 1.0133 and mean thread CPU ratio 0.9740 versus `3c81b0d`.
The later isolated benchmark gate passed at ratios 0.9721 and 0.9631.

Funchal's separate historical gate against `6f4aea3` measured wall p50
ratios of 1.139 and 1.112 at 92.5% and 75.7% external host occupancy, above
its 1.10 guard. The direct pair against pre-W283 `a6f3e55` at 78.8% external
occupancy was 23.501 → 23.998 ms at wall p50 (1.021), 30.969 → 33.541 ms at
wall p95, and 22.469 → 23.070 ms in mean thread CPU (1.027). This quantifies
the additional cost separately from the older baseline comparison. After
the serial suite, one more paired comparison in a single process measured
1.102 for the pre-W283 tree versus `6f4aea3` and 1.113 for W283 versus
`6f4aea3`. W283 versus the pre-W283 tree was 1.037 at wall p50, 0.957 at wall
p95, and 1.012 in mean thread CPU. The historical 1.10 guard already missed
on the starting revision in that run.

Both isolated Ground waterfront runs passed all seven tests in 110.07 s
and 121.93 s. Their paired wall p50 ratios were 0.943–1.030 and 0.943–1.011
against `a7d71b8`. The serial waterfront pass measured 0.980–1.039.
The final Buildings-only run passed 300 of 300 tests in 35.19 s.
The serial integration run had 2,885 passes, two failures and two skips in
1,111.62 s. The skips were the absent raw Copernicus TIFFs. Both failures
were outside Buildings. `test/landmarks/placement-audit.test.js` found 680
survey rows for 687 registry entries. `test/landmarks/survey-generation.test.js`
reported seven missing controls for the concurrent W286 and W287 landmarks.
The final Buildings-only run includes the later canopy planner optimization
and the additional fascia lighting regression.

Use the five poses in `tools/qa/cameras/wave29-W283.json` at High. Faro and
Corvo use the post-snap HUD coordinates and decoded ground plus 40 m from
the reference captures. The new eye-height shot looks at the northbound
Galp canopy `207121194` from 1.7 m above the terrain, 29 m away.
[Brisa, Aveiras service area](https://www.brisaconcessao.pt/pt/clientes/areas-de-servico/a1/area-de-servico-de-aveiras-sentido-porto-lisboa).
Integrated browser replay is pending.

### Round 2 canopy layout

Decks of at least 500 m² and untagged elongated canopies at least 24 m long,
up to 24 m across and at least three times as long as wide now use structural
rows. A station along the long axis intersects the plan and breaks it into
covered spans. A span up to 12 m gets a medial column, and spans between 12 m
and 24 m get columns at their quarter points. Wider spans use additional rows.
Station spacing targets 12 m and is even along each deck. The comb at Cais do
Sodré gets independent rows under its arms. Convex corner supports take
priority where terrain and public space clearance permit. Shallow survey
kinks along a long straight edge do not qualify as corners.

The structural post allowance is the greater of the net deck area divided by
60 m² and four corner slots plus one slot per nominal 12 m of length, rounded
up. The length allowance gives narrow decks a complete medial row. Accepted
corner supports can raise the allowance on an articulated outline. When the
allowance cuts the number of row candidates, the planner thins the stations
evenly over the deck. Large decks use steel or concrete sections unless the
roof is explicitly tiled. Small tiled shelters and explicit small carports
keep their existing profiles. Cais Herculano retains all 16 columns.

A round-one sampled profile over the three timing tiles spent 128 self
samples in context preparation, 81 in contour proximity, 67 in perimeter
placement, 35 in carriageway probes and seven in ground sampling (975 total
profile samples). Round two derives each obstacle shortlist from the roof
bounds. Building and road rings first pass one-axis rejection tests, and
roads, road areas and fuel points use the bounds of their owning tiles.
The planner reuses the owner's sampler and creates a neighbour sampler on
the first matching cross-boundary probe. The regular building pass also
defers neighbour sampler creation until a cross-boundary yard probe. A
temporary 2 m grid checks separation on structural decks with a bounded
neighbourhood lookup. Consecutive candidates try the most recently matched
wall or road first. At Oriente, 66 candidates that hit a wall previously
triggered carriageway scans alongside the handful of accepted candidates.
An instrumented build of the 9,443 m² canopy counted 1,862 segment tests and
zero carriageway matches before this reordering. All context and placement
data live for one tile build. The emitter reserves the complete post range
and quantises flat-roof normals once per side orientation. The original roof
mesh and the `onCanopySupports` range observer retain their contracts.

The optional fourth argument to `canopySupportPlanner` is `ownerSample`,
the existing terrain sampler for the owner tile. Tests cover rotated single-
and double-row decks, spacing, net area with voids, corner coverage,
carriageway and wall clearance, exact Cais Herculano count, and the five
pre-W283 mesh digests with their post spans removed.

| v10 control | Roof-only records | Round 1 → round 2 posts | Round 2 maximum posts in one tile | Round 2 triangles |
|---|---:|---:|---:|---:|
| Albufeira, Cais Herculano | 5 | 92 → 47 | 16 | 376 |
| Lisbon, Baixa | 21 | 549 → 277 | 114 | 2,216 |
| Lisbon, Parque das Nações | 21 | 384 → 145 | 70 | 1,160 |
| Porto, Ribeira | 52 | 337 → 243 | 82 | 1,944 |
| A1, Aveiras | 2 | 21 → 18 | 18 | 144 |

The 6,788 m² Baixa canopy, way `636622045`, goes from 335 to 85 posts.
The round-two Baixa maximum is 114 posts in `0/0/-172/-206`, compared with
the round-one maximum of 354 in `0/0/-173/-208`. Across the same 50 tiles,
the total drops from 1,383 to 730 posts. There are zero extra draws and the
other payload bytes match the pre-W283 reference after removing post ranges.

Extended pairs against `a6f3e55` use 32 warmups and 384 builds per variant,
with alternating eight-build batches in one process. Both round-one timing
tiles and the new maximum-post tiles were measured. External host load
excludes the benchmark process. Times are milliseconds.

| Tile | Wall p50 before → after | Wall p50 ratio | Wall p95 before → after | External host load |
|---|---:|---:|---:|---:|
| Baixa, round-one control `0/0/-173/-208` | 5.347 → 6.077 | **1.136** | 6.893 → 8.109 | 63.2% |
| Baixa, new maximum `0/0/-172/-206` | 10.318 → 11.386 | 1.104 | 12.680 → 17.364 | 57.1% |
| Parque das Nações, round-one control `0/0/-163/-194` | 0.619 → 0.796 | **1.285** | 0.732 → 0.985 | 43.3% |
| Parque das Nações, new maximum `0/0/-164/-194` | 4.242 → 4.976 | 1.173 | 5.166 → 6.181 | 53.1% |

The 96-build audit measured 1.153 for the original Baixa tile and 1.230 for
the original Parque tile, with external host loads of 34.9% and 38.4%.
The longer run meets both wall p50 targets. The short Baixa run exceeds
its target by 0.003. Windows thread-CPU batches are too short on the Parque
control for a stable CPU ratio. At Aveiras, the same short audit measured
0.166 → 0.315 ms at wall p50 (1.891) with 49.7% external host occupancy.
The full Buildings test command passed
all 302 tests in 28.62 s. The W261 town-centre audit passed all 26 windows.
Round-two changes are confined to Buildings and its tests.

```powershell
node --test --test-concurrency=1 'test/buildings/**/*.js'
node test/buildings/canopy-audit.mjs a6f3e55 --timings
node test/buildings/canopy-audit.mjs a6f3e55 --timings=Lisbon --pairs=48
node test/buildings/town-centre-audit.mjs 8d55bda
```

### Integration requests

- `client/engine/collision.js:78`, `buildingColliders`: add the post quadrilaterals
  as separate colliders with `baseZ = post.base` and `topZ = post.top`. Keep
  the existing elevated roof collider at line 88 so the rest of the covered
  floor stays walkable. `client/workers/tile-worker.js:180`, `buildTilePayload`,
  can collect the existing `onCanopySupports` records alongside `onArcades`
  and pass them through `packedColliders` at line 156. The current columns
  are visual geometry and walk/drive can intersect them.
- `client/decor/sites.js:94` already suppresses facade-derived placements for
  roofs, which is correct for an open canopy. Any future furniture exclusion
  can use the post footprints. Decoration currently receives no support
  information.
- The published v10 tiles suffice for this change. Carrying exact subtype,
  material and parent links in a future bake would replace the v10 inference
  at those sites. No cells need rebaking for this patch.

### Enum requests

None.

## Wave 38 (W284)

### Northern town facades

The v10 bake places Póvoa de Varzim in `MINHO_GRANITE`. Within 300 m of the
survey point, 718 terraced and 32 detached low-rise buildings carried
`MAT.AUTO` and an unspecified era. All 750 used the Minho farmhouse profile
and exposed granite. The W261 centre masks miss Póvoa. Vila do Conde and
Esposende exhibited the same selection.

The worker now uses the existing Minho street-house profiles in eligible
northern urban fabric. Reused features include lime render, granite surrounds,
quoins, cornices and plinths, taller sash windows, iron balcony guards and
occasional timber *sacadas*. The selection preserves the originating building
archetype and height, the roof solver and coverings, openings owned by W261,
and mapped finishes. The effective street-house profile comes from either the
W159 settlement rank, the W174 city anchors, a coastal town catchment or the
W171 dense-street evidence on built-up land. City and town anchor reaches are
1,200 m and 600 m. The existing 300 m rank-zero reach keeps the village
profiles. At locations without an anchor or coastal catchment, the footprint
must land on built-up or plaza cover and meet the W171 street-evidence and
45% coverage criteria. Different landcover resolutions can affect this
last fallback near a boundary.

The coastal selection reuses the industrial stencil and press-relief family
from the Decor atlas. It includes Póvoa de Varzim, Vila do Conde, Esposende,
the outskirts of the Viana centre masks, Caminha, Matosinhos, Leça da Palmeira
and Espinho. For adaptive `AUTO` walls, the existing urban palette gives 15%
of seeds to stone. In Póvoa and Vila do Conde the non-stone seeds have a 37%
chance of ceramic cladding, about 31% overall before mapped overrides. The
other coastal catchments use 31–35% of non-stone seeds, inland Minho uses the
existing profile's 15%, and interior Beira and Trás-os-Montes use 5%. The
probabilities are procedural estimates chosen to make render the majority
and ceramic a visible minority. The inventories establish the materials and
motifs. They do not give a census of residential wall finishes.

The L0 and L1 builders use the same seed and motif choice. Compact detail
encodes a representative solid colour for the selected industrial motif.
Eligibility covers domestic buildings of 24–500 m² and one to four storeys.
Dates from 1960, known named variants, apartment and contemporary
archetypes, and specialist records keep their existing appearance paths.
Undated, untagged footprints depend on their baked attributes and location.

### Sources

- Póvoa's parish itinerary records nineteenth-century tiles sourced from
  Porto, residential panels with granite surrounds, and surviving motifs
  at Rua da Junqueira. The local urban inventory and the municipal design
  regulation document granite, forged iron and ceramic facing.
  [Parish tile itinerary](https://www.jfpvarzim.pt/freguesia/trilhos/2-roteiro_pov_azulejos_na_cidade),
  [urban inventory](https://www.povoabeirizargivai.pt/index.php/patrimonio/),
  [municipal regulation](https://diariodarepublica.pt/dr/detalhe/regulamento/1180-2022-204991666).
- Vila do Conde and Viana document residential patterned facades. Viana's
  inventory includes stamped and relief work outside the earlier town
  enclosure. Esposende's historic core survey identifies the central streets
  and light rendered frontages. The Caminha route and Matosinhos–Leça
  rehabilitation plan support historic catchments. Espinho's archive records
  both patterned wall cladding and floral friezes.
  [Vila do Conde tile itinerary](https://www.nauticalportugal.com/estacoesnauticasdeportugal/uploads/writer_file/document/1108/roteiro_do_azulejo_pt.pdf#page=2),
  [Viana tile itinerary](https://www.cm-viana-castelo.pt/cmvianadocastelo/uploads/document/file/4345/roteiro_do_azulejo__pt_en.pdf#page=17),
  [Esposende intermunicipal survey](https://www.gac.cim-altominho.pt/fotos/editor2/gac/relatorio2_diagnosticosdasareasintervencao.pdf#page=28),
  [Caminha historic streets](https://altominho.pt/pt/visitar/patrimonio/patrimonio-de-caminha/),
  [Matosinhos–Leça plan](https://www.matosinhos.pt/cmmatosinhos2020/uploads/document/file/5894/PERU_ML_RelFinal_revFinal_dez2016.pdf),
  [Espinho municipal archive](https://ame-arquivomunicipalespinho.blogspot.com/2009/06/arte-nova-conferencia-dia-9-e-passeio.html).
- Viseu's facade survey, the Guarda planning inventory, the Chaves master
  plan and the Bragança building survey describe painted or lime-rendered
  masonry, granite detail and surviving exposed stone. The rural contrast
  is documented for Soajo and its surrounding mountain settlements.
  [Viseu survey](https://www.viseupatrimonio.pt/fachadas-comentario.php),
  [Guarda inventory](https://diariodarepublica.pt/dr/detalhe/declaracao/88-2021-168686871),
  [Chaves master plan](https://www.chaves.pt/uploads/document/file/364/MASTERPLAN_CENTRO_HISTORICO_CHAVES.pdf#page=16),
  [Bragança survey](https://bibliotecadigital.ipb.pt/bitstream/10198/1381/1/2004_Luso_Lourenco.pdf#page=2),
  [Soajo field study](https://ler.letras.up.pt/uploads/ficheiros/17340.pdf#page=115).

### Interfaces

`northernTownContext(tile)` returns
`(building, ring, area, era) => { profile, tileProbability } | undefined`
for mainland tiles. The ring is the builder's cleaned outline in tile-local
metres. A zero area requests measurement from that ring. The closure lazily
builds the ranked shortlist and, where needed, the existing density query.
`selectAzulejo(profile, seed, material, arch, probability?)` defaults to the
profile's existing tile share. `industrialTileColor(motif)` maps the one-based
atlas index to a compact sRGB swatch or returns `undefined`.

### Decoded v10 audit

The audit counts emitted facades on mapped domestic buildings of one to four
storeys with centres inside each radius. The material columns describe the
rendered wall field. Legacy fields with a full ceramic motif count as
azulejo. Building counts stayed constant within each sample. The acceptance
band is under 23% bare granite and 25–40% azulejo in the Póvoa and Vila do
Conde samples.

| Sample (radius) | Houses | Granite before → after | Render before → after | Azulejo before → after | Other walls before → after | Tiled share before → after |
|---|---:|---:|---:|---:|---|---:|
| Póvoa de Varzim (300 m) | 750 | 750 → 131 | 0 → 376 | 0 → 243 | 0 | 0 → 32.4% |
| Vila do Conde (250 m) | 384 | 383 → 60 | 0 → 214 | 0 → 109 | 1 brick → 1 | 0 → 28.4% |
| Esposende (280 m) | 60 | 60 → 11 | 0 → 31 | 0 → 18 | 0 | 0 → 30.0% |
| Viana, Rua de Aveiro (120 m) | 17 | 17 → 7 | 0 → 4 | 0 → 6 | 0 | 0 → 35.3% |
| Barcelos (300 m) | 50 | 26 → 16 | 20 → 29 | 4 → 5 | 0 | 8.0 → 10.0% |
| Braga, eastern streets (230 m) | 159 | 159 → 30 | 0 → 109 | 0 → 20 | 0 | 0 → 12.6% |
| Arcos de Valdevez (200 m) | 55 | 55 → 55 | 0 → 0 | 0 → 0 | 0 | 0 → 0% |
| Soajo (200 m) | 212 | 212 → 212 | 0 → 0 | 0 → 0 | 0 | 0 → 0% |
| Lindoso (200 m) | 100 | 100 → 100 | 0 → 0 | 0 → 0 | 0 | 0 → 0% |
| Sistelo (200 m) | 96 | 96 → 96 | 0 → 0 | 0 → 0 | 0 | 0 → 0% |
| Viseu, north (200 m) | 64 | 63 → 9 | 1 → 49 | 0 → 6 | 0 | 0 → 9.4% |
| Guarda, north (200 m) | 12 | 10 → 3 | 0 → 7 | 0 → 0 | 2 other stone → 2 | 0 → 0% |
| Vila Real, north (180 m) | 104 | 104 → 20 | 0 → 79 | 0 → 5 | 0 | 0 → 4.8% |
| Chaves, north (200 m) | 30 | 30 → 10 | 0 → 19 | 0 → 1 | 0 | 0 → 3.3% |
| Bragança, west (200 m) | 81 | 81 → 13 | 0 → 66 | 0 → 2 | 0 | 0 → 2.5% |

Compared with `c57965a`, the face classifications, profile labels, colour
bytes and decoded records match for all surveyed control facades. Guimarães
Largo da Oliveira had 80, Viana Praça da República 13, Porto Ribeira 202,
Porto Boavista 157, Ovar 267 and Piódão 2. The W269 tests also exercise the
v10 Piódão and Talasnal slate and dry-stone geometry.

The W261 audit passed all 26 windows against `8d55bda`, within its draw
and geometry guards. Viana kept 13 batches and had a 1.000 worst tile
triangle ratio after accounting for W283 columns. Guimarães kept 13 batches
and had a 1.056 ratio, within the 1.08 guard. Vila Real's four-tile window
includes streets outside the historic masks. The digest accounts for the
six changed facade attributes on eligible W284 exterior rows. All centre
bytes, positions, indices and roof buffers in that window are still compared
against the W261 baseline. The roof coping tint and compact roof colours
retain their original sources. Paired p50/p95 were 23.58/30.57 → 20.73/24.14 ms
at Guimarães and 28.70/35.75 → 27.40/30.96 ms at Vila Real under shared
desktop load.

### Replay

Use the seven poses in [wave29-W284.json](../../tools/qa/cameras/wave29-W284.json)
at High. The four Póvoa poses reproduce the Wave 34 evidence. Rua de São Bento
in Vila do Conde and Rua de Aveiro in Viana use the midpoint of a decoded road
span and eye height 1.70 m above sampled terrain. Caminho de Riobom in Soajo
uses the same placement method as a rural control. All seven use 21 June
2026 at 15:00, with `clear_nortada`. Browser replay remains pending under
the W284 no-browser rule.

```powershell
node test/buildings/northern-town-audit.mjs c57965a --timings
node test/buildings/town-centre-audit.mjs 8d55bda --timings
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Validation

The final Buildings-only run passed 306 of 306 tests in 36.11 s on Node
24.19.0. The v10 assertions check the Póvoa and Vila do Conde mix,
exact compact facade colour bytes on matching L0 and L1 records, mapped
finish and age priority, and the unchanged rural granite controls.

The three owner tiles below used the same decoded inputs in one process
against `c57965a`, with ten warmups and 96 measured builds per variant.
Timings are milliseconds under shared desktop load.

| Tile | Wall p50 before → after | Wall p95 before → after | Mean thread CPU before → after |
|---|---:|---:|---:|
| Póvoa de Varzim, `0/0/-103/371` | 10.00 → 10.50 | 13.35 → 14.75 | 10.41 → 11.07 |
| Vila do Conde, `0/0/-100/365` | 14.08 → 11.78 | 15.73 → 15.83 | 13.52 → 12.04 |
| Viana, `0/0/-113/440` | 3.90 → 3.53 | 5.85 → 4.94 | 4.07 → 3.42 |

The repository run's dense Buildings benchmark passed on 1,500 buildings
with 31,616 triangles, four material groups and 3,492,080 payload bytes.
The paired wall median was 19.02 → 19.01 ms (ratio 0.9996), wall p95
22.23 → 23.24 ms, and mean thread CPU 19.05 → 18.91 ms (ratio 0.9926).
The warm unpaired candidate p95 was 25.41 ms. Figures reflect shared
desktop load.

Both isolated waterfront runs passed all seven tests in 115.46 s and
118.04 s. The paired wall p50 and mean thread CPU ratios against `a7d71b8`
are below. Each site used 396 first builds per variant under shared
desktop load.

| Site | Run 1 wall / CPU | Run 2 wall / CPU |
|---|---:|---:|
| Ribeira | 1.046 / 1.044 | 1.033 / 1.053 |
| Ribeira das Naus | 1.013 / 1.036 | 1.016 / 1.002 |
| Cais do Sodré | 1.017 / 1.031 | 0.998 / 0.976 |
| Gaia | 0.949 / 0.941 | 0.971 / 0.973 |
| Aveiro | 1.008 / 1.027 | 0.976 / 0.986 |

Ribeira candidate wall p95 was 45.61 ms and 44.37 ms, against 39.99 ms
and 39.93 ms. Its thread CPU batch p95 was 36.50 ms and 39.17 ms,
against 33.83 ms both times. In the repository run, its paired wall p50
ratio was 1.056 against a 1.055 limit and thread CPU ratio was 1.067.
The candidate wall p95 was 43.10 ms and thread CPU batch p95 was
36.50 ms. The ground benchmark calls the terrain, roads and areas
builders directly.

The serial repository run completed 2,939 tests in 1,069.99 s. It passed
2,933, failed four and skipped two unavailable raw Copernicus fixtures.
The four failures were outside W284: the Ribeira waterfront timing
subtest and its parent, plus `test/landmarks/placement-audit.test.js`
(680 audited placements for 695 registered landmarks) and
`test/landmarks/survey-generation.test.js` (15 missing survey controls).

### Integration requests

The published v10 tiles suffice. The camera file is ready for visual QA.

### Enum requests

None.

## Wave 30 (W304)

### Cascais diagnosis

The two highlighted buildings in `logs/tour-w44/w44-cascais-zoom.png`
correspond to the following v10 L0 records. Footprint dimensions are
axis-aligned in the zone frame. Wet and dry counts are 1 m-spaced interior
samples of the decoded footprint, the Ground marine water level and the raw
OSM coast from the prepared regional shard, respectively.

| OSM way | L0 tile | Original tags | Footprint | Rendered wet / source dry | Result |
|---|---|---|---|---|---|
| [556173648](https://www.openstreetmap.org/way/556173648) | `0/0/-218/-210` | `building=commercial` | 36.12 × 36.07 m bounds, 661 m² | 666/666 and 666/666 | The walls now start on a masonry base at 1.22 m ASL. The roof remains at 16.47 m ASL. |
| [155209378](https://www.openstreetmap.org/way/155209378) | `0/0/-219/-211` | `building=yes` | 16.24 × 15.93 m bounds, 122 m² | 128/128 and 128/128 | The walls now start on a masonry base at 1.00 m ASL. The roof is at 7.10 m ASL. |

Both footprints fall on connected land in coastline way
[11288184](https://www.openstreetmap.org/way/11288184). Neither overlaps a
baked `AREA.PIER` polygon. The coastal outline forms the north mole under
the commercial building and a narrow spur beside the technical pier under
the smaller building. The small way has no source tag that confirms its
use. The marina's published plan shows the arms and the *Cais Técnico*.
The Capitania explicitly records a marina service building on the
*Molhe Norte*. Its position and the commercial footprint agree. The
apparent open water under both records comes from the marine mask over low
terrain in the harbour. The source tags provide no measured building
heights.

- [Marina de Cascais plan](https://www.marinacascais.com/mapa-da-marina)
- [Capitania do Porto de Cascais, Edital 950/2024, section 13(e)](https://diariodarepublica.pt/dr/detalhe/edital/950-2024-871585119)

The central precinct lies on the source landward side. Its principal
ways `556173671`, `556173672` and `556173675` match their opening,
roof and wall buffers at the starting revision. In the first footprint,
3,954 of 4,245 1 m samples are wet in the current marine mask, but the
site's underlying grade is already 1.4–3.0 m ASL. Its surroundings are
part of the apron issue below.

### Runtime rule

`marineBuildingSupports(tile, buildings = tile.buildings ?? [])` returns
`undefined` or a map keyed by the supplied building records. Its decisions
are `{ kind: 'drop' }` or `{ kind: 'deck' | 'mole' | 'pontoon', z }`.
`buildBuildings(tile, opts = {})` consumes those decisions during L0 mesh
construction. Its signature is unchanged. The support apron shares
`bld.roof.flat`, with no new material or shader.

The pass checks sampled interiors and excludes courtyards. It requires a
mapped marine harbour envelope and at least 90% wet samples. Polygonal
piers and raised ribbons supply deck support when they cover at least
60% of the footprint. A narrow or partial match preserves the original
seaward record. If the national source coast indicates land and the baked
grade is missing or near sea level, the filled foundation follows the
footprint and extends approximately 0.55 m where the contour offset is
valid. Explicit small floating kiosks can use a deck at +0.50 m and a
windowed 2.45 m shell. Unnamed, non-historic records clearly on open water
with no supporting surface can be dropped. Existing roof-only records
on supported decks retain the W283 posts and open sides.

The classification uses the baked grid and the synchronous national
coastline because the worker builds structures before waiting for regional
shards. Tile-edge footprints lacking support data across the seam,
building parts, landmarks and already-elevated records retain their baked
geometry. PTT1 preserves `ROOF_ONLY` and `KIOSK` as archetypes. It does
not preserve arbitrary building support or floating tags. Raw-tagged
callers can also supply `floating=yes` with an eligible building use.

### National v10 audit

The audit enumerates all L0 addresses within 384 m of a national coast
edge, matching the runtime spatial gate. It read 10,902 existing tiles
out of 14,854 addresses and inspected 291,459 building records in five
zones. Four records were affected. No v10 record was converted to a
pontoon or dropped. Both cases are exercised by the synthetic fixture.

| Municipality or port window | Affected records | OSM IDs |
|---|---:|---|
| Cascais | 2 | `155209378`, `556173648` |
| Lisboa, docks including Parque das Nações | 2 | `155712184`, `155712204` |
| Loulé, Vilamoura | 0 | |
| Lagos | 0 | |
| Portimão | 0 | |
| Funchal | 0 | |
| Horta | 0 | |

The Lisboa ways are `building=yes`, `layer=1` on pier way `155712354`,
`man_made=pier`, inside marina way `450048116`. Both are seated at
0.50 m ASL, exactly the rendered pier floor in v10 tile `0/0/-164/-197`.

The five independent port spot checks compared complete High building
buffers with the pre-W304 build and found byte-identical output. The tile
and record counts were Vilamoura `0/0/1/-562` (38), Lagos
`0/0/-94/-555` (63), Portimão `0/0/-69/-552` (16), Funchal
`1/0/-21/-45` (27) and Horta `3/0/-107/-26` (152).

### Replay and validation

The supplied `cascais-marina-air` pose in `tools/qa/cameras/tour-w44.json`
is the replay for the two foundations. A CPU ray replay at 90 m ASL,
1,280 × 720, with 2 px sampling identifies 58 hits on `155209378` in
the south crop `[539,356,558,374)` and 427 on `556173648` in the
north crop `[1022,318,1091,352)` in the baseline. The candidate gives
72 and 432 hits on those ways. At the north crop, 38 of the original
glass-facade hits are gone and the flat-roof batch, which also carries
the footing, gains 43 hits. All 692 centre-crop hits in
`[572,292,633,345)` match the same buildings and batches. The ray replay
checks the CPU building meshes. Browser shading and occlusion by the
live water surface were outside the validation.

```powershell
node test/buildings/marine-support-audit.mjs
node test/buildings/marine-support-budget.mjs
node --test --test-concurrency=1 'test/buildings/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Buildings passed all 310 tests in 78.05 s on Node v24.19.0. The v10
regressions compare per-building buffers for three central Cascais ways
and complete building meshes at Ribeira das Naus and Doca de Santo Amaro
against `efa5cb4`. Other checks cover the filled footing, pier holes,
route width, deck elevation and roof post base, low windowed kiosk,
and omission of an unsupported building.

Additional comparisons against the starting builder, using the same current
support modules on both sides, found byte-identical High building buffers
at Cais Herculano (`0/0/-21/-560`, W283), Póvoa de Varzim and Vila do
Conde (`0/0/-103/371` and `0/0/-100/365`, W284), and Serpa and Plaza
Madeira (`0/0/91/-374` and `1/0/-21/-44`, W255).

Both isolated v7 waterfront runs passed all seven tests in 188.51 s
and 178.05 s. Each site measured 396 first builds per variant under
shared desktop load. The wall medians and thread-CPU ratios are the
paired values printed by the W181 harness.

| Site | Run 1 wall / CPU ratio | Run 2 wall / CPU ratio |
|---|---:|---:|
| Ribeira | 1.036 / 1.059 | 1.067 / 1.008 |
| Ribeira das Naus | 0.986 / 0.964 | 1.000 / 1.013 |
| Cais do Sodré | 1.042 / 0.937 | 0.961 / 1.019 |
| Gaia | 1.009 / 1.093 | 0.982 / 1.030 |
| Aveiro | 0.911 / 0.994 | 1.005 / 0.992 |

The full serial command finished in 2,608.90 s with 3,030 passes,
three failure entries and two skips. The failures were the Ground
waterfront timing checks at Ribeira (wall p50 ratio 1.128 and CPU ratio
1.084) and Aveiro (1.072 and 1.040), plus their enclosing test. The gate
limits are 1.055 for wall time and 1.02 for CPU. This harness builds
terrain, roads and areas directly and does not call Buildings. Both
sites passed the two isolated runs. The Buildings benchmark passed in
the full run.

### Tile preparation budget

The paired High worker replay used the production L0 base payload builder
against `efa5cb4`. Its timed interval includes construction, plugin
geometry, packing and bounds. Tile decode and regional asset preparation
run before timing. A/B order alternates and each call uses a fresh decoded
object copy. The two rounds used 36 and 96 pairs per site, with an estimated
external host CPU share of 85.5–91.6%. There was no GPU or browser timing.

| Site | Wall p50 ms, baseline → W304 (96 pairs) | Wall p95 ms, baseline → W304 (96 pairs) | Wall p50 ratios, 36 / 96 pairs | Pooled thread CPU ratio, 132 pairs |
|---|---:|---:|---:|---:|
| Cascais, south mole | 58.78 → 58.73 | 96.88 → 84.88 | 0.969 / 0.999 | 0.968 |
| Cascais, north mole | 19.98 → 19.70 | 29.54 → 33.82 | 0.992 / 0.986 | 1.047 |
| Lisbon, Parque das Nações | 56.84 → 54.78 | 106.70 → 73.58 | 1.121 / 0.964 | 0.916 |
| Lisbon, Ribeira das Naus | 89.01 → 85.21 | 125.99 → 128.30 | 1.022 / 0.957 | 0.946 |
| Funchal, Plaza Madeira | 73.31 → 73.61 | 107.63 → 113.56 | 1.041 / 1.004 | 0.976 |

All five wall medians in the 96-pair run and all five pooled CPU means
meet the +5% target. The Parque das Nações median exceeded the target in
the first round. The north mole's wall p95 exceeded it in both rounds
(+17.4% and +14.5%). Its building phase median in the second round rose
by 0.19 ms, against a 19.98 ms baseline for the complete payload. Plaza
Madeira's p95 rose 5.51% in the second round. The quoted tail timings
measure this shared-load environment.

### Integration requests

- The v10 bake is sufficient for the four building meshes. To restore
  the full flooded apron and walkable molhe surfaces in Cascais, Ground,
  Ocean and Bake should preserve the coastline's connected land and a
  real raised grade over the two arms. The affected L2 work cell is
  `zone=0 bx=-14 by=-14`. The two L0 owners are `0/0/-219/-211` and
  `0/0/-218/-210`. The coastal support geometry also affects the
  common L1 parent `0/1/-55/-53`. W304 uses the existing decoded tiles.
- The engine can use the same plan for collision if marine suppressions
  later occur in a bake, and can add the apron surfaces to the walkable
  waterfront profile. Today's four records all keep their buildings.
  Correct pier decisions at L1 would require carrying support through
  the bake, since L1 omits area rings.

### Enum requests

None.

## Wave 40 (W324)

### District cameras

The W62 eye positions start **inside** two normal closed buildings. From
inside a front-sided mesh the outward wall and roof faces are culled.
Concave returns still face the eye. At the library the inner parapet also
faces the eye. These are parts of the same building in each case.

* Santarem, L0 0/0/-94/-94, features-v4 0/-6_-6, way 679329606.
  Tags: building=yes, amenity=library, name=Sala Leitura Bernardo Santareno.
  CIVIC, 668.16 m2, ground 104.27 m, estimated height 9.35 m,
  HIPPED input with 3.40 m rise. The actual roof batch is bld.roof.flat.
  The eye at 106.46 m sees both the parapet and a facade return.
* Vila Real, L0 0/0/63/352, features-v4 0/3_22, way 802200824.
  Tags: building=yes, historic=manor, name=Casa dos Morgados de Vila Cova,
  operator=Santa Casa da Misericórdia de Vila Real. PALACE, 355.49 m2,
  ground 425.89 m, estimated height 11.55 m, GABLED input with 3.40 m
  rise. The eye at 427.76 m sees the narrow return of the north facade.

Both have zero minHeight and no holes. Neither is a monument, a roof,
a building part or a sliver. No geometry exception for either ID.
Evidence: the two c-* street shots and three k-* aerials named in W324,
the local feature records and v10 L0 meshes. No browser was launched.

Run node test/buildings/exterior-shots.mjs for the geometric replay.
exteriorShot(shot) moves forward in one-metre steps to an outdoor point
with the requested 6 m wall clearance, samples terrain + eye and keeps
yaw, pitch and time. The two targets have level north-facing cameras in
plan. The test samples a 1280 x 720 frame every eight pixels, 67 degree
vertical FOV, with front-face ray intersections on high detail-1 building
batches. Counts below are building hits out of 14,400 rays per camera.
This test does not model occlusion by other modules.

| W62 camera | Original facade / flat roof | Move north | New facade / flat roof |
| --- | ---: | ---: | ---: |
| c-santarem-centro | 182 / 436 | 30 m | 0 / 0 |
| c-vila-real | 322 / 0 | 17 m | 0 / 0 |

I compared detail-1 high building buffers with git show d501cf3:client/buildings/build.js
using identical imports and neighbours for all L0 tiles intersecting
each W62 camera's +/-60 m window. All 14 other controls and Santarem were
identical. Vila Real's owner tile was also identical. Its northern neighbour
0/0/63/353 loses way 1295780847 (building=roof, layer=1), a roughly
0.96 m wide roof about 249 m northeast and outside the original view.

### Independent geometry guard and national survey

buildBuildings(tile, opts = {}) retains its signature. Internal
isSliver(ring) takes a cleaned array of [x,y] pairs and returns a boolean.
The area bound uses Manhattan perimeter, an upper bound on Euclidean
perimeter. Candidates use minimum convex hull strip width, independent of
orientation. A notch or short edge alone cannot suppress a building.
cleanRing already rejects zero area. Below one metre (10 micrometre
rounding allowance), reject parts, roofs, elevated records above 2 cm
and shells over 3.5 m high before triangulation. Preserve low ground
structures. The first module run (314/315) caught the small 2.90 m
utility building 678712136 at Ribeira das Naus. This motivated the low
structure exemption. Valid raised volumes retain soffits and the existing
W283 planner supplies grounded L0 posts for open roofs where roads,
walls and the site allow. The filter does not change engine collision.

node test/buildings/sliver-audit.mjs decoded 655,989 v10 L0 tiles and
2,264,547 building records across five zones. After skipping landmarks,
underground features and outlines superseded by parts, zero outer rings
failed cleaning and 2,866 were narrower than one metre. Overlapping
subsets: 582 ROOF_ONLY, 649 raised over 2 cm, 262 PART, 184 at least
8 m high. These are geometric candidates before the low structure
exemption. The W62 footprint check at nominal relative eye height
also found Setubal 856346508, Elvas 1151355703, Braganca 220607368
and Beja 918466811, giving six of sixteen positions including the two
verified above. The other four are screening results only.

### Validation

Node 24.19.0, NODE_OPTIONS=--max-old-space-size=4096, shared machine
under load, national read-only scan overlapping the separate benchmark
processes. No browser, bake, dependency, data edit or commit.

* node --test --test-concurrency=1 "test/buildings/**/*.js" test/buildings/benchmark.mjs
  passed 315/315 in 76.706 s, including four new tests. Dense median/p95
  29.30/37.33 ms. Paired wall ratio 0.9743 vs 3c81b0d, reference
  24.95/31.64 ms and candidate 24.31/33.80 ms.
* node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
  twice. First 5 passed, 2 failed in 137.883 s (Cais do Sodre and its
  parent test). Its unrounded wall ratio exceeded 1.055, displayed as
  1.055, CPU 1.022. Second 7/7 in 131.994 s. Ground does not call
  buildBuildings in this benchmark.

| Site | Wall ratio 1 / 2 | Candidate wall p50/p95 ms 1 | Run 2 |
| --- | ---: | ---: | ---: |
| Ribeira | 0.999 / 1.035 | 35.27/57.61 | 31.98/44.95 |
| Ribeira das Naus | 1.019 / 1.027 | 29.51/42.55 | 28.61/41.18 |
| Cais do Sodre | 1.055 / 0.987 | 33.25/47.99 | 32.04/47.85 |
| Gaia | 0.982 / 0.977 | 13.33/21.29 | 13.60/22.86 |
| Aveiro | 1.002 / 0.981 | 30.65/46.85 | 30.99/47.04 |

Full suite once: node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
with the same heap option. 3,105 tests, 3,101 passed, 2 skipped, 2 failed,
0 cancelled in 1,908.922 s. Both failures refer to the Ribeira waterfront
subtest and its parent. Wall ratio 1.097 vs 1.055 limit and CPU 1.047 vs
1.02. Both separate runs passed Ribeira. Full-suite Buildings benchmark
paired wall ratio 0.9939. No change to benchmark limits.

### Integration requests

QA owner: replace only the two matching poses in tools/qa/cameras/tour-w62.json
with test/buildings/exterior-w324.json. The latter is a standalone pair
accepted by validateCameras. Regenerate with node test/buildings/exterior-shots.mjs
--cameras. The original positions will still see culled interiors until
the tour adopts the exterior poses. For future eye shots check footprint
containment as well as terrain clearance before exact teleport. Architect
to confirm in the next 16:00 capture. No tile rebake or changes to Props
or Landmarks required. If collision parity is required for filtered
slivers, the engine owner should apply the same guard to solid footprints.

### Enum requests

None.

## Wave 40 (W332)

### Diagnosis and implementation

Way 476288373 in data/features-v4/0/5_-35.ndjson.gz has building=yes,
name=Torre da Tavira, man_made=water_tower and height=100. No floor count
or unit is present. The regional architectural inventory identifies the
[former water tank](https://www.ccdr-alg.pt/site/sites/ccdr-alg.pt/files/publicacoes/aa_livro.pdf#page=149).
It does not establish a surveyed height. The bare number passed through
shared/archetypes.js as metres. It selected ARCH.TOWER and produced
1 + round((100 - 4.6) / 3.35) = 29 storeys. PTT1 dropped the utility
classification. In v10 L0 0/0/83/-552 the ground is 21.58 m ASL, so
the previous top was 121.58 m ASL.

The worker now recovers sparse source tags from tower-tags.js (OSM
features-v4, ODbL) without mutating decoded buildings. Generate with
node client/buildings/tools/height-source.mjs from the repository root.
The index holds source evidence for 1,994 IDs, including 253 water towers,
1,691 towers, 46 chimneys, one mast and three dimension checks. No geometry
or per-site inferred heights are stored. A building=tower alone is ambiguous.
The index requires man_made=tower for this class. Historic towers, churches,
fortifications and landmark replacements keep their existing treatment.

resolveStructure(b) in structure-height.js returns b or a corrected copy.
Direct b.tags takes precedence. Explicit metres, feet and decimetres are
read with type ceilings of 60/300/200/350 m for water towers, chimneys,
towers and masts. Defaults are 28/30/15/30 m respectively. These are
modelling priors. No evidence proves the original 100 was feet. Parts and
raised structures retain baked vertical placement on fallback. A separate
guard uses an independent one-to-three-storey count for a generic low-rise
with an extreme contradictory measurement outside metropolitan styles
(way 666480551, height 150, two floors, now 7 m). A levels-only estimate
above 25 floors and 85 m is capped outside those styles. No per-ID height
overrides were needed.

buildBuildings(tile, opts = {}) retains its API. Utility shells use the
existing flat colour batch at every detail, without facade windows, shop
fronts, distant night grids or rooftop housing details. A grounded water
tower with no holes has a narrower shaft and flared shoulder below a tank.
Sub-metre compact flues can survive the sliver guard. Towers do not acquire
arcades. The decoded Tavira test measures a top of 49.58 m ASL and only
bld.roof.flat at detail 0, 1 and 2. For visual QA use all level poses in
tools/qa/cameras/tavira-tower-w77.json and v-tavira-roofs in
tour-w76-villages.json. Check the tank silhouette and the absence of
residential bays. No browser was launched.

### National audit

Run node client/buildings/tools/height-outliers.mjs [tileRoot] [csvPath].
Defaults are data/tiles-v10 and logs/buildings/height-outliers.csv.
columns(root) yields sorted zone columns and checks manifest totals.
audit(stream) returns { totals, outliers }. report(stream, path) writes
the CSV, adding OSM evidence from features-v4 where available.
neighbourhood(b, candidates) returns { count, median, p90 } for adjacent
cell arrays, excluding self and including the 250 m boundary.

The scan includes all L0 building records, even suppressed outlines and
parts, once per tile record. It uses bounding-box centres, local settlement
resolution without optional neighbour hints, and three columns of tiles
for cross-border statistics within each projection zone. The median
averages the middle pair and p90 is nearest rank. No-neighbour records
still count towards type caps. Only heights strictly above both 3 x p90
and p90 + 40 m enter local review. Type caps are independent diagnostics.
Known tall classes and landmarks are filtered. A CSV row is a review
candidate, not a decision to alter the building.

The scan read all 655,989 v10 L0 tiles through the column iterator,
spooling the settlement rows locally while the resolver was being built
and applying the final resolver in the audit pass. 2,264,547 records,
20,703 isolated, 1,358 infrastructure shells classified and 165 above
a type cap. Of 111 local candidates, 50 were allowed and 61 listed.
All 61 rows passed the threshold check and neither corrected ID remains.
56 are mainland, two Madeira, one western Azores and two eastern Azores.
53 are local only and eight also exceed a cap. 57 have explicit OSM
floor counts. The eight deserve review, including the 137 m / 21-floor
Torre Solmar, a 92 m glazed part and six industrial or service records
where storey assumptions may inflate height. The Flores airport control
tower 679269946 has aeroway=tower and building=tower only. The current
man_made rules leave its 61.55 m estimate for review. The audit does not
infer a surveyed dimension from neighbourhood statistics.

### Validation

Node 24.19.0, shared machine under load.

- node --test --test-concurrency=1 "test/buildings/**/*.js" passed
  319/319 in 97.658 s after accounting for the new bell towers in
  Baixa, two Flores towers and a Ribeira das Naus chimney. The marine
  control compares every other building with its archived geometry.
  After adding the low-rise guard, node --test
  test/buildings/height-outliers.test.js passed 6/6 in 678 ms.
- node test/buildings/benchmark.mjs initially measured wall 1.0337 and
  CPU 1.0304 against 3c81b0d. After moving the lookup ahead of unused
  checks and skipping facade preparation on utility shells, the final
  full-suite run measured wall 0.9906 (29.22 to 28.94 ms median), CPU
  0.9576, 256 builds per variant, 31,616 triangles and four groups.
  The same harness with only the baseline changed to adef55a measured
  25.07 to 24.75 ms wall median (0.9876) over 384 builds per variant.
  Mean thread CPU rose from 21.77 to 22.34 ms (1.0266), with identical
  21.50 ms CPU batch medians. Wall time meets the 2% requirement.
  CPU variation prevents claiming a consistent improvement.
- node --test --test-name-pattern="v7 waterfront terrain"
  test/ground/waterfront.test.js passed 7/7 twice in 181.946 and 289.070 s.
- NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1
  "test/**/*.js" test/buildings/benchmark.mjs ran once. 3,138 tests,
  3,135 passed, two skipped, one failed, zero cancelled in 2,765.462 s.
  test/ocean/w295.test.js:67 measured 0.480 ms versus the 0.400 ms
  Belém lamp selection limit. The isolated rerun with --test-name-pattern
  "v10 Belém selects exposed" passed in 3.645 s, mean 0.176 ms.
  No benchmark thresholds changed.

### Integration requests

No rebake required for this client fix. For the next bake, preserve
man_made, tower:type and explicit height/level provenance through
classification, resolve utility dimensions before L2 aggregation and
expose a utility subtype to the worker. Use 0/5/-35 (Tavira) and
0/2/13 (contradictory low-rise) as L2 controls. Existing L2 blocks,
unmodified decoded heights used outside Buildings, and the collision
footprints do not inherit the new shell dimensions. Refresh the sparse
index on feature updates until tiles retain these tags. No enum request.

### Round 2 — independently tagged floors and heights

The round 1 implementation remains in place. The source index now contains
2,288 sparse entries from features-v4. Regenerate it with
node client/buildings/tools/height-source.mjs. The generator keeps candidate
pairs above the smallest pitch threshold, the existing utility tags, and the
levels-only evidence needed below. This avoids inferring a conflict from
two numbers that the bake calculated from one tag. Use the same feature
vintage as the tiles. The index cannot discover an OSM edit until regenerated.

storey-pitch.js exports STOREY_RULES, metres(raw) and reconcileStoreys(b, tags).
resolveStructure(b) uses raw tags when supplied and the sparse index otherwise.
The test is strict height > limit * levels. A positive integer level count
and a parseable height in metres, feet or decimetres are required for
conflicts. An explicit roof:height from 0 to 8 m replaces the default
allowance. Otherwise use levels * pitch + allowance. Only reductions that
leave at least 0.25 m of clearance above minHeight are applied. Roof rise
is constrained to the allowance. Rules are estimates for visual massing.

| Use | Limit (m/floor) | Pitch (m) | Allowance (m) |
| --- | ---: | ---: | ---: |
| Residential, apartments, houses, hotels | 5 | 3.2 | 0.6 |
| Offices and commercial | 5 | 3.6 | 1 |
| Retail | 6 | 4.5 | 1 |
| Industrial and warehouse | 10 | 4.8 | 1 |
| Generic, including height-selected high-rises | 6 | 3.2 | 0.6 |

A real tower or chimney keeps its utility treatment from round 1. An
apartment block labelled ARCH.TOWER solely due to its dimensions still
uses the apartment rule. Houses incorrectly promoted to towers at up to
three floors revert to detached housing. Churches, stadiums, hangars,
other protected tall uses, replacement landmarks and underground records
are excluded from storey reconciliation. Ambiguous amenities and protected
historic types are not reinterpreted from their inferred housing style.
This preserves the 6 m Esplanada Jardim cafe in the Funchal regression.
Verified exceptions include [Torre Vasco da Gama](https://www.vascodagamatower.com/faqs/)
(-19135703, 145 m), [Torre São Rafael](https://www.skyscrapercenter.com/building/torre-sao-rafael/10147)
(240817325, 110 m) and [Torre de Monsanto](https://pt.wikipedia.org/wiki/Lista_de_estruturas_mais_altas_de_Lisboa)
(193025303, 120 m). The [owner's description](https://www.torremonsanto.pt/about)
counts 20 floors for Monsanto, different from the 17 in this OSM extract.

For a levels-only industrial building or part, shared/archetypes.js repeats
an area-dependent 6–10 m shed span per floor. At six or more floors and
more than 6 m per floor we use the multi-storey industrial prior instead.
Explicit industrial heights retain their separate 10 m limit. Two further
levels-only corrections rely on project documentation.

#### Review of the eight above-cap records and the additional retail case

All nine were decoded individually from v10 and built at detail 1. Heights
below are relative to ground, checked on the actual mesh tops.

| OSM ID | Round 1 → round 2 (m) | Decision |
| --- | --- | --- |
| 631321388 | 137 → 67.8 | Torre Solmar, 21 tagged apartment floors at 6.52 m each exceeded 5 m. The [Skyscraper Center](https://www.skyscrapercenter.com/building/torre-solmar/41612) estimates 68 m from 20 floors. Our estimate uses the OSM count. |
| 440080145 | 92 → 92 | Maia glass building part has a height tag alone. The 27 floors were inferred and cannot invalidate it. |
| 297700419 | 88.98 → 53.8 | Abandoned industrial part, 11 levels, single-span estimate repeated. Retain industrial use. |
| 834040921 | 80.04 → 39.4 | Industrial, 8 levels, no measured height. Apply multi-storey rule. |
| 1539783057 | 79.38 → 58.6 | Abandoned industrial part, 12 levels, no height. Apply multi-storey rule. |
| 263734219 | 74.57 → 33.4 | Lake Towers, 9 floors. Replace the service shed with a glazed contemporary office and flat roof. |
| 297700399 | 73.82 → 49 | Abandoned industrial part, 10 levels. Apply multi-storey rule. |
| 263734220 | 71.68 → 33.4 | Second Lake Towers office, same nine floors. The area-based shed estimate previously differed. |
| 96719280 | 82.5 → 41.5 | El Corte Inglés was local-only, outside the eight. Retain retail, use the [builder's nine above-ground floors](https://teixeiraduarteconstrucao.com/projetos/edificio-comercial-el-corte-ingles/) instead of 15. |

The Arrábida complex mixes housing and offices. The [Lake Towers project
portfolio](https://techonis-consulting.com/wp-content/uploads/2020/02/TECHONIS_brochure_EN.pdf#page=8)
and [office plans](https://images.egorealestate.com/Original/04990200-0000-0500-0000-0000011e4f56.pdf)
support classifying this pair as offices. The assignment to the two
service footprints is an inference. No other service tag is reclassified.

#### National impact relative to round 1

The v10 iterator read all 655,989 L0 tiles and checked all five manifest
totals. The audit used the 2,264,547 round 1 settlement rows streamed to
a temporary local file before editing the resolver. Each row then passed
through the updated resolver and the same 250 m neighbourhood calculation.
137 distinct IDs changed height. The existing two-storey 666480551
correction still produces 7 m and contributes no new change. The verified
exceptions and protected tall uses contribute zero reductions.

| Rule | Changed |
| --- | ---: |
| Residential conflicts | 109 |
| Office conflicts | 6 |
| Retail conflicts | 6 |
| Generic conflicts | 2 |
| Industrial conflicts | 1 |
| Levels-only multi-storey industrial | 10 |
| Lake Towers office reclassification | 2 |
| Retail above-ground floor count | 1 |

Largest 20 reductions by unrounded height difference in metres, with
ID as the tie-break. Displayed values are rounded independently.

| OSM ID | Name | Before | After | Drop | Rule |
| --- | --- | ---: | ---: | ---: | --- |
| 631321388 | Torre Solmar | 137.00 | 67.80 | 69.20 | residential conflict |
| 399811589 | Belavista  Lote 3 | 100.00 | 48.60 | 51.40 | residential conflict |
| 263734219 | Lake Towers | 74.57 | 33.40 | 41.17 | Lake Towers offices |
| 96719280 | El Corte Inglés | 82.50 | 41.50 | 41.00 | department store above ground |
| 834040921 | Unnamed | 80.04 | 39.40 | 40.64 | multi-storey industrial |
| 263734220 | Lake Towers | 71.68 | 33.40 | 38.28 | Lake Towers offices |
| 297700419 | Unnamed | 88.98 | 53.80 | 35.18 | multi-storey industrial |
| 702703366 | Unnamed | 35.00 | 7.00 | 28.00 | residential conflict |
| 215498388 | Hotel Meliá Lisboa Oriente | 70.00 | 42.20 | 27.80 | residential conflict |
| 702703367 | Unnamed | 40.00 | 13.40 | 26.60 | residential conflict |
| 297700399 | Unnamed | 73.82 | 49.00 | 24.82 | multi-storey industrial |
| 238838278 | Fábrica de Moagem do Caramujo | 51.53 | 29.80 | 21.73 | multi-storey industrial |
| 1539783057 | Unnamed | 79.38 | 58.60 | 20.78 | multi-storey industrial |
| 1107132862 | Unnamed | 30.00 | 10.20 | 19.80 | residential conflict |
| 1193121486 | Edificio enigma | 30.00 | 10.20 | 19.80 | generic conflict |
| 243766015 | Unnamed | 49.59 | 29.80 | 19.79 | multi-storey industrial |
| 1435745771 | Unnamed | 49.18 | 29.80 | 19.38 | multi-storey industrial |
| 1216467963 | Unnamed | 42.00 | 23.00 | 19.00 | residential conflict |
| 243766025 | Unnamed | 46.13 | 29.80 | 16.33 | multi-storey industrial |
| 603895761 | Estúdio Domingos Mendes PT | 20.00 | 3.80 | 16.20 | residential conflict |

Regenerate with node client/buildings/tools/height-outliers.mjs from
the repository root. logs/buildings/height-outliers.csv now has 56 rows
(previously 61). All 56 passed an independent threshold check. Of 106
local candidates, 50 were on the existing audit allowlist. 20,703
records lacked neighbours. 156 records exceeded a type cap nationally,
including records that did not meet the local threshold. Only 440080145
exceeds a cap among the 56. Solmar still exceeds the local threshold
of 54.596 m (p90 14.596 m). It remains visible for review alongside
industrial parts 1539783057 and 297700419. No new exclusions were added
to make the CSV shorter.

#### Round 2 validation and integration requests

Node 24.19.0 under load. The initial Funchal Avenida Arriaga digest
caught a mistaken residential classification on a cafe. Corrected the
rule, retained the existing digest and added an amenity regression test.
The final node --test --test-concurrency=1 "test/buildings/**/*.js"
test/buildings/benchmark.mjs passed 326/326 in 76.817 s. Against 3c81b0d,
128 builds per variant, paired wall median 22.31 to 22.07 ms (0.9888),
CPU ratio 0.9964, 31,616 triangles and four groups. Both isolated
node --test --test-name-pattern="v7 waterfront terrain"
test/ground/waterfront.test.js runs passed 7/7 in 141.523 and 142.556 s.

No rebake or enum change is required. For the next bake, retain explicit
floor and height provenance independently, distinguish multi-storey
industry from single-span shed estimates and calculate L2 blocks from
reconciled dimensions. Use L2 4/-3/2 and L0 4/0/-46/41 as the Solmar
control. The real L0 mesh test checks all three details. For the
architect's night replay compare the top right of logs/tour-w78/t78-q3.png
at the original camera pose. No browser or night capture was run here.

Full suite once with NODE_OPTIONS=--max-old-space-size=4096 and
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs.
3,152 tests in 1,947.881 s, 3,144 passed, six failed, two skipped.
Buildings benchmark paired wall 0.9831 (21.37 to 21.01 ms), CPU 0.9708.
No Buildings failures. Other owners should review the following results.

- Engine wave2.js:45 failed twice and on isolated replay. PLUGIN_IDS
  has 16 entries including energy while the assertion expects 15.
  Reconcile the expected plugin list with client/plugins.js.
- Ground Ribeira and its waterfront parent failed together. Paired
  wall 1.057 and CPU 1.056. Both isolated waterfront runs passed.
- Landscape wave19.test.js Cabo Girao exceeded the 55 ms budget.
  Isolated replay passed with 14.15 and 16.03 ms.
- Props island-fields.test.js:489 Pasture L1 failed. Isolated replay
  passed with median 6.41 ms and p90 7.98 ms.

No external module or test threshold was changed. The isolated passes
do not establish the cause of the timing variation.

## Wave 40 (W340)

### Scope and evidence

The L0 worker requests detail 1. In build.js, buildingGeometry resolves the
regional profile, walls sends metre coordinates to bld.facade or bld.glass,
and parapet may lower a flat deck. The older generic extras branch requires
detail 2. At detail 1 the baseline emitted no bld.detail triangles in any
of the eleven audited tiles. Shared archetypes maps office and commercial
to CONTEMPORARY. There is no separate OFFICE enum.

Run `node client/buildings/tools/modern-audit.mjs` from the repository root.
It reads the ten basic-buildings-w89 camera cells and the Camões control
from v10. Across those L0 cells, raw records of four or more storeys include
620 MODERN_APARTMENT, 18 CONTEMPORARY and 5 TOWER. These are counts before
historic, regional, ground contact, frontage and budget checks. They include
building parts and do not estimate the national stock. ART_DECO_APARTMENT
(265) and POMBALINE_BLOCK (271) retain their own treatment.

[Housing survey of Olivais and Telheiras](https://www.academia.edu/169286047/Habita%C3%A7%C3%B5es_para_o_maior_n%C3%BAmero_em_Lisboa_Olivais_e_Telheiras_Transforma%C3%A7%C3%A3o_do_espa%C3%A7o_dom%C3%A9stico_e_dos_modos_de_habitar_1960s_2020s_Anexo_II_Fichas_de_conjuntos_habitacionais_edif%C3%ADcios_e_fogos_a_ocupa%C3%A7%C3%A3o_atual)
documents the conversion of balconies into enclosed rooms. The
[IST building envelope case study, p. 53](https://fenix.tecnico.ulisboa.pt/downloadFile/395137448876/dissertacao_JorgeValerio.pdf#page=53)
describes aluminium frames and roller shutter boxes for a 1980s example.
The enclosure fractions, projection depths and equipment combinations are
design choices. No individual roof or balcony was surveyed for this change.

### Implementation

The public APIs remain `buildBuildings(tile, opts = {}) -> MeshBuffers[]`
and `createBuildingMaterials(ctx)`. Internal helpers in modern-blocks.js
are `modernGrid(finish, length)`, `modernDetailShader(shader)` and
`modernBatch(env, opts)` returning an optional collector with
`collect(building, geometry, deck)` and `emit(meshes, group, face, box)`.
The existing onGeometry callback receives the detail ranges after the shells.

- L0 mainland only, at least four levels, 70 m² and 10 m to the eave.
  Use only apartment-slab and offset-volumes profiles in generic, modern
  Lisbon, Avenidas, suburban, Coimbra, Centro Litoral, Oeste and Algarve
  styles. Exclude historic flags, named variants, centres, parts, landmarks,
  synthetic infill and raised shells. Porto, Minho, Alentejo and island
  styles stay untouched. Check party ranges at two depths before using the
  longest eligible edge.
- Repeat projecting slabs, metal guards, enclosed frames with blue-grey
  side panels, reveals, sills and shutter housings against the actual window
  grid. The front opening of a marquise shows the existing glazing behind
  its frame. No duplicate night light. Curtain walls get horizontal fins
  at the shader's floor pitch. Stone bases leave an entrance gap and shops
  get a projecting fascia. Flat roofs can carry a coping, service core,
  condenser and a tank, dish or aerial. Require a clear inset for the core.
- Levels, resolved appearance profile and HAS_SHOPS carry baked evidence.
  Use raw start_date, shop and amenity when present. PTT1 does not retain
  all raw tags. The remaining variation follows seed, area and floor count.
  No change to tile encoding, collisions, paint or regional classification.
- Repeated pieces are expanded in the worker into one shared indexed
  bld.detail stream per tile. The buildings API returns meshes only.
  No hardware instance batch is passed through the separate props path.
  Low disables additions, Medium halves the budget, High and Ultra use
  14.9% of original triangles with a 360-triangle minimum for sparse tiles.
  Dense plans share the budget with a 128-triangle per-building ceiling.
  Some blocks receive only partial detail. The minimum may exceed 15%
  on small tiles with fewer than 2,417 base triangles.
- An optional tile-local detailCenter suppresses distant builds. The live
  worker has no camera centre. The colour vertex shader clips the entire
  assembly beyond 250 m using a shared XYZ anchor in the unused detail UV
  and upper half of aRoofFinish (height in eighths of a metre). This still
  costs vertex submission and does not change the engine's depth-only
  shadow material. L1 and detail 0 have no new geometry.

### Measurements under load

High, 2560 × 1440, RTX 5080, local ANGLE D3D11, paired against 22cf4f5.
Use `node test/buildings/roofscape-readback.mjs 22cf4f5 --modern 0`
through index 9. The existing readback harness uses the Baixa filename
internally for paired timing. Each run prints the real camera name and
height first. Poses follow tools/qa/cameras/basic-buildings-w89.json,
in file order, with eye height added to sampled terrain. For integrated
verification use the same poses at 11:00 on 14 June in clear weather.
The offline harness has fixed lighting, no weather, no synthetic infill
and a 3 × 3 tile window. It measures the building pass using 120 GPU
timestamps per variant. It does not measure a complete game frame.
Triangle figures use the central tile with normal infill. Changed pixels
compare the two colour readbacks.

| Camera | Base triangles | Added | Detailed IDs | p95 before → after (ms) | Changed pixels |
|---|---:|---:|---:|---:|---:|
| Telheiras | 6242 | 928 | 8 | 0.1535 → 0.1340 | 246 |
| Olivais | 9172 | 1366 | 12 | 0.1158 → 0.1627 | 283 |
| Amadora | 7565 | 1124 | 10 | 0.3384 → 0.1410 | 449 |
| Boavista | 21276 | 0 | 0 | 0.3218 → 0.1311 | 0 |
| Braga | 35921 | 0 | 0 | 0.1332 → 0.1217 | 0 |
| Coimbra Solum | 17654 | 90 | 1 | 0.3579 → 0.3561 | 0 |
| Faro | 10459 | 1556 | 14 | 0.1291 → 0.3188 | 3485 |
| Funchal | 12558 | 0 | 0 | 0.3601 → 0.2015 | 0 |
| Avenidas Novas | 15525 | 2298 | 10 | 0.5229 → 0.5547 | 0 |
| Almada | 14429 | 2148 | 19 | 0.5188 → 0.5237 | 167802 |
| Camões control | 29705 | 1760 | 15 | — | — |

The largest measured p95 increase was 0.1897 ms at Faro. Timing varies
even for identical outputs. Coimbra and Avenidas have additions outside
the visible pixels of these poses. Almada is the strongest street check.
The existing glass shader produced X4000 on both sides of the comparison.
No browser capture was run.

### Tests

Node 24.19.0 with NODE_OPTIONS=--max-old-space-size=4096.

- `node --test test/buildings/modern-blocks.test.js` passed 5/5.
- The initial module run exposed two comparisons against pre-detail
  buffers. The Baixa control now checks 5,280 detail indices separately
  and retains its prior digest. Ribeira das Naus checks the extra stream
  on 19 modern apartment IDs and retains all old geometry comparisons.
  Both passed on targeted replay.
- `node --test --test-concurrency=1 "test/buildings/**/*.js" test/buildings/benchmark.mjs`
  passed 331/331 in 67.766 s. Building benchmark wall ratio 1.0025,
  CPU ratio 0.9828.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 twice in 120.912 and 134.984 s. Paired wall ratios in
  Ribeira, Ribeira das Naus, Cais do Sodré, Gaia and Aveiro order were
  1.022/1.040/1.023/0.993/1.019 and 1.011/1.007/1.021/0.932/0.997.
- Full suite once with `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
  3,213 tests in 1,878.388 s, 3,209 passed, two failed, two skipped.
  Building wall ratio 0.9728, CPU ratio 1.0004, no building failures.
  Ground waterfront.test.js:407 Ribeira and its enclosing test failed.
  Paired wall p50 ratio 1.073 exceeded 1.055 and CPU ratio 1.063 exceeded
  1.02. Both standalone runs passed. The difference does not establish
  its cause. No external files or timing thresholds were changed.

### Integration requests

No rebake or cell changes. Check the original ten poses in the integrated
client, especially the street view in Almada and the roofline in Faro.
For hardware instancing and shadow-pass distance culling, the worker and
renderer would need to accept model batches from buildBuildings alongside
the mesh array or provide a dedicated building detail submission path.

### Enum requests

None.

## Wave 40 (W348)

### Audit before implementation

Run `node test/buildings/utility-audit.mjs` from the repository root.
I decoded the available v10 L0 cells in twelve 7 by 7 windows centred on
Maia, Carregado, Palmela, Loule, Faro, Porto, Lisbon, Coimbra, Funchal,
Flores, Horta and Ponta Delgada. The 566 cells comprise 392 mainland,
45 Madeira, 32 western, 49 central and 48 eastern Azores cells.
For an aerial priority estimate I used mean horizontal roof projection
times record count, computed as summed signed footprint area including
negative holes. These are raw records including parts, before rendering
filters. This urban and industrial sample overrepresents large premises.
It does not estimate nationwide totals or correct for occlusion.

| Rank | ARCH | Records | Area (m²) |
| ---: | --- | ---: | ---: |
| 1 | MODERN_APARTMENT | 12607 | 6136597 |
| 2 | TERRACED_HOUSE | 17834 | 1674639 |
| 3 | DETACHED_HOUSE | 14427 | 1552348 |
| 4 | GENERIC | 1135 | 1172397 |
| 5 | INDUSTRIAL_SHED | 830 | 992847 |
| 6 | ART_DECO_APARTMENT | 2894 | 922866 |
| 7 | SCHOOL | 510 | 640916 |
| 8 | HISTORIC_TOWNHOUSE | 3582 | 589824 |
| 9 | RETAIL_BOX | 372 | 549321 |
| 10 | HOSPITAL | 288 | 363753 |
| 11 | CONTEMPORARY | 580 | 327068 |
| 12 | RURAL_HOUSE | 2176 | 324430 |
| 13 | GARAGE_SHED | 6588 | 293216 |
| 14 | CIVIC | 249 | 226618 |
| 15 | HOTEL | 184 | 207092 |
| 16 | SPORTS_HALL | 88 | 189088 |
| 17 | ROOF_ONLY | 1066 | 184353 |
| 18 | GREENHOUSE | 217 | 181268 |
| 19 | CHURCH | 129 | 92851 |
| 20 | TRANSPORT | 37 | 88993 |
| 21 | TOWER | 78 | 37835 |
| 22 | PALACE | 49 | 35411 |
| 23 | MONASTERY | 15 | 26817 |
| 24 | RUIN | 192 | 24624 |
| 25 | FORTIFICATION | 15 | 13390 |
| 26 | MARKET_HALL | 3 | 9669 |
| 27 | CHAPEL | 71 | 8977 |
| 28 | AGRICULTURAL | 42 | 3902 |
| 29 | KIOSK | 19 | 285 |
| 30 | WINDMILL | 5 | 161 |

### Implementation and API

`buildBuildings(tile, opts = {}) -> MeshBuffers[]` and
`createBuildingMaterials(ctx) -> material map` retain their signatures.
The optional `opts.utilityDetails = false` reproduces the W340 path for
paired comparisons. Low and detail 0 bypass the additions. Medium targets
8% for shared detail, High and Ultra 15%. No new draw key, vertex attribute,
shader program variant, dependency or data format.

`utility-archetypes.js` exports `utilityBatch(mapped, opts, detail)`
returning undefined or a collector with `pitch(b, ring, holes, triangles,
shape, top, rise)`, `prepare(b, geometry)` and
`emit(meshes, group, face, box)`. Internal material hooks are
`utilityWall(plan, a, bias)`, `utilityRoof(plan, mesh, start, deck)`,
`utilityVertexGLSL(coords)`, `utilityFacadeGLSL` and `utilityRoofGLSL`.
aFinish retains MAT in the low four bits and uses 16 for a utility wall
and 32 for its entrance. Roof words 34000–34719 encode four finishes
and an orientation. 40000–56383 encode a four-metre grid for the centre
of a hospital marking. These words belong to roof batches only.
The shared bld.detail stream retains W340's UV anchor and height encoding.

- Sheds have corrugations, a concrete plinth, sectional doors, gutter and
  downpipes. Garages omit large roof lights. Gabled and sawtooth shells
  keep the existing roof solver. A budgeted triangulated gable can recover
  an irregular outline. Sports halls with flat shells can take a shallow
  single pitch, translucent panels and high glazing.
- Retail uses panel seams, sign fascia, a glazed central bay and pairs
  of rooftop fans. Schools and hospitals use ribbon glazing, sun shades
  and a coloured stair bay. Hotels separate the glazing into room bays.
  A hospital H and ring require a clear 14 m radius on a large flat deck.
- Market and station fronts have arched openings. Stations have a clock
  above the entrance. Markets have roof-light bands and can get a raised
  monitor inside the parapet. No platform structures were added.
- Openings, sheet seams, pipes, fans, louvres and dial are shader details.
  Canopies use folded faces projected outside the wall. Their shadows
  and clearance are approximate. They leave the source footprint, wall
  plan, maximum height and collision data unchanged. The longest edge
  approximates the entrance. This does not identify a real loading bay,
  plant location or operational helipad. Historic flags, parts, regional
  centre treatments and raised shells can suppress the treatment.
- The facade effect fades over 210–250 m of perspective view depth.
  Roof fans and hospital paint use view distance. Roof seams and light
  strips remain in the detailed mesh at distance. W340 clips the extra
  geometry at 250 m in the colour pass. Its shadow limitation remains.
  The compact detail 0 representation retains its original buffers.
  A full batch budget or a very small tile can omit canopies or leave an
  irregular roof flat. New fittings do not open a fifth material group.

### Cameras and measurements

`tools/qa/cameras/polish-w348.json` contains six aerials at 155–320 m above
terrain and five street views at 1.7 m. Use clear weather at 11:00.
Run `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w348.json --fix --out test/buildings/poses-w348-fixed.json`
with a fresh output path. Two initial positions moved 21 m and 9 m.
All eleven final poses passed without further movement. The check tests
local clearance, not visibility of a named target. Faro bus terminal is
a control. The station at Sao Mamede de Infesta tests the clock bay.

Run `node test/buildings/roofscape-readback.mjs b148f2b --utility 0`
through index 10. The reference revision already includes W340. Offline
ANGLE D3D11 on an RTX 5080, 2560 by 1440 High, 120 GPU queries per
variant, paired under load. This is the building pass in a 3 by 3
window, fixed lighting and no infill. Triangle counts are from the
individual subject tiles with normal infill. Readback pixel counts
measure changes, not subjective quality. No browser was launched.

| Camera | Triangles before / after | p95 before / after (ms) | Changed pixels |
| --- | ---: | ---: | ---: |
| maia-works | 8578 / 8694 | 0.2791 / 0.1590 | 403537 |
| maia-gym | 21887 / 21953 | 0.2452 / 0.1565 | 1936540 |
| carregado-docks | 200 / 212 | 0.2726 / 0.2010 | 1866576 |
| palmela-retail | 141 / 159 | 0.1270 / 0.1313 | 1211628 |
| palmela-works | 1458 / 1484 | 0.2809 / 0.2571 | 989526 |
| loule-retail | 7230 / 7236 | 0.1968 / 0.2340 | 161229 |
| faro-bus | 3986 / 3986 | 0.1727 / 0.1757 | 0 |
| faro-hospital | 12015 / 12051 | 0.1245 / 0.1180 | 239877 |
| faro-sports | 1824 / 1866 | 0.4003 / 0.3276 | 129890 |
| lisboa-school | 5925 / 5929 | 0.0617 / 0.0538 | 119374 |
| infesta-station | 9260 / 9360 | 0.5634 / 0.9735 | 110559 |

The largest triangle increase was 12.77% for Palmela retail.
Infesta exceeded the +0.25 ms limit on this pass (+0.4101 ms),
despite a p50 of 0.0943 / 0.0864 ms. Its p95 was the only overrun
in this set. ANGLE compiled the materials. The diagnostic run reported
X4000 warnings about possible uninitialized returns in the original
glass facade and in the candidate facade and utility roof functions.

Three consecutive isolated repetitions at Infesta produced p95 pairs
0.1081 / 0.0963, 0.1083 / 0.1006 and 0.1085 / 0.1023 ms. All three
met the budget. The first excursion did not recur. Its cause is unknown,
so the initial maximum is retained here.

### Validation

Node 24.19.0, NODE_OPTIONS=--max-old-space-size=4096.
`node --test --test-concurrency=1 "test/buildings/*.js"` passed 346/346
in 102.342 s, including 16 W348 tests. The original marine and city
snapshots run with the new layer disabled. The new tests hash residential
indexed geometry, UVs and attributes in eight mixed v8/v10 tiles with the
layer on and off, and check a synthetic residential SHA-256 captured
before implementation. The W340 test counts its own buildings via
onGeometry and checks the combined detail batch against 15%.

`node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
passed 7/7 twice in isolation, 154.471 s and 155.078 s. Paired wall p50
ratios in Ribeira, Ribeira das Naus, Cais do Sodre, Gaia and Aveiro order
were 1.000/0.954/0.991/0.965/1.002 and 1.021/1.057/1.020/0.969/1.016.

Full suite once with
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
3254 tests in 2143.700 s, 3251 passed, 1 failed, 2 skipped. The paired
building benchmark reported 0.9583 wall and 1.0495 CPU ratios. No building
or waterfront failure. The failed assertion reported Pico L1 in
`test/props/island-fields.test.js` ("island fields bound per-tile draws,
triangles, buffers and warm build times"). A targeted repeat passed
1/1 in 1.445 s. Pico L1 measured one draw, 1760 triangles, 11264 bytes,
6.28 ms median and 8.20 ms p90. The initial failure's cause is unresolved.
No props code or timing limits were changed.

### Integration requests

No rebake or cell changes. Check the eleven poses in the integrated game,
especially the station clock, street canopy clearance and the fade around
250 m. Repeat the Infesta GPU measurement under normal game load.

### Enum requests

None.

## Wave 40 (W340) — Round 2

### Distance, streets and roof silhouettes

The integrated starting revision was b14b590. The 150–800 m target is
within the normal L0 selection. The worker still returns one array from
`buildBuildings(tile, opts = {})`. No new textures, shader variants, tile
sections, imports from Three.js in the worker or per-building draws.
The optional `opts.modernPolish = false` keeps the round-one stream for
historical comparisons. Detail 0, L1 and Low stay on the original path.

- Generic apartment-slab and offset-volumes profiles can now appear in
  modern Porto, Minho and Madeira as well as the original mainland styles.
  Historic flags, recognised centres, regional variants, raised parts,
  landmark models and synthetic infill remain excluded. Street-facing
  surfaces require ground contact and an unobstructed edge. No changes to
  the regional palettes or building classification.
- modern-frontage.js exports `generation(building, finish)`,
  `frontageIndex(tile, neighbours = []) -> classify(edge)`,
  `frontageCode(plan, edge)`, MAIN, SIDE and modernFacadeGLSL.
  The high nibble of aFinish uses 4 + 3 * generation + street for eligible
  walls. The low nibble remains MAT. Utility buildings retain codes 1 and
  2 in the high nibble. A profile and seed fallback distinguishes older
  Lisbon slabs, suburban blocks and more recent glass/render construction.
  A raw start_date takes precedence where available. PTT1 only retains
  coarse appearance evidence, so decade assignments are visual estimates.
- The facade pass integrates slab highlights, balcony shadows, recessed
  bay groups and a vertical stair strip over the existing pixel footprint.
  The shader also accents parapet caps. The same grid serves distant
  mean shading, ordinary windows and the glass curtain module. No second
  emissive grid. Garage panels suppress the window light behind them.
- A 32 m index includes draped streets in supplied neighbouring tiles.
  Classify parallel, outward-facing segments by distance to their near
  kerb. Primary through tertiary and wide unclassified roads receive
  fascia bands and entrance shading. On selected frontages a projecting
  canopy is attached below the first slab. Residential side doors occupy
  the end bay opposite the entrance, subject to grade and headroom.
  Existing shop evidence suppresses garages. These are inferred uses.
- The wall details end at 250 m. A separate 800 m gate keeps the
  supported machine rooms, tanks, dishes, aerials and occasional railed
  maintenance terrace visible. The roof assembly uses an 8192 m offset
  in its anchor U, removed in the vertex shader. Attachment uses the
  actual lowered deck and inset checks. Cap undersides no longer share
  a coplanar top with the service core. No geometry on pitched decks or
  through courtyard holes. Roof equipment remains subject to a per-tile
  budget. Vertex submission and default shadow passes are still tile-based.
- With four groups already present, the existing pitched-roof stack path
  also accepts the new pieces. Bit 7 of aRoofDetail selects the distance
  gate and clears the finish before fragment shading. Other tiles share
  bld.detail with the utility builder. This avoids a fifth group in the
  camera controls. Batches can still differ by one draw per tile.
- An initial Guimarães comparison exceeded the existing 8% total limit
  against c858a44. Tiles with modern Minho plans now allocate 5% to
  their additions, leaving room for the original closed soffits. The
  unmodified test then passed all 9,920 ray checks with zero leaks.
  The other High tiers keep the round-one allowance. The original sparse
  minimum still applies outside Minho. The original Baixa, dock and utility
  digest values remain in the tests with the round-one path selected.
  The live path has separate material, distance, budget and utility checks.

### Camera checks and timings

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w340-r2.json`
reported no bad poses for the eight cameras. Use High, clear sky,
14 June 2026 at 11:00. Five fly views use 215–460 m above terrain and
three are street views on Rua Infante Dom Henrique, Rua de Santo Adrião
and Rua de António Patrício. Verify the integrated lighting and any
occlusion by other plugins there. No browser, rebake or commit.

Run `node client/buildings/tools/modern-audit.mjs --polish` for central
tile counts including infill. Run
`node test/buildings/roofscape-readback.mjs b14b590 --polish 0`
through index 7 for the building-only 3 × 3 window without infill.
The paired loader also reads the original modern-blocks.js from Git.
The existing ANGLE harness uses fixed lighting and the internal paired
filename baixa-noon. The printed pose and height identify the actual
camera. Measurements were taken under load on an RTX 5080, D3D11,
2560 × 1440, with 120 GPU queries per variant. Changed pixels measure
the extent of the difference, not a quality score.

| Camera | Central triangles before → after | Roof fitting triangles | Window draws before → after | p95 ms before → after | Changed pixels |
|---|---:|---:|---:|---:|---:|
| Lisbon Olivais | 10544 → 10546 | 728 | 20 → 18 | 0.3200 → 0.2671 | 148345 |
| Porto Boavista | 21284 → 24452 | 1816 | 22 → 22 | 2.3669 → 2.1577 | 275373 |
| Amadora street | 8699 → 8697 | 648 | 19 → 19 | 0.1799 → 0.2004 | 83144 |
| Braga | 35939 → 37735 | 712 | 18 → 20 | 0.7910 → 0.5136 | 301004 |
| Faro | 12051 → 12051 | 780 | 18 → 18 | 0.2605 → 0.3118 | 352862 |
| Funchal | 12558 → 14426 | 1116 | 22 → 23 | 0.1048 → 0.2578 | 146753 |
| Amadora aerial | 8699 → 8697 | 648 | 24 → 24 | 0.1048 → 1.4182 | 260967 |
| Porto street | 21284 → 24452 | 1816 | 21 → 21 | 0.3170 → 0.3611 | 612775 |

All eight central tiles used four groups. Camões went from 31,597 to
31,545 triangles and five to four groups. The 460 m Amadora view showed
259,061 changed facade pixels and 1,906 detail pixels. The two street
views in Amadora and Porto changed through shading alone. Spatial checks
cannot exclude all intersections, depth artefacts or visual popping in
the integrated game.

Two GPU observations exceeded the +0.4 ms p95 target. The Amadora
aerial sample above had p50 0.0737 → 0.0907 ms. Three repeats gave p95
0.3520 → 0.1206, 0.1424 → 0.4305 and 0.0968 → 0.1168 ms. An earlier
individual Boavista run with the same batching had p95 0.2698 → 1.3720 ms.
Two further repeats gave 0.1196 → 0.1467 and 0.1942 → 0.1360 ms.
The changed pixel counts were identical on repeats. The limit was met on
all five repeats but is not guaranteed under load. Existing X4000 warnings
for bldFacade and bldUtilityRoof appeared on both sides.

### Validation

Node 24.19.0, NODE_OPTIONS=--max-old-space-size=4096.

- `node --test --test-concurrency=1 "test/buildings/**/*.js" test/buildings/benchmark.mjs`
  passed 349/349 in 114.956 s. Paired building wall ratio 0.9448, CPU
  ratio 1.0298. The benchmark reported no regression.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  ran twice in isolation. First 7/7 in 167.040 s, second 5/7 in 131.214 s.
  Cais do Sodré and its parent failed on the second run. Paired wall 1.056
  exceeded 1.055 with CPU 1.049 above 1.02. The first run there measured
  0.995 wall and 1.020 CPU. Neither Ground nor its thresholds changed.
- One full run of `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 1,996.301 s. Node reported 3,197 tests, 3,185 passed,
  six failed, four cancelled and two skipped. Building benchmark ratios
  were 1.0068 wall and 1.0304 CPU, with no reported regression. The
  waterfront benchmark passed including Cais do Sodré (1.039 wall).
  Five building files could not load because architecture-models.js
  imported a then-missing client/landmarks/centro/w344-round4.js.
  Replaying index.js, regional-coverage, village-infill, wave18 and wave27
  once that dependency was present passed 167/167 in 10.354 s.
  The São Jorge ANGLE suite also reported a failed command with four
  cancelled checks. A separate serial replay of open-sea-detail.test.js
  and island-fields.test.js passed 23/24 in 201.888 s. Only the Props
  Pasture L1 assertion still failed (one draw, 2,030 triangles, 12,992
  bytes, 10.23 ms median and 15.53 ms p90).

### Integration requests

Check the eight poses in the integrated game, particularly distant
Amadora and Boavista under stable load. Review the Pasture L1 timing
with the Props owner. No changes to other modules or data are required
for the new facade codes.

### Enum requests

None.

## Wave 40 (W340) ? Round 2 rework

This supersedes the first Round 2 visual assessment. Its any-channel
difference count overstated contrast. The comparison below uses an
absolute Rec.709 weighted RGB difference above 20 on the 0?255 scale.
The reference is the integrated first round at b14b590. The rejected
intermediate work was uncommitted and is not the reference.

- The wall material now receives ceramic stairwells, shaded horizontal
  recesses and a light slab edge before the single window pass. Main
  road shops use that pass and leave a lobby bay. Street fascias, glass
  spandrels and side garages replace the underlying material and mask
  its emission. No alpha layer or duplicate glazing mesh is involved.
- Solid projecting slabs use five faces with a darker soffit, a 1.02 m
  projection on apartment blocks and 0.61 m on offices. Near canopies
  project 1.04 m. Sills and shutter housings stop at the window boundary.
  The original L0 building meshes cast shadows in the engine. The
  readback uses directional light without the live cascade shadow pass.
- Up to 61% of the existing detail allowance is reserved for 10-triangle
  rooftop rooms before allocating additional equipment and projecting
  courses. The largest room is 6.4 by 4.6 m and heights range from
  3.15 to 3.72 m. Placement checks the roof boundary and courtyard
  edges. Plant sits on the lid. A thin antenna crossbar was removed
  after the first 200 m proof showed it separated from a subpixel mast.
  Parapet caps are 42 cm wide using the original topology. Explicit roof
  colours still win over the new membrane palette.
- High uses the existing merged detail or pitched roof stack stream.
  Slabs and roof volumes share the 800 m gate. Street fittings use 250 m.
  The coarse LOD has no extra triangles. Historical digest fixtures still
  select the original stream. No expected digest has been replaced.

### Offscreen evidence

Run `node test/buildings/roofscape-readback.mjs b14b590 --polish --blocks --proof`.
The native D3D11 ANGLE readback renders three 30 by 18 m eight-storey
blocks at 1280 by 720. The PNG in test/buildings/modern-proof.png pairs
the reference on the left with the new output on the right, in order
Avenidas at 50 m, suburban at 200 m and glazed office at 400 m. Both
columns use the same integer zoom per row. Measurements precede cropping
and zoom. Foreground is the union of both silhouettes across all three
renders per distance.

| Distance | Avenidas | Suburb | Office | Changed / foreground | Foreground % | Full frame % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 m | 49.49% | 34.65% | 27.33% | 97,850 / 263,320 | 37.16 | 3.539 |
| 200 m | 50.39% | 36.56% | 38.36% | 8,006 / 19,165 | 41.77 | 0.290 |
| 400 m | 48.32% | 33.91% | 44.46% | 2,105 / 4,985 | 42.23 | 0.076 |

Reversing batch and triangle order with 24-bit depth changed 0?9 pixels
per image at 5, 15, 30, 50 and 60 m. All were at draw-group boundaries
within one pixel of another surface ID. Zero interior ties in the 21
views including 200 and 400 m. This checks static depth conflicts and
does not measure temporal shimmer in the integrated game.

Run `node test/buildings/roofscape-readback.mjs b14b590 --polish N`
for N from 0 to 7. These 2560 by 1440 High building-only comparisons
use up to nine decoded v10 tiles, no infill, 120 paired GPU samples
per variant on RTX 5080. Full-frame percentages include background.
Core counts use the central tile with normal infill via
`node client/buildings/tools/modern-audit.mjs --polish`. Count all
4+ storey flat MODERN_APARTMENT, CONTEMPORARY and TOWER records in
the denominator, including those ineligible for detail.

| Pose | Frame >20 | Cores | Projecting runs (blocks) | Draws before/after | p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Olivais | 4.151% | 49/52 | 7 | 20/18 | +0.0126 |
| Boavista | 6.966% | 52/63 | 23 | 22/22 | +0.1272 |
| Amadora residential | 1.160% | 56/75 | 4 | 19/19 | -0.7789 |
| Braga | 3.667% | 34/47 | 13 | 18/20 | +0.5030 |
| Faro | 10.776% | 25/25 | 12 | 18/18 | -0.0174 |
| Funchal | 3.360% | 41/42 | 13 | 22/23 | +0.0503 |
| Amadora skyline | 11.742% | same tile | 4 | 24/24 | +0.0298 |
| Antonio Patricio | 7.375% | same as Boavista | 23 | 21/21 | -0.1991 |

Braga breached the +0.4 ms target once. Three immediate paired repeats
gave +0.1837, -0.0117 and -0.7995 ms. Median costs were more stable
(+0.015 to +0.018 ms there). The timing spread precludes a guaranteed
p95 bound. Extra draws in Braga and Funchal are tile batches. All six
unique central tiles used four groups with 257/304 roofs equipped.
The targeted tests check a 65% minimum in each and a 15% detail triangle
ceiling. Amadora residential is a street pose in the current camera file.

### Validation

- Native block readback and order checks passed. All seven focused
  modern-block tests passed. The full Buildings module and benchmark
  passed 349/349 in 127.939 s. Wall ratio 0.9844 and CPU ratio 1.0485
  with no reported regression.
- Two serial isolated v7 waterfront terrain runs passed 7/7 each in
  142.981 s and 125.758 s.
- One full serial run with the 4096 MiB heap and Buildings benchmark
  took 2,207.849 s. Node reported 3,391 tests, 3,386 passed, three
  failed, two skipped and none cancelled. Buildings wall ratio 0.9964,
  CPU ratio 0.9935, no regression. Waterfront passed. During the run
  wave27.test.js could not import the then-missing Centro w344-round5.js.
  Biblioteca Joanina and Ermida da Memoria Nazare exceeded the Low
  material limit. A subsequent serial run of test/buildings/wave27.test.js
  and test/landmarks-centro/index.js passed 114/114 in 30.284 s.
  No files in Landmarks were modified by W340.

### Integration requests

Compare the eight poses in the composed scene, especially facade motion
at street level and Braga p95 under stable load. No tile rebuild required.

### Enum requests

None.

## Wave 40 (W340) ? Round 3 houses

### Selection

`node client/buildings/tools/house-audit.mjs` runs the landscape style
pass and builds eight central v10 L0 tiles at High detail 1 without
infill. Before this pass, among mapped records up to three storeys
excluding parts and historic flags, these were the principal candidates.
The proxy for a simple shell is no detail batch, no stack surface and
no W348 utility front. It cannot detect every shader-only regional
feature or distinguish a flat parapet from a completely plain flat roof.

| Archetype | Records | Simple | Already detailed |
| --- | ---: | ---: | ---: |
| TERRACED_HOUSE | 854 | 686 | 168 |
| DETACHED_HOUSE | 463 | 452 | 11 |
| RURAL_HOUSE | 83 | 82 | 1 |
| INDUSTRIAL_SHED | 16 | 0 | 16 |
| RETAIL_BOX | 3 | 0 | 3 |
| GARAGE_SHED | 76 | 0 | 76 |

All sampled sheds and retail boxes already carried W348 codes. Leave
those alone. The 69 low MODERN_APARTMENT records and 36 GENERIC records
without fixtures are outside the three selected house types.

### Rendering

- Only mapped, ground-bearing, one to three storey houses qualify.
  Exclude named regional variants, centre replacements, town profiles,
  shops, historic fabric, parts, courtyards and synthetic or relocated
  records. House details are for High and Medium L0 detail 1. Detail 2
  already has a separate extras pass. Low and coarse geometry are
  unchanged. These are visual approximations, not dated reconstructions.
- Opaque plinths, corners, courses and eave shading precede the original
  openings. Granite, Madeira, southern limewash and suburban finishes
  use distinct colours. Nibbles 13 and 15 in aFinish retain the low MAT
  nibble. A street-facing garage reuses the opaque shutter and emission
  mask. Appearance bit 14 lowers a central window only where a balcony
  was actually emitted. Night bay coordinates are unchanged.
- Projecting eaves extend 52 cm. A capped chimney intersects the roof
  pitch. Solid balcony slabs have masonry returns and a darker coping.
  Rural granite houses can reuse site-tested stone steps with a 6.5 cm
  offset door. A lean-to has three walls and a pitched lid against a
  clear side. No speculative parcel fences or gates without lot lines.
  Keep explicit roof paint and slate. Untagged clay uses seeded tones.
  Existing regional stacks and stairs take priority.
- All new geometry uses bld.roof.tile with the existing 800 m anchor.
  Subtract the apartment and utility batches before spending the 14%
  tile allowance, halved on Medium. Historic Minho uses 5% before
  halving. A very small tile below 120 base triangles has an absolute
  allowance of up to 150 at High for an isolated house. On tiles with
  at least ten qualifying plans and over 40% house plans, apartment
  detail gets 9.2% instead of its normal allowance unless the tighter
  Minho rule applies. This makes room for houses in Santarem and Loule.
  Dense tiles distribute single features. Isolated examples can show
  the combined assembly. No new material, tile format or collision data.
- The northern audit reads the low material nibble. Settlement and
  marine reference tests disable the new house pass for the original
  shell comparison, just as they isolate the older detail passes.
  No digest values changed.

### Offscreen proof

`node test/buildings/roofscape-readback.mjs --houses --blocks --proof`
renders three 14 by 10 m houses using native ANGLE at 1280 by 720.
Compare the same tree with the house geometry and shader hooks removed
against the enabled pass. The three rows of test/buildings/house-proof.png
are Ribatejo at 50 m, Beira granite at 200 m and Madeira at 400 m.
Reference left, candidate right. Identical nearest zoom per pair.
Count absolute Rec.709 weighted RGB differences above 20 on the byte
scale before cropping. Object percentages use the union of silhouettes.

| Range | Ribatejo | Granite | Madeira | Strict / object pixels | Object % | Whole frame % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 m | 43.95% | 50.41% | 18.79% | 17,423 / 46,154 | 37.75 | 0.6302 |
| 200 m | 47.33% | 48.88% | 18.71% | 1,231 / 3,212 | 38.33 | 0.0445 |
| 400 m | 44.85% | 43.59% | 13.60% | 278 / 817 | 34.03 | 0.0101 |

These differences include roof colour and facade finishes. Reversing
draw and triangle order changed at most two pixels per view, all on
surface boundaries. No interior ties across 21 static images from
5 to 400 m. This does not measure temporal shimmer, composed lighting,
live terrain occlusion or actual engine shadow cascades.

### Eight camera checks

Run `node test/buildings/roofscape-readback.mjs --houses N` for N from
0 to 7, plus `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w340-r3.json`.
Eight positions passed. Each comparison uses up to nine decoded v10
tiles, landscape rural styling, High building geometry, no infill,
2560 by 1440 and 120 paired D3D11 queries per variant on RTX 5080.
Frame differences use the same threshold above 20. Triangles and
counts of treated houses are for the central tile alone. Draw counts
are for the visible neighbourhood and were identical before and after.

| Camera | Facades / geometry (houses) | Triangles before/after | Draws | Frame % | Delta p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vila Verde | 76 / 8 | 2070 / 2234 | 16 | 3.379 | +0.0429 |
| Seia | 161 / 39 | 5106 / 5816 | 17 | 2.705 | -0.0001 |
| Santarem | 94 / 14 | 3514 / 3484 | 17 | 1.905 | -0.0222 |
| Beja | 44 / 14 | 26856 / 27076 | 25 | 3.727 | +0.2205 |
| Loule | 68 / 12 | 7226 / 7054 | 10 | 2.080 | +0.0025 |
| Canical | 341 / 115 | 15996 / 17922 | 18 | 3.959 | +0.0136 |
| Fafe | 33 / 4 | 1470 / 1590 | 11 | 4.355 | +0.0009 |
| Sabugal | 13 / 3 | 538 / 578 | 10 | 4.461 | +0.0027 |

830 houses received wall finishes, 209 received new solid fixtures.
The maximum triangle increase was 13.91% in Seia. The largest p95
increase was 0.2205 ms at Beja. Four initial higher poses were reframed
to show individual houses, including the outdoor stair at Fafe.

### Validation

- Focused house and regression tests passed 27/27. The Buildings
  module with benchmark passed 353/353 in 92.369 s. Wall ratio 0.9148,
  CPU ratio 1.0000, no reported regression.
- Both isolated v7 waterfront terrain runs passed 7/7 in 154.323 s
  and 144.575 s.
- After the interrupted run, the Buildings package and benchmark passed
  353/353 again in 117.929 s. Wall ratio 0.8928 and CPU ratio 1.0210,
  no reported regression. Repeated the native house readback successfully.
  Added explicit visibility targets to Beja, Loule, Fafe and Sabugal,
  38 m along each sightline in plan. Camera positions and viewing angles
  are unchanged. All eight pose checks passed including target occlusion.
- One complete serial run after resuming with NODE_OPTIONS set to
  --max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  completed in 2,500.420 s. Of 3,466 tests, 3,464 passed, two were
  skipped, none failed or were cancelled. Buildings wall ratio 0.9993,
  CPU ratio 1.0044, no regression. The waterfront benchmark passed.

### Integration requests

Review the eight poses in the composed scene, particularly the stair
at Fafe, the rooflines in Madeira and the mixed house/apartment tiles
at Santarem and Loule. No tile rebuild required.

### Enum requests

None.

## Wave 40 (W340) ? Round 4 historic townhouses

### Audit and scope

Run `node client/buildings/tools/front-audit.mjs` to survey the central
v10 L0 tiles of the eight Round 4 views, with the landscape styling pass,
High quality and no infill. Count emitted facade records with two through
five storeys excluding parts. The simple-shell proxy is no separate
detail span and no stack-marked triangles in the pitched roof. It can
include shader-only detail, flat parapets and W348 utility treatments.
It is not a classification of every house in Portugal.

| Emitted archetype | Total | Without those fixtures |
| --- | ---: | ---: |
| HISTORIC_TOWNHOUSE | 3496 | 2454 |
| TERRACED_HOUSE | 343 | 246 |
| MODERN_APARTMENT | 150 | 125 |
| DETACHED_HOUSE | 101 | 79 |
| CIVIC | 43 | 30 |

- Select the historic urban types and compatible centre, historic or
  regional domestic fronts. Use explicit start dates to exclude 1950
  and later. When dates are unavailable the archetype and regional
  profile are proxies. Avoid adding period trim to undated modern
  apartments, utility buildings, parts, replacements and R3 house
  fronts. Modern apartment controls retain the R2 pass.
- On Medium and High L0 detail 1, bit 15 of the existing appearance
  finish selects the treatment. Quoins, plinths, string courses,
  moulded heads and cornice shadows use the original opening grid.
  Stone varies by region. A filtered lozenge field fills tiled walls
  without an atlas motif. The paired timber leaves have recessed panels
  and a transom. Shop kick plates and fascia use the existing masks.
  No changes to decor, awnings or interior generation.
- French windows reach the sill on selected first floors. Iron pickets,
  rings and handrails replace the original railing mask and suppress
  emission at the same locations. No transparent wall layers. Preserve
  existing Porto projection rules and Minho timber balconies.
- New roof geometry reuses the pitched roof buffer, with 10 triangles
  per 36.5 cm eave projection and 26 per gabled dormer. Dormers use
  slope-tested sites and glazing boxes projecting 7 cm. Exclude the
  existing Porto and Pombaline fixture paths, previously decorated roofs
  and historic Minho cells that already spend their eave allowance.
  Cap new spending at 5.5% and subtract previous passes from a combined
  14.9% of the base triangle count. Medium halves the remainder.
  Low, detail 0 and the separate detail 2 extras path are unchanged.
- The marine support and settlement shell reference fixtures opt out
  via periodFronts:false alongside the previous polish switches. Their
  original hashes predate both the appearance bit and the roof pieces.
  No expected digest has changed. Dedicated tests exercise the enabled
  stream, light grid, date and LOD guards, roof counts and duplicate faces.

### Native ANGLE evidence

`node test/buildings/roofscape-readback.mjs --fronts --blocks --proof`
compares the same working tree without and with the period pass and
its GLSL hooks. The 1280 by 720 renders use an absolute Rec.709 weighted
RGB difference above 20 on the 0 to 255 scale before cropping. Object
counts use the union of both silhouettes. The PNG at
test/buildings/front-proof.png shows the reference on the left and
candidate on the right, with identical zoom within each row. Rows show
Alfama at 10 m, Coimbra at 50 m and Funchal at 200 m.

| Distance | Alfama | Coimbra | Funchal | Changed / object pixels | Object % | Full frame % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 m | 24.75% | 25.27% | 19.72% | 245466 / 1055775 | 23.25 | 8.878 |
| 50 m | 17.22% | 22.80% | 18.83% | 10910 / 55620 | 19.62 | 0.395 |
| 200 m | 11.75% | 12.35% | 23.95% | 638 / 3984 | 16.01 | 0.023 |

Reversing batch and triangle order changed zero pixels in the 18
isolated renders at 5, 10, 30, 50, 60 and 200 m. The single-building
tile budget is below ten triangles, so this comparison isolates the
facade treatment. Roof pieces are tested in dense fixtures and the
real tile runs. These are building-only readbacks, without temporal
filtering, the live shadow pass or integrated street occlusion.

### Eight camera checks

Run `node test/buildings/roofscape-readback.mjs --fronts N` for N from
0 to 7. The 2560 by 1440 High run uses up to nine styled v10 cells
without infill and 120 paired D3D11 queries per variant on RTX 5080.
Frame percentages include the background. Draw counts cover all
visible batches and were unchanged in every view. Geometry counts
refer to the central tile only. The eight positions passed
`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w340-r4.json`.

| View | Treated | Eaves | Dormers | Extra triangles | Draws | Frame % | First p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Alfama | 767 | 87 | 39 | 1884 | 19 | 6.730 | +0.0637 |
| Ribeira | 417 | 0 | 0 | 0 | 19 | 8.218 | -0.3642 |
| Cedofeita | 446 | 0 | 0 | 0 | 20 | 8.003 | +0.0320 |
| Coimbra | 773 | 132 | 54 | 2724 | 19 | 37.377 | +0.6463 |
| Evora | 863 | 210 | 0 | 2100 | 17 | 20.756 | +0.0162 |
| Faro | 32 | 12 | 0 | 120 | 17 | 4.796 | -0.6128 |
| Funchal | 163 | 112 | 0 | 1120 | 18 | 7.638 | +0.4924 |
| Guimaraes | 98 | 0 | 0 | 0 | 15 | 7.771 | +0.0493 |

3,559 records received the period finish. New geometry totals 553
eaves and 93 dormers, or 7,948 triangles on a base of 287,625.
The first Coimbra attempt ran out of memory during shader compilation.
A serial retry completed. Coimbra and Funchal exceeded +0.4 ms p95 on
their first completed measurements, with p50 deltas of +0.0953 and
+0.0394 ms respectively.

Three paired reruns per view gave p95 deltas of +0.1439, +0.1986 and
+0.0101 ms at Coimbra, and +0.1971, -0.2475 and +0.0713 ms at Funchal.
All six were below +0.4 ms. This variability limits confidence in the
worst-case bound. Frame difference percentages were reproducible.

### Validation

- The serial Buildings module and benchmark passed 357/357 in 208.997 s.
  Wall ratio 0.9972, CPU ratio 0.9956, no reported regression.
- Both isolated v7 waterfront terrain runs failed timing assertions.
  The first passed 3/7 in 285.849 s. Paired wall ratios exceeded 1.055
  for Ribeira (1.064), Cais do Sodre (1.074) and Aveiro (1.179).
  The second passed 5/7 in 372.428 s. Ribeira das Naus reached 1.092.
  These jobs measure terrain, roads, areas and mesh merging without
  calling buildBuildings. No changes were made to the Ground module.

### Landmark coverage after the clean recapture

The architect reported that all six views rendered correctly with the
pre-guard Round 3 tree after memory pressure cleared. See
logs/regress-r6/recapture-pre-guard-clean.png for Sao Vicente, Batalha,
Clerigos, Oeiras, Seia and Santarem. The earlier capture artefacts came
from cells failing to load under memory pressure. Removed the temporary
Round 1 override and the list of replacement IDs from buildBuildings.
All cells use the normal Round 2 through 4 eligibility and budget rules.
The standard BF.LANDMARK exclusion still protects replacement models.

Run `node test/buildings/landmark-guard.mjs` for the inventory and
`node --test test/buildings/landmark-guard.test.js` for assertions.
The audit reads v10 owner cells plus neighbouring claims, resolves the
urban neighbourhood and landscape style, then builds High L0 with infill.
It no longer loads a Git reference or pins geometry buffer hashes.

| Site | Cell x/y | Emitted owners | Intersecting source records (OSM id, archetype, metres) |
| --- | --- | ---: | --- |
| Cabo de Sao Vicente | -151/-573 | 1 | 156529305 GENERIC 2.951875, 304565175 RURAL_HOUSE 2.951875 |
| Clerigos | -79/320 | 1179 | -19151212 HISTORIC_TOWNHOUSE 15.84, 1387076528 TOWER 40, 1387077934 TOWER 50, 1387077935 TOWER 60, 1387077936 TOWER 75, -19135485 CHURCH 10.9 |
| Batalha | -117/-2 | 37 | -1632942 GENERIC 6.50, 444670162 CHAPEL 7.20, 444670164 CHURCH 10.90, 444670166 GENERIC 9.35 |
| Batalha east | -116/-2 | 84 | 444670163 CHAPEL 7.20 |
| Oeiras | -201/-211 | 269 | -12422065 PALACE 8.95 |

All listed records are suppressed by BF.LANDMARK except for
the neighbouring church -19135485. No generic owner
intersects a replacement. The audit compares the highest indexed vertex
above original ground against three times the OSM height where tagged,
otherwise three times the v10 height proxy. Two unmeasured man_made towers
501856150 and 1160786445 have placeholder heights of 2.90 and 3.65 m.
Both use the 15 m default in structure-height.js.
For heightless resolved towers the test caps the result at the larger
of 15 m and the original height, including raised parts. It checks all
position components for finiteness.

The five cells emitted 1,570 owners. All positions were finite and
all heights were within the limits above. Compared with disabling the
three detail passes, Clerigos gained 30,316 facade vertices marked for
the period finish without adding geometry. Oeiras changed from 12,369
to 12,271 triangles. No cell gained a draw call. Cabo's single owner
still uses 84 triangles under the national rules.

The worker test also dispatches base-only requests with landscape,
local tile reads and structured transfer. It requires terrain and
facades without fallback for all five cells.

### Earlier validation with the temporary override

- The first module run caught an overly strict test assumption about
  unmeasured historic towers and raised parts. After correcting that
  assumption, the serial module plus benchmark passed 363/363 in
  294.633 s, wall ratio 1.0188, CPU ratio 1.0064, no regression.
- One full serial run with the 4096 MB heap and Buildings benchmark
  completed in 3875.131 s. Of 3542 tests, 3537 passed, 3 failed,
  2 skipped and 0 cancelled. Buildings benchmark ratios were 0.9147
  wall and 0.9583 CPU. The replacement tests passed.
- The Evora GLES facade test timed out spawning PowerShell during the
  full run. Its isolated rerun passed 1/1 in 18.119 s with the ANGLE
  X4000 shader warning for f_bldFacade. The other failures are Ribeira
  and its parent waterfront timing test. The Ground wall ratio was
  1.077 against 1.055 and CPU 1.031 against 1.020.

### Validation after removing the temporary override

- Serial Buildings tests and benchmark passed 363/363 in 198.798 s.
  Wall ratio 0.9885, CPU ratio 0.9185. No regression reported.
- One full serial run with a 4096 MB heap took 2941.432 s. Of 3584
  tests, 3576 passed, 6 failed, 2 skipped and 0 cancelled. The
  landmark checks passed. Buildings benchmark ratios were 0.991
  wall and 1.0135 CPU, with no reported regression.
- Ground failed on Ribeira and Cais do Sodre (paired wall ratios
  1.125 and 1.087) and their parent waterfront test. Landscape
  reported 64.43 ms p95 against 55 ms for Cabo Girao. Shared dense
  tile decode reported 25.340 ms p95. The QA hand-off test received
  a Windows UserDataDir policy verification error instead of its
  expected early-exit diagnostic.

### Integration requests

None. No tile rebake or per-site configuration required.

### Enum requests

None.

## Wave 40 (W340) - Round 5 regional houses and postwar flats

### Audit

Run `node client/buildings/tools/regional-audit.mjs` for the eight
central v10 L0 cells. This counts emitted owners after rural styling
at High with no infill. It also classifies the facade batch by actual
rendered archetype. The counts describe these samples only.

| View | Owners | Most common facade | Triangles |
| --- | ---: | --- | ---: |
| Mertola | 15 | 4 historic townhouses | 753 |
| Olhao | 1996 | 1592 terraced houses | 84886 |
| Tavira | 149 | 77 terraced houses | 8570 |
| Soajo | 344 | 155 detached houses | 11143 |
| Rio de Onor | 109 | 82 terraced houses | 4144 |
| Sao Roque, Funchal | 286 | 179 detached houses | 7548 |
| Ponta Delgada | 189 | 111 terraced houses | 5059 |
| Olivais | 196 | 107 modern apartments | 10544 |

The main gap was small domestic fronts outside the previous period and
suburban passes. Existing regional generators already place pierced
stacks, mirantes, external stairs and parapets where roof and clearance
tests permit them. This pass retains those site checks, roof shapes,
fixture counts and heights. No per-cell or monument exceptions.

### Implementation

- Opaque GLSL on the original facade uses the existing style, material,
  archetype, seed and finish. Preserve room columns, ground access,
  party walls, the period-front pass, tiled motifs and dry schist.
  Plastered southern cottages gain whitewash, double barras and
  blue, ochre, red or green reveals. Algarve platibandas have diamond
  panels. Recessed decks gain pale or clay paving and white caps unless
  a roof colour was supplied. Existing lace chimneys gain coloured lids.
- Northern houses use staggered granite courses, dressed surrounds and
  wooden balconies. The rails mask both glass and night emission. Keep
  the existing stone stair sites and give regional stair landings darker
  stone and a recessed-looking door with 6.5 cm wall clearance.
- Island plaster houses use jointed basalt quoins and deep surrounds.
  Madeira clay hip roofs use the existing Marselha tile course shader.
  No roof conversion or forced material change on thatch or slate.
- The existing first apartment generation controls paired stepped
  balcony setbacks, sliding aluminium marquises and open rails. Slabs
  step inward within the original projection. Actual years are used
  when available, otherwise the existing generation heuristic applies.
- The eight central cells retain the same 3,284 owner tops, facade
  streams, indices, 132,647 triangles and batch counts. No new geometry
  layers, translucent passes or extra draw calls. The regionalFinish
  test switch controls the geometry and colour pass. The comparison
  harness also removes the matching shader terms on its baseline.

### Native ANGLE readback

Run `node test/buildings/roofscape-readback.mjs --regional --blocks --proof`.
The paired 1280 by 720 renders count absolute Rec.709 luma differences
above 20 on a 0 to 255 scale over the union of the two silhouettes.
The PNG test/buildings/regional-proof.png shows the Alentejo at 10 m,
Minho at 50 m and the Azores at 200 m with the baseline on the left.
Measurements precede cropping and zoom.

| Fixture | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Alentejo | 23.63% | 17.50% | 15.70% |
| Algarve | 23.92% | 38.47% | 42.08% |
| Minho | 27.32% | 16.49% | 7.36% |
| Tras-os-Montes | 31.69% | 19.01% | 8.94% |
| Madeira | 10.16% | 9.10% | 10.38% |
| Azores | 12.92% | 13.24% | 12.35% |
| Postwar | 20.20% | 19.69% | 20.22% |
| Changed / object pixels | 461698 / 2190504 | 21683 / 117386 | 1339 / 8175 |
| Pooled object pixels | 21.08% | 18.47% | 16.38% |
| Full frames | 7.157% | 0.336% | 0.021% |

Reversing batches and triangle order at 5, 10, 30, 50, 60 and 200 m
changed at most three pixels per image on seams between groups and
zero interior pixels above threshold across 42 comparisons.

### Camera checks

Run `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w340-r5.json`
and `node test/buildings/roofscape-readback.mjs --regional N` for N from
0 to 7. All poses passed. The native building-only comparison uses the
available 3 by 3 neighbourhood at 2560 by 1440 without infill and 120
paired D3D11 queries per variant on RTX 5080. Percentages include
background. Draw counts were identical in both variants.

| View | Frame change | Draws | p95 before / after ms |
| --- | ---: | ---: | ---: |
| Mertola | 4.798% | 12 | 0.0862 / 0.1003 |
| Olhao | 22.792% | 21 | 0.5713 / 0.7692 |
| Tavira | 7.436% | 18 | 3.7082 / 3.5563 |
| Soajo | 7.920% | 17 | 0.3987 / 0.4224 |
| Rio de Onor | 4.206% | 3 | 0.0665 / 0.0731 |
| Funchal | 7.171% | 23 | 3.3908 / 2.0951 |
| Ponta Delgada | 4.587% | 15 | 0.4885 / 0.5715 |
| Olivais | 1.544% | 24 | 0.8440 / 0.5422 |

Maximum observed p95 increase was 0.1979 ms. Large baseline outliers
make negative deltas unreliable as speedup estimates. These tests omit
integrated terrain, live shadows, temporal processing and street clutter.
Tavira, Rio de Onor and Ponta Delgada were moved closer to residential
fronts within the same cells after the first framing showed little wall
area. Their table entries use the final poses.

### Validation

The original settlement shell fixtures already disable the W340
finishes. They now also opt out of regionalFinish because the Marselha
course bit changed the Se and Avenida Arriaga roof buffers on the
first module run. No expected digest was edited. Enabled roof metadata,
heights and topology are tested separately in regional-finish.test.js.
That first run passed 363/366, with those two reference mismatches
and a PowerShell timeout on the grazing-angle roller shader test.

- Final serial Buildings run with benchmark passed 366/366 in 331.728 s.
  Wall ratio 1.0097, CPU ratio 0.9815, no regression.
- One full serial run with a 4096 MB heap and the Buildings benchmark
  completed in 7279.941 s. Of 3690 tests, 3678 passed, 10 failed,
  2 skipped, 0 cancelled. All new regional tests passed. Buildings
  benchmark ratios were 0.9666 wall and 0.9452 CPU, no regression.
- The Porto, Evora and grazing-angle roller shader tests timed out
  spawning PowerShell. All three passed on an isolated serial retry
  in 74.001 s without changes to the shaders, tests or timeouts.
- Other failures were Ground dense L0 (31.25 ms versus 30 ms),
  Ribeira and Aveiro (1.091 and 1.081 paired wall ratios) and the
  parent waterfront test, Landscape Cabo Girao (98.7 ms versus 55 ms)
  and two QA startup tests reporting a Windows UserDataDir policy
  verification error before the expected fake-process diagnostics.

### Integration requests

None. No rebake. The eight review poses are in
tools/qa/cameras/polish-w340-r5.json.

### Enum requests

None.

### Round 6 - W340, Vale do Sousa and adjoining municipalities

#### Diagnosis and scope

Central Lordelo L0 has 27 mapped records and generated 192 infill
houses in the standalone audit. OSM 150223192 is a roughly 190 m
residential slab with five estimated floors and height 14.65 m. Repeated
room widths and the continuous glazing treatment made it read as a
single dark band. The site has residential raster coverage. The new
pass breaks the wall into stair cores and short apartment fronts while
retaining the source outline, storey count and height.

- north-fabric.js uses CAOP names or municipality codes for Paredes,
  Pacos de Ferreira, Lousada, Felgueiras, Penafiel, Santo Tirso and
  Guimaraes. It excludes historic centre coverage, flagged heritage,
  landmark replacements, parts and elevated shells. Synthetic records
  have no CAOP field. They inherit the treatment only where mapped
  municipality names agree on membership. No cell or monument list.
- The v10 input does not always contain source tags. Industrial,
  warehouse, commercial and retail building tags have priority, with
  existing shed and retail archetypes as evidence. Industrial land use
  or LC.INDUSTRIAL can reclassify broad untyped footprints subject to
  area, edge length and level checks. Explicit residential tags take
  precedence over this raster inference. Where roof tags are absent
  the new low slope stays within the source height. W348 utility
  orientation and roof seams are reused. Light sheet panels, loading
  doors, glazed showrooms and sign trays use opaque material masks.
  The trays contain a geometric mark without invented business names.
- Low houses use paint or ceramic courses, terracotta roof finishes,
  balconies and estimated hips. Three to six storey residential fronts
  use varying bay widths, marquises, open rails and vertical stair
  strips on the existing room grid. Nibble 3 of aFinish carries the
  new codes on the existing facade stream. Far geometry is unchanged.
- For mapped houses with a 4.8 to 14 m setback, the nearest facing
  street segment determines a conservative wall and metal gate line.
  Check the party-wall index, road and water clearance and five terrain
  heights. Skip abrupt grades. This is a visual approximation of the
  street boundary, without cadastral lines or new collision geometry.
  Three opaque solids share the existing roof stream and 250 m cutoff.
  The street work consumes the remaining detail allowance after modern
  and utility passes. Historic Minho eaves retain the stricter shared
  5% allowance. No terrain, landcover or tile data was edited.

#### Reproducible central-cell survey

Run `node client/buildings/tools/north-audit.mjs`. High L0, styled
v10 inputs, including infill. Five unique cells for the eight views.
Counts are emitted owners, then workshop/showroom/house/apartment
finish counts. House counts include single-storey and infill facades.

| Area | Owners | Finish counts | Gates | Triangles before / after |
| --- | ---: | --- | ---: | ---: |
| Lordelo | 219 | 1/0/209/1 | 2 | 3815 / 3869 |
| Pacos street | 42 | 1/0/27/7 | 4 | 1794 / 1814 |
| Pacos aerial | 44 | 1/1/30/2 | 3 | 2865 / 2879 |
| Lousada | 171 | 1/1/162/0 | 1 | 6368 / 6282 |
| Felgueiras | 161 | 0/2/108/28 | 11 | 6470 / 6474 |

All 637 owners retained their source levels, height and ground.
Four batches per owner cell in both variants. The total rose from
21,312 to 21,318 triangles, with a largest local increase of 1.42%.
Sloping single-plane roofs can replace more expensive flat parapets.
Tests also check deterministic geometry, road setback, water,
municipality scope, explicit roof tags, LOD and the apartment light grid.

#### Offscreen evidence

Run `node test/buildings/roofscape-readback.mjs --north --blocks --proof`.
The reference disables northFabric and removes its shader terms.
At 1280 by 720 the threshold is absolute Rec.709 luma difference
above 20 on a 0 to 255 scale, over the union of both silhouettes.
test/buildings/north-proof.png shows the workshop at 10 m, villa
at 50 m and apartments at 200 m. Left is the reference.

| Fixture | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Workshop | 75.19% | 75.58% | 72.16% |
| Villa | 55.58% | 74.59% | 81.00% |
| Apartments | 59.05% | 58.54% | 49.58% |
| Showroom | 78.64% | 87.49% | 83.25% |
| Changed / object pixels | 1576062 / 2319824 | 140441 / 200808 | 9196 / 14228 |
| Pooled object pixels | 67.94% | 69.94% | 64.63% |
| Full frames | 42.753% | 3.810% | 0.249% |

The first reversed-order run exposed a one-pixel balcony seam. The
new front now meets the slab nose and has a flush rail without an
internal lid. Across 24 final comparisons at 5, 10, 30, 50, 60 and
200 m, no interior pixels exceeded the threshold. Only one boundary
pixel exceeded it on the 200 m villa.

#### Camera and GPU checks

The eight poses in tools/qa/cameras/polish-w340-r6.json passed
tools/qa/pose-check.mjs. Absolute h uses terrainSampler plus 1.75 m
or 100 m. Run `node test/buildings/roofscape-readback.mjs --north N`
for N from 0 to 7. The native ANGLE RTX 5080 comparison uses the
available 3 by 3 neighbourhood, infill, High and 120 queries per
variant at 2560 by 1440. Percentages include background. These are
building-only results without integrated terrain, trees or traffic.

| View | Ground / h (m) | Frame change | Draws before / after | p95 before / after (ms) |
| --- | --- | ---: | --- | --- |
| Lordelo street | 199.231 / 200.981 | 63.417% | 12 / 12 | 0.3549 / 0.4642 |
| Lordelo aerial | 198.795 / 298.795 | 4.815% | 16 / 16 | 0.0782 / 0.1037 |
| Pacos street | 300.889 / 302.639 | 39.747% | 13 / 13 | 2.4160 / 2.4121 |
| Pacos aerial | 304.025 / 404.025 | 6.846% | 10 / 10 | 0.0949 / 0.0980 |
| Lousada street | 289.404 / 291.154 | 24.077% | 13 / 13 | 1.6376 / 2.7420 |
| Lousada aerial | 287.675 / 387.675 | 7.265% | 13 / 13 | 0.0984 / 0.1031 |
| Felgueiras street | 321.316 / 323.066 | 34.923% | 16 / 16 | 0.4614 / 0.4813 |
| Felgueiras aerial | 315.321 / 415.321 | 15.851% | 18 / 17 | 0.1721 / 0.1697 |

The first Lousada street run exceeded +0.4 ms at p95 (+1.1044 ms).
Its median delta was +0.0058 ms. Three paired repeats gave p95 deltas
of +0.0312, -0.0332 and +0.0184 ms. This leaves uncertainty about
worst-case GPU timing under concurrent load. No extra draws.

#### Validation

The first module run passed 367/371. Three PowerShell GLES launches
timed out and the historic Guimaraes eave test caught excess triangles.
Sharing the existing Minho budget fixed the latter without changing the
reference test. Both Guimaraes owner checks passed with zero leaks in
9,920 rays. The five central survey counts remained unchanged.

The second serial module run passed 368/371 in 315.959 s. The facade
strip, Porto and closed roller tests hit the 30 s PowerShell timeout.
The Buildings benchmark reported no regression (wall ratio 0.9674,
CPU ratio 1.0395). All five north-fabric tests passed.

One full serial run with a 4096 MB heap and the Buildings benchmark
completed in 4970.981 s. Of 3739 tests, 3719 passed, 18 failed and
2 skipped. The Buildings benchmark reported no regression (wall
ratio 1.0584, CPU ratio 1.0143). The five new tests passed.

- Porto and Evora timed out spawning PowerShell. All four GLES tests
  passed together in an isolated serial invocation (106.795 s, longest
  individual run 29.449 s) with unchanged timeouts.
- Ground had four street and waterfront payload hash mismatches plus
  the parent test, and five waterfront timing failures plus the parent.
  No Ground references were changed.
- Four QA startup checks failed at Windows UserDataDir verification.
  Shared dense tile decode reported p95 59.607 ms.

#### Integration requests

No tile rebake. Eight absolute-height review poses are in
tools/qa/cameras/polish-w340-r6.json. Live street occlusion and final
appearance with vegetation and traffic remain for integrated captures.

#### Enum requests

None.

### Round 7 - W340, suburban apartment belts

#### Review corrections

- Reframed the Round 5 Rio de Onor view above the previous canopy.
  The new 36 m sight line clears sampled vegetation proxies and the
  building obstruction query. Mertola and Olivais now aim at facade
  centres 50 m away. All three use absolute heights. The integrated
  scene with live vegetation remains the final occlusion check.
- Alentejo low plaster houses, including short historic townhouses,
  get a wider blue, ochre or red barra following the pavement, a narrow
  tracer, a coloured cornice and 24 cm opening surrounds. Lisbon
  post-war apartments get larger aluminium marquises and paired steps
  with deeper returns and contrasting lips on the projected courses.

#### Selection and cost

- suburban-belts.js recognises CAOP codes or municipality names for
  Sintra, Amadora, Odivelas, Loures, Almada, Seixal, Barreiro, Maia,
  Valongo, Gondomar, Vila Nova de Gaia, Matosinhos, Braga and Guimaraes.
  Coastal exclusions in Gaia and Matosinhos use parish names and sea
  coverage. Historic districts, heritage flags, landmark replacements
  and building parts retain the existing selection. No address lists.
- The belt treatment uses modern apartment plans with 6 to 12 levels,
  at least 115 square metres and 15 m to the eaves. The Lisbon post-war
  style also covers 4 and 5 storeys. Explicit building use and start
  year take priority. Most sampled blocks have no recorded vintage.
  In that case the existing era, plan compactness and building seed
  select a plausible finish. These estimates do not date the buildings.
- Finish words 54 to 59 use the existing room grid and party masks.
  Short runs of open and enclosed balconies alternate with stair bays,
  vertical render colours and horizontal floor bands. More recent
  blocks use light render and opaque blue-green glazing on the rails.
  Shops take a street edge from retail evidence or an inferred subset
  of broad main-road fronts. A ten-triangle pitched awning projects
  over one shop bay if clearance and budget allow. Nearby food and
  shop POIs reserve their frontage for Decor. The awning shares the
  existing batch and street cutoff. No extra textures or draw calls.
- Run `node client/buildings/tools/belt-audit.mjs` for the styled v10
  L0 owner cells with infill. The 28 poses in polish-w340-r7.json use
  sampled terrain plus 1.75 or 100 m. Across 16 unique cells all 3204
  owners retained levels, ground and height. There were 179 older,
  108 recent and 12 post-war finishes, including 62 retail fronts.
  Four batches per cell in both variants, 157173 to 157171 triangles.
  Street details compete for the existing capped allowance.

#### Offscreen evidence

Run `node test/buildings/roofscape-readback.mjs --belts --blocks --proof`.
The reference retains Round 6 and removes the Round 7 shader terms
and mesh changes. Absolute Rec.709 luma delta above 20 of 255, over
the union of visible building pixels at 1280 by 720.

| Fixture | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Alentejo | 14.89% | 13.89% | 19.33% |
| Post-war | 58.78% | 57.11% | 48.17% |
| Older render | 42.30% | 45.67% | 32.84% |
| Recent | 67.78% | 62.29% | 49.95% |
| Pooled by visible pixels | 52.72% | 52.66% | 41.34% |
| Whole frame | 36.09% | 3.76% | 0.20% |

test/buildings/belt-proof.png shows older render at 10 m, post-war
at 50 m and recent at 200 m, reference on the left. Reversing draw
and triangle order in the 24 samples (5, 10, 30, 50, 60 and 200 m)
changed at most four edge pixels and zero interior pixels.

Run `node test/buildings/roofscape-readback.mjs --belts N` for N from
0 to 27. The native ANGLE RTX 5080 test uses the available 3 by 3
neighbourhood at High, with infill, 120 queries per variant at
2560 by 1440. This isolates Buildings without live terrain, trees
or traffic. Frame includes background. Visible counts only the
building silhouette. The paired draw counts were equal in each view.

| View | Frame | Visible | Draws | p95 before / after (ms) |
| --- | ---: | ---: | ---: | --- |
| cacem-street | 30.415% | 41.391% | 16 | 0.486 / 0.7142 |
| cacem-aerial | 4.103% | 10.808% | 15 | 0.1906 / 0.205 |
| amadora-street | 36.172% | 57.628% | 15 | 0.4614 / 0.4686 |
| amadora-aerial | 7.475% | 14.803% | 15 | 0.1793 / 0.4473 |
| odivelas-street | 21.270% | 45.295% | 16 | 1.5289 / 1.76 |
| odivelas-aerial | 3.366% | 6.061% | 18 | 1.9766 / 0.982 |
| loures-street | 32.223% | 36.790% | 15 | 2.3608 / 2.7489 |
| loures-aerial | 3.765% | 6.501% | 18 | 0.1822 / 0.1974 |
| almada-street | 12.375% | 19.858% | 14 | 0.6654 / 0.7243 |
| almada-aerial | 4.570% | 7.008% | 14 | 0.6753 / 0.5902 |
| seixal-street | 22.712% | 56.675% | 15 | 0.4351 / 1.3211 |
| seixal-aerial | 5.792% | 13.370% | 15 | 0.3094 / 0.301 |
| barreiro-street | 23.190% | 49.232% | 16 | 0.6656 / 0.5329 |
| barreiro-aerial | 3.121% | 6.908% | 20 | 0.3867 / 0.4214 |
| maia-street | 6.053% | 17.538% | 24 | 1.6302 / 1.8188 |
| maia-aerial | 2.600% | 4.530% | 23 | 0.8696 / 0.8619 |
| valongo-street | 26.163% | 49.758% | 14 | 0.2415 / 0.607 |
| valongo-aerial | 4.732% | 14.788% | 14 | 0.1407 / 0.2108 |
| gondomar-street | 23.361% | 44.913% | 18 | 0.2301 / 0.2626 |
| gondomar-aerial | 2.084% | 4.268% | 12 | 0.3071 / 0.4276 |
| gaia-street | 16.160% | 39.397% | 12 | 1.3101 / 1.8513 |
| gaia-aerial | 4.113% | 6.061% | 15 | 0.2936 / 0.7418 |
| matosinhos-street | 36.099% | 72.617% | 24 | 0.3776 / 0.638 |
| matosinhos-aerial | 4.032% | 12.797% | 15 | 0.1223 / 0.1633 |
| braga-street | 25.497% | 52.124% | 13 | 0.269 / 0.3 |
| braga-aerial | 3.126% | 7.329% | 14 | 0.4699 / 0.4218 |
| guimaraes-street | 35.124% | 43.633% | 16 | 0.3948 / 0.7458 |
| guimaraes-aerial | 2.341% | 7.030% | 16 | 0.1236 / 0.3105 |

The median frame change was 24.43% at street level and 3.90% from
above. The initial aerial views in Valongo and Guimaraes changed
0.363% and 0.427%. The final pairs target denser clusters in those
same municipalities. The pose checker reported no obstructions.

For the revised Round 5 poses, run `--belts --followup 0` for Mertola
and `--belts --followup 7` for Olivais. The same 50 m poses before
and after the material changes gave 2.242% and 7.938% of the frame,
8.116% and 11.285% of the building pixels. Rio de Onor is a camera
correction alone. Running `--regional 4` at this pose gave 1.954%
frame difference against the older pre-regional reference.

Three initial p95 deltas exceeded the +0.4 ms budget. Three repeated
paired deltas on Seixal street were +0.1081, -0.6241 and +1.1024 ms.
Gaia street gave +0.4687, +0.1844 and +0.0191 ms. Gaia aerial gave
-0.3162, -0.1247 and +0.2540 ms. Median frame costs were more stable.
After the full suite finished, an isolated paired pass gave -0.0070,
-0.0520 and -0.0229 ms respectively at p95, with p50 increases of
0.0171, 0.0207 and 0.0190 ms. Tail latency under concurrent load is
still uncertain. These results cover the building layer alone.

#### Validation

- The first module pass reached 373/374. The legacy 1963 street test
  exposed a changed frontage word without known CAOP provenance.
  Restricting the post-war code to Lisbon or belt municipalities fixed
  that test. The Olivais frame measurement and belt counts held.
- The second serial module pass with benchmark reached 372/374 in
  424.558 s. Porto and closed rollers exceeded the PowerShell launch
  timeout. Wall and CPU ratios were 1.0314 and 0.9812, no regression.
- One full serial run with 4096 MB heap and the Buildings benchmark
  took 7310.420 s. Of 3798 tests, 3786 passed, 10 failed and 2 skipped.
  Benchmark ratios were 0.9751 wall and 0.9844 CPU, no regression.
  Failures included the same two PowerShell timeouts, five Ground
  waterfront timing checks and their parent, Landscape Cabo Girao
  timing and Ocean Belem lamp selection. An overlapping GLES retry
  also timed out. After the suite all four GLES checks passed together
  in 72.755 s with their original timeouts. All three new deterministic
  tests passed, including a separate run on the final camera pairs.
- No reference digests changed. No browser, rebake or commit.

#### Integration requests

Use the revised three Round 5 poses and the 28 Round 7 views for
integrated checks with terrain, vegetation, shops and traffic.

#### Enum requests

None.

### Round 8 - W340, historic streets and northern masonry

#### Selection

Run `node client/buildings/tools/town-craft-audit.mjs` on v10. This
counts mapped residential facade owners of two to four storeys without
a replacement model, part flag or elevated base. The survey uses the
shared historic centres including appearance extensions. For Evora,
which has its own style region, it samples a 420 m circle around
Giraldo. The missing period-front bit is a proxy for an untreated
elevation. Some of these buildings already have individual details
such as sash windows or a house eave. Rank by the absolute number
missing the treatment. Low counts reflect the available mapped data.

| Centre | Surveyed | Without period treatment | Newly treated |
| --- | ---: | ---: | ---: |
| Viseu | 491 | 491 | 469 |
| Beja | 422 | 422 | 419 |
| Elvas | 313 | 313 | 311 |
| Vila Real | 273 | 273 | 269 |
| Portalegre | 221 | 221 | 221 |
| Leiria | 205 | 205 | 201 |
| Castelo Branco | 174 | 174 | 152 |
| Chaves | 111 | 111 | 101 |
| Tomar | 69 | 69 | 0 |
| Guarda | 60 | 60 | 0 |
| Braganca | 22 | 22 | 0 |
| Barcelos | 28 | 8 | 0 |
| Santarem | 6 | 6 | 0 |
| Viana do Castelo | 565 | 5 | 0 |
| Evora | 2732 | 0 | 0 |

#### Changes

- At Lousada the civic building in the foreground already retained
  granite. The Round 6 override also covered single-storey Minho infill
  with granite underneath. Keep those, undated rural houses, known
  pre-1950 homes and explicit stone or granite finishes out of the
  painted villa and apartment override. Date evidence takes precedence
  over an inferred rural age. Newer dwellings keep the newer treatment.
- The eight highest counts above account for 2143 upgraded fronts.
  town-craft.js uses existing historic boundaries, residential uses,
  level and area checks and explicit era exclusions. Parts, hand-built
  replacements, special variants, synthetic infill and raised shells
  are excluded. This pass runs before suburban house styling.
- The existing plot and sash masks retain the floor grid, iron scrolls,
  timber doors and shop apertures. Granite centres gain cut joints,
  bevelled surrounds, keys, projecting cornices and alternating quoins.
  Castelo Branco uses the granite family despite its southern style
  index. Leiria uses pastel or ochre walls with pale stone trim.
  Alentejo reuses coloured barras on whitewash. A short capped chimney
  is seated on a clear roof face where the roof has no fixture yet.
  Tagged azulejo remains ceramic. All wall terms are opaque.
- High and Medium L0 use the existing period budget and roof batch.
  The 14 unique camera owner cells with infill retained identical
  facade positions and floor heights, with finite coordinates and no
  additional batches. Across those cells triangles changed from
  301051 to 308789 (+2.57%). The largest increase was 5.49%.
  No new tile fields, footprint changes or height overrides.

#### Static scene readback

The 24 absolute-height poses in tools/qa/cameras/polish-w340-r8.json
target treated street walls at 10 and 50 m slant distance from 1.75 m
above ground and at 200 m from 100 m above ground. The pose checker
reported no flags. Run `node test/buildings/roofscape-readback.mjs --towns N`
for N from 0 to 23. Add `--proof` before N for a side-by-side PNG.
The left reference disables townCraft and removes its shader hooks.

The native ANGLE D3D11 test renders whole 2560 by 1440 frames with
the 3 by 3 building neighbourhood, infill, terrain, roads, area and
water surfaces, static heritage geometry and nearby landscape, prop
and decor instances. These static layers share depth with Buildings.
Non-building shading uses simplified vertex colours, distant prop
meshes and simplified decor primitives. The harness omits live traffic,
handmade landmark models, dynamic shadows, text and post-processing.
The figures use absolute Rec.709 luminance difference above 20 on a
0 to 255 scale divided by all frame pixels, including sky and ground.

| Town | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Viseu | 10.750% | 5.611% | 1.388% |
| Beja | 10.660% | 0.848% | 2.600% |
| Elvas | 5.695% | 8.821% | 2.366% |
| Vila Real | 24.009% | 7.147% | 1.632% |
| Portalegre | 8.155% | 3.815% | 2.458% |
| Leiria | 14.452% | 3.066% | 2.766% |
| Castelo Branco | 10.383% | 2.675% | 1.484% |
| Chaves | 15.457% | 0.894% | 0.508% |
| Mean | 12.445% | 4.110% | 1.900% |

The first run gave under 0.5% in three street views. Retargeted
Viseu and Beja at 50 m and Elvas at 10 m, included landscape crowns
in those visibility queries, added the coloured lintels and mouldings
in the southern towns, and extended the readback terrain to the full
building neighbourhood. Reran the pose checker and all 24 captures.
The percentages describe the final views. They do not measure changes
in camera position. Within each pair the pose is identical.
See test/buildings/town-proof-0.png (Viseu), town-proof-4.png (Beja)
and town-proof-17.png (Leiria). The whole frames are reduced fourfold
for presentation after measuring the original pixels.

#### Validation

The serial Buildings module run excluded names containing dense,
benchmark or waterfront. Of 376 tests, 372 passed in 340.941 s.
The four Wave 15 GLES tests exceeded the 30 s PowerShell timeout.
One of four passed in the first isolated retry. The final camera
checks and all three town-craft tests passed on the revised poses.
After the revised captures all four GLES tests timed out on retry.

A diagnostic Node module hook extended just the timeouts in memory
(120 s child process, 145 s test). All five Wave 15 checks passed in
151.177 s. The four GPU checks took 27.598, 47.081, 39.518 and 36.945 s.
The original timeout failures stand. No repository timeout, assertion
or expected digest was edited.

No full suite, waterfront or dense benchmark, browser, rebake or commit.
The static scene pass skips timing queries. The architect retains the
p95 check on a quieter machine.

#### Integration requests

Check the 24 poses with the live scene and the Round 6 Lousada street
pose for masonry. The smallest final changes were the Chaves aerial
and the Beja and Chaves street-end views.

#### Enum requests

None.

### Round 9 - W340, suburban roofs, historic streets and island housing

#### Selection and finishes

The earlier suburban age estimate correlated with the first colour selector.
Independent deterministic phases now choose light render and occasional
terracotta trim. Across 179 older render blocks in the Round 7 camera cells,
45 use beige, 46 cream, 19 pale pink, 29 light grey and 40 white. Only 17
qualify for terracotta trim. Landing accents recur in groups of three to five
bays over stone or ceramic bases. The window layout is shared with night shading.
Flat roofs use varied membranes and caps. Lift rooms, tanks and aerials retain
priority. Selected lift lids support a 26-triangle opaque solar thermal collector
and cylinder within the existing roof allowance and 800 m cutoff.

The 330 m survey found only 36 ordinary records in Santarem versus 2318 in
Evora. Density varies widely, so district-finish.js uses existing historic
masks, the Evora style, CAOP municipality, use, age evidence, floor count and
area. It excludes known newer mainland stock, parts, landmark owners and
special variants outside the intended house families. Guarda, Braganca,
Barcelos and Viana get stone corners and surrounds, Santarem and Tomar get
pastel walls and pale trim, and Evora gets whitewash and coloured bars.
The island treatment covers ordinary housing outside central Ponta Delgada,
Angra, Horta, Ribeira Grande, Machico and Funchal including hillside quintas.
Basalt trim, shutters and pitched clay variation retain existing roof slopes.
The two high bits of the local motif word select district detailing and
protect authored colours or tiles. The atlas reads the low 14 bits.
No tile format, shared enums, landmark models or golden digests changed.
The Round 8 out-of-scope fixture now uses Lamego because Guarda is covered.

#### Verification

All 24 absolute poses passed tools/qa/pose-check.mjs. Heights use sampled
terrain plus 1.75 m for 16 street views and 100 m for eight aerial views.
The five district-finish tests passed. Across 21 unique v10 camera cells
with infill, 3625 owners received district finishes and 34 collectors were
detected. High detail triangles rose from 256418 to 259710 (+1.28% overall,
+5.46% maximum per cell). No added batches. Positions remained finite, with
identical wall positions, floor heights, bay widths and rooflines.
The serial buildings module run excluded dense, waterfront and benchmark
cases. 380 of 381 passed on the first run. The wave15 GLES closed rollers
test hit PowerShell's 30 s spawn timeout and passed alone at the same limit.
Full suite and frame timings deferred to the architect.

#### Scene comparison

Run node test/buildings/roofscape-readback.mjs --districts --proof N for one
zero-based index in tools/qa/cameras/polish-w340-r9.json. Use separate serial
processes. test/buildings/r9/town-proof-N.png pairs the Round 8 reference
(left) and candidate (right) reduced 4x. All 24 PNGs passed CRC checks.
Native ANGLE renders static 3x3 neighbourhoods including terrain, roads, water,
areas, infill, heritage, nearby landscape, props and decor with simplified
materials. Live traffic, custom landmark models, dynamic shadows, text and
post-processing are outside this harness. Client captures remain necessary.

Absolute Rec.709 luma difference above 20/255 over all 2560 x 1440 pixels,
including sky, averaged 10.452% at 10 m (11 views), 5.488% at 50 m (5)
and 4.524% at 200 m (8). Different views cover each range. The Guarda
aerial remains subtle. The suburban aerial figures include both roofs and
facades and cannot isolate the collectors.

| Index | Place | Range (m) | Changed pixels | Frame (%) |
| --- | --- | ---: | ---: | ---: |
| 0 | guarda | 10 | 230694 | 6.258 |
| 1 | guarda | 200 | 11931 | 0.324 |
| 2 | braganca | 10 | 429221 | 11.643 |
| 3 | santarem | 10 | 176191 | 4.779 |
| 4 | evora | 10 | 665728 | 18.059 |
| 5 | evora | 200 | 64829 | 1.759 |
| 6 | tomar | 10 | 570799 | 15.484 |
| 7 | barcelos | 10 | 156343 | 4.241 |
| 8 | viana | 10 | 214828 | 5.828 |
| 9 | ponta-delgada | 10 | 413067 | 11.205 |
| 10 | ponta-delgada | 200 | 252773 | 6.857 |
| 11 | angra | 10 | 861927 | 23.381 |
| 12 | horta | 50 | 70248 | 1.906 |
| 13 | funchal | 10 | 277869 | 7.538 |
| 14 | funchal | 200 | 114935 | 3.118 |
| 15 | machico | 50 | 338320 | 9.178 |
| 16 | ribeira-grande | 10 | 241518 | 6.552 |
| 17 | ribeira-grande | 200 | 230942 | 6.265 |
| 18 | agualva | 50 | 289175 | 7.844 |
| 19 | agualva | 200 | 167731 | 4.550 |
| 20 | amadora | 50 | 248152 | 6.732 |
| 21 | amadora | 200 | 283613 | 7.693 |
| 22 | loures | 50 | 65615 | 1.780 |
| 23 | loures | 200 | 207431 | 5.627 |

### Round 10 - W340, roof silhouettes and finishes in flight

#### Audit and scope

The Round 9 belt audit had 17 eligible accents among 179 older apartment
blocks. The phase alone could still cluster them on a short street. Rank
the eligible owners by the same seed phase and id within each municipality
in the tile. Allow at most one for every seven visible older render blocks.
The other fronts use the muted material pair (60/61, odd for shops).
Postwar landings stay neutral. The shader keeps the existing three to
five bay cadence, four bay minimum, pale render and tile or stone bases.
The repeat survey found 9/179 eligible (5.03%). The five wash counts
remain 45, 46, 19, 29 and 40.

Guarda had 120 gabled records among 146 mapped records in the camera cell.
The first pass missed much of the visible roof area because infill had no
CAOP. Tile style now supplies the finish on synthetic housing too. The
shape selector only re-profiles small estimated plans with municipal data.
It preserves tagged shapes, direction, rise, outline, protected owners and
special systems. Lisbon and Alentejo favour hips, northern inland towns
favour gables. In an owner-cell audit of ordinary mapped stock, Alfama had
445 hips and 292 gables, Evora 610 and 260. These are procedural choices,
not a survey of the real roofs. Regional stock and explicit villas can
alter the ratio locally. Simple concave plans can reuse the existing
triangle clipper within the former deck and parapet triangle allowance.
Flat, unsupported or complex plans may still use the old fallback.

#### Rendering

The local negative roof V range encodes the slope length at 5 cm resolution,
distance to the eave and a north exposure flag. The vertex shader unpacks
these before interpolation. Each half-bay on a grouped terrace uses its
own valley and ridge. Opaque filtered cap and shadow lines share the original
surface. Age and material evidence choose clay tones and Marseille or Lusa
courses. The northern and central damp slopes reuse the patina texture.
Slate, thatch, recorded colours and traditional canal courses on grouped
terraces, tesoura rooms and Minho eaves retain their specialist treatments.
The finish accepts decoded base offsets up to 2 cm without changing the
ground-contact or foundation rules. Compact far meshes retain their path.

The existing solid pierced Algarve stacks and Alentejo hearths get taller
profiles. Olhao and Tavira terraces use pale paving or terracotta within
the recessed parapet. Porto and Lisbon use seated glazed skylights and
existing dormer placements, with Lisbon additions sharing the period budget.
Older apartment roofs beyond the belt sample also use the existing lift
housing, parapet, tank, mast and collector selection with light membranes.
No new texture, draw group, shared enum, tile format or landmark model.

#### Verification

The serial buildings run passed 385/385 after excluding dense, waterfront
and benchmark cases. The first run exposed a Guimaraes soffit mismatch
and a lost canal flag. Both were fixed in the renderer. The existing dock
and settlement reference tests now explicitly switch off roofFlight alongside
the other later passes. Reference digests and expected counts are unchanged.
Three initial GLES process timeouts passed on the serial repeat without
changing the timeout. The full suite and timing benchmarks remain with
the architect.

The 20 absolute poses passed pose-check. Sixteen are 85 to 212 m above
terrain and four are lower obliques. The owner-cell test compared 17 unique
v10 cells with infill, 416194 triangles before and 409184 after (-1.68%,
largest cell increase 6.77%), no batch increase. All positions and UVs
were finite. Of 137873 encoded vertices, 26118 marked damp slopes. The
test also checks repeat builds and far-buffer equality at Guarda.

#### Static scene proof

Run node test/buildings/roofscape-readback.mjs --flight --proof N in
separate serial processes. N is the zero-based index in
tools/qa/cameras/polish-w340-r10.json. The PNG pairs in test/buildings/r10/
show roofFlight off on the left and on at right with the same current shader.
This isolates the geometry, UV and material selection differences. It omits
changes common to both shaders, including the neutral postwar trim rule.
The Round 9 static 3x3 ANGLE scene limitations apply. No live traffic,
handmade models, dynamic shadows, text or final post-processing. Fractions
measure absolute Rec.709 luma changes above 20/255 over the entire 2560 by
1440 frame including sky. A change fraction measures visibility, not quality.
The Guarda pose matches the previous 200 m sight line at 100 m above terrain.
The 16 higher views averaged 9.009% changed pixels.

| Index | View and height above terrain (m) | Changed pixels | Frame (%) |
| --- | --- | ---: | ---: |
| 0 | roof-guarda-100 | 186089 | 5.048 |
| 1 | roof-alfama-110 | 502590 | 13.634 |
| 2 | roof-ribeira-105 | 378012 | 10.254 |
| 3 | roof-evora-140 | 689669 | 18.708 |
| 4 | roof-mertola-85 | 80836 | 2.193 |
| 5 | roof-olhao-95 | 900769 | 24.435 |
| 6 | roof-tavira-90 | 393248 | 10.668 |
| 7 | roof-lordelo-172 | 161261 | 4.374 |
| 8 | roof-braganca-150 | 56250 | 1.526 |
| 9 | roof-agualva-100 | 314645 | 8.535 |
| 10 | roof-olivais-212 | 84290 | 2.287 |
| 11 | roof-funchal-100 | 308785 | 8.376 |
| 12 | roof-ribeira-grande-100 | 332615 | 9.023 |
| 13 | roof-seia-95 | 220966 | 5.994 |
| 14 | roof-coimbra-118 | 627974 | 17.035 |
| 15 | roof-amadora-100 | 75628 | 2.052 |
| 16 | roof-cedofeita-43 | 705356 | 19.134 |
| 17 | roof-lisboa-39 | 959334 | 26.024 |
| 18 | roof-acoteias-36 | 642830 | 17.438 |
| 19 | roof-chamines-40 | 128866 | 3.496 |

### Round 11 - W340, limewash, fishing streets and late suburban housing

#### Review fixes

The old cottage and town shader branches could both apply painted trim.
They drew separate caps, full-width floor bands, skirting and window crowns.
One pigment per Alentejo owner now drives a 49-62 cm base following the
pavement, 12.5 cm outside corners and 8.4/9.3 cm jambs and heads. In the
review cells 50 of 729 plaster period samples (6.86%) fell in the grey or
oxblood range. The rest were ochre or indigo. The palette uses a stable
seed distribution, not a census of real paint.

Viseu exposed two ways a ledge could miss the supporting wall. Only the
edge midpoint was tested against the nominal eave, even on stepped terrace
roofs. Also the wall mesh could move 6 cm inward at party walls while the
ledge stopped at the original outline. In the two overlapping 3x3 street
neighbourhoods the old midpoint audit found four strips above a wall cut
(0.85-1.65 m) and three with a 6 cm gap. The static views did not reproduce
the exact isolated silhouette in the integrated review, so attribution to
one particular owner remains unconfirmed.

Use the lower of the eave, endpoints, midpoint and all intervening wall
profile cuts. The period ledge sits 4.5 cm below that line. House courses
retain their original flush height on level runs. Both extend 7.5 cm into
the outline. Near historic courses also respect terrace valleys. The new
regression intersects actual wall quads with the ledge lid at 10%, 50%
and 90% of the run. All 1719 samples across 573 emitted ledges passed.
Selection budgets can change the emitted set between the two runs.

#### New housing

CAOP parish codes isolate the coastal settlements within their municipalities.
Caxinas and Vila do Conde share a parish. Mafra uses the Ericeira parish.
Small one and two storey plots receive coloured surrounds, timber doors,
skirting, crossbars and narrow divisions. Poveiro and Vila do Conde housing
also uses filtered geometric ceramic fields, retaining the existing atlas
where available. Explicit materials, paint and replacement owners take
precedence. No coordinates or landmark ids enter selection.

For ordinary apartment stock, start_date takes precedence over appearance
era, plan type and stable seed. Undated decades are visual estimates.
The 1990s use warm render, metal guards and enclosed balconies. The 2000s
mix metal and glass. The 2010s use pale render with dark reveals and opaque
blue glass tones. Main-road or tagged shops share a continuous fascia above
the lobby and glazing. Local motif bits 10-13 encode these families and
the setback flag. The atlas index occupies the low ten bits.

Suitable convex four-sided flat roofs can carry a top floor set back
1.22 or 1.65 m. The outer wall continues up 94 cm as a terrace guard.
The upper walls start at the terrace and reach the original crown.
Service equipment fits inside the new roof. Balcony courses stop before
the setback. Ten triangles per recessed shell come out of the existing
detail allowance. The first budget check caught a change in unrelated
house fittings when utility roofs were toggled. Deducting the shell from
both the base and the remaining allowance restored the original invariant.

#### Verification

Twenty absolute poses passed pose-check, 14 at 1.75 m and six at 50-115 m
above sampled terrain. Across 20 v10 camera cells the high-detail pass
counted 3096 painted and 762 ceramic coastal fronts and 243/183/153
apartment owners in the three decade classes, including 55 real setbacks.
Triangles changed from 430677 to 430935 (+0.06% in total, largest cell
increase 0.84%). No additional batches. Positions remained finite, and
the compact far LOD was unchanged on the setback fixture.

The final serial buildings run passed 391/391, excluding dense, waterfront
and benchmark cases. No reference digest changed. The full suite and
performance timings remain with the architect.

#### Before and after

Run node test/buildings/roofscape-readback.mjs --coast --proof N in
separate serial processes. The zero-based order follows
tools/qa/cameras/polish-w340-r11.json. The 20 PNGs under test/buildings/r11/
passed CRC checks. Left uses coastPolish off and the earlier barra fragments
from reference.mjs. Right enables the new pass. Each native ANGLE comparison
counts pixels with absolute Rec.709 luma change above 20/255 over the entire
2560 by 1440 frame. The saved pairs are reduced fourfold. The static 3x3
scene has simplified surroundings and omits the live client's custom models,
traffic, labels, dynamic shadows and post-processing. The Viseu regression
is primarily geometric. Screen-wide change is expected to be tiny there.

| Index | Camera | Changed pixels | Frame (%) |
| --- | --- | ---: | ---: |
| 0 | town-viseu-street-10 | 673 | 0.018 |
| 1 | town-viseu-street-50 | 423 | 0.011 |
| 2 | town-beja-street-10 | 847961 | 23.002 |
| 3 | town-elvas-street-10 | 542823 | 14.725 |
| 4 | town-portalegre-street-10 | 655698 | 17.787 |
| 5 | housing-nazare-street | 911825 | 24.735 |
| 6 | housing-povoa-street | 559258 | 15.171 |
| 7 | housing-vila-do-conde-50 | 185158 | 5.023 |
| 8 | housing-ericeira-street | 517085 | 14.027 |
| 9 | housing-peniche-street | 481341 | 13.057 |
| 10 | housing-sesimbra-street | 764015 | 20.725 |
| 11 | housing-olhao-55 | 182338 | 4.946 |
| 12 | housing-caxinas-street | 1085834 | 29.455 |
| 13 | housing-almada-street | 212794 | 5.772 |
| 14 | housing-boavista-street | 971859 | 26.363 |
| 15 | housing-faro-street | 680240 | 18.453 |
| 16 | housing-seixal-78 | 244872 | 6.643 |
| 17 | housing-funchal-65 | 166608 | 4.520 |
| 18 | housing-amadora-115 | 223468 | 6.062 |
| 19 | housing-loures-85 | 147084 | 3.990 |

### Round 12 - W340, rural farmsteads

The level-zero house pass now classifies ordinary mapped dwellings on the
mainland at high and medium quality. `farmsteads.js` combines the CAOP
municipality, regional style, building use, explicit finish, age when
available, plan area, longest frontage, storeys, grade and land cover.
The town exclusion radii are 950, 1850 and 3300 m for the three ranks in
`urbanCentres`. A lazy spatial index counts nearby building anchors within
80 m, including available neighbours. These are visual estimates. Proximity
to a field does not establish ownership, and an unloaded neighbour can
affect the count. Parts, landmarks, synthetic infill, commercial uses and
authored colours are excluded, except for the landscape layer's existing
0xf0ebdc whitewash convention.

- Alentejo uses low elongated clusters or named farms, ochre or blue
  skirting and reveals, clay tiles and broad capped chimneys. Where the
  slope, roads and party walls allow, a low U-shaped court opens through
  a 2.6 m gap and a small roofed lean-to occupies a separate side wall.
  These are attached visual details. No parcel or separate OSM building
  is created.
- Northern and central stone houses use granite courses or thin schist
  masonry, timber joinery and slate or clay roofs. Existing named schist
  roof choices take precedence. Cleared two- and three-storey walls can
  take a stepped stone flight with a railed upper landing.
- Algarve inland houses use a contrasting patterned platibanda and a
  pierced stack with an enlarged crown. The applied eave is omitted here
  so that it cannot conceal the frieze.
- Douro manor candidates require a vineyard neighbourhood or a named
  whitewashed estate. They get dressed alternating quoins, a string course,
  a stone portal and dark green joinery.

The opaque facade reuses local motif families 7 through 11. Families
12 through 14 still mark stepped apartment floors. Shells and source
heights are unchanged. Extra geometry spends the existing house allowance
including its small-tile minimum and shares the existing pitched or flat
roof mesh. Some sites receive only the material treatment. The shared
cornice seat now lives in vernacular-details to remove the import cycle
between houses and district finishes. Its existing export is preserved.

The 16 poses in `tools/qa/cameras/polish-w340-r12.json` pair 10.4 m and
156 m above sampled terrain, stored as absolute heights. Pose validation
found no bad views. The Piodao close camera flies over water.
The eight near owner tiles cover 7 montes, 18 granite, 5 schist, 16
barrocal and 1 Douro candidates. At high quality the total changed from
11675 to 11945 triangles (+2.31%, peak +13.94%) with no extra batches.
The test checks finite positions, deterministic repeat builds, identical
far meshes and eligibility and clearance controls.

Reproduce an individual static scene with
`node test/buildings/roofscape-readback.mjs --farms --proof INDEX`.
The left side disables rural polish, the right side enables it. The
Round 9 ANGLE 3x3 static scene limitations apply. Measurements count
absolute Rec.709 differences greater than 20/255 across the entire
2560 x 1440 frame including sky. Proof pairs are reduced to 1280 x 360
under `test/buildings/r12/`. This is a material and geometry comparison,
not a live frame timing measurement.

| Index | View | Pixels | Frame % |
|---:|---|---:|---:|
| 0 | Serpa near | 144510 | 3.920 |
| 1 | Serpa air | 3404 | 0.092 |
| 2 | Evora near | 48882 | 1.326 |
| 4 | Braganca near | 89493 | 2.428 |
| 8 | Piodao near | 283645 | 7.694 |
| 10 | Silves near | 144105 | 3.909 |
| 14 | Regua near | 162524 | 4.409 |

Filtered buildings tests on the final tree passed 391 cases in the module
run. Four wave15 GLES cases hit the 30 s PowerShell subprocess timeout.
All four passed in isolation at the same timeout after the static captures
finished. ANGLE reported X4000 for f_bldFacade in facade and glass.
No full repository run, performance benchmarks, browser or tile bake.

### Round 13 - W340, large buildings and service roofs

The flat six-storey block in the Tavira river view is building 1580422634,
with a 4266 m2 footprint and 19 outer vertices. It lies inside a historic
centre search radius. The large-building pass accepts ordinary modern
blocks there while excluding protected flags and authored landmarks.
No production rule refers to the building ID, tile number or camera.

- `large-buildings.js` combines building, amenity, shop, leisure, healthcare
  and landuse tags with decoded archetypes. The latter matter on v10, where
  many raw tags are absent. An industrial land-cover sample can qualify a
  large low anonymous shell. Fuel roofs can also use a mapped fuel point.
- The level-zero High and Medium pass extends roof flight. Disable it
  independently with `largeBuildings:false`. Existing reference builds
  with roof flight disabled retain the pre-polish shells. The far tier is
  unchanged. No source footprints, heights, tile schemas or digests changed.
- Recessed decks use a light coping and a darker return. Whole fitting sites
  clear concave boundaries, courtyard holes and existing service cores.
  Lift housings, tank pairs, air handling boxes and raised skylights fit
  between the deck and the original roof elevation. The opaque roof shader
  adds sheet seams, drainage gradients, outlets, grime, fan grilles and
  modular glazed strips. Drainage falls are tonal shading, not new slopes
  in the source roof. The repeating pattern can end at a roof boundary.
  Existing helipad markings take precedence.
- Large schools get a ground gallery and grouped window bays. A mapped
  schoolyard can extend the existing cantilever over a cleared frontage.
  Health facilities use cool-coloured stair bays and horizontal sunshades.
  Suitable four-corner halls and factories with inferred gables can take a
  curved or sawtooth cross section using the original eave and ridge.
  Other halls retain their roof geometry. High windows, cladding ribs,
  shuttered loading openings, glazed retail entrances and unbranded fuel
  fascias share the original facade stream. Short rail sections use actual
  pitch or parking polygons where grade and the remaining budget allow.
- Facade family 3 and oriented roof words 34900 through 36159 use existing
  attributes. The new fittings use the owner's flat roof batch. Additional
  roof cuts are charged first, then equipment and railings share up to 7%
  of base triangles capped at 1050, halved on Medium. Historic Minho
  eaves have their own tight 8% total limit so the extra allocation there
  uses 6% of the usual allowance. An unfitted pitched roof cannot spend
  the flat terrace allocation.

#### Geometry checks

`test/buildings/large-buildings.test.js` compares High detail 1 builds with
the pass disabled and enabled on 22 v10 owners. It also checks selection,
clearance, repeatability, finite positions, owner top elevations, the
Tavira equipment footprint, distant buffers and camera heights.

| Sample | Before triangles | After triangles | Delta | Batches |
|---|---:|---:|---:|---:|
| Tavira river | 8528 | 9058 | +6.21% | 4 to 4 |
| Lisbon Baixa, 759 records | 32621 | 33683 | +3.26% | 4 to 4 |
| Lisbon, 282 records | 12282 | 13058 | +6.32% | 4 to 4 |
| Matosinhos industry | 3018 | 3226 | +6.89% | 4 to 4 |
| Faro school | 7608 | 8088 | +6.31% | 4 to 4 |
| Faro hospital | 11761 | 12515 | +6.41% | 4 to 4 |
| Faro sports hall | 13114 | 13946 | +6.34% | 4 to 4 |
| Sintra retail | 13697 | 13971 | +2.00% | 4 to 4 |

The maximum was +6.892% at Matosinhos and zero additional mesh draws
across the sample. This measures building batches and triangle counts
only. Live p95 GPU cost remains unmeasured.

#### Static scene proof

The 16 cameras in `tools/qa/cameras/polish-w340-r13.json` pair aerial
and closer views of eight sites with absolute elevations sampled from
the terrain. Run `node test/buildings/roofscape-readback.mjs --large --proof INDEX`
for one paired PNG under `test/buildings/r13/`. The left image disables
the pass and the right enables it. The native ANGLE comparison includes
neighbouring tiles, buildings, ground, roads and landscape props with the
same static scene limitations as Round 9. There is no live streaming,
traffic, post-processing or browser capture. The counts below use absolute
Rec.709 changes greater than 20/255 across the entire 2560 x 1440 frame.

| Index | View | Pixels | Frame % |
|---:|---|---:|---:|
| 0 | Tavira air | 413234 | 11.210 |
| 1 | Tavira roof | 1308200 | 35.487 |
| 2 | Matosinhos industry air | 249242 | 6.761 |
| 3 | Matosinhos industry near | 761291 | 20.651 |
| 4 | Faro school air | 268452 | 7.282 |
| 5 | Faro school near | 396338 | 10.751 |
| 6 | Faro hospital air | 796457 | 21.605 |
| 7 | Faro hospital near | 926518 | 25.133 |
| 8 | Faro pavilion air | 109472 | 2.970 |
| 9 | Faro pavilion near | 421241 | 11.427 |
| 10 | Sintra retail air | 69453 | 1.884 |
| 11 | Sintra retail near | 147123 | 3.991 |
| 12 | Tavira fuel air | 926119 | 25.123 |
| 13 | Tavira fuel near | 232857 | 6.317 |
| 14 | Porto health air | 283895 | 7.701 |
| 15 | Porto health near | 315221 | 8.551 |

Filtered module validation passed 392 non-GLES tests and four GLES cases.
The Evora GLES subprocess reached its 30 s timeout on the first attempt
and passed in isolation at the same limit. ANGLE still reports X4000 for
f_bldFacade. All camera poses passed pose-check. The repository suite,
dense and waterfront performance benchmarks, browser and tile bake were
excluded from this round.


### Round 14 - W340, island houses

`island-houses.js` extends the High and Medium level-zero roof-flight
pass for zones 1, 3 and 4. Flores and Corvo (zone 2) keep their previous
treatment. The pass uses the CAOP island or municipality, residential
use, settlement context, terrain, material, age and the existing regional
profiles. Hand-built landmarks, parts, named imperios, worship buildings
and explicit finishes are excluded. There are no new production IDs or
tile exceptions.

- Azorean whitewash has a basalt plinth, coursed corners, dark reveals,
  coloured edges, slatted shutters and plank doors. Town frontages have
  narrower corners than detached houses. On Sao Miguel, a new broad
  hearth stack can grow from the low slope up to the existing ridge.
  Previously fitted stacks retain their heights and receive a dark coping.
- Pico retains exposed basalt on stone-tagged houses. Inference for older
  untagged rural homes uses the land-cover grid and a deterministic mix
  on detached houses. Urban terrace rows stay predominantly whitewashed.
  The material of an untagged house is a visual estimate.
- Madeira uses warm render, dark dressed stone, painted bands and green
  louvres. Porto Santo uses a blue and ochre palette. Mapped hillside
  flat roofs retain the recessed deck, with light coping and jointed
  clay pavers. Small low-rise apartment records can qualify on a slope.
  Hipped roofs are never replaced with an inferred flat terrace.
- Santana reuses the source-gated thatch variant. Only two qualifying
  houses appeared in the three audited tiles. Projection across the ridge
  keeps a single door, paired casements and a loft window continuous
  across split gable edges. The roof shader follows straw courses from
  the ridge. Neither proximity to Santana nor a small footprint alone
  enables an A-frame.

Opaque facade family 15 is separate from stepped apartment codes 12 to
14. The district flags remain intact. Terrace roof kind 12 uses the
existing oriented roof stream. The only new triangles are 30 per added
hearth, merged with the pitched roof. The cap is 4.6% of base triangles
on High, 2.2% on Medium and 720 triangles at most per tile.

#### Geometry and cameras

`test/buildings/island-houses.test.js` checks material and settlement
selection, landmark exclusions, both thatched houses, finite positions,
unchanged original vertex coordinates, repeatability, chimney height,
identical distant buffers, camera elevations and batch counts. The 16
absolute-height poses in `tools/qa/cameras/polish-w340-r14.json` cover
nine different owner tiles. High detail 1 totals changed from 72332 to
72572 triangles (+0.33%). The largest increase was 240 triangles (+4.23%)
at Ponta Delgada. The maximum extra draw count was zero. There were
eight added hearths and 37 finished roof terraces.

| Site | Zone / tile | Before | After | Draws before / after |
|---|---|---:|---:|---:|
| Ponta Delgada | 4/-47/41 | 5673 | 5913 | 4 / 4 |
| Angra | 3/132/1 | 13417 | 13417 | 4 / 4 |
| Horta | 3/-108/-25 | 11623 | 11623 | 4 / 4 |
| Lajes do Pico | 3/-43/-57 | 1344 | 1344 | 3 / 3 |
| Funchal | 1/-22/-42 | 10835 | 10835 | 4 / 4 |
| Funchal | 1/-22/-43 | 10876 | 10876 | 4 / 4 |
| Santana | 1/-15/-11 | 4279 | 4279 | 4 / 4 |
| Camara de Lobos | 1/-33/-43 | 4674 | 4674 | 4 / 4 |
| Porto Santo | 1/84/45 | 9611 | 9611 | 4 / 4 |

#### Scene comparisons

Run `node test/buildings/roofscape-readback.mjs --islands --proof INDEX`.
Each file under `test/buildings/r14/` pairs the previous finish on the
left with the new one on the right. Counts measure absolute Rec.709
luminance differences above 20/255 over all 2560 x 1440 pixels. These
are native ANGLE static scenes with the Round 13 limitations, including
simplified landscape and no live streaming, traffic or post-processing.
The percentages describe the whole frame, including surrounding houses.

| Index | View | Pixels | Frame % |
|---:|---|---:|---:|
| 0 | Ponta Delgada near | 177606 | 4.818 |
| 1 | Ponta Delgada air | 67505 | 1.831 |
| 2 | Angra near | 214240 | 5.812 |
| 3 | Angra air | 216288 | 5.867 |
| 4 | Horta near | 345004 | 9.359 |
| 5 | Horta air | 172253 | 4.673 |
| 6 | Lajes do Pico near | 397211 | 10.775 |
| 7 | Lajes do Pico air | 94401 | 2.561 |
| 8 | Funchal near | 257527 | 6.986 |
| 9 | Funchal air | 181216 | 4.916 |
| 10 | Santana near | 207812 | 5.637 |
| 11 | Santana air | 116876 | 3.170 |
| 12 | Camara de Lobos near | 259534 | 7.040 |
| 13 | Camara de Lobos air | 144540 | 3.921 |
| 14 | Porto Santo near | 423981 | 11.501 |
| 15 | Porto Santo air | 99514 | 2.699 |

The module passed 396 non-GLES tests and one GLES test at the standard
limits. The other three GLES processes (Porto, Evora and grazing-angle
rollers) exceeded the 30 s PowerShell timeout twice, including in isolation.
The same assertions passed in a temporary diagnostic copy with 120 s
subprocess and 145 s test limits (40.31, 30.82 and 45.33 s). No timeout
changes were retained. ANGLE still warns X4000 for f_bldFacade. The
repository suite, dense and waterfront benchmarks, browser and tile bake
were excluded. Geometry counts do not measure shader or frame time.

### Round 15 - W340, detached village and suburban houses

The high- and medium-quality L0 detail-1 pass applies north of 39.5 N
in zone 0. Mapped residential use, one to three storeys and suitable
detached footprints are the main inputs. The pass honours explicit
1965-2005 dates and treats broad encoded periods or untagged eligible
houses as estimates. It uses clear walls, road alignment and residential
land cover to distinguish detached homes from adjoining fronts. Historic
cores, explicitly dated older or newer stock, landmarks, farmhouses,
surveyed finishes and specialised roofs retain their existing handling.
The inherited granite finish in village cores is kept when there is no
modern evidence. The test data retains the original granite share in
Arcos de Valdevez, Soajo, Lindoso and Sistelo.

- Opaque brown, green or blue ceramic surfaces use filtered joints and
  patterned or glazed tiles. The seed varies full-front versus
  ground-floor coverage and the depth of the granite base.
- The street frontage can receive an arched stone surround or ribbed
  garage door in the existing facade draw. The canopy and plain
  balcony variants add an attached slab and cast rails in the existing
  roof draw. The covered version has a solid arch, a clear opening and
  two legs sunk into the terrain.
- Some compact, estimated gabled roofs become hipped at the same
  measured eave and ridge heights. Eligible hipped roofs can receive
  a 0.63 m overhang. Original walls and roof dimensions stay grounded
  in the survey. Projections are visual details outside the original
  outlines and have no independent collision or plot data.
- A front garden wall, gate and two stone pillars fit short aligned
  setbacks only when they clear both
  the road and neighbouring buildings and the local grade allows them.

The paired test uses the same tile geometry and quality settings with
only `villageHouses` switched. It checks deterministic output, finite
positions, unchanged distance buffers and measured roof heights,
together with separate fixtures for the cost and clearance of a solid
arched veranda and the gate, pillars and overhang.

| L0 owner | x / y | Baseline triangles | New triangles | Groups before / after |
|---|---|---:|---:|---:|
| Lousada, Cristelos | -25 / 348 | 2593 | 2591 | 4 / 4 |
| Pacos de Ferreira | -41 / 348 | 3930 | 3940 | 4 / 4 |
| Felgueiras, Margaride | -10 / 368 | 5093 | 5077 | 4 / 4 |
| Viseu, Orgens | 32 / 216 | 8143 | 8145 | 4 / 4 |
| Barcelos, Vila Boa | -80 / 408 | 2768 | 2756 | 4 / 4 |
| Felgueiras, Varziela | -14 / 364 | 1874 | 1882 | 4 / 4 |
| Viseu, Ranhados | 37 / 208 | 1022 | 1016 | 4 / 4 |

There are 239 selected buildings in the seven owner tiles. Total
triangles changed from 25423 to 25407. The largest absolute increase
was 10 in Pacos de Ferreira. The largest proportional increase was
0.427% in Varziela (+8). Zero extra building draw groups were used.
The detail pass shares the existing house allowance and contributes
at most 648 triangles on high or 294 on medium, subject to a lower
tile-relative cap and the budget already consumed. The figures
measure batches and triangles without runtime frame timing.

#### Cameras and proof

`tools/qa/cameras/polish-w340-r15.json` contains 14 absolute-elevation
cameras in seven street and aerial pairs. The aerial views are 83-107 m
above the sampled terrain.
All pass `tools/qa/pose-check.mjs`. Native ANGLE comparisons put the
previous treatment on the left. The static 3x3 scenes include ground,
roads and vegetation under the same limitations as Round 14. They
exclude live streaming, traffic and post-processing. For each pose
run `node test/buildings/roofscape-readback.mjs --village --proof INDEX`.
The frame percentage is the share of the 2560 x 1440 frame whose
Rec.709 luma changes by more than 20/255.

| Index | View | Changed frame % |
|---:|---|---:|
| 0 | Lousada, street | 20.252 |
| 3 | Pacos de Ferreira, aerial | 0.789 |
| 4 | Margaride, street | 15.168 |
| 7 | Orgens, aerial | 1.098 |
| 8 | Vila Boa, street | 7.692 |
| 11 | Varziela, aerial | 1.358 |
| 12 | Ranhados, street | 16.360 |

The 399 non-GLES module tests passed, including settlement and granite
controls and the four new village tests. The seven headless comparisons
are in `test/buildings/r15/`. The full suite, dense and waterfront
benchmarks, browser and tile bake were excluded.

All four GLES tests reached the 30 s PowerShell subprocess timeout
under the standard limits. The same assertions passed with a temporary
copy of the test using a 120 s subprocess timeout and a 145 s test
timeout. The diagnostic took 33.54 s for facade strips, 53.07 s for
Porto, 43.05 s for Evora and 47.93 s for closed roller shutters at grazing angles.
ANGLE reported its existing X4000 warning for `f_bldFacade`. The
temporary copy was removed and the repository timeouts were unchanged.

### Round 16 - W340, metropolitan apartment blocks

The metro pass selects mapped apartment and residential use, or a decoded
apartment archetype where v10 omitted the tag. It is restricted to the
requested Lisbon and Porto metropolitan municipalities and to detailed
mainland tiles. Sintra covers Queluz, Rio de Mouro and Agualva-Cacem, and
Gondomar covers Rio Tinto. Historic cores, mapped stone and glass shells,
landmarks, building parts and synthetic infill keep their prior treatment.
An explicit date must lie in 1960-1999. For undated stock or the open-ended
1990+ era, footprint aspect and a deterministic seed estimate the older
share. The estimate does not write an age or material tag into the tile.

The existing facade grid has offset aluminium enclosures with different
pane counts, heights and colours. The same row and bay coordinates drive
open guards, clothes lines, drying racks, partial rollers, shutter boxes
and water streaks. The filtered opaque terms share each wall surface.
Cream, faded salmon, pale yellow and grey render mix with tiled elevations
and ceramic bases. The main clear frontage can receive a continuous fascia
and a row of shops, or a garage door with a stone surround. Original paint
takes priority where surveyed.

Water tanks, aerials and occasional unbranded dishes use the existing lift
lid sockets and detail budget. Solar collector allocations are preserved.
Roof attachments stay inside their previous variant height envelopes.
The source footprints, shell positions and far LOD buffers are unchanged.
There are no new render batches or per-building draw calls.

#### Geometry and cameras

`test/buildings/metro-apartments.test.js` covers dates, eligible uses, CAOP,
the height fallback, protection flags and cores, facade bit allocation,
roof support and height, absolute elevation, repeatability, geometry
bounds, unchanged distant buffers and batch counts. These measurements use
the same prepared v10 owner tile and its neighbours at High detail 1,
with only the metro pass toggled.

| Owner | Tile x / y | Baseline triangles | New triangles | Groups before / after | Selected |
|---|---|---:|---:|---:|---:|
| Sintra, Cacem | -199 / -194 | 17341 | 17345 | 4 / 4 | 56 |
| Amadora | -187 / -197 | 9228 | 9228 | 4 / 4 | 35 |
| Odivelas | -178 / -189 | 9168 | 9168 | 4 / 4 | 57 |
| Almada | -174 / -215 | 7447 | 7447 | 4 / 4 | 54 |
| Seixal | -165 / -226 | 4708 | 4704 | 4 / 4 | 47 |
| Maia | -81 / 339 | 27424 | 27424 | 4 / 4 | 28 |
| Gondomar | -66 / 320 | 7282 | 7284 | 4 / 4 | 22 |
| Vila Nova de Gaia | -79 / 314 | 18357 | 18365 | 4 / 4 | 34 |

Across eight tiles, triangles went from 100955 to 100965 (+0.0099%).
The largest increase was 8 triangles (+0.0436%) in Vila Nova de Gaia.
All tiles used four draw groups. This counts geometry and draw groups.
Shader timing and live frame timing have not been measured.

`tools/qa/cameras/polish-w340-r16.json` contains 16 poses in eight
municipalities. Street cameras are 1.70 m above the local elevation,
and aerial cameras are 95 m above it. All 16 pass the pose checker.
The paired ANGLE readbacks are stored in `test/buildings/r16/`. For a
single view run `node test/buildings/roofscape-readback.mjs --metro --proof INDEX`.
A comma-separated list compiles each ANGLE program once for several views.
The comparisons show the previous treatment on the left. The static
3x3 scenes include ground, roads and vegetation, with the limitations
described in Round 15. The percentages count full-frame pixels whose
Rec.709 luma changes by more than 20/255.

Selected readback percentages are listed below. All sixteen before-and-after pairs were captured.

| Index | View | Changed frame % |
|---:|---|---:|
| 0 | Cacem, street | 26.486 |
| 1 | Cacem, aerial | 7.251 |
| 2 | Amadora, street | 14.313 |
| 3 | Amadora, aerial | 4.835 |
| 4 | Odivelas, street | 17.759 |
| 5 | Odivelas, aerial | 6.424 |
| 10 | Maia, street | 10.118 |
| 11 | Maia, aerial | 4.294 |
| 12 | Gondomar, street | 18.003 |
| 13 | Gondomar, aerial | 5.208 |
| 14 | Vila Nova de Gaia, street | 12.677 |
| 15 | Vila Nova de Gaia, aerial | 7.286 |

The four new module tests and the five district controls passed locally.
The final selection of 403 non-GLES module tests passed. The full suite,
dense and waterfront benchmarks, browser and tile bake were excluded.

All four GLES tests reached the standard 30 s PowerShell subprocess
timeout. The same assertions passed in a temporary diagnostic copy with
120 s for the subprocess and 145 s for each test. The complete tests
took 61.26 s for facade strips, 67.31 s for Porto, 53.55 s for Evora
and 78.00 s for the grazing-angle rollers. ANGLE reported the existing
X4000 warning for `f_bldFacade`. The repository timeouts retain their
original values. The temporary test copy was removed.

### Round 17 - W340, metropolitan palette restoration

Round 16 replaced the wall and plinth paint after the original facade
shader had evaluated it. It also replaced the coastal and district bits in
the ceramic motif word, and bypassed the modern frontage finish. The metro
pass now uses spare bits 6–9, leaving the atlas index and the coastal and
district flags intact. The original belt, estate, stone, tile and modern
frontage paths still run. Enclosures and shutters affect the openings, and
rain traces and damp affect only the small areas adjacent to sills and grade.

The new upper-wall palette is limited to light neutral inferred plaster
with no specified material or colour and no ceramic placement, legacy
ceramic flag, belt surface, coastal or district finish, or modern frontage
finish elsewhere on the block. The eligible palette includes cream,
salmon, ochre, pale green and blue-grey. An independent seed phase gives
roughly one in five eligible plain edifices a ceramic field. All 333 blocks
in the eight camera tiles already had a facade treatment, so none was
recoloured. The synthetic neutral-plaster control exercises the new path.

Clothes use stronger colours, shaded folds and longer pieces attached to a
sagging line on roughly one third of open balconies. Standalone service
window racks are less frequent. Rain runs follow the sill ends in selected
bays. Damp fades within the first 0.62 m above grade. Tanks have broad dark
tops and the aerials have larger joined profiles. Some lift housings reserve
the price of the complete set inside the original tile allowance before
balcony slabs consume it. Solar allocations have priority. There are 35
metro equipment sets in the eight owner tiles. Equipment fits the previous
height envelopes, and the shells and far LOD buffers are unchanged.

#### Material and geometry regression

The Round 15 control disables only the metro pass. For the same 333
buildings, the test compares the exact facade indices, material codes,
colour and legacy paint values, profile, trim, ceramic motif and
placement. With the new decoration bits masked, the complete appearance
buffer matches. The test checks the shader contract that protects the
base finish and retains the original atlas, belt, estate and frontage
branches. The fixture checks selected roof envelopes, and the tile test
checks batch count, deterministic output and unchanged shell positions.

| Owner | Round 15 triangles | Round 16 triangles | Round 17 triangles | Draw groups |
|---|---:|---:|---:|---:|
| Sintra, Cacem | 17341 | 17345 | 17347 | 4 |
| Amadora | 9228 | 9228 | 9234 | 4 |
| Odivelas | 9168 | 9168 | 9176 | 4 |
| Almada | 7447 | 7447 | 7443 | 4 |
| Seixal | 4708 | 4704 | 4700 | 4 |
| Maia | 27424 | 27424 | 27420 | 4 |
| Gondomar | 7282 | 7284 | 7282 | 4 |
| Vila Nova de Gaia | 18357 | 18365 | 18359 | 4 |
| Total | 100955 | 100965 | 100961 | 32 |

Odivelas had the greatest increase, eight triangles (+0.0873%) against
either previous round. There are no additional draw groups. The figures
measure triangle and draw group counts. Live shader time is unmeasured.

#### Cameras and proof

`tools/qa/cameras/polish-w340-r17.json` is a byte-for-byte copy of the
sixteen Round 16 poses. All pass pose-check. The sixteen before/after
pairs in `test/buildings/r17/` show Round 15 on the left. Three crops at
native resolution show the Cacem street facade at about 24–26 m, the
Cacem aerial at about 103 m slant distance and the Maia tank at about
133 m. The 3x3 scenes include ground, roads and vegetation. Live
traffic, streaming and post-processing are outside the readback.

Reproduce the comparisons with
`node test/buildings/roofscape-readback.mjs --metro17 --proof 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15`.
Percentages count full-frame pixels whose Rec.709 luma changes by more
than 20/255. The local roof changes are smaller in screen area than the
facade changes.

| Owner | Street % | Aerial % |
|---|---:|---:|
| Sintra, Cacem | 18.605 | 5.396 |
| Amadora | 10.782 | 3.368 |
| Odivelas | 11.873 | 4.325 |
| Almada | 10.041 | 6.287 |
| Seixal | 13.468 | 5.748 |
| Maia | 6.764 | 2.856 |
| Gondomar | 15.213 | 3.384 |
| Vila Nova de Gaia | 6.708 | 5.170 |

All fourteen targeted metro, district and belt tests passed. The final
selection of 405 non-GLES module tests passed. The full repository suite
and the dense and waterfront benchmarks were excluded.

The four GLES tests hit the standard 30 s PowerShell subprocess timeout.
With a temporary 120 s subprocess and 145 s test limit, the same assertions
passed for facade strips (50.33 s), Porto (102.43 s) and grazing-angle rollers
(109.35 s). Evora hit the 120 s subprocess timeout and then passed its
unchanged assertions in 130.90 s with 220 s subprocess and 240 s test
limits. ANGLE reported the existing X4000 warning for `f_bldFacade`.
The original test limits stayed in place and the two temporary copies
were removed.

## Round 18 - Metro plinths, laundry and the Obidos isolation

### Obidos heritage regression

The original `test/heritage/wave27.test.js` fails on a non-stone
instanced mesh in the active model. Three primitive box geometries,
one at each model LOD, are shared by `landmark.dark` and stone materials.
`ModelBuilder.finish` in `client/landmarks/geometry.js` caches those
geometries by primitive kind. `finishLandmarkMasonry` in
`client/heritage/masonry.js` writes `aHeritageStone` to the shared
geometry when it encounters a stone material. The dark instance then
exposes the same attribute.

The original test file was run via Node module load hooks for each
control. The hooks substituted source in the diagnostic process only.

| Source used for the diagnostic | Passed / total |
| --- | ---: |
| Current tree | 2 / 3 |
| Imported `client/buildings/*.js` modules from HEAD | 2 / 3 |
| Imported `client/landmarks/centro/*.js` modules from HEAD | 2 / 3 |
| Current tree with only the `quality18` composition omitted in the Centro index | 3 / 3 |
| Current tree with private primitive geometry on each landmark instance mesh | 3 / 3 |

The `quality18` model introduced by `39d61e5` is the exposing change.
The owner can preserve instancing and isolate the attribute by cloning
only shared stone geometries for the heritage finish, reusing the clone
per geometry and stone kind within the model and disposing it with the
model. Both the shared primitive cache and the code writing the
attribute are outside the Round 18 edit scope.

### Facades and laundry

Metro fittings now preserve existing ground-floor openings where
a mapped or inferred frontage already has a material, base or band.
The old belt grid still positions those openings. Upper-floor metro
features use the original stair-band grid on belt facades, keeping
stair landings and their trim aligned. A new shop or garage opening
can only occupy a previously undecorated plaster frontage. The
ground-level weathering fades within the first 0.62 m as in Round 17.

Shirts, trousers, towels and sheets share the same opaque facade
shader and existing draw groups. Piece widths, lengths, colours and
occupied positions vary by the deterministic bay seed. Most fabrics
are white or pale. Each active line leaves at least one of its four
slots empty. The majority have one or two pieces, with occasional
lines holding three.

The expanded Round 15 control compares the original facade material
inputs on the same 333 metro blocks, with both mapped ceramic fields
and derived coast, belt and modern frontage treatments. The test
checks 7,144 marked vertices on belt and modern frontage surfaces,
requires the original ground-floor window branch, and verifies that
a protected plinth or band cannot receive the new opening bits. The
synthetic control covers new glazing and garage codes for otherwise
plain walls. Distant buffers, shell positions and the number of draw
groups match the previous measurements.

| Tile owner | Triangle count | Difference from Round 15 | Draw groups |
| --- | ---: | ---: | ---: |
| Sintra, Cacem | 17,347 | +6 | 4 |
| Amadora | 9,234 | +6 | 4 |
| Odivelas | 9,176 | +8 | 4 |
| Almada | 7,443 | -4 | 4 |
| Seixal | 4,700 | -8 | 4 |
| Maia | 27,420 | -4 | 4 |
| Gondomar | 7,282 | 0 | 4 |
| Vila Nova de Gaia | 18,359 | +2 | 4 |
| Total | 100,961 | +6 | 32 |

The geometry totals match Round 17 on every measured tile. The
largest increase over Round 15 is eight triangles in Odivelas
(+0.0873%). The eight tiles use four draw groups each.

The sixteen absolute-altitude poses in
`tools/qa/cameras/polish-w340-r18.json` are a byte-for-byte copy of
Round 17. All passed `tools/qa/pose-check.mjs`. Pose index 4 is the
street view near Amorosa in Odivelas. The place label in
`data/tiles-v10/places.json` is at 38.7940309 N, 9.1765417 W.
The native-resolution plinth and band comparisons use the existing
reference material path with the metro pass disabled on the left.

Run the full static 3x3 comparisons in one ANGLE session with
`node test/buildings/roofscape-readback.mjs --metro18 --proof 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15`.
The figures below count full-frame pixels whose Rec.709 luma changes
by more than 20/255. The views include terrain, roads and vegetation.
The static renderer does not model live streaming or post-processing.

| Owner | Street % | Aerial % |
| --- | ---: | ---: |
| Sintra, Cacem | 11.310 | 3.730 |
| Amadora | 7.536 | 2.182 |
| Odivelas | 9.324 | 3.214 |
| Almada | 7.808 | 4.605 |
| Seixal | 7.684 | 4.068 |
| Maia | 4.868 | 2.332 |
| Gondomar | 10.227 | 2.709 |
| Vila Nova de Gaia | 6.605 | 4.141 |

The sixteen paired pictures and three native-resolution crops are in
`test/buildings/r18/`. The paired readback asserts that neither the
plinth nor the band fades under the new window treatment. Camera 4
retained luminance within 2/255 on 99.21% of 25,872 sampled facade
pixels at the Amorosa plinth. No sample brightened by over 5/255, with
a mean delta of -0.043/255. Camera 8 retained all 5,858 sampled pixels
of the Seixal ground band and 83.37% of the upper stair band sample
within 2/255. The upper sample includes varied shutters and rain
streaks.

The six metro tests passed independently. The 410 non-GLES tests in
`test/buildings` passed. `test/landmarks` passed 298 of 298, and
`test/heritage` passed 50 of 51, with the original Obidos assertion
failing as documented above.

All four GLES tests reached the standard 30 s PowerShell subprocess
timeout. A separate serial diagnostic used a temporary copy with a
220 s subprocess timeout and a 240 s test timeout. All four original
assertions passed in that run (237.34 s total). ANGLE reported the
existing X4000 warning for `f_bldFacade`. The diagnostic copy was
removed and the original limits remain in the test file.

## Round 19 — Madeira, Azorean and Algarve towns

The v10 source audit inspected footprints within 215 m of the nine town
centres. Funchal had 197 hipped detached or terraced houses around the
hillside sample. Olhão had 888 flat-roofed terraces among 1,150 mapped
buildings, Tavira had 251 hipped terraces among 391, and Lagos had 107
hipped and 84 flat-roofed terraces among 314. The three Azorean samples
were dominated by gabled terraced houses. The earlier passes already
supplied Olhão's recessed decks and seeded mirantes, Tavira's multiple
room roofs, and the island roof and facade streams.

The new pass uses geographic districts, municipality codes when present,
and the mapped form, height and material. It uses the existing island
material word and facade buffers. Madeira and the Azorean towns use
filtered lime render and dark dressed stone at corners and openings,
with vertical sashes on the established window grid. Azorean rows keep
basalt pilasters at the subdivision lines of their existing frontages.
The sash keeps the painted joinery colour with a lighter highlight.
In Madeira the
same treatment reaches small apartment-coded buildings on cuts where
the surveyed ground rises at least 0.72 m above the footprint base.
The floor elevations, wall cuts and existing terrain-referenced plinths
remain in place. The two Funchal camera tiles include 21 qualifying
apartment-coded buildings and a Machico tile includes another one.
Existing hipped roofs use a tempered terracotta palette and leave
authored roof materials and colours in control. Angra retains a share
of its existing colour variation. Lagos uses framed limestone accents
and shallow crest mouldings in its existing limewashed frontage.

Olhão keeps its parapet section and uses pale or terracotta paving on
the recessed decks. Existing seeded mirante sites receive a small
stair headhouse with a timber access door and an upper guarded deck.
The section seats into the existing deck by 20 mm. The small door and
lintel face outwards 35 and 45 mm beyond the wall plane. Tavira's
existing fitter now accepts compact estimated hips from 6.8 m long,
limited by the original convexity and rectangularity checks and a
per-tile geometry allowance. Each eligible roof keeps its source ridge
height, eave, direction and footprint. Buildings with authored roof
geometry keep their existing roof construction. A geometry-span audit
counted 33 newly split mapped roofs in the Tavira 3×3 camera
neighbourhood. Counts were 14, 9, 6 and 4 in cells 83/-552, 83/-551,
84/-552 and 84/-551 respectively. The aerial view looks over the
southern concentration from the historic quarter. The new pass runs at
level 0 with detail 1 in the high and medium quality settings. It
adds no materials, attributes, draw groups or textures.

### Geometry, poses and reproduction

| Settlement | Camera tile(s) | Triangles before | Triangles after | Draw groups before and after |
| --- | --- | ---: | ---: | ---: |
| Funchal | 1/-22/-42; 1/-22/-43 | 21,711 | 21,711 | 8 |
| Câmara de Lobos | 1/-34/-44; 1/-33/-43 | 6,291 | 6,291 | 7 |
| Machico | 1/6/-29 | 10,863 | 10,863 | 4 |
| Ponta Delgada | 4/-47/41 | 5,913 | 5,913 | 4 |
| Horta | 3/-108/-25 | 11,623 | 11,623 | 4 |
| Angra | 3/132/1 | 13,417 | 13,417 | 4 |
| Olhão | 0/50/-573 | 85,306 | 85,690 | 4 |
| Tavira | 0/83/-551; 0/83/-552 | 56,659 | 56,829 | 8 |
| Lagos | 0/-94/-557; 0/-95/-556 | 54,100 | 54,100 | 7 |
| Total | 13 unique tiles | 265,883 | 266,437 | 50 |

Olhão has the highest increase on a measured tile at 0.450%. The control
uses the same working tree and inputs with `southernTowns: false`.
The 384 extra triangles in the Olhão tile come from two access-door
quads on each of its 96 refitted mirantes.
The deterministic tests also compare complete far buffers, per-vertex
facade placement and finish flags, and the Round 18 metropolitan
buffers. The Round 14 control still covers the island off/on shell
positions, limits and eight São Miguel chimneys.

`tools/qa/cameras/polish-w340-r19.json` contains 16 absolute-altitude
daytime views. The two Angra views are in
`test/buildings/r19/extra-cameras.json`, with Lagos in the main playback
list. The streets are 1.65–2.55 m above the local terrain and the aerial
views are 55–95 m above it. All 18 passed the v10 pose collision,
terrain and water checks. The eight Round 19 tests and four Round 14
tests can be run with:

```powershell
node --test --test-concurrency=1 test/buildings/southern-towns.test.js test/buildings/island-houses.test.js
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w340-r19.json
node tools/qa/pose-check.mjs test/buildings/r19/extra-cameras.json
```

The W340 non-GLES module run passed all 413 selected tests in
285.59 s. It used `--test-skip-pattern="GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|waterfront|benchmark"`
with `test/buildings/index.js` and the module's `*.test.js` files.

The static ANGLE comparison includes the 3×3 building neighbourhood,
terrain, streets and vegetation. It does not show live streaming,
moving traffic or runtime post-processing. The paired PNGs show the
existing pass on the left and the candidate on the right. Run the
groups serially:

```powershell
node test/buildings/roofscape-readback.mjs --southern19 --proof 0,1,2,3,4,5
node test/buildings/roofscape-readback.mjs --southern19 --proof 6,7,8,9,16,17
node test/buildings/roofscape-readback.mjs --southern19 --proof 10,11,12,13,14,15
```

Percentage of full-frame pixels whose Rec.709 luminance changed by
more than 20/255 in the eighteen final captures:

| Settlement | Street | Aerial |
| --- | ---: | ---: |
| Funchal | 2.690% | 5.081% |
| Câmara de Lobos | 2.445% | 4.692% |
| Machico | 1.384% | 9.050% |
| Ponta Delgada | 0.706% | 0.206% |
| Horta | 1.786% | 0.710% |
| Angra | 0.702% | 0.669% |
| Olhão | 0.250% | 24.908% |
| Tavira | 3.534% | 1.756% |
| Lagos | 0.397% | 0.309% |

The Tavira aerial has 165,121 changed pixels on pitched roof surfaces.
The Olhão aerial has 1,264,929 changed pixels on flat roof surfaces.
The low values in several aerials reflect facade changes seen at a
steep angle while the distant roof surfaces keep their previous
materials. ANGLE reported the existing X4000 translator warnings for
`f_bldFacade` and `f_bldUtilityRoof`.

The paired High GPU measurement used the Funchal street view at
2560×1440, with 120 interleaved timer queries for each version on
the RTX 5080 using ANGLE D3D11. The baseline uses the existing
facade shader with the new town shader blocks removed. Both draw
54 batches.

| Statistic | Before | After | Difference |
| --- | ---: | ---: | ---: |
| p50 | 0.7593 ms | 0.8297 ms | +0.0704 ms |
| p95 | 2.5099 ms | 2.8813 ms | +0.3714 ms |

This view stayed within the +0.4 ms p95 budget. The timing covers
one static scene at High quality. Other views were measured for
geometry and image changes. To reproduce the GPU sample:

```powershell
node test/buildings/roofscape-readback.mjs --southern19 --profile 0
```

### GLES module run

The four GLES tests in `test/buildings/wave15.test.js` each reached
the standard 30 s PowerShell subprocess limit (`ETIMEDOUT`). A
separate serial diagnostic used a temporary copy in the same
directory, with a 220 s subprocess timeout and a 240 s per-test limit.
All four tests passed in 329.01 s. The facade filter, historic Porto,
Évora and shutter roller cases took 53.06 s, 99.78 s, 88.52 s and
87.32 s respectively. ANGLE reported the existing X4000 translator
warning for `f_bldFacade`. The temporary copy was removed and the
checked-in test file retains its 30 s subprocess and 45 s per-test limits.

## Round 20 — Inland town houses

The v10 source audit inspected 5,462 footprints within 235 m of the
thirteen settlement centres. It found 5,097 gabled roofs and three
footprints with explicit wall material codes. The v10 reader exposes no residual OSM
tag maps in this sample. Its decoded style, archetype, storey count,
material, height provenance and municipality are the primary evidence.
Fixtures also feed explicit building and roof tags through the active
renderer. Reproduce the source counts with:

```powershell
node test/buildings/inland-town-source.mjs
```

| Settlement | Footprints | Gabled roofs | One storey | Two storeys |
| --- | ---: | ---: | ---: | ---: |
| Bragança | 313 | 303 | 224 | 86 |
| Miranda do Douro | 314 | 285 | 188 | 109 |
| Chaves | 223 | 199 | 93 | 99 |
| Vila Real | 349 | 324 | 147 | 173 |
| Montalegre | 190 | 131 | 67 | 123 |
| Viseu | 435 | 378 | 123 | 132 |
| Guarda | 126 | 110 | 45 | 46 |
| Covilhã | 99 | 85 | 40 | 43 |
| Beja | 686 | 650 | 365 | 203 |
| Serpa | 651 | 618 | 399 | 215 |
| Mértola | 68 | 54 | 30 | 38 |
| Estremoz | 627 | 612 | 451 | 142 |
| Elvas | 1,381 | 1,348 | 1,102 | 231 |

The pass selects compact homes around ranked settlement centres using
their geographic style and municipality code where present. Existing
part, monument, industrial, civic and modern classifications retain
their treatment. The selection reads explicit use, date, colour and
material tags where supplied. The renderer keeps source wall and ridge
heights and the existing window grid. In Alentejo the treatment applies
to the existing one- and two-storey domestic plots. The source also
contains taller buildings, which retain their previous rendering.

Trás-os-Montes and Alto Douro use coursed granite and finer schist,
small window apertures with shaded reveals, and a share of slate on
ordinary gables. Authored pitched directions and materials still take
precedence. Two- and three-storey stair candidates use the existing
terrain and road clearance checks. The stone flight rises to a timber
guarded landing with a return on its closed end. The front and return
meet along their edges. Treads, risers and side faces use related
stone tones. The stair-bearing wall uses the existing ground-access
mask on all its fragments, so the generated access is through the
landing door and the other walls retain their previous openings.
Explicit entrance tags keep the original access geometry. The stair
batch runs after previous fixtures and facade parts have spent their
geometry allowances. Sites with an existing exterior stair or porch
keep their earlier access geometry. The northern material assignment
uses the facade shader's existing stone patterns.

Beira town houses layer dressed granite corners and surrounds over
limewash and use the existing period ironwork on selected bays. Existing
district and period cornices and recercados remain layered above the
new finish. Plots that previously used the northern fallback use the
Beira opening profile with their existing floor and bay grid. Low
Alentejo houses use whitewash, a thin ochre or blue
plinth and coordinating surrounds. Existing seeded hearth sites take
broader shafts and higher caps seated to the existing roof.

The new pass uses level 0, detail 1 at High and Medium. It reuses the
facade motif word, roof stream and draw groups. The stair doors use
unmarked timber. The new tests cover deterministic buffers, existing wall
positions and opening grids, explicit tags, roof material and height
provenance, clear stair routing, meeting guard edges, pose elevations,
tile geometry and the Round 19 coastal and island comparison including
Angra. The off/on comparison uses the current tree with
`inlandTowns: false` for the Round 19 control.

The W340 non-GLES module run passed all 420 selected cases in 186.13 s
using `--test-skip-pattern="GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|waterfront|benchmark"`
with `test/buildings/index.js` and the module's `*.test.js` files.
The same selection passed again after the stair access and tone
changes in 90.12 s, and after the facade shader optimization in
103.25 s. The Beira profile fallback was covered by the final
seven-case targeted run.
The targeted tests were run again after moving the stairs behind the
existing batches, seating the side guard and masking the ground door:

```powershell
node --test --test-concurrency=1 test/buildings/inland-towns.test.js
```

### Unique camera cells

The 16 clear daytime cameras in `tools/qa/cameras/polish-w340-r20.json`
cover 14 unique cells. Camera `h` is absolute. The 13 street poses are
1.77 m above terrain, and the aerial poses are 69–86 m above terrain in
Bragança, Guarda and Serpa. All 16 passed the v10 pose collision,
terrain and water checks.

| Settlement/view | Cell | Round 19 triangles | Round 20 triangles | Draw calls (both) |
| --- | --- | ---: | ---: | ---: |
| Bragança street | 0/224/465 | 9,600 | 9,894 | 4 |
| Bragança aerial | 0/223/464 | 3,455 | 3,455 | 4 |
| Miranda do Douro | 0/303/399 | 9,196 | 9,478 | 4 |
| Chaves | 0/107/449 | 13,573 | 13,825 | 4 |
| Vila Real | 0/63/353 | 23,283 | 23,727 | 4 |
| Montalegre | 0/55/468 | 4,117 | 4,261 | 4 |
| Viseu | 0/36/215 | 21,287 | 21,287 | 4 |
| Guarda | 0/143/189 | 6,773 | 6,773 | 4 |
| Covilhã | 0/104/133 | 5,371 | 5,371 | 4 |
| Beja | 0/46/-359 | 36,272 | 36,272 | 4 |
| Serpa | 0/91/-374 | 23,066 | 23,066 | 3 |
| Mértola | 0/81/-440 | 7,524 | 7,524 | 4 |
| Estremoz | 0/91/-180 | 1,902 | 1,902 | 3 |
| Elvas | 0/164/-170 | 36,645 | 36,645 | 4 |
| Total | 14 unique cells | 202,064 | 203,480 | 54 |

Total geometry rose by 0.701%. The largest increase on a measured
cell was 3.498% in Montalegre. The draw-group and complete far
buffers matched on every sampled cell. Reproduce the cell comparison
with the `round 20 cell budgets` test.

### Paired ANGLE evidence

The static comparison uses the 3×3 building neighbourhood, terrain,
streets and vegetation. The left panel is the Round 19 control and the
right panel is the Round 20 candidate. The renderer measures the
Rec.709 luminance difference over the full 2560×1440 frame and reports
the number of pixels above 20/255. The proof pairs are saved at
1280×360 in `test/buildings/r20/`.

```powershell
node test/buildings/roofscape-readback.mjs --inland20 --proof 0,1,2,3,4,5
node test/buildings/roofscape-readback.mjs --inland20 --proof 6,7,8,9,10
node test/buildings/roofscape-readback.mjs --inland20 --proof 11,12,13,14,15
node test/buildings/roofscape-readback.mjs --inland20 --profile 2
```

| Settlement | Street pixels above threshold | Aerial pixels above threshold |
| --- | ---: | ---: |
| Bragança | 436,363 (11.837%) | 38,031 (1.032%) |
| Miranda do Douro | 924,786 (25.086%) | — |
| Chaves | 81,831 (2.220%) | — |
| Vila Real | 139,313 (3.779%) | — |
| Montalegre | 73,339 (1.989%) | — |
| Viseu | 792,835 (21.507%) | — |
| Guarda | 425,757 (11.549%) | 57,697 (1.565%) |
| Covilhã | 504,120 (13.675%) | — |
| Beja | 166,279 (4.511%) | — |
| Serpa | 81,979 (2.224%) | 83,952 (2.277%) |
| Mértola | 180,860 (4.906%) | — |
| Estremoz | 71,712 (1.945%) | — |
| Elvas | 233,592 (6.337%) | — |

Bragança and Miranda show the timber return at the stair head and the
clear bearing wall. Chaves shows the treads and risers in an oblique
view, while the nearer existing cornice and stone surrounds remain
visible. Vila Real shows a new stair beside the previous period
ironwork. The Covilhã proof shows three iron balconies in the upper
storey. The Beja street proof centres a one-storey house with a blue
plinth and a broader chimney.

### Paired GPU timing

The representative High sample is the Miranda do Douro street
camera at 2560×1440. ANGLE D3D11 on an NVIDIA GeForce RTX 5080
measured three warmed comparisons with 120 interleaved timer queries
per variant in each comparison. The Round 19 shader control removes
the Round 20 shader blocks, and both variants draw 54 batches.

| Sample | Round 19 p50 | Round 20 p50 | Round 19 p95 | Round 20 p95 | p95 difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.5000 ms | 2.6762 ms | 3.3371 ms | 3.4276 ms | +0.0905 ms |
| 2 | 2.5574 ms | 2.6253 ms | 3.5537 ms | 3.4699 ms | −0.0838 ms |
| 3 | 2.5226 ms | 2.6917 ms | 3.6281 ms | 3.3900 ms | −0.2381 ms |

The final p95 differences range from −0.2381 to +0.0905 ms. Earlier
revisions ranged from −0.3311 to +0.7852 ms. Reusing the common
masonry filter for fine schist courses and the period ironwork for
the Beira houses brought all three final comparisons within the
+0.4 ms limit. The readback reported the existing X4000 translator
warnings for the facade and utility roof shaders.

### GLES module run

The four GLES cases in the standard `test/buildings/wave15.test.js`
run reached the 30 s PowerShell subprocess limit (`ETIMEDOUT`). A
separate diagnostic ran the four cases serially from a temporary
copy with a 220 s subprocess limit and a 240 s per-test limit.
All four passed in 334.50 s. Facade filtering took 24.16 s, historic
Porto 116.76 s, Évora 103.87 s and grazing-angle shutters 89.50 s.
ANGLE reported the existing facade X4000 translator warning. The
temporary copy was removed and the standard test file retains its
30 s subprocess and 45 s per-test limits.

## Round 21 — Minho, Douro Litoral and metropolitan apartment belts

The decoded v10 audit used a 235 m radius at each of 18 settlements.
The northern counts describe the low domestic group and all hipped roofs
in the recut. The belt counts describe six- to twelve-storey modern
apartment footprints. Runtime eligibility also uses use, date, massing,
existing treatments and protection flags where available. None of these
recuts exposed residual OSM building tags. Three northern recuts
contained mapped farmland. The rendered column counts distinct owners
receiving Round 21 marks inside the settlement survey's 690–900 m
catchments. Reproduce both counts with
`node test/buildings/regional-roofscape-source.mjs --rendered`.

| Settlement | Municipality | Total footprints | Low domestic group / hipped roofs | 6–12 storey apartments | Rendered |
| --- | --- | ---: | ---: | ---: | ---: |
| Braga | 0303 | 496 | 277 / 323 | — | 825 |
| Viana do Castelo | 1609 | 652 | 524 / 477 | — | 681 |
| Barcelos | 0302 | 50 | 40 / 43 | — | 23 |
| Ponte de Lima | 1607 | 201 | 154 / 134 | — | 430 |
| Guimarães outskirts | 0308 | 51 | 39 / 41 | — | 25 |
| Amarante | 1301 | 171 | 110 / 139 | — | 264 |
| Penafiel | 1311 | 108 | 89 / 96 | — | 161 |
| Paços de Ferreira | 1309 | 110 | 68 / 80 | — | 102 |
| Amadora | 1115 | 61 | — | 9 | 27 |
| Odivelas | 1116 | 122 | — | 26 | 37 |
| Loures | 1107 | 139 | — | 6 | 9 |
| Almada | 1503 | 242 | — | 8 | 15 |
| Seixal | 1510 | 74 | — | 13 | 6 |
| Barreiro | 1504 | 235 | — | 6 | 21 |
| Matosinhos | 1308 | 411 | — | 28 | 18 |
| Maia | 1306 | 319 | — | 20 | 12 |
| Gondomar | 1304 | 128 | — | 11 | 12 |
| Vila Nova de Gaia, inland | 1317 | 307 | — | 6 | 18 |

Northern ground storeys have coursed granite and dressed surrounds.
Upper storeys use limewash or the existing ceramic atlas. The existing
window grid supplies iron and timber balcony variants. Mapped hipped
roofs take their original rise and retain the authored covering when
present. Clear clay eave runs gain a projecting beiral in the existing
pitched roof batch. Only a source-classified solar receives a plain
stone armorial panel. The panel carries no relief or heraldry.

Farmhouses need nearby mapped farmland for the domestic stair and
granary pass. The granary itself must face a clear mapped farmland
pixel within approximately 4 m of a clear bearing wall. Road,
neighbouring structure, shore, level and granary clearances are checked
before adding it. The granary uses paired granite seats, timber
slats and clay roof planes. The staircase keeps the original ground and
first-storey elevations and places the landing door on its bearing wall.
The geometry scan `node test/buildings/regional-roofscape-details.mjs`
found real domestic granaries on footprints 243006113 in Guimarães,
256451303 in Amarante and 452744352 in Penafiel. It also found the new
stair on footprint 197370921 in Amarante. The solar panel is tested with
an explicitly named synthetic solar because the scan found no eligible
armorial panels in the sampled cells.

The belt extension uses the ten CAOP municipality codes outside
protected centres, with the inland sample for Vila Nova de Gaia.
It preserves the Round 17–18 marks. Older slab blocks vary their
window stacks, enclosed balconies, roller shutters and pale paints.
Blocks with a recent date use fewer marquises and shutters with the
existing modern finish. New street glazing is limited to eligible bare
render, and draw groups continue to use anonymous ground-floor
frontages. Existing roof fixtures share their previous geometry
allocations with aerials and tanks. The additional markings reuse the
upper facade wall bits on non-Porto walls, leaving Porto party cover,
ceramic atlas placement and depth bias in their original channels.

Of 175 newly marked metropolitan owners in the ten survey catchments,
41 received the new render palette and 52 retained an existing
commercial opening code. The render palette marks appeared in nine
catchments. The new shop mark was absent from these sampled owners.
The bare street-render fixture exercises the new shop mark and
verifies that granite, existing architectural bands and tile placement
keep their original opening treatment.

### Round 20 control and Round 21 geometry

`node --test --test-concurrency=1 test/buildings/regional-roofscapes.test.js`
covers deterministic buffers, absolute pose collisions, source heights,
material and monument protection, an explicit 2007 apartment, farm
clearance and the geometry budget. The off/on comparison disables the
new pass with `regionalRoofscapes: false`. It keeps the previous rounds
enabled. The main set includes twelve street poses at 1.77 m above
terrain and four aerial poses at 66 m. Loures and Barreiro add two more
street poses. All 18 use absolute `h`.
The additional Guimarães granary close-up uses the same absolute
height convention and supplies a nineteenth cell budget check.

| View | Cell | Round 20 triangles | Round 21 triangles | Calls in each |
| --- | --- | ---: | ---: | ---: |
| Braga | 0/-49/408 | 24,752 | 24,781 | 4 |
| Viana do Castelo | 0/-114/439 | 32,471 | 33,013 | 4 |
| Barcelos | 0/-79/405 | 2,583 | 2,621 | 4 |
| Ponte de Lima | 0/-73/455 | 8,866 | 9,155 | 4 |
| Guimarães outskirts | 0/-30/384 | 5,246 | 5,265 | 4 |
| Amarante | 0/8/348 | 3,714 | 3,811 | 4 |
| Penafiel | 0/-25/334 | 2,384 | 2,487 | 4 |
| Paços de Ferreira | 0/-40/348 | 2,897 | 2,917 | 4 |
| Amadora | 0/-187/-197 | 9,234 | 9,234 | 4 |
| Odivelas | 0/-178/-188 | 6,985 | 6,985 | 4 |
| Almada | 0/-175/-216 | 18,412 | 18,412 | 4 |
| Seixal | 0/-165/-225 | 2,522 | 2,522 | 4 |
| Matosinhos | 0/-91/328 | 29,062 | 29,062 | 4 |
| Maia | 0/-81/339 | 27,420 | 27,420 | 4 |
| Gondomar | 0/-66/319 | 11,417 | 11,417 | 4 |
| Vila Nova de Gaia | 0/-78/313 | 16,430 | 16,430 | 4 |
| Loures | 0/-176/-182 | 7,375 | 7,375 | 4 |
| Barreiro | 0/-161/-218 | 46,816 | 46,816 | 4 |
| Guimarães granary | 0/-28/383 | 2,451 | 2,538 | 4 |
| Total | 19 cells | 261,037 | 262,261 | 76 |

Total geometry increased by 0.469%. The greatest per-cell increase was
4.320% in Penafiel. All measured draw groups and far buffers matched.

The W340 non-graphics module run passed all 427 selected cases in
197.20 s, including the Round 18 check of all 333 metropolitan blocks.
It used `test/buildings/index.js` and the module's `*.test.js` files
with `--test-skip-pattern="GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|waterfront|benchmark"`.

### Paired ANGLE evidence

The 2560×1440 paired comparison renders the nine-cell neighbourhood
from the decoded v10 tiles with the existing terrain, streets and
vegetation. The control is on the left. The two detail
proofs use a tighter paired crop. The named solar fixture uses its
explicitly classified facade and the same production geometry path.

```powershell
node test/buildings/roofscape-readback.mjs --regional21 --proof 0,1,2,3,4,5
node test/buildings/roofscape-readback.mjs --regional21 --proof 6,7,8,9,10
node test/buildings/roofscape-readback.mjs --regional21 --proof 11,12,13,14,15
node test/buildings/roofscape-readback.mjs --regional21 --proof 16,17,18,19
node test/buildings/roofscape-readback.mjs --regional21 --profile 0
node test/buildings/roofscape-readback.mjs --regional21 --profile 8
```

| Paired view | Pixels changing by more than 20/255 Rec.709 luminance | Share of frame |
| --- | ---: | ---: |
| Braga street | 500,039 | 13.564% |
| Viana do Castelo aerial | 117,054 | 3.175% |
| Barcelos street | 220,432 | 5.980% |
| Ponte de Lima street | 348,203 | 9.446% |
| Guimarães outskirts street | 541,042 | 14.677% |
| Amarante street | 213,391 | 5.789% |
| Penafiel street | 82,039 | 2.225% |
| Paços de Ferreira street | 429,945 | 11.663% |
| Amadora street | 88,614 | 2.404% |
| Odivelas street | 191,558 | 5.196% |
| Almada aerial | 19,440 | 0.527% |
| Seixal street | 247,875 | 6.724% |
| Matosinhos aerial | 54,427 | 1.476% |
| Maia aerial | 27,875 | 0.756% |
| Gondomar street | 319,414 | 8.665% |
| Vila Nova de Gaia, inland street | 219,182 | 5.946% |
| Loures street | 235,762 | 6.395% |
| Barreiro street | 408,889 | 11.092% |
| Guimarães granary close-up | 133,086 | 3.610% |
| Solar panel fixture | 3,357 | 0.091% |

In the representative Braga street scene, ANGLE D3D11 on an NVIDIA
GeForce RTX 5080 drew 62 batches for both variants. Each comparison
used 120 warmed, interleaved timer queries per variant. The shader
control omits the Round 21 facade blocks. The inherited translator
warnings were X4000 for the facade and utility roof shaders.

| Braga sample | Round 20 p50 | Round 21 p50 | Round 20 p95 | Round 21 p95 | p95 difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.6532 ms | 1.7661 ms | 2.5005 ms | 2.6335 ms | +0.1330 ms |
| 2 | 1.5857 ms | 1.7093 ms | 2.3964 ms | 2.5464 ms | +0.1500 ms |
| 3 | 1.6902 ms | 1.7461 ms | 2.6500 ms | 2.7649 ms | +0.1149 ms |

The Amadora street scene used 45 batches for both variants on the
same ANGLE hardware and sampling configuration.

| Amadora sample | Round 20 p50 | Round 21 p50 | Round 20 p95 | Round 21 p95 | p95 difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 0.7363 ms | 0.7555 ms | 1.7647 ms | 1.4725 ms | −0.2922 ms |
| 2 | 0.7363 ms | 0.7545 ms | 1.6957 ms | 1.5167 ms | −0.1790 ms |
| 3 | 0.7433 ms | 0.7585 ms | 1.4912 ms | 1.5332 ms | +0.0420 ms |

The six paired measurements had a largest p95 increase of 0.1500 ms
against the 0.4 ms limit. The full set of 20 paired PNGs is stored in
`test/buildings/r21/`.

### GLES module run

The four GLES cases in the standard `test/buildings/wave15.test.js`
run reached the 30 s PowerShell subprocess limit (`ETIMEDOUT`). The
separate diagnostic ran those same cases serially from a unique
temporary copy with a 220 s subprocess limit and a 240 s per-test limit.
All four passed in 465.44 s. Facade filtering took 67.83 s, historic
Porto 118.70 s, Évora 152.76 s and grazing-angle shutters 125.72 s.
ANGLE reported the inherited facade X4000 translator warning. The
temporary copy was removed. The standard test file retains its
30 s subprocess and 45 s per-test limits.

## Round 22 — Exterior stone stairs, Barroso granite and Alentejo paint

The Trás-os-Montes stair pass uses the domestic facade's actual wall
fragments, bay width, profile and seed. It reserves a clear pier between
the door and window bands for the 1.12 m stair and its 1.22 m landing.
The flight runs at right angles to the wall and follows the height of the
ground at its foot. The shallow stone treads leave space beneath the
flight. A timber door meets the first-floor landing, and the handrails
return to the wall. The opening grid and ground-access flags stay intact.

The eligible house is detached or at the end of one row. Placement
requires village, hamlet, isolated dwelling or low-density farm evidence.
Historic cores, street-facing walls, conflicting openings, mapped
entrances, unsuitable ground and nearby roads or buildings rule out a
stair. Configurations with an unsupported opening layout are skipped.
The Trás-os-Montes vernacular and farm routes use this pass's existing
roof groups and share its five percent cell allowance. The Round 21
Minho farmhouse route uses the same placement rules and its existing
attachment allowance. The Minho facade, granary and metropolitan
apartment treatments keep their previous model and shader paths.

The Montalegre camera's foreground footprint 1346392341 used the Round
15 village ceramic shader for its blue diamonds. The village walls in
Trás-os-Montes now use regular granite courses on a 0.72 m by 0.32 m
grid. The inland finish also clears legacy material, atlas and fallback
ceramic markings on ordinary domestic facades. Protected buildings
retain their standard material handling.

The Alentejo interior whitewash uses a deterministic draw per building
that assigns 14% blue, 14% ochre and 5% oxblood. The remaining houses receive subdued
lime-coloured surrounds. The colours apply to the existing narrow
plinths and casings. The following counts are distinct rendered domestic
owners with the Round 20 interior Alentejo finish in each camera cell.

| Settlement | Eligible houses | Neutral | Blue | Ochre | Oxblood | Painted |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Beja | 677 | 449 | 92 | 96 | 40 | 33.7% |
| Serpa | 781 | 555 | 89 | 100 | 37 | 28.9% |
| Mértola | 30 | 19 | 1 | 6 | 4 | 36.7% |
| Estremoz | 16 | 10 | 1 | 3 | 2 | 37.5% |
| Elvas | 907 | 601 | 131 | 132 | 43 | 33.7% |

### Decoded v10 geometry

The 16 existing Round 20 cameras cover 14 distinct cells. The test
observes every exterior-stair emitter, builds each cell twice, and
verifies that Bragança, Miranda do Douro, Chaves and Vila Real have zero
stairs anywhere in their street-camera cells. Their original access
grids still expose ground entries. The old bulk geometry on the four
street fronts is absent in the paired captures.

In the separate Babé cell the real footprint 233106834 gains a stair
with sixteen treads and 3.064 m of rise. Its facade buffer matches a
build without the stair. A separate aperture check uses the emitted
wall's bay and seed attributes and verifies clearance from each original
door or window bay. A Minho farmhouse test checks the same clearance
through the Round 21 attachment path. The smaller fixtures exercise
roads, party walls, tight bays, a mapped entrance, an unsuitable grade
and exposed stair geometry.

| View | Cell | Round 21 triangles | Round 22 triangles | Calls in each |
| --- | --- | ---: | ---: | ---: |
| Bragança street | 0/224/465 | 9,894 | 9,606 | 4 |
| Bragança aerial | 0/223/464 | 3,455 | 3,455 | 4 |
| Miranda do Douro | 0/303/399 | 9,478 | 9,196 | 4 |
| Chaves | 0/107/449 | 13,825 | 13,573 | 4 |
| Vila Real | 0/63/353 | 23,727 | 23,283 | 4 |
| Montalegre | 0/55/468 | 4,261 | 4,117 | 4 |
| Viseu | 0/36/215 | 21,287 | 21,287 | 4 |
| Guarda street and aerial | 0/143/189 | 6,773 | 6,773 | 4 |
| Covilhã | 0/104/133 | 5,371 | 5,371 | 4 |
| Beja | 0/46/-359 | 36,272 | 36,272 | 4 |
| Serpa street and aerial | 0/91/-374 | 23,066 | 23,066 | 3 |
| Mértola | 0/81/-440 | 7,524 | 7,524 | 4 |
| Estremoz | 0/91/-180 | 1,902 | 1,902 | 3 |
| Elvas | 0/164/-170 | 36,645 | 36,645 | 4 |
| Babé stair close-up | 0/243/469 | 8,710 | 9,006 | 4 |

The largest increase was 3.40% in Babé. The geometry scan that found
the house sampled 5×5 cells around each of Babé, Rio de Onor, Montesinho,
Montalegre, Régua, Amarante, Penafiel and the Guimarães outskirts. The
200-cell sample contained one emitted revised stair.

### Reproduction

The Round 21 control was captured from the working source before Round
22. The reverse patch recreates it in a temporary directory, including
the earlier facade shaders. The unchanged Round 20 camera file provides
indices 0–15. Index 16 is the Babé close-up from `round22-scene.mjs`.

```powershell
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r21-' + [guid]::NewGuid().ToString('N'))
$priorRound21 = $env:W340_ROUND21
New-Item -ItemType Directory -Path $snapshot | Out-Null
try {
    Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $snapshot
    git -C $snapshot apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r22/round21.patch').Path
    if ($LASTEXITCODE -ne 0) { throw 'The Round 21 control could not be reconstructed.' }
    $env:W340_ROUND21 = $snapshot
    node test/buildings/round22-scene.mjs
    node --test --test-concurrency=1 test/buildings/round22.test.js test/buildings/round22-minho.test.js
    node test/buildings/roofscape-readback.mjs --round22 --proof 0,1,2,3,4,5
    node test/buildings/roofscape-readback.mjs --round22 --proof 6,7,8,9,10
    node test/buildings/roofscape-readback.mjs --round22 --proof 11,12,13,14,15,16
    node test/buildings/roofscape-readback.mjs --round22 --profile 2
    node test/buildings/roofscape-readback.mjs --round22 --profile 15
    node test/buildings/round22-scene.mjs --minho
    node test/buildings/roofscape-readback.mjs --round22 --minho --proof 0,4,7
    node test/buildings/roofscape-readback.mjs --round22 --minho 2,3,6
    node test/buildings/roofscape-readback.mjs --round22 --minho --profile 0
} finally {
    $env:W340_ROUND21 = $priorRound21
    Get-ChildItem -LiteralPath $snapshot -File -Filter '*.js' | Remove-Item
    Remove-Item -LiteralPath $snapshot
}
```

### Module and ANGLE evidence

The nine Round 22 tests passed. The final W340 non-graphics selection
passed 436 of 436 module tests in 321.54 s. The selection used
`test/buildings/index.js` and the module's `*.test.js` files with
`--test-skip-pattern="GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|waterfront|benchmark"`.

The ANGLE readback renders the nine-cell neighbourhood at 2560×1440
on the local NVIDIA GeForce RTX 5080 with the D3D11 renderer. The
Round 21 image is on the left of each 1280×360 pair. Viseu, Guarda and
Covilhã remain pixel-identical in the captured views. In Montalegre the
foreground motif becomes granite with regular coursing. The four urban
problems and the Alentejo colours are covered by the original cameras.
The seventeen stair and interior colour pairs, including Babé, are in
`test/buildings/r22/` alongside the three Minho pairs.
Babé changed 31,565 pixels by more than 20/255 in Rec.709 luminance.
The changed surface sample belongs to the existing pitched geometry
batch.

The performance comparisons use 120 warmed, interleaved GPU timer
queries per variant and repeat three times. Before the final granite
shader branch change, the Miranda run measured p95 differences of
+0.4809, −0.0530 and +0.0861 ms with 54 draws in each variant. The
Elvas run measured +0.4716, +0.4600 and +0.2540 ms with 61 draws in
each variant.

The final shader evaluates the granite choice within the existing village
material branch. Both scenes remained within the 0.4 ms limit in all six
final comparisons. The largest increase was 0.2896 ms in Elvas and the
draw counts stayed at 54 for Miranda and 61 for Elvas. The native harness
reported the inherited X4000 translator warnings for facade and roof
programs.

| Scene | Sample | Round 21 p50 | Round 22 p50 | Round 21 p95 | Round 22 p95 | p95 difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Miranda do Douro | 1 | 2.8354 ms | 2.7675 ms | 3.9239 ms | 4.1086 ms | +0.1847 ms |
| Miranda do Douro | 2 | 2.7333 ms | 2.6427 ms | 3.8494 ms | 3.9252 ms | +0.0758 ms |
| Miranda do Douro | 3 | 2.7114 ms | 2.6374 ms | 4.0073 ms | 3.7755 ms | −0.2318 ms |
| Elvas | 1 | 0.9517 ms | 0.9722 ms | 1.7840 ms | 2.0736 ms | +0.2896 ms |
| Elvas | 2 | 0.9530 ms | 0.9709 ms | 1.7585 ms | 1.8825 ms | +0.1240 ms |
| Elvas | 3 | 0.9519 ms | 0.9749 ms | 1.8322 ms | 1.9624 ms | +0.1302 ms |

### GLES module run

The four GLES cases reached the normal 30 s PowerShell subprocess
limit and reported `ETIMEDOUT`. The W340 diagnostic repeated only
those four cases serially from a unique temporary copy of
`test/buildings/wave15.test.js`, with 220 s for the subprocess and
240 s per test. All four passed in 347.95 s. Facade filtering took
64.20 s, historic Porto 99.91 s, Évora 95.01 s and grazing-angle rollers
88.59 s. ANGLE reported the inherited X4000 translator warnings. The
temporary file was removed and the original hash and time limits
matched the pre-test file.

### Round 21 review — Minho paint restoration

The Round 21 facade setup replaced the incoming profile, material,
atlas placement and paint on eligible northern houses. Its granite
marker also suppressed the existing VILLA finish, which alternates
paint across frontage groups. Round 22 retains those earlier inputs
on buildings with existing plaster or ceramics. The granite marker
is used on their lower storey when the building has at least two
storeys. Single-storey painted walls keep the existing cladding and
receive the stone-casing treatment. The approved treatment for
previously bare masonry still renders a granite lower storey and a
plastered or tiled upper level.

The follow-up keeps the shader source used in the GLES diagnostic,
including the byte-identical Round 21 Minho GLSL. It selects facade
attributes inside the original eight northern settlement catchments.
The existing `minho-fafe` camera is 10.891 km
from the nearest of those centres, the Guimarães outskirts catchment
with a 780 m radius. The nine decoded cells around the Fafe camera
have byte-identical meshes with Round 21 features enabled and disabled.

The checked plaster and ceramic counts include earlier facades that
were already preserved. The last column counts marked masonry houses
that keep their Round 21 rendered upper level. The counts describe
the buildings present in these views.

| Existing camera | Preserved painted facades | Granite wall markers | Masonry houses retaining a finished upper level | Triangles in both builds | Calls in both |
| --- | ---: | ---: | ---: | ---: | ---: |
| Braga | 252 | 200 | 44 | 24,781 | 4 |
| Barcelos | 25 | 13 | 2 | 2,621 | 4 |
| Ponte de Lima | 10 | 89 | 83 | 6,115 | 4 |
| Guimarães outskirts | 2 | 2 | 0 | 2,029 | 4 |
| Penafiel | 2 | 27 | 26 | 1,923 | 4 |
| Paços de Ferreira | 25 | 16 | 2 | 2,917 | 4 |

All 18 Round 21 camera cells kept their triangle and draw counts. The
ten metropolitan cells, including the Loures and Barreiro supplementary
views, produced byte-identical mesh buffers against Round 21.

The Minho colour pairs have Round 20 on the left and Round 22 on the
right. The timing uses the Round 21 control and both variants have
their regional pass active. All captures use the original absolute
poses.

The three Minho PNGs show the ochre upper storeys in Braga and the
pastel frontage changes in Guimarães and Paços de Ferreira with
granite below. Barcelos, Ponte de Lima and Penafiel were read back
in the existing approved views without writing another PNG. The paired
differences from Round 20 use the full 2560×1440 frames.

| Scene | Pixels changing by more than 20/255 Rec.709 luminance |
| --- | ---: |
| Braga | 175,110 (4.750%) |
| Guimarães outskirts | 395,141 (10.719%) |
| Paços de Ferreira | 167,885 (4.554%) |
| Barcelos | 99,701 (2.705%) |
| Ponte de Lima | 348,165 (9.445%) |
| Penafiel | 82,039 (2.225%) |

Braga's separate timing comparison drew 62 batches per variant on
the same ANGLE D3D11 renderer, with 120 interleaved timer queries per
variant for each sample. All three p95 differences met the 0.4 ms
limit. The largest increase across the three final timing scenes in
Round 22 was 0.3730 ms.

| Braga sample | Round 21 p50 | Round 22 p50 | Round 21 p95 | Round 22 p95 | p95 difference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.8165 ms | 1.8109 ms | 3.1433 ms | 3.5163 ms | +0.3730 ms |
| 2 | 1.7039 ms | 1.8132 ms | 2.8658 ms | 2.9023 ms | +0.0365 ms |
| 3 | 1.8394 ms | 1.8092 ms | 4.3999 ms | 3.9425 ms | −0.4574 ms |

## W340 Round 23 — Historic urban row finishes

The facade planner selects bare masonry, limewash, coloured render and
azulejo from ten regional palettes. The references describe architectural
practice and pigments. The percentages are rendering weights for
properties with inferred finishes.

| Region | Stone / white / coloured render / azulejo weights | Render and trim references |
| --- | --- | --- |
| Minho | 30 / 35 / 29 / 6 | Ochre, soft yellow, rose, sage and blue-grey with granite bases and surrounds. The residual tile weight accounts for retained coastal, multi-bay and VILLA ceramics. [Northern conservation study](https://ubibliorum.ubi.pt/server/api/core/bitstreams/a36a1f66-594a-4d6a-a033-2d1ff88e38fa/content#page=118), [Braga municipal regulations](https://www.cm-braga.pt/archive/doc/CRMB_-_19___alteracao_-_em_vigor_desde_07_06_2024_-_VERSAO_ATUALIZADA.docx.pdf#page=111) |
| Douro | 25 / 16 / 29 / 30 | Granite, yellow earths, russet, dusty rose, sage and blue-grey. Porto uses the established chroma limit and retains the party-wall word. [Porto municipal colour plan](https://portaldomunicipe.cm-porto.pt/documents/20122/285710/Brochura_Plano%2Bde%2Bcor.pdf/eadcc06a-caee-aa4b-d98b-2678cb036724?t=1686738974164#page=15) |
| Trás-os-Montes | 23 / 40 / 30 / 7 | Granite quoins, opening surrounds and ground storeys, with white, yellow ochre, earth and occasional muted green. High granite towns at 850 m and above omit inferred azulejo. Mapped ceramic is kept. [Bragança historic area regulations](https://www.cm-braganca.pt/uploads/document/file/3199/Regulamento_do_Plano_de_Pormenor_para_a_Zona_Hist_rica_de_Bragan_a.pdf#page=10) |
| Beiras | 26 / 56 / 15 / 3 | Granite and framed limewash, with quieter yellow, rose and sage render. [Guarda and Beira Interior facade study](https://ubibliorum.ubi.pt/server/api/core/bitstreams/10ec1c47-927e-4c9a-9054-ba6cf4227f30/content#page=85) |
| Estremadura/Ribatejo | 8 / 52 / 29 / 11 | White, yellow and earthy pink plaster with limestone, ochre, blue and an occasional red surround. [Óbidos municipal regulations](https://www.cm-obidos.pt/cmobidos/uploads/document/file/208/codigo_posturas_municipais.pdf#page=25) |
| Lisboa | 5 / 26 / 43 / 26 | Ochre, rose, buff, sage and blue-grey render with pale limestone, alongside tiled upper fronts. [Madragoa conservation plan](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/madragoa/acompanhamento/pp_ru_madragoa_volume_I_caracterizacao.pdf#page=243) |
| Alentejo | 1 / 87 / 11 / 1 | Limewashed walls and occasional pale earth render. Trim weights are 61% neutral, 21% ochre, 14% blue and 4% red oxide. [Turismo do Alentejo](https://alentejoturismo.pt/arquitetura-alentejana/) |
| Algarve | 3 / 73 / 20 / 4 | White with pale ochre, rose or sand render and painted plinths, surrounds and platibanda details. Existing terrace geometry remains in place. [Tavira municipal regulations](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Regulamento.pdf#page=27) |
| Madeira | 11 / 59 / 26 / 4 | Dark cantaria and occasional green trim against white, warm yellow and terracotta render. [Madeira facade study](https://ubibliorum.ubi.pt/server/api/core/bitstreams/81301ce0-8a8e-4bb0-914f-b906f0e4b6b3/content#page=195), [Funchal urban research](https://research.unl.pt/ws/portalfiles/portal/82519980/2023_LaboratorioColaborativo_VC_SA.pdf#page=21) |
| Azores | 14 / 53 / 31 / 2 | Basalt, white, warm yellow, rose, sage and blue-grey, with occasional blue, red or green trim. [Azorean regional heritage regulations](https://jo.azores.gov.pt/pdf/jornais/I-2026-044-S0.pdf#page=19) |

The planner uses existing settlement anchors, historic centres, style
codes, and built-up or residential cover for rural-type footprints. It
preserves mapped material, colour and protected variants. The earlier
northern coastal profiles retain their paired near and far appearances.
Minho retains VILLA's alternating bays, established warm or coloured
plaster, and the Round 22 facade on isolated properties. Existing
render or tile also remains on multi-storey fronts spanning 24 m or
more, where a single mapped footprint can represent several bays. This
preservation takes priority over numerical targets in the smaller
Minho samples. The Douro sample includes Porto's ordinary historic
fronts through the existing style codes. Peso da Régua and Pinhão still
enter through their Trás-os-Montes code in the source data.

Adjacent walls must overlap by 1.4 m with opposite outward normals and
a gap of at most 0.65 m. A stable footprint seed and coordinates sort
the records before pairing. A second weighted draw can replace a
repeating finish, shade and trim. Each owning cell uses its own decoded
footprint records so the paints of loaded facades are independent of
neighbour arrival. Cross-cell pairs retain independent draws. Tests
reverse the footprint list and compare the emitted paints, and verify
that adding a neighbour leaves the owning cell's colours unchanged.

The selected coating is applied after the older procedural paint. It
uses the original wall stream and 14.2 cm filtered azulejo modules.
The opening grid stops at the measured eave on recoloured gables.
Granite or basalt surrounds and narrow barras share the existing
facade draw. Porto uses motif family 3 so its party coverage and
frontage bits remain byte-identical. The other regions use the upper
wall word bits.

### Decoded v10 audit

The audit reads the dominant finish on the widest wall of each
eligible owner in the camera cell. Material, shade and shader flags
classify the retained finishes. VILLA uses the representative first
bay because one frontage can have several colours. The counts
include owners occluded from the camera. The paired ANGLE frames show
the visible surfaces. The inferred column counts only new encodings.
The tuples give stone / white / coloured render / azulejo. Repeats
compare the same finish, shade and trim on within-cell adjacent walls.

| Town or view | Round 22 | Round 23 | Newly encoded | Repeats R22 to R23 / pairs | Triangles in both |
| --- | --- | --- | --- | --- | ---: |
| Bragança | 255/1/0/0 | 60/93/77/26 | 58/93/77/26 | 47 to 1 / 233 | 9,606 |
| Miranda do Douro | 226/1/0/0 | 54/89/66/18 | 54/89/66/18 | 30 to 0 / 217 | 9,196 |
| Chaves | 169/1/1/0 | 38/62/56/15 | 34/62/55/15 | 23 to 0 / 142 | 13,573 |
| Vila Real | 448/0/0/0 | 91/193/129/35 | 90/193/129/35 | 84 to 0 / 464 | 23,283 |
| Braga | 4/129/60/38 | 64/51/102/14 | 60/6/42/6 | 37 to 10 / 265 | 24,781 |
| Guimarães, Creixomil | 13/0/0/1 | 13/0/0/1 | 0/0/0/0 | 0 to 0 / 0 | 2,029 |
| Viana do Castelo | 4/182/105/101 | 52/129/151/60 | 48/23/46/6 | 55 to 31 / 473 | 33,013 |
| Barcelos | 0/5/8/3 | 0/6/8/2 | 0/1/0/0 | 0 to 0 / 1 | 2,621 |
| Fafe | 7/19/11/6 | 8/15/16/4 | 3/1/5/0 | 4 to 0 / 15 | 3,202 |
| Paços de Ferreira | 9/2/8/14 | 9/2/8/14 | 0/0/0/0 | 5 to 5 / 8 | 2,917 |
| Penafiel | 0/19/1/5 | 1/18/3/3 | 1/0/2/0 | 0 to 0 / 2 | 1,923 |
| Beja | 0/780/0/0 | 16/605/141/18 | 16/605/141/18 | 179 to 1 / 816 | 36,272 |
| Évora | 0/859/0/0 | 16/630/195/18 | 16/629/195/18 | 377 to 1 / 1,014 | 43,142 |
| Elvas | 0/914/0/0 | 12/723/165/14 | 12/723/165/14 | 274 to 0 / 973 | 36,645 |
| Tavira | 0/185/64/22 | 10/200/53/8 | 10/188/52/5 | 37 to 2 / 225 | 18,092 |
| Faro | 0/76/27/4 | 2/69/29/7 | 2/69/29/7 | 17 to 0 / 84 | 13,302 |
| Montalegre | 33/0/0/0 | 10/11/12/0 | 10/11/12/0 | 2 to 0 / 6 | 4,117 |
| Covilhã | 2/59/1/5 | 23/30/12/2 | 23/30/12/1 | 4 to 0 / 18 | 5,371 |
| Babé | 0/0/0/0 | 0/0/0/0 | 0/0/0/0 | 0 to 0 / 0 | 9,006 |
| Guimarães, Oliveira | 19/36/36/29 | 21/33/48/18 | 10/8/12/2 | 8 to 6 / 93 | 17,816 |

The audit verifies four draws per cell in both builds, exact facade
positions, indices, normals, UVs and opening attributes, and byte-identical
non-facade batches. All audited stair emitters are unchanged. The four
urban Transmontane street cells contain no exterior stair. Babé keeps its
open flight. Montalegre has zero azulejo in the audit. Exact finish repeats
fell from 1,183 to 57 across 5,049 pairs. Paços and Creixomil retain the
Round 22 paints and repetition counts.

Bragança has 23.4% bare stone and Miranda 23.8%. Within 70 m in their
camera cells the corresponding shares are 26.6% and 26.9%. Yellow ochre
is present among the coloured fronts. Azulejo makes up 10.2% and 7.9% of
the two camera cells. Chaves's street pose lies beside the cell boundary
and has no owners within 70 m in its own cell. The ANGLE neighbourhood
includes the adjacent street fronts.

Across 874 Minho samples the final mix is 19.2% stone, 29.1% white,
38.4% coloured finish and 13.3% azulejo. All four aggregate shares
reach the design ranges. Individual towns vary. Viana is slightly
above the ceramic target locally due to retained finishes. Barcelos
and Penafiel have small camera-cell samples. The Paços ceramic count
includes the existing patterned VILLA bays.

Beja has 163 ochre and 121 blue barras, up from 95 ochre and 92 blue in
the matched Round 22 set. It is 77.6% white, with most of the remaining
render in soft lime or earth colours. Elvas retains 228 ochre, 126 blue
and 31 oxide trims, with 79.1% white. Faro and Tavira remain white-dominant.

### Reproduction

The Round 22 source was copied and checked before any production edits.
The reverse patch reproduces the modified files from that copy after
normalising CRLF line endings. The Round 23 scene loader reuses the
absolute Round 20–22 poses. The Round 23 camera file adds the other
street poses. The Fafe pose is at the Campo da Feira frontage and
Guimarães Oliveira supplements the existing Creixomil view.

```powershell
$previous = $env:W340_ROUND22
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r22-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $snapshot | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $snapshot
git -C $snapshot apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r23/round22.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the Round 22 control.' }
$env:W340_ROUND22 = $snapshot
node test/buildings/round23-scene.mjs
node --test --test-concurrency=1 test/buildings/round23.test.js
node test/buildings/roofscape-readback.mjs --round23 --proof 0,1,4,5,7,9,11
node test/buildings/roofscape-readback.mjs --round23 --proof 2,3,6,8,10,12,13
node test/buildings/roofscape-readback.mjs --round23 --proof 14,15,16,17,18,19
node test/buildings/roofscape-readback.mjs --round23 --profile 1
$env:W340_ROUND22 = $previous
```

### Validation after restart

The six Round 23 tests passed, including the aggregate Minho ranges,
mapped materials, input order and neighbour arrival, the Douro/Porto
wall word, the two Transmontane street targets, and Beja's barras.
The complete non-graphics Buildings selection passed 442 tests. Its
first post-restart pass ran 294 tests and hit a JavaScript import error
from NUL bytes in the separate Landmarks module. After that dependency
was restored, the 145-case Buildings index and the three regional
coverage cases passed on their own. The requested scope excluded the
dense and waterfront benchmarks, the global suite, and the browser.

### ANGLE readback

The paired PNGs under `test/buildings/r23/` place the reconstructed
Round 22 on the left. The native harness renders nine surrounding
cells at 2560 × 1440 at each absolute pose with ANGLE D3D11 on an NVIDIA
GeForce RTX 5080. It uses real meshes and approximate vertex colours
for some surrounding scene materials.

The Viana Praça da República view is pixel-identical to Round 22. In
Fafe's corrected street view the upper ochre render reads above the
granite and beside the masonry neighbour. The Fafe comparison changes
523,058 pixels by more than 20/255 in Rec. 709 luminance. Every changed
pixel belongs to the facade surface. Bragança and Miranda show filtered
small tiles or rendered panels between granite frames, with clean gables
above the existing eaves. Beja shows the pale wall tones and coloured
plinths and surrounds.

The representative Miranda do Douro profile used 120 warmed, interleaved
GPU timer queries per variant in each of three samples. Both versions
submitted 54 draws. Every p95 increase was below the 0.4 ms budget.
The ANGLE translator emitted the inherited X4000 warnings in both variants.

| Sample | Round 22 p50 | Round 23 p50 | Round 22 p95 | Round 23 p95 | p95 increase |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.3553 ms | 2.4516 ms | 2.8164 ms | 3.0042 ms | +0.1878 ms |
| 2 | 2.3589 ms | 2.4666 ms | 3.0005 ms | 3.0147 ms | +0.0142 ms |
| 3 | 2.3535 ms | 2.7261 ms | 2.9420 ms | 3.0765 ms | +0.1345 ms |

### GLES module diagnosis

The normal `wave15.test.js` pass hit the 30 s PowerShell subprocess
limit in all four GLES cases (`ETIMEDOUT`). The diagnostic ran those
four cases in series using a unique temporary copy. Its only changes
were the subprocess limit from 30 s to 220 s and the enclosing test
limit from 45 s to 240 s.

All four diagnostic cases passed in 226.33 s. Facade filtering took
50.55 s, historic Porto 57.16 s, Évora 57.10 s, and grazing-angle
rollers 61.31 s. The ANGLE translator emitted the inherited X4000
warnings. The temporary copy was removed and the original file's
SHA-256 matched its pre-run value, including its original time limits.

## W340 Round 24 — Southern bands, surrounds and platibandas

The Round 23 field colour ran after the existing southern treatments.
It covered the base stripe and the Algarve's painted relief and could
replace a pigmented district surround with a neutral casing. The same
regional field selection now carries the decoration over the render.
An Évora district keeps its existing blue or ochre. Established Algarve
paint colours still apply over the selected field, including the red
and ochre case in Tavira. The Alentejo retains Round 23's selected
pigments, including the blue and oxide next to the chimney house in
Beja. The same colour runs along the basal band and through the opening
casing. Door jambs and heads use the existing aperture with a slightly
wider painted surround. The diamond-and-fillet mask shares the earlier
Algarve shader function and is measured down from the existing eave.

The measured wall and opening grid, roofs and chimney geometry stay
in the existing batches. The eight decoded test cells match the
Round 23 mesh buffers byte for byte. The regional rules for the other
wall styles retain their inputs. The earlier regional references remain
applicable, including the [Tavira municipal regulations](https://cm-tavira.pt/site/wp-content/uploads/2021/07/Regulamento.pdf#page=27)
and the [Alentejo vernacular architecture description](https://alentejoturismo.pt/arquitetura-alentejana/).

### Street visibility audit

The 1920 × 360 proofs show master, Round 23 and Round 24 from left to
right, each sampled from a 2560 × 1440 ANGLE readback. The master source
for `client/buildings` is the actual Git tree at
`4add0f9ceb54baeaa1cd8ec89bcc0f16c36226ff`. Every version is replayed
on the local decoded v10 tiles with the same surrounding scene and
lighting. This is a pinned Buildings-module replay. Some surrounding
materials use the native harness's simplified lighting. The original
review's Faro pose metadata was unavailable in the workspace, so Faro
uses the saved absolute 6.05 m Porta Nova pose from `polish-w345-r6.json`.
The other poses reuse the Round 20–23 street controls.

A second pass uses the same scene depth and facade geometry to encode
the footprint ID and the 15-degree wall heading, plus a zone for the
base, opening casing or adjacent wall field. The casing mask uses the
shader's aperture subtraction, with shop and arcade openings excluded.
All three versions have the same denominator. A pane must have at least
1,200 visible wall pixels, including 160 in the base interval up to
1.12 m above pavement, 55 on the casing and 250 on the reference field,
in each version. A pigmented RGB sample has a largest channel of at
least 52/255, a channel difference of at least 23/255 and a relative
channel difference of at least 27%. The hue must match blue, ochre, red
or green. A neutral stone skirting therefore contributes to the visible
base area without counting as pigment. The same pigment must occur in
at least 22 pixels and occupy at least 25% of the base sample or 38%
of the casing sample, with more than 18 percentage points of separation
from the adjacent wall field. That separation excludes coloured walls
without a distinct painted band or surround. The paired colour frame
supplies the actual lit RGB. The per-pose JSON lists every
included pane and the classified pigment in each version. The shares
therefore describe the visible paired street samples, including small
denominators where a prominent facade fills most of the view.

The three colour columns give the share with a coloured barra, a
coloured opening surround, and both together, in that order. The
triangle count is for the camera's decoded cell. All eight cells
retained four draws in Round 23 and Round 24.

| Street | Common panes | Master | R23 | R24 | Triangles in both R23 and R24 |
| --- | ---: | --- | --- | --- | ---: |
| Évora | 2 | 50% / 100% / 50% | 0% / 0% / 0% | 50% / 100% / 50% | 43,142 |
| Faro, Porta Nova | 5 | 80% / 60% / 40% | 60% / 40% / 20% | 80% / 60% / 40% | 13,302 |
| Tavira | 9 | 77.8% / 88.9% / 77.8% | 11.1% / 33.3% / 11.1% | 77.8% / 88.9% / 77.8% | 18,092 |
| Beja | 7 | 100% / 100% / 100% | 57.1% / 57.1% / 57.1% | 57.1% / 57.1% / 57.1% | 36,272 |
| Bragança | 5 | 0% / 0% / 0% | 0% / 0% / 0% | 0% / 0% / 0% | 9,606 |
| Viana do Castelo | 1 | 0% / 0% / 0% | 0% / 0% / 0% | 0% / 0% / 0% | 33,013 |
| Guimarães, Oliveira | 2 | 0% / 0% / 0% | 0% / 0% / 0% | 0% / 0% / 0% | 17,816 |
| Fafe, Campo da Feira | 4 | 0% / 0% / 0% | 0% / 0% / 0% | 0% / 0% / 0% | 3,202 |

Évora's foreground blue surrounds and base return on the same pane
that lost them in Round 23. Faro's right-hand house recovers the blue
door and window surrounds, the deep base and the white lozenges at the
eave. Tavira's foreground regains the red patterned band and the ochre
neighbour's casings. Both bands follow their measured eaves and show
clear diamonds below the roof. In Beja, the central blue plinth is
taller and retains the Round 23 pigment. In the shared blue part of
that plinth, 3,808 of 4,151 proof pixels have identical RGB, with
the same modal RGB of (43, 73, 110).

ANGLE D3D11 on the RTX 5080 completed the eight proofs in series. Viana
is RGB-identical between Round 23 and 24. Bragança, Guimarães and Fafe
have two, four and two RGB differences respectively out of 3,686,400
pixels each, all below 20/255 in Rec. 709 luminance. Their approved
granite, azulejo and rendered finishes remain visible. The five
Round 24 tests passed with the Round 23 snapshot enabled, including
exact mesh parity for the eight decoded cells. The Buildings module
selection passed all 447 non-graphics tests in series. The run excluded
the global suite and the dense and waterfront benchmarks.

### Reproduction

The pre-edit Round 23 `client/buildings` snapshot was verified by
SHA-256 before implementation. The reverse patch in `test/buildings/r24/`
reconstructs that snapshot after normalising line endings. Master is
loaded directly from its pinned Git revision at run time. Each PNG
has a companion JSON audit with the common pane IDs and pigment results.

```powershell
$previous = $env:W340_ROUND23
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r23-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $snapshot | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $snapshot
git -C $snapshot apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r24/round23.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the Round 23 control.' }
$env:W340_ROUND23 = $snapshot
node --test --test-concurrency=1 test/buildings/round24.test.js
node test/buildings/roofscape-readback.mjs --round24 --proof 0,1,2,3
node test/buildings/roofscape-readback.mjs --round24 --proof 4,5,6,7
$env:W340_ROUND23 = $previous
```

### GLES module diagnosis

The normal `wave15.test.js` pass hit the 30 s PowerShell subprocess
limit in all four GLES cases (`ETIMEDOUT`). The serial diagnostic used a
unique temporary copy with a 220 s subprocess limit and a 240 s enclosing
test limit. All four diagnostic cases passed in 244.64 s. Facade filtering
took 23.63 s, historic Porto 60.01 s, Évora 84.82 s, and grazing-angle
rollers 76.06 s. ANGLE emitted the inherited X4000 translator warnings.
The temporary copy was removed and the original file's SHA-256 matched
its pre-run value, including the default time limits.

## Round 25 — Historic streets in the south and Amarante

The shared historic-row model now uses documented treatments for three
groups of Alentejo cores. Mértola, Serpa and Moura favour white lime fields
with blue and ochre painted skirtings and casings. Estremoz, Elvas and
Portalegre retain more neutral cut-stone frames alongside ochre and blue.
Vila Viçosa uses pale local marble for some plinths and whole opening
surrounds, with a matte surface and fine veins. Painted alternatives remain
in the mix. These choices use the owning footprint's CAOP municipality,
its distance from the historic core, its residential fabric and the
existing deterministic neighbour rule. Explicit material and colour
records, monuments, parts and known modern buildings retain their finishes.
Neutral lime draws keep an ochre band and casing on decoded shopfront rows
in the painted-lime cores. On identified historic plots in the dressed-stone
cores, the same neutral draw retains the established blue or ochre option.
A drawn limestone finish stays neutral. Both choices enter the existing
adjacency comparison before the facade is packed.

The Amarante treatment gives compact multistorey houses cut granite around
doors and windows and at the base. It reuses their original render, shutters
and balconies. The earlier Ponte de Lima controls already showed granite
bases on the street and on the manor. The Amarante R24 street proof left
many opening surrounds on Rua 31 de Janeiro plain, despite the stone
casings and balconies documented in the municipal inventory. R25 therefore
uses Amarante for the northern comparison.
[Amarante municipal inventory, p. 125](https://www.cm-amarante.pt/wp-content/uploads/2025/12/2025-11-06-RELATORIO.pdf#page=125) ·
[Ponte de Lima building regulation](https://www.cm-pontedelima.pt/cmpontedelima/uploads/writer_file/document/836/regulamento_municipal_edificacoes_concelho_ponte_lima.pdf.pdf#page=8)

In the historic Olhão catchment, compact ordinary homes with estimated
height, an undirected hip and no authored roof tags may use the existing
recessed parapet terrace instead. The main shell retains its decoded top
elevation. A deterministic portion of viable decks carries the existing
door and headhouse with a recessed or stepped upper stage. The stair
towers reuse the flat-roof batch. Mapped roof colour, material, shape,
height and direction take precedence where retained in v10. Silves and
the other Algarve controls retain their roofs and pierced chimneys. The
Olhão rule applies inside its own historic catchment.
[Olhão historic centre](https://jf-olhao.pt/o-que-visitar/zona-historica/) ·
[Barreta roof and parapet survey](https://www.olhaocubista.pt/apos/actividades/Actividades2007/Barreta/APOS%20Barreta.pdf#page=1) ·
[Silves, Travessa do Hospital](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=20791646) ·
[Silves, Rua 25 de Abril and Rua 5 de Outubro](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=14778498)

The reference for Vila Viçosa is the historic-centre plan, which specifies
white or traditionally rendered walls, unpolished white marble
plinths and marble or traditional render at openings from 10 cm in width.
The R25 recipe adds a rendered representation of that stone on eligible
footprints. Decoded v10 has no separate marble material. Blue and ochre
around Mértola's openings and Mouraria's narrow whitewashed houses are
documented. Elvas and the northern Alentejo show a wider palette and
cut-stone vocabulary. Lagos keeps its white field and ironwork where
present. Loulé keeps the clay roof and regional chimney vocabulary.
The weights are artistic controls informed by the references.
[Vila Viçosa plan, arts. 44–46](https://www.cm-vilavicosa.pt/wp-content/uploads/2020/07/aviso-31_2018.pdf#page=22) ·
[Mértola municipal meeting minutes](https://www.cm-mertola.pt/municipio/orgaos-autarquicos/assembleia-municipal/actas/download/3992/3412/19#page=20) ·
[Moura heritage inventory](https://www.cm-moura.pt/wp-content/uploads/2025/11/VOLUME-V.-PATRIMONIO_VF.pdf#page=30) ·
[Serpa street survey photo](https://sniambgeoviewer.apambiente.pt/GeoDocs/geoportaldocs/mobilidade/objectivos/serpa.pdf#page=1) ·
[Estremoz, heritage inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70538) ·
[Elvas, facade colour survey](https://radioelvas.com/2024/03/23/percurso-pelo-patrimonio-da-a-conhecer-evolucao-da-cor-das-fachadas-de-elvas-c-fotos/) ·
[Portalegre historic centre regulation](https://www.cm-portalegre.pt/wp-content/uploads/2022/09/reg_01_2015_cmp.pdf#page=6) ·
[Lagos municipal history](https://cm-lagos.pt/descobrir-lagos/concelho/origens) ·
[Lagos ironwork](https://www.cm-lagos.pt/en/municipio/noticias/10124-patrimonio-de-lagos-destacado-em-revista-internacional) ·
[Loulé, Rua Sacadura Cabral](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=156494)

### Street readback

The triptychs in `test/buildings/r25/` show master, R24 and R25 left to
right. Each companion JSON matches decoded footprint ID and 15° wall
heading across the three actual depth buffers. The common sample has at
least 1,200 visible wall pixels in each image, including at least 160
from the base interval up to 1.12 m above the pavement, 55 from door and
window casings and 250 from the nearby wall field. Shop and arcade
openings are outside the casing audit. Pigment uses the Round 24 lit RGB
thresholds, including at least 22 matching pixels, a 25% base or 38%
casing share, and more than 18 percentage points of contrast from the
same wall field. A different shade on the wall alone cannot qualify.
These percentages describe visible panes. Occlusion, sparse OSM detail
and small samples limit any inference about a whole town.

The material tally separately counts the R25 white-marble or granite
shader marker inside the skirting and casing zones. It requires at
least 22 matching pixels in each zone. Older stone finishes can be seen
in the RGB triptych, independently of these new marker counts. The
Olhão count uses access-door colour and stepped headhouse geometry in
the emitted roof batch. It describes generated fixtures. The nearby
pierced chimney audit matches the emitted limewash faces together with
the colour and dimensions of a square pierced-stack cap. It lists their
footprint IDs in a 140 m view frustum. That geometry tally includes
pieces that can be occluded in the proof.

The shares below give coloured barra, coloured opening surround and
both, in that order. The triangle figures are master / R24 / R25 for
the camera cell. Draw batches stayed identical across the three builds
in these camera cells.

| Town and street | Common panes | Master | R24 | R25 | Triangles | Draws |
| --- | ---: | --- | --- | --- | --- | ---: |
| Lagos, Rua Cândido dos Reis | 6 | 33.3% / 16.7% / 16.7% | 50% / 50% / 33.3% | 50% / 50% / 33.3% | 36,726 / 36,726 / 36,726 | 4 |
| Silves, Rua 25 de Abril | 7 | 85.7% / 0% / 0% | 85.7% / 0% / 0% | 85.7% / 0% / 0% | 8,473 / 8,473 / 8,473 | 3 |
| Olhão, Rua Moinho da Barreta | 19 | 63.2% / 73.7% / 52.6% | 63.2% / 73.7% / 52.6% | 63.2% / 73.7% / 52.6% | 85,286 / 85,670 / 89,075 | 4 |
| Loulé, Rua Sacadura Cabral | 10 | 100% / 90% / 90% | 100% / 90% / 90% | 100% / 90% / 90% | 1,639 / 1,639 / 1,639 | 4 |
| Mértola, Travessa do Alhinho | 7 | 57.1% / 57.1% / 57.1% | 71.4% / 71.4% / 71.4% | 100% / 100% / 100% | 7,524 / 7,524 / 7,524 | 4 |
| Serpa, Largo Jorge de Melo | 13 | 76.9% / 53.8% / 53.8% | 38.5% / 38.5% / 38.5% | 61.5% / 61.5% / 61.5% | 23,066 / 23,066 / 23,066 | 3 |
| Moura, Rua do Poço | 11 | 81.8% / 90.9% / 72.7% | 27.3% / 27.3% / 18.2% | 63.6% / 63.6% / 54.5% | 23,837 / 23,837 / 23,837 | 4 |
| Estremoz, Rua dos Fidalgos | 4 | 100% / 100% / 100% | 50% / 50% / 50% | 50% / 50% / 50% | 1,902 / 1,902 / 1,902 | 3 |
| Elvas, Rua de São Pedro | 4 | 75% / 100% / 75% | 25% / 25% / 25% | 50% / 50% / 50% | 36,645 / 36,645 / 36,645 | 4 |
| Vila Viçosa, Rua Doutor Couto Jardim | 7 | 42.9% / 57.1% / 42.9% | 42.9% / 57.1% / 42.9% | 0% / 14.3% / 0% | 7,111 / 7,111 / 7,111 | 4 |
| Portalegre, Rua de Santa Clara | 4 | 25% / 25% / 25% | 25% / 25% / 25% | 25% / 25% / 25% | 42,835 / 42,835 / 42,835 | 4 |
| Amarante, Rua 31 de Janeiro | 11 | 0% / 0% / 0% | 0% / 0% / 0% | 0% / 0% / 0% | 3,988 / 4,250 / 4,250 | 4 |

Elvas restores the blue barra and surrounds on `742369320/11`. Serpa
restores ochre on the long commercial front `970877271/19` and its return.
Estremoz's main residential front gains neutral stone around its
openings, along its base and at the corners, consistent with the
inventory's cut-stone detailing. The Silves view shows ochre and blue
bases with stone-coloured casings. Portalegre keeps its ochre frontage.
The R25 marble marker appears on both skirting and casings on five of
seven common Vila Viçosa panes and on 81 footprints in the camera cell.
The Amarante marker appears in both zones on eight of 11 common panes,
with 19 marked footprints in the camera cell. The close azulejo field
on Rua 31 de Janeiro stays visible beside the enlarged granite surrounds.

The twelve camera neighbourhoods include 108 decoded cells. The largest
triangle increase against R24 was 6.45%, from 5,645 to 6,009 in Olhão's
neighbouring cell `0/51/-574`. Draw batches matched R24 in every cell.
In Olhão's camera cell `0/50/-573`, domestic owners emitting a flat-roof
batch rose from 1,608 to 1,620. Twelve additional estimated hips were
rendered with parapet decks. Distinct mirante door signatures increased
from 96 to 150, including 23 with the upper stage. The camera cell added
3,405 triangles, or 3.97%, and retained four draw batches.

The nine Medium-quality cells around the Olhão camera also retained all
draw batches. They contain the six cells intersecting the roof rule's
420 m catchment. Their highest increase was 5.88%, from 5,167 to 5,471 in
`0/51/-574`. The Low far buffer of the camera cell was identical.
The cap-and-shaft probe found the same pierced-chimney owners in the
street frusta in all three versions. Lagos, Silves and Olhão each had
one, and Loulé had eight. The existing Algarve chimney recipe already
covers these four streets.

All twelve ANGLE D3D11 triptychs and their ID masks completed in serial
readback. Five deterministic R25 tests passed with the R24 snapshot.
They include exact buffer equivalence on all eight R24 control cells,
protection of authored roofs and colours, row choices under input
permutation, and the twelve camera and mesh-budget checks.
The eight legacy southern-town tests also passed. Their independent R19
control disables the R25 Olhão roofscape on both sides, preserving the
base access door and the original 5% roof budget. With the new roofscape
enabled, all nine Olhão meshes matched the buffers used for the proof.
The first Buildings module pass passed 450 of 452 non-graphics cases.
Both outstanding cases were the legacy Olhão comparisons. Their directed
rerun and the five Round 25 tests passed after the independent roofscape
control, accounting for all 452 non-graphics cases across the two runs.

### Reproduction

The proof uses the pinned master `4add0f9ceb54baeaa1cd8ec89bcc0f16c36226ff`
Buildings subtree and shares the decoded v10 surroundings, view, time,
lighting and ANGLE renderer across all three versions. The pre-edit
Round 24 JS snapshot was checked by SHA-256. The reverse patch
reconstructed every file in that snapshot after normalising line endings.
The twelve poses are in `tools/qa/cameras/polish-w340-r25.json`, with
absolute terrain elevations. Tests verify the corresponding heights over
decoded ground and exclude opaque building volumes.

```powershell
$previous = $env:W340_ROUND24
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r24-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $snapshot | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $snapshot
git -C $snapshot apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r25/round24.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the Round 24 control.' }
$env:W340_ROUND24 = $snapshot
node --test --test-concurrency=1 test/buildings/round25.test.js
node test/buildings/round25-scene.mjs
node test/buildings/roofscape-readback.mjs --round25 --proof 0,1,2,3
node test/buildings/roofscape-readback.mjs --round25 --proof 4,5,6,7
node test/buildings/roofscape-readback.mjs --round25 --proof 8,9,10,11
$env:W340_ROUND24 = $previous
```

### GLES module diagnosis

The normal serial `wave15.test.js` run hit the 30 s PowerShell subprocess
limit in all four GLES cases (`ETIMEDOUT`). A separate serial diagnostic
used a unique temporary copy with a 220 s subprocess limit and a 240 s
enclosing test limit. All four diagnostic cases passed in 209.13 s.
Facade filtering took 22.90 s, historic Porto 39.24 s, Évora 68.69 s,
and grazing-angle rollers 78.20 s. ANGLE reported the existing X4000
translator warnings. The temporary copy was removed and the original
`wave15.test.js` matched its pre-run SHA-256, including its default limits.

## Round 26 — Facade surfaces and close geometry

The existing opaque facade shader modulates the resolved finish. The
style, base paint, ceramic pattern and aperture grid still come from the
existing profiles. Smooth seeded noise varies render within each wall,
between wall fields and across floor bands. The damp boundary varies from
0.30 to 1.20 m above the local grade. Eaves, sills and balcony slabs carry
downward streaks, with separate deposits near pavement. Alfama and the
historic Porto palette receive the strongest treatment. Avenidas and late
apartments use lighter weights. Alentejo keeps comparatively fresh lime
above a dirtier barra. Granite and limestone use uneven course heights,
varying block widths and tone, including the existing Porto stone
frontages. At the Cais da Ribeira pose the change is visible on the
Buildings shell associated with OSM 239020089.

World-scale noise and smoothed joints limit aliasing. Distance fades the
modulation between 25 and 115 m of view depth. The pixel footprint adds a
second fade for grazing or subpixel detail. Painted or tiled finishes
remain visible through the modulation. The wall shader also strengthens
the shaded head and jamb on shallow painted recesses. Curtain glazing
keeps its existing material, and the original aperture and emission
masks control night windows and shop lighting.

Detail 2 keeps the 150 m near radius by default. A rectangular eligible
opening cuts the old plane into panels, draws four inward reveals
towards the recessed sash, and copies facade UVs to the back face.
The floor and bay grid still owns the frame and the glazing mask.
Window sills, lintels, a low socle and a projecting cornice share the
existing facade batch. Recesses range from 0.12 m for lighter modern
frontages to 0.35 m in historic stone districts. Cornices project
0.25–0.55 m below the roof. Ground doors and shopfronts use the same
threshold, access flags and opening heights as their shader. The
slightly smaller cut leaves the old painted frame visible.

Arcades, concealed party walls, stepped setbacks, and explicitly
specialised aperture profiles keep their original apertures. Some
complex profiles can receive solid trim without opening cuts. At the
Funchal and Ponta Delgada camera cells, the measured additions are
solid details only. The opposite side of the building is outside the
frontage pass when a detail centre is supplied. Detail 2 adds up to
2,200 triangles and 4,400 vertices per High cell. Medium receives half
that allowance. Both budgets preserve the base used to allocate existing
balconies, rooftop fixtures and other details.

The streamed L0 worker requests Detail 1 and the higher levels use
Detail 0. Daytime street builds therefore receive the wall treatment
and aperture shading today. API calls that request Detail 2 can also
produce the recessed mesh. The architect's camera file is shared with
the native proof harness. Missing street height and pitch are resolved
as sampled ground plus 1.77 m and a 0.06 rad upward pitch. Explicit
air heights and pitches carry through.

Modern opaque apartment bays use an integer state keyed by building
seed, floor, bay and original wall width. In addition to existing loggias
and inherited storefront profiles, this gives different blind heights,
closed louvres, vent units, laundry and partially enclosed balcony
colour. Shadow, housing and vent bands distinguish the air-conditioning
units. The effect uses the current aperture and rails, with a fade for
distance and darkness. The controls retain the original building
buffers and window light positions.

### Measurements

The camera cell is listed for each of the fifteen architect poses.
Each pair uses the same camera and decoded v10 surroundings. High
Detail 2 counts compare the original R25 code with the R26 facade
geometry enabled.

| Architect pose | Camera cell | R25 triangles | R26 triangles | Draw batches |
| --- | --- | ---: | ---: | ---: |
| Lisboa, Rua Augusta | 0/-171/-207 | 48,272 | 50,320 | 5 |
| Lisboa, Alfama São Miguel | 0/-170/-207 | 74,121 | 75,989 | 5 |
| Porto, Santa Catarina | 0/-78/321 | 82,240 | 82,592 | 5 |
| Porto, Cais da Ribeira | 0/-79/319 | 47,704 | 48,194 | 5 |
| Coimbra, Ferreira Borges | 0/-50/117 | 149,675 | 150,787 | 5 |
| Setúbal, Bocage | 0/-130/-248 | 34,826 | 36,270 | 4 |
| Faro, Cidade Velha | 0/34/-576 | 16,026 | 17,816 | 4 |
| Funchal, Santa Maria | 1/-19/-44 | 25,189 | 25,765 | 4 |
| Aveiro, canal | 0/-87/211 | 45,029 | 45,833 | 4 |
| Braga, Rua do Souto | 0/-48/408 | 37,107 | 37,455 | 5 |
| Ponta Delgada, Portas | 4/-47/41 | 9,885 | 10,345 | 5 |
| Tavira, ponte | 0/83/-551 | 17,816 | 19,452 | 4 |
| Amadora, suburb | 0/-187/-198 | 7,454 | 8,096 | 4 |
| Lisboa, Campo de Ourique air | 0/-176/-206 | 29,148 | 29,574 | 4 |
| Porto, Bonfim air | 0/-76/320 | 12,106 | 13,514 | 4 |

Across 135 camera and neighbour comparisons covering 125 unique cells,
all draw batches and the other mesh batches matched R25. Rua Augusta
reached the absolute maximum in `0/-171/-207` with 2,048 additional
triangles, 4,176 vertices and 333,600 buffer bytes. The highest relative
increase was 18.58% in Tavira's neighbouring cell `0/84/-551`, from
8,892 to 10,544 triangles. Coimbra's largest base cell rose by 0.74%.
These are bounded additions to the requested Detail 2 batch. The fifteen
streamed Detail 1 camera cells were byte-identical to their R25 meshes.

The nearest recessed backings facing a camera were approximately 3.70 m
from Alfama, 3.96 m from Coimbra and 6.40 m from Rua Augusta. The range
probe runs before occlusion. All fifteen supplied poses clear decoded
building volumes. The native day pairs show stronger surface changes
in Alfama and at the Cais da Ribeira, with the physical reveals most
evident in Alfama. The colour fabric of Faro keeps its blue surrounds.

The dusk readback compared two emission channels and the glazing mask
byte for byte. Rua Augusta matched across 2,302,401 facade and glass
pixels, with 416,326 emitting pixels. Amadora matched across 1,401,224,
with 110,350 emitting pixels. The two dusk sheets use emission and
glazing channels for the diagnostic.

The Amadora crop retains the supplied camera at native pixel density.
With wall weathering disabled for that comparison, 54,646 of 1,401,224
facade pixels change by more than 10/255 in Rec. 709 luminance and
39,780 change by more than 20/255. The combined surface treatment and
occupant states change 67,582 and 45,472 pixels at those thresholds.
The crop shows the existing blue laundry, additional vents, raised
and lowered shades, and closed or infilled sections side by side.

### Reproduction

The proof uses the pre-edit R25 Buildings snapshot on the left and R26
on the right. The reverse patch reconstructs every earlier JS module
after normalising line endings. ANGLE D3D11 uses the same v10 scene
and a fixed comparison light. The R26 wrapper passes the two current
material uniform values to the shader. The occupant-only mode sets
the weathering uniform to zero for that pair.

```powershell
$previous = $env:W340_ROUND25
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r25-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $snapshot | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $snapshot
git -C $snapshot apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r26/round25.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the Round 25 control.' }
$env:W340_ROUND25 = $snapshot
node --test --test-concurrency=1 test/buildings/round26.test.js
node test/buildings/round26-scene.mjs
node test/buildings/roofscape-readback.mjs --round26 --proof 1,3,12
node test/buildings/roofscape-readback.mjs --round26 --detail2 --proof 0,1,4,6
node test/buildings/roofscape-readback.mjs --round26 --dusk --proof 0,12
node test/buildings/roofscape-readback.mjs --round26 --occupants-only --proof 12
$env:W340_ROUND25 = $previous
```

### Buildings validation

The four new cases passed. The complete eligible non-graphics Buildings
selection passed 456 cases with zero failures. The module run used the
R23, R24 and R25 snapshots and ran each file in sequence. The filter
excluded GLES and the dense and waterfront benchmarks. The GLES run
used its own selection.

```powershell
# Set W340_ROUND23, W340_ROUND24 and W340_ROUND25 to their reconstructed snapshots.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|waterfront|benchmark'
$files = @('test/buildings/index.js') + @(Get-ChildItem test/buildings -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
  if ($LASTEXITCODE -ne 0) { throw "Buildings validation failed in $file" }
}
```

### GLES module diagnosis

`node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js`
passed facade filtering in 26.89 s. The historic Porto, Évora and
grazing-angle roller tests hit the 30 s PowerShell subprocess limit
(`ETIMEDOUT`) in that serial run.

A separate serial diagnostic ran all four cases with a temporary copy
using a 220 s subprocess limit and a 240 s enclosing limit. All four
passed in 158.87 s. Filtering took 27.58 s, historic Porto 43.02 s,
Évora 44.78 s and grazing-angle rollers 43.39 s. The temporary copy
was removed and the original `wave15.test.js` matched its pre-run
SHA-256, including its default limits.

## Round 27 — Visible patina, Alfama limewash and streamed facade relief

### Alfama limewash

The change first appears in R23. The unified Lisboa row model replaced local
limewash choices with the city palette, which increased tile and bare stone.
R24, R25 and R26 reproduce the same finish counts and the same three focal
changes. The R27 recipe uses the existing Alfama/Mouraria style, with warm
ochre, pale yellow, warm pink, muted green, white and occasional azulejo.
The common row placement and adjacency rule still operates. Existing coloured
local limewash supplies its exact paint where available. Explicit materials
and heritage inputs retain their existing priority. Limestone surrounds remain.

The mesh audit uses R26's São Miguel camera and v10 owner identities. It samples
the first facade range owner for each matching local style footprint whose
first source point lies within 65 m of the eye. The denominator is 125 owners
in every column. Those owners represent a neighbourhood sample around the
pose. Five separately listed screen rays identify visible focal fronts.

| Version | Coloured plaster | White | Azulejo | Stone |
|---|---:|---:|---:|---:|
| Master Buildings (4add0f9) and R22 | 58 | 66 | 0 | 1 |
| R23, R24, R25 and R26 | 46 | 47 | 26 | 6 |
| R27 | 90 (72%) | 25 | 9 | 1 |

The exact historic ochre of owner 1297779339 (227, 195, 138) and pink of
1297779349 (225, 180, 161) return, after R23 had assigned white and azulejo
respectively. Owner 1297779345 was originally white, became stone in R23 and
now takes an inferred pale pink (204, 164, 155). This was a change to the
shared architectural rule. All IDs, packed finish and colour, and ray hit
locations are in [alfama.json](../../test/buildings/r27/alfama.json).
The audited master Buildings source uses the immutable SHA
`4add0f9ceb54baeaa1cd8ec89bcc0f16c36226ff`. It matches the Buildings
subtree of the worktree HEAD at the start of this round.

The municipal sources distinguish lime mortar, azulejo and stone surrounds
and document the local colour palette. The percentages describe the audited
delivered scene and the art target. [Alfama plan, Article 14](https://diariodarepublica.pt/dr/detalhe/aviso/6905-2014-25680359#n127),
[Mouraria municipal colour survey](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_urbanizacao/nh_mouraria/PU/pu_nh_mouraria_plantas.pdf#page=32).

### Weathering at street distance

Broader metre-scale changes in the painted field, separate repaint patches,
uneven damp at pavement level and more distinct stone courses strengthen the
historical materials. Window sill runoff curves, tapers and fades with a
smooth continuous signal. Modern Lisbon and Avenidas use lighter profiles,
and the former receives modest additional field contrast. Weather uses both
pixel footprint and a 37–128 m view-depth fade. The occupancy layer retains
its R26 25–115 m fade. Weather multiplies existing paint on its applicable
opaque surfaces. The night emission, glazing and material settings retain
their R26 paths.

The fixed weather pairs use the R26 versus R27 shaders on the same R27
geometry and facade finishes. Occupants are disabled in this measurement so
Alfama's colour restoration and modern window states contribute zero changes
to the measured differences. Each exact 10 m centre ray was derived from
the corresponding R26 street camera and hits the identified mapped facade.
Both frames use the real solar direction for 11:00 Lisbon civil time on
2026-06-14, the same clear directional/ambient lighting, native 2560×1440
ANGLE/D3D11 capture and no atmospheric/shadow postprocessing. The published
lossless native panels crop the same box at (790, 350), 980×740 pixels in
each frame, with R26 on the left.

Pixel luminance is Rec.709 (0.2126 R + 0.7152 G + 0.0722 B) applied to the
8-bit output RGB. The reported population σ uses every pixel of each fixed
plain render rectangle, with no resampling or processing. Coordinates are
`[left, top, width, height]` within one 980-pixel panel. These rectangles
avoid glazing, trim, painted base bands and mortar lines, and measure contrast
within the render field.

| View | OSM owner | ROI | Pixels | R26 σ | R27 σ |
|---|---:|---|---:|---:|---:|
| Alfama | 1297779339 | [580,107,91,224] | 20,384 | 2.415 | 5.626 |
| Rua Augusta | 482118313 | [492,426,435,96] | 41,760 | 0.563 | 1.816 |
| Santa Catarina | 228881904 | [347,14,24,176] | 4,224 | 1.391 | 2.224 |
| Amadora | 813667487 | [226,18,98,165] | 16,170 | 0.510 | 1.201 |

The [weather report](../../test/buildings/r27/weather.json) carries measured
means, extrema, shader and panel hashes. The 10 m poses are in
[weather-poses.json](../../test/buildings/r27/weather-poses.json). The
`*-streamed.png` pairs show actual R26 source/model versus actual R27
source/model at the original 15-camera suite's selected poses, including the
São Miguel courtyard limewash, the modern Amadora block and Ribeira dockside.
The `*-weather-panels.png` pairs isolate the weather shader as described
above. Both captures run without a browser.

### Worker and measured mesh budget

The scoped worker call passes `detail: 2, streamedFacadeRelief: true` only
to Buildings for High, Ultra and Medium L0 jobs with a finite distance in
`[0, 512)`, where distance is to the tile AABB in metres. The worker request
has no local eye position or occupied tile key. Every L0 tile outside the
occupied tile and its eight immediate neighbours is at least 512 m away.
The strict limit admits the occupied tile and a provable subset of its
immediate neighbours. A diagonal neighbour can exceed
512 m toward the opposite corner of the occupied tile. Low, L1+ and jobs
without a usable distance retain the previous route, as do all other
builders. This patch changes requests at build time. Cached payloads keep
their built detail until an existing rebuild. The direct Detail 2 API with an explicit
centre retains the original 150 m behaviour.

The streamed path keeps the Detail 1 architectural passes and makes one
relief pass on top of them. Road-facing walls are matched against OSM
streets, footways, paths and steps. Candidate sites enter the capped
distributed selection only after their actual shell span can take an
opening. The allocation balances active public streets, frontage spacing
and territorial coverage. Compact fronts use one inset and four returns.
A subset also receives the full projected mouldings where they can
coexist with the old cornices. The path leaves parties, arcades, glass and
other conflicting special geometry to the existing treatment. It produces
no new batch, combines the two relief costs into one allowance, and debits
the actual added triangles once from the legacy budget accounting. The cap
is 2,200 gross triangles and 4,400 new vertices per cell, halved on Medium.

`round27-worker.mjs` times the real `buildTilePayload` worker function and
its `build.buildings` stage on the enclosing L0 cell. Both sides use v10
data, High and the same decoded neighbours, ground, props and request.
Node omits bitmap work and the fixture has no optional regional plugins.
Two warmups precede nine serial measured runs, alternating version order.
p95 uses nearest rank. Triangle and vertex counts are Buildings only. All
three returned four Buildings batches. The same candidate worker with an
out-of-range request verifies identical non-facade mesh buffers, props and
colliders on the promoted and baseline requests.

| Street / cell | R26 → R27 triangles | R26 → R27 vertices | Added Buildings bytes | Buildings median / p95, ms | Whole worker median / p95, ms |
|---|---:|---:|---:|---:|---:|
| Rua Augusta / 0/0/-171/-207 | 34,052 → 35,882 | 66,802 → 70,886 | 324,176 | 60.01 / 73.45 → 89.50 / 105.19 | 118.34 / 158.26 → 151.25 / 190.28 |
| Santa Catarina / 0/0/-78/321 | 84,578 → 86,434 | 171,254 → 175,390 | 328,336 | 144.07 / 165.14 → 178.68 / 194.31 | 193.26 / 228.64 → 229.86 / 252.63 |
| Alfama / 0/0/-170/-207 | 37,716 → 39,596 | 75,745 → 79,929 | 332,176 | 77.52 / 89.47 → 113.35 / 129.77 | 157.86 / 196.17 → 181.75 / 217.86 |

The biggest absolute geometry and buffer growth of these three samples is
Alfama (+1,880 net triangles, +4,184 vertices, +332,176 bytes). The biggest
relative triangle increase is Rua Augusta (+5.37%). Each cell contains
212 recessed backing triangles, all in the original facade batch.
The runtime report stores individual runs and the geometric probes in
[worker.json](../../test/buildings/r27/worker.json). The nearest forward,
camera-facing backing before frustum and occlusion checks is 51.63 m at
Augusta, 17.20 m at Santa Catarina and 25.79 m in Alfama. A separate
67-degree frustum test with terrain and simplified source footprint
occlusion leaves clear rays to two backing-triangle centroids in Santa
Catarina, the closest at 15.36 m. The occlusion probe stops 0.8 m before
the backing to exclude its own footprint; it has no vegetation or GPU
occlusion. It leaves no confirmed clear backing centroid in either
Augusta or Alfama at these specific camera poses. Without the live centre,
the distributed allocation can leave an individual foreground unserved.
Its shader treatment still operates there.

### Reproduction

Reverse both bundled patches into a new R26 control. Round 26's own source
patch and the preceding round source patches reconstruct R25 through R22
for the multi-round colour audit. The R26 reverse operation was checked
against all 68 pre-edit Buildings JS files and the original worker file
with normalized line endings.

```powershell
$control = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r26-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
Copy-Item 'client/workers/tile-worker.js' -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r27/round26.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 26 Buildings.' }
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r27/round26-worker.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct the Round 26 worker.' }
$env:W340_ROUND26 = $control
# Set W340_ROUND22, W340_ROUND23, W340_ROUND24 and W340_ROUND25 for the colour audit.
node test/buildings/round27-scene.mjs
node test/buildings/round27-worker.mjs
node test/buildings/roofscape-readback.mjs --round27 --weather --proof 0,1,2,3
node test/buildings/round27-weather.mjs
node test/buildings/roofscape-readback.mjs --round27 --streamed --proof 0,1,2,3,12
node --test --test-concurrency=1 test/buildings/round27.test.js
```

### Directed validation

The five R27 cases passed in a serial file run, followed separately by all
four cases in `round26.test.js`. The latter retains its original 15-pose
geometry check. The new cases check the real worker call, deterministic
street allocation, the High and Medium cell allowances, the protected
legacy batches, the two restored Alfama colours, and increased contrast
in all four lossless plaster readbacks. ANGLE rendered all nine pairs across
the two commands above. `test/buildings/r27` contains eight weather PNGs
and five full comparison PNGs.

The eligible non-graphics pass completed with 461 Buildings and 21 worker
cases passing, with zero failures. Each file ran serially using the R23,
R24, R25 and R26 controls. The scope excluded GLES, dense geometry and
waterfront benchmarks. The separate GLES command follows the module loop.

```powershell
# Set W340_ROUND23, W340_ROUND24, W340_ROUND25 and W340_ROUND26 to the controls.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($directory in @('test/buildings', 'test/workers')) {
  $files = @(Join-Path $directory 'index.js') +
    @(Get-ChildItem $directory -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
  foreach ($file in $files) {
    node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
    if ($LASTEXITCODE -ne 0) { throw "Validation failed in $file" }
  }
}
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

### GLES module diagnosis

The normal serial GLES selection finished with 0 of 4 cases passing. Facade
filtering, the historic Porto facade, the Évora facade and grazing-angle
rollers each hit the 30 s PowerShell subprocess limit (`ETIMEDOUT`).

A separate serial run used a unique temporary copy in `test/buildings`
with only a 220 s subprocess limit and a 240 s enclosing limit. All four
cases passed in 218.45 s. Facade filtering took 57.45 s, historic Porto
52.78 s, Évora 56.92 s and grazing-angle rollers 51.18 s. The temporary
copy was removed and the original `wave15.test.js` matched its pre-run
SHA-256 `FAC3658EB984EDFD77FCBF38E14C872926A8E56838076621E443441A814EA52E`.

## Round 28 — Meter-scale facade material maps

The opaque Buildings facade material uses two procedural texture arrays
generated at load from a fixed integer seed. Existing paint supplies the
building colour. The albedo texels use a neutral sRGB modulation with a
linear mean of 0.43 per layer. The matching linear array stores a
tangent-space normal in RGB and roughness in alpha. Both textures use
trilinear mip filtering and repeat wrapping. Anisotropy is capped at four
and uses the renderer limit when it is lower. The material collects both
textures during disposal. The R27 limewash palette, facade geometry and
worker are preserved.

| Layer | Repeat in metres | Features |
|---|---|---|
| Lime plaster | 2.80 × 2.80 | Sand, directional trowel marks, repaint patches and hairline cracks |
| Modern render | 3.60 × 3.00 | Fine stipple, batch variation and narrow panel joints |
| Granite ashlar | 4.60 × 3.00 | Staggered widths, grain, chips, variable block tone and recessed mortar |
| Limestone | 2.80 × 2.40 | Fine grain, pores and pale veins |
| Exposed brick | 2.16 × 0.96 | Staggered bond, irregular edges and mortar recess |
| Concrete | 3.40 × 2.80 | Cast-panel seams, pores and mould variation |
| Schist | 2.64 × 1.30 | Thin split courses, uneven beds and recessed joints |

The maps use existing facade UVs in metres and a stable phase per building.
The shader reads linear-albedo and surface samples with unwrapped
gradients and a +0.25 mip-level bias. It fades the normal and roughness
response across a 0.019–0.084 m pixel footprint and the remaining map
contribution across 0.038–0.24 m and 36–108 m view depth. The shader skips
array samples once their contribution falls below the respective cutoff.
The material blends the tangent
response into the view-space base normal and masks the roughness and normal
changes at windows, shutters, surrounds and balcony rails. Coloured trims
and quoins retain their fields and receive a lower map weight. The azulejo
atlas and glazing keep their established material paths and night emission.

At street range the granite, brick and schist use the texture joints.
The legacy procedural joints fade back in as the high-resolution map
fades out. Granite block widths vary at their individual joints, and
their normals derive from the same bevels, chips and depth as the
albedo pattern. The sample on the Muro da Ribeira hits OSM 239020089.
The darker wet band follows each facade's pavement grade, varies
between 0.4 m and 1.1 m and is added to the existing weathering. Under-sill
runoff keeps its tapered R27 marks. Avenidas Novas has a lower albedo
and normal gain, and modern render uses finer, weaker variation.

One material set adds 4,893,336 bytes of GPU texture storage (4.67 MiB).
These are two 256² × 7 arrays with four 8-bit channels per texel and all
nine mip levels, from 256² through 1². Base levels use 3,670,016 bytes and
the additional mips use 1,223,320. The estimate excludes implementation
allocation padding and includes the entire new texture payload. The
ANGLE runs confirmed 256², seven layers and anisotropy 4. The maps add no
mesh streams, vertices or draw batches. The three rows of
[material-atlases.png](../../test/buildings/r28/material-atlases.png)
show albedo, normals and roughness in the layer order above.

### Street readback and field provenance

The four fixed native crops use the R27 camera coordinates, geometry, paint
and rectangles. Their optical axes hit the target walls at 10 m. The
centre rays of the off-axis measurement rectangles range from 9.17 m
to 11.87 m. The same 2026-06-14 11:00 Lisbon solar direction, ambient
term, viewport (2560 × 1440), colour conversion and 980 × 740 crop apply
to both versions. The proof uses the normal and roughness shader hooks
with controlled directional lighting. The production renderer uses its
full lighting pipeline. Rec.709 luminance is measured on the resulting
8-bit RGB. See [field ownership and material words](../../test/buildings/r28/fields.json)
and [lossless readback statistics and hashes](../../test/buildings/r28/materials.json).

Rua Augusta's unchanged R27 rectangle is on the contemporary concrete
shell 482118313. It was labelled by the light colour in the earlier probe.
Amadora's encoded finish 54 is the suburban belt render and resolves to
plaster before the shader selects the modern map. The two other
rectangles are on lime plaster. Thus the four rectangles compare the same
fields as R27 and directly test both plaster layers.

| Scene | Effective field | Pixels | R27 luminance σ | R28 luminance σ |
|---|---|---:|---:|---:|
| Alfama | Lime plaster | 20,384 | 5.626 | 15.687 |
| Rua Augusta | Concrete | 41,760 | 1.816 | 14.338 |
| Santa Catarina | Lime plaster | 4,224 | 2.224 | 15.107 |
| Amadora | Modern render | 16,170 | 1.201 | 7.056 |

The Ribeira raycast uses the same prepared render tile as the client,
through the existing rural styling and layered-wall path. This prepares
OSM 239020089 as a granite fortification before Buildings emits the
mesh. The sample ray hits that material at 14.40 m. The unprepared v10
record uses an inferred townhouse style, so its packed finish would
misidentify the wall in a raw-tile audit. The integrated pair shows
individual stone faces and joints in the foreground wall without a
visible second grid. The Alfama and Baixa pairs retain the facade
palette and openings. They show roughness variation on the open field
and a stronger low damp edge where the pavement meets the lime in
Alfama. Narrow sill runoff remains visible below the windows in both
close views.

### GPU frame cost

The two original street poses use byte-identical scene batches between
R27 and R28. ANGLE on the RTX 5080 D3D11 backend ran 24 warm-up frames
and 120 interleaved timer queries for each variant at 2560 × 1440.
The profile includes the clear and all scene draws with the same camera
and solar direction. It excludes program compilation, texture upload,
readback and the full game lighting pipeline. [GPU queries and batch hashes](../../test/buildings/r28/gpu-profile.json).

| Scene | Draws per frame | R27 p50 / p95, ms | R28 p50 / p95, ms | Added p50 / p95, ms |
|---|---:|---:|---:|---:|
| Rua Augusta | 73 | 2.7180 / 3.1812 | 4.4523 / 4.8435 | 1.7343 / 1.6623 |
| Santa Catarina | 69 | 3.8888 / 4.2164 | 5.8021 / 6.1200 | 1.9133 / 1.9036 |

The earlier eight-anisotropy pass with a longer response fade added
1.6890 / 1.5331 ms at Augusta and 2.0959 / 2.0532 ms at Santa Catarina
for p50 / p95. The retained revision lowers both absolute candidate
times. The paired overhead falls at Santa Catarina and stays similar
at Augusta, with differences in the paired baselines between runs.
Both final p95 deltas exceed the 0.4 ms reference from earlier rounds.

### Reproduction

The reverse control patch reconstructs the 68 R27 Buildings JavaScript
files and was checked against the exact saved R27 files with normalized
line endings. The R27 tile-worker SHA-256 remained
`41559516620DE8590FFC921C928E45F8182E7D11DE5BAEA9F15EBA871689FD61`.

```powershell
$control = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r27-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r28/round27.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 27 Buildings.' }
$env:W340_ROUND27 = $control
node test/buildings/roofscape-readback.mjs --round28 --weather --proof 0,1,2,3
node test/buildings/round28-proof.mjs
node --test --test-concurrency=1 test/buildings/round28.test.js
node test/buildings/roofscape-readback.mjs --round28 --profile --proof 0,2
node test/buildings/roofscape-readback.mjs --round28 --proof 1,3,12
```

The three new tests pass. They check deterministic maps across seeds,
tile seams, texture memory with mips, colour spaces, filtering, shader
hooks and the historical and modern contrast floors. The native
measurements, texture sheet and comparisons are under `test/buildings/r28`.

The complete eligible non-graphics Buildings selection passed 464 cases
with zero failures, including the three new tests. The pass used the
R23–R27 controls and ran one file at a time. GLES and dense and waterfront
benchmarks are excluded from this selection.

```powershell
# Set W340_ROUND23 through W340_ROUND27 to the controls.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
$files = @('test/buildings/index.js') +
  @(Get-ChildItem 'test/buildings' -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
  if ($LASTEXITCODE -ne 0) { throw "Buildings validation failed in $file" }
}
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

### GLES module diagnosis

The normal serial GLES selection finished with 1 of 4 cases passing.
Facade filtering passed in 20.15 s. The historic Porto facade, the
Évora facade and grazing-angle rollers hit the 30 s PowerShell
subprocess limit (`ETIMEDOUT`). The fixtures load the actual R28
albedo and normal/roughness arrays, sampler settings and mip chains.

A separate serial run used a unique temporary copy in `test/buildings`
with only a 220 s subprocess limit and a 240 s enclosing limit.
All four cases passed in 125.59 s. Facade filtering took 18.82 s,
historic Porto 31.79 s, Évora 37.68 s and grazing-angle rollers 37.21 s.
The host reported anisotropy 4 and seven layers for all four cases.
The temporary copy was removed and `wave15.test.js` matched its pre-run
SHA-256 `ACE492222409DD539CBD05EF393F68F88B1112368AA3E122EF9413AD76673BFA`.

## Round 29 — Lime texture scale, modern panel weathering and sampling cost

The lime layer uses 2.8–2.9 cm grain with finer sand and weaker trowel marks.
The low-frequency repaint value in the generated image is capped at
0.026 linear albedo; the procedural wall coat contributes at most 0.035
to the value multiplier and has a 0.73 m lattice. Repaint gradients span
about two lattice intervals. The lime rule operates on the resolved
material across all regional styles, including the Lisbon and Porto rows,
southern whitewash, Madeira and the Azores. It preserves the building's
RGB proportions through one scalar gain and limits highlight gain
against the brightest channel. The damp band still follows the local
pavement, with a wetter foot and tapering stains below sills. Dampness,
deposits and eaves runoff are evaluated only in their height ranges.

The modern render and concrete layers separate close grain from the
street-scale paint cues. At street distance, the existing bay width,
ground storey and storey height locate the panel joints, variations in
panel and floor tone, dirt beneath balcony spans, and sill and parapet
marks. They share the wall footprint filter and fade up between 13 and
29 m, then out between 83 and 130 m. Recesses, glass, window states,
azulejo, the R27 worker request and the R28 masonry layouts are preserved.

The sampler now uses one 256² × 7 RGBA8 sRGB array. Red stores neutral
albedo, green and blue encode normal X/Y through the sRGB transfer, and
alpha retains linear roughness. The decode operates before filtering
and the shader derives positive normal Z for the tangent-space blend.
The tangent basis follows the existing contour and the view-space
vertical axis. The single mipmapped texture fetch runs after facade composition,
with complete opening coverage rejecting the sample. The remaining
coverage fades at fine-grain pixel footprints and with view distance.
The lintel and cornice masks also reject the lime sample. Fine grain
fades between 13.5 and 20.5 m for lime and 14 and 24 m for modern surfaces.
Masonry keeps directional gradients and anisotropy 4. Fine render grain
uses an isotropic footprint. The new allocation is **2,446,668 bytes**
including every mip, half of R28. Both timed poses have identical
geometry and draw counts in R27, R28 and R29.

The integrated Ribeira capture still hits the granite fortification
prepared from OSM 239020089. Its masonry generator, block dimensions,
joint depth, seams and underlying paint are unchanged. The packed
normal changes the representation of the surface relief while keeping
the same tangent orientation.

### Fixed views and range controls

The 10 m comparisons reuse the same four native facade regions and the
11:00 Lisbon solar direction on 2026-06-14. The R28 source is loaded from
the saved control. R29 records the output RGB luminance, atlas and shader
hashes, and p95 of the largest change in RGB chromaticity component
after linearization. This chromaticity measurement is separate from
the change in value and from the size of the low-frequency patches.
Measurements preserve the effective materials from R28, including
concrete on the measured Rua Augusta frontage.

| Scene | R28 σ | R29 σ | R28 → R29 mean | p95 chromaticity change |
|---|---:|---:|---:|---:|
| Alfama lime | 15.687 | 13.246 | 138.163 → 124.974 | 0.00416 |
| Rua Augusta concrete | 14.338 | 14.369 | 200.479 → 200.452 | 0.00268 |
| Santa Catarina lime | 15.107 | 14.638 | 136.492 → 147.252 | 0.00382 |
| Amadora modern render | 7.056 | 7.055 | 145.876 → 145.867 | 0.00335 |

The generated lime layer's half-metre averaged linear albedo spans
0.40591–0.46306. Averaging uses every texel in the window on the repeating
map. The value means of the two historic controls move closer to their
R27 means while their R29 contrast remains above 12. The two modern
substrates retain their close contrast. In Alfama the patch colour changes
are substantially smaller and the lintels read as clean stone, while the
close wall still shows dense stippling. The first-person grain and the
localized runoff share the short-range luminance budget. The wall in
the sampled Alfama field is 13.189 luma levels darker than in R28.
[Luminance and chromaticity report](../../test/buildings/r29/materials.json).

The R26 Amadora pose remains available as an integrated view. The extra
20, 50 and 80 m sightlines are in
[modern-poses.json](../../test/buildings/r29/modern-poses.json).
Rays through the optical axes hit the same source facade at all three
ranges, 813667487 in Amadora and 813435272 on Avenida Dom José I in
Reboleira. The render-aware ownership check is in
[modern-rays.json](../../test/buildings/r29/modern-rays.json).
Those poses use the existing v10 road and building geometry.
[Amadora municipal map of Reboleira](https://www.cm-amadora.pt/images/artigos/extra/amadorainforma/bm/2011/bm_del_ama_set2011.pdf#page=41)
and [ISCTE study of the Reboleira development](https://repositorio.iscte-iul.pt/server/api/core/bitstreams/f23372af-579e-421e-95e4-21e9675ddf25/content#page=164).

The range comparisons measure native pixels tagged as facade in both
R28 and R29 within a central 760 × 480 aperture. Samples can include
adjacent walls at longer ranges. The ownership check applies to the
optical axis. The 50 m crops show the panel divisions and localized dirt
under projections alongside the existing balcony glazing and frames.
[Amadora crop](../../test/buildings/r29/amadora-50m-panels.png),
[Reboleira crop](../../test/buildings/r29/reboleira-50m-panels.png).

| Scene | Range | Shared facade pixels | Luma change ≥5 levels | Luma change RMS |
|---|---:|---:|---:|---:|
| Amadora | 20 m | 360,272 | 10.56% | 2.856 |
| Amadora | 50 m | 267,862 | 21.93% | 5.544 |
| Amadora | 80 m | 213,324 | 15.57% | 4.665 |
| Reboleira | 20 m | 344,128 | 11.53% | 3.954 |
| Reboleira | 50 m | 201,670 | 22.09% | 5.991 |
| Reboleira | 80 m | 175,779 | 13.05% | 4.669 |

[Native range report](../../test/buildings/r29/modern.json).

### GPU profiling and diagnosis

ANGLE used the same scene packet, camera, clear, solar direction and
2560 × 1440 framebuffer for all three versions. Each variant received
24 warm-up frames and 120 GPU queries. The three variants rotate their
position within each measured triplet. The timer measures native GPU
draw and clear time; shader compilation, uploads, readback and the
game's full lighting pipeline are outside its scope.

| Scene | Draws | R27 p50 / p95 | R28 p50 / p95 | R29 p50 / p95 | R29 p95 over R27 | R29 p95 over R28 |
|---|---:|---:|---:|---:|---:|---:|
| Rua Augusta | 73 | 2.6696 / 2.7023 | 4.1333 / 4.1678 | 4.3076 / 4.3604 | +1.6581 | +0.1926 |
| Santa Catarina | 69 | 3.6017 / 3.6379 | 5.4045 / 5.4482 | 5.5558 / 5.5964 | +1.9585 | +0.1482 |

Times are milliseconds. The p95 cost is above the approximately +1 ms
R27-relative target in both views, including the 0.15 ms tolerance.
The packed layout meets the texture-size reduction and did not improve
the measured GPU time over R28. The default test checks the matched
draws, geometry and sampling conditions and prints both deltas. The
explicit budget gate fails with both overages in the assertion.
[Final profile](../../test/buildings/r29/gpu-profile.json).

On the earlier diagnostic build, compiling out the entire material
sample path took p95 from 4.3011 to 2.9601 ms in Augusta and from 5.5992
to 3.9139 ms in Santa Catarina. In a separate diagnostic, keeping albedo
and omitting only the normal and roughness response took p95 from 4.2996
to 4.3130 ms and from 5.6111 to 5.5975 ms respectively. The normal and
roughness effect therefore stays enabled. The last production adjustment
narrows the fine-grain sampling range and masks the stone lintels.
The shorter range did not produce a material timing gain.
[Sampling diagnostic](../../test/buildings/r29/gpu-diagnostic.json),
[normal and roughness diagnostic](../../test/buildings/r29/gpu-response-diagnostic.json).

### Reproduction

The reverse patch was checked against all 69 saved R28 Buildings
JavaScript files with normalized line endings. The R27 checkpoint is
also required for the triplet profile. Historical R28 tests can verify
their shader hashes against the saved R28 source.

```powershell
$control = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r28-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r29/round28.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 28 Buildings.' }
$env:W340_ROUND28 = $control
# Set W340_ROUND27 to the R27 Buildings control for GPU profiling.
node test/buildings/roofscape-readback.mjs --round29 --weather --proof 0,1,2,3
node test/buildings/round29-proof.mjs
node test/buildings/roofscape-readback.mjs --round29 --profile --proof 0,2
node test/buildings/roofscape-readback.mjs --round29 --proof 1,3,12
node test/buildings/roofscape-readback.mjs --round29 --modern-poses --proof 0,1,2,3,4,5
node --test --test-concurrency=1 test/buildings/round28.test.js
node --test --test-concurrency=1 test/buildings/round29.test.js
$env:W340_REQUIRE_GPU_TARGET = '1'
node --test --test-concurrency=1 --test-name-pattern='GPU comparison' test/buildings/round29.test.js
Remove-Item Env:W340_REQUIRE_GPU_TARGET
```

The five focused R29 cases pass in the default selection. They cover
the packed component transfer functions and mip memory, lime repaint
limits, matching native contrast and chromaticity, the six modern range
controls, and comparable GPU timing inputs. The strict performance
selection returns one failed assertion listing the two views above the
budget. The archived native evidence comprises 21 PNGs. The worker's
SHA-256 remains
`41559516620DE8590FFC921C928E45F8182E7D11DE5BAEA9F15EBA871689FD61`.

### Buildings validation

The eligible non-graphics Buildings selection passed 469 cases across
64 files with zero failures, using the R23 through R28 source controls.
The selection runs one file at a time and excludes GLES and the dense
and waterfront benchmarks.

```powershell
# Set W340_ROUND23 through W340_ROUND28 to the controls.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
$files = @('test/buildings/index.js') +
  @(Get-ChildItem 'test/buildings' -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
  if ($LASTEXITCODE -ne 0) { throw "Buildings validation failed in $file" }
}
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

### GLES module diagnosis

The original serial GLES selection finished with 1 of 4 cases passing.
Facade filtering passed in 19.17 s. The historic Porto facade, the
Évora facade and grazing-angle rollers hit the 30 s PowerShell
subprocess limit (`ETIMEDOUT`) before their visual assertions.

A separate serial run used a unique temporary copy in `test/buildings`
with only a 220 s subprocess limit and a 240 s enclosing limit.
All four cases passed in 136.18 s. Facade filtering took 18.77 s,
historic Porto 33.17 s, Évora 32.90 s and grazing-angle rollers 51.23 s.
The host loaded the packed seven-layer array with anisotropy 4 for each
case. The temporary copy was removed and `wave15.test.js` matched its
pre-run SHA-256
`ACE492222409DD539CBD05EF393F68F88B1112368AA3E122EF9413AD76673BFA`.

## Round 30 — Smooth lime and facade sampling audit

The lime layer has no fine-scale albedo term. Soft seeded repaint
patches use at most 0.025 linear albedo in the atlas. Trowel undulation
comes from the normal channel at approximately 20–29 cm scales.
The procedural paint coat still carries a damp band, runoff beneath
sills and eaves, and a soft value-only repaint field. Per-texel albedo
jumps remain within 2 levels. Mip filtering and the footprint and range
fades still reject subpixel response. The modern-render, granite and
concrete packed layers match their Round 29 bytes exactly.

### Wall finish provenance

The v10 road geometry identifies Rua da Boa Viagem as OSM 110019615
and 172368927. The chosen street camera samples OSM 657009611 and
319255627. Both are AUTO walls whose rendered field was
already a warm plaster (238, 215, 171 in the build output). The
sampled Santa Maria owners used warm or white plaster, and the synthetic
Faro owner -22279220 used white plaster (243, 239, 228). Those exact
panels emitted plaster in both rounds. The near lime material grain
accounts for the coarse appearance on those sampled walls.

Madeira and Algarve turn inferred exposed masonry into limewash after
the historic row adjacency picks. Explicitly exposed masonry and
dedicated stone styles keep their material path. On painted Madeira island
treatments, the resolved wall material is plaster even if a substrate
is available. The cornerstones, lower courses, and painted or basalt
bands keep their own surface response. The rendered full-wall Pico
basalt stays on its specific stone shader.

### Capture and material controls

The direct-sun comparison uses the unchanged 10 m control regions.
Alfama's face has a negative sun cosine at 11:00. The separate raking
render keeps the identical scene and crop and uses a fixed light with a
0.30 normal cosine on the two lime fields. It exercises normal response
without picking up window boundaries in the measured regions.
The report records both sets of comparisons, the packed-map checksum,
and the actual shade in each ROI.

The atlas remains one packed 256 by 256 by 7 RGBA8 allocation with
2,446,668 bytes including mips. The shader does zero or one fragment
material fetches. Its coordinates depend only on interpolated wall-space
metres, constant layer periods and a stable seed. Other textures such as the
profile and ceramic atlases have separate roles. The compact far
material does not bind the texture. Fine-grain atlas weight is zero
past 20.5 m for lime, 24 m for modern surfaces and 108 m for masonry.
Fully covered openings and trim reject it. A smooth night fade from
0.72 to 0.96 removes close material detail after dusk; the far,
geometric and emissive window paths continue separately.

| Field | 11:00 R29 / R30 sigma | Oblique light R29 / R30 sigma |
|---|---:|---:|
| Alfama lime | 13.246 / 1.512 | 15.471 / 5.596 |
| Santa Catarina lime | 14.638 / 4.044 | 13.117 / 5.780 |
| Rua Augusta concrete | 14.369 / 14.369 | 14.369 / 14.369 |
| Amadora modern render | 7.055 / 7.055 | 7.055 / 7.055 |

Luminance sigma is in levels of 255. The raking diagnostic changes
light only in the two lime scenes; the concrete and modern render
controls use the unchanged solar input. The original 11:00 shots show
lower contrast than the raking target where trowel relief receives less
direct light. The Round 28 and 29 tests still validate their immutable
image controls and check the new 5–7 calibration against the current
raking captures. The 12-level concrete control and 6-level modern render
control remain in force. Packed granite and modern map hashes match R29.
[Material contrasts](../../test/buildings/r30/materials.json).
[Owner and material trace](../../test/buildings/r30/paint-owners.json).

### Sampling experiments

The prior round already set anisotropy to 4, including on the test
adapter. Each diagnostic below uses matched programs, geometry and
texture contents within the paired run. Only the tested sampler mode
or shader placement differs. The standard path remains at 4x with
directional filtering for masonry and conservative isotropic filtering
for fine render. Explicit mip selection and earlier sampling were
measured as isolated shader experiments and were rejected.

| Change | Augusta p95, standard / diagnostic | Santa Catarina p95, standard / diagnostic |
|---|---:|---:|
| Anisotropy 1x | 4.3869 / 4.3943 | 5.6070 / 5.6021 |
| Explicit Lod | 4.3897 / 4.3894 | 5.6132 / 5.5972 |
| Read before opening composition | 4.3940 / 4.4041 | 5.6294 / 5.6908 |

Times are milliseconds. See [sampler](../../test/buildings/r30/gpu-anisotropy-1.json),
[mip](../../test/buildings/r30/gpu-lod.json) and
[placement](../../test/buildings/r30/gpu-early-sample.json) records.
At full night the live atlas shader's logical sample mask is zero.
Measured R29 / R30 p95 at night was 4.3612 / 4.3603 ms in Augusta and
5.5959 / 5.5988 ms in Santa Catarina. The measurements show no runtime
gain. The night path uses the near atlas shader, so the driver can
retain underlying execution or register costs.
[Night profile](../../test/buildings/r30/gpu-night.json).

### Standard GPU profile

ANGLE/D3D11 on an RTX 5080, 2560 by 1440 framebuffer. Each version had
24 warm-up frames and 120 GPU timestamp queries. Draws,
geometry and camera and light inputs were identical for all variants.

| Scene | Draws | R27 p50 / p95 | R29 p50 / p95 | R30 p50 / p95 | R30 minus R27 p95 |
|---|---:|---:|---:|---:|---:|
| Rua Augusta | 73 | 2.6874 / 2.7217 | 4.3070 / 4.3498 | 4.3273 / 4.3826 | +1.6609 |
| Santa Catarina | 69 | 3.6056 / 3.6516 | 5.5549 / 5.6061 | 5.5609 / 5.6041 | +1.9525 |

Times are milliseconds. The approximately +1 ms target remains open.
The stable geometric and sampling controls rule out an increased draw
count or a second packed fetch as explanations. The profiling reports
do not localize the residual driver or shader cost further.
[Daytime profile](../../test/buildings/r30/gpu-profile.json).

### Reproduction

The archived reverse patch reproduced all 69 original R29 Buildings
JavaScript files after newline normalization. The R27 control must be
supplied for same-run comparisons.

```powershell
$control = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r29-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r30/round29.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 29 Buildings.' }
$env:W340_ROUND29 = $control
# Set W340_ROUND27 and W340_ROUND28 to the earlier source controls.
node test/buildings/roofscape-readback.mjs --round30 --weather --both-lights --proof 0,1,2,3
node test/buildings/round30-proof.mjs
node test/buildings/roofscape-readback.mjs --round30 --regional-review --raking --proof 0,1,2,3,4,5,6
node test/buildings/roofscape-readback.mjs --round30 --profile 0,2
node test/buildings/roofscape-readback.mjs --round30 --profile --night 0,2
node test/buildings/roofscape-readback.mjs --round30 --profile --filter 0,2
node test/buildings/roofscape-readback.mjs --round30 --profile --lod 0,2
node test/buildings/roofscape-readback.mjs --round30 --profile --early-sample 0,2
node --test --test-concurrency=1 test/buildings/round28.test.js
node --test --test-concurrency=1 test/buildings/round29.test.js
node --test --test-concurrency=1 test/buildings/round30.test.js
$env:W340_REQUIRE_GPU_TARGET = '1'
node --test --test-concurrency=1 --test-name-pattern='paired GPU' test/buildings/round30.test.js
Remove-Item Env:W340_REQUIRE_GPU_TARGET
```

Final ANGLE proof includes the near 3 m Alfama pose, the two 10 m
lighting controls, the Ribeira wall, Faro, Santa Maria and Rua da Boa
Viagem, and the 50 m metropolitan block views. Amadora and Reboleira
were pixel-identical to R29 in the full native comparisons. The
apertures have 267,862 and 201,670 common facade pixels respectively,
with zero pixels differing by five or more luminance levels.
[Metropolitan readback](../../test/buildings/r30/modern.json).

### Module checks

The direct serial tests finished with 5/5 passing in Round 24 and Round
25, 3/3 in Round 28, 5/5 in Round 29 and 4/4 in Round 30. The historical
street controls compare unchanged geometry, all remaining render
attributes and the same trim even on converted stone-to-lime fields.
The explicitly enabled GPU budget assertion identified the two above-
target scenes. The validation scope is Buildings, with the dense and
waterfront benchmarks excluded.

The final eligible non-graphics Buildings selection passed 473 cases
across 65 source files, with no failures. It used the Round 23 through
Round 29 controls and ran one test file at a time. The 25 PNG files in
the Round 30 proof directory include the refreshed captures after the
historic trim and adjacency fix.

```powershell
# Set W340_ROUND23 through W340_ROUND29 to the saved controls.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
$files = @('test/buildings/index.js') +
  @(Get-ChildItem 'test/buildings' -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
  if ($LASTEXITCODE -ne 0) { throw "Buildings validation failed in $file" }
}
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

### GLES native compilation timeout

With the original 30 s PowerShell subprocess limit, facade filtering
passed in 18.81 s. Historic Porto, Évora and grazing-angle rollers
hit that limit before their assertions. The diagnostic serial run
changed only the subprocess and enclosing test timeouts in a temporary
copy. It passed all four cases in 116.47 s. Timings were 18.98 s,
32.47 s, 32.42 s and 32.51 s respectively. The temporary file was
removed and the original checksum still matched
`ACE492222409DD539CBD05EF393F68F88B1112368AA3E122EF9413AD76673BFA`.

The actual GLES fixture now allows 120 s for the subprocess and 140 s
for the test case, up from 30 s and 45 s. This accommodates cold native
shader compilation. The shader inputs, comparisons, thresholds and
sampling settings are unchanged. Reversing the timeouts and removing
the explanatory comment reproduces the original file checksum.
The normal serial command against the updated fixture passed all four
GLES cases in 116.86 s. Facade filtering took 19.24 s, historic Porto
32.19 s, Évora 32.44 s and grazing-angle rollers 32.91 s. The sampler
reported 4x anisotropy and seven packed layers in all four cases.

## Round 31 — Streamed opening depth, regional trim and facade patina

### Live request path and geometric evidence

The round 30 request rule already promoted the occupied level-zero cells
to detail 2 at high quality. The production worker retained the detail 1
style pass, but its relief selection had neither a local eye nor the
versioned façade segments created at a pitched roof. Street-spaced
selection could therefore use all its cuts outside the camera's view.
Faro had a second problem: its visible façade belongs to cleared infill
(-22279220), which was excluded from the relief candidates. Its faceted
roof also splits the old façade runs.

World now forwards the projected eye on eligible nearby requests. The
worker converts it to a tile-local point. The base style remains detail 1
and the relief budget remains 2,200 triangles / 4,400 vertices per high
quality cell. Near-facing fronts take priority when the tile is built;
street-spaced fallback still fills the remaining slots. Moving within
already mounted cells does not trigger a camera-dependent rebuild.
Outside the existing 512 m request threshold the worker keeps detail 1.
No relief is assigned to landmark or protected footprints. Infill
admitted by the existing clearance pass can now receive relief. Split
fronts use the original metre UV span and only cut apertures contained
within a single physical wall segment.

The audit calls the actual World scheduler and tile worker over decoded
v10 cells and checks the first opaque façade triangle hit by a ray into
an aperture. The unchanged R30 control had no direct aperture hit within
24 m in any of the three exact camera views. The R31 results are:

| Camera | Level zero cell | Direct backing | Local replay | Triangles R30 / R31 | Draws |
|---|---|---:|---:|---:|---:|
| Alfama São Miguel | 0/0/-170/-207 | 4.27 m | 4.27 m | 39,596 / 39,658 | 4 |
| Faro Cidade Velha | 0/0/34/-576 | 17.90 m | 9.00 m | 15,529 / 15,163 | 4 |
| Ponta Delgada Portas | 4/0/-47/41 | 10.51 m | 9.00 m | 6,063 / 7,993 | 4 |

The Faro replay moves along the verified ray toward the same recessed
backing. It supplements the architect's original camera, which is still
recorded at its original pose. The three cells use 0.19–0.25 m reveals,
0.067 m window sills and 0.035 m projecting casings where the detailed
budget admits them. Painted balcony bays remain on their original
continuous plane so their iron rails no longer intersect a projected
jamb. Jamb and head faces have separate geometric normals and restrained
indirect shade. The recessed frame retains existing glazing and evening
state. The sill and casing use the existing facade draw batch.
[Worker evidence](../../test/buildings/r31/worker.json).

A separate CDP harness uses the actual client and the mandatory
isolated launcher, observes real worker messages, ensures the tile
is mounted, and captures the application canvas. In this execution
environment the Windows process-discovery preflight failed with
`Cannot read Win32_Process: Access denied` before a browser started.
It was retried after the change with the same result. The worker and
native ANGLE comparisons are independent of this blocked browser check.
[Browser failure](../../test/buildings/r31/client-R31-failure.json).

### Regional wall relief

Existing white-town plaster styles extend their trim to ordinary small
historic and generic house fronts. Algarve and Alentejo retain the
existing seeded blue, ochre, red and green pigments, applied to the
socle, opening surrounds and the roof trim already defined for that
style. The existing Algarve platibanda generator and regional chimney
selection remain the sources of those details. Azorean white plaster
uses basalt-coloured corner blocks, base and opening trim. Madeira,
Alfama stone quoins, Porto granite and Braga ceramics keep their
established styles.

### Path and shader changes

Style climate is selected in the facade vertex shader and delivered
flat to the fragment shader. The texture atlas keeps its current
repaint and albedo content and all seven layers. The atlas path
compiles out the generic procedural field weather and redundant
underlying stone noise. Its remaining damp and eave masks use measured
heights, and sill weather reuses the bay's existing seed within the
streak's physical extent. Relief faces with precomputed shade skip
the full procedural fragment. The no-atlas fallback retains the
procedural stone courses.

ANGLE measurements time shader compilation and driver program linking
separately. The GLSL quality thresholds and GLES process/case limits
remain 120 s and 140 s. The patina-off diagnostic retains the R30
atlas and occupant setting and compiles the existing weather uniform
at zero; it is an isolation control, not the shipping shader.

Reproduction with R27 and R30 source controls:

```powershell
$control = Join-Path ([System.IO.Path]::GetTempPath()) ('w340-r30-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r31/round30.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 30 Buildings.' }
$env:W340_ROUND30 = $control
# Point W340_ROUND27 to the archived Round 27 Buildings source for matching GPU controls.
node test/buildings/round31-client.mjs R31
node --max-old-space-size=512 test/buildings/round31-worker.mjs
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round31 --weather --both-lights --proof 0,1,2,3
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round31 --review --proof 0,1,2,3,4,5
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round31 --profile 0,2
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round31 --profile --patina-cost 0,2
node --test --test-concurrency=1 test/buildings/round31.test.js
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

### Matched native results

The fixed shader profile reuses the same R30 geometry packet for all
three versions. ANGLE/D3D11 on an RTX 5080, 2560 by 1440, with 24
warm-up frames and 120 queries per program. The p95 column includes no
simulation, upload, readback or program compilation.

| View | Draws | R27 p95 | R30 p95 | R31 p95 | R31 change from R30 | R31 over R27 |
|---|---:|---:|---:|---:|---:|---:|
| Rua Augusta | 73 | 2.7222 ms | 4.3944 ms | 3.9324 ms | -0.4620 ms | +1.2102 ms |
| Santa Catarina | 69 | 3.6550 ms | 5.6021 ms | 4.8710 ms | -0.7311 ms | +1.2160 ms |

The strict +1.0 ms GPU budget remains unmet. The historical shader with
patina compiled out timed at 2.5906 and 3.3231 ms p95 on those controls.
It retains the atlas but loses the effects of activating weather. The
shipped variant preserves the painted finish and visible height cues.
[Performance profile](../../test/buildings/r31/gpu-profile.json) and
[patina-off comparison](../../test/buildings/r31/gpu-patina-cost.json).

At 10 m in the existing raking-light controls, the 8-bit luminance
standard deviation goes from 5.596 to 5.394 in Alfama and 5.780 to
5.769 in Santa Catarina. Concrete on Rua Augusta goes from 14.369
to 14.154, and modern render in Amadora from 7.055 to 6.887. The
reused atlas still occupies 2,446,668 bytes with mipmaps.

The region proof includes the original Alfama, Faro and Ponta Delgada
views, the 9 m Faro replay, Porto Ribeira and Braga Rua do Souto.
The round 30 reverse patch reconstructs all 69 JavaScript sources
byte for byte after newline normalization.

### Serial validation

The six focused Round 31 tests passed, including the World request
payload, the production worker's backing triangles and ray hits, trim
pigments and physical projection, archived native contrast, and the
matched GPU comparison. The eligible Buildings module run passed
479 cases across 66 files with no failures. Set the Round 23–30 source
controls before the serial loop recorded in Round 30, and use the same
filter to exclude GLES and the dense and waterfront benchmarks.
The GLES cases use their separate command above. The strict performance
selection with `W340_REQUIRE_GPU_TARGET=1` and
`--test-name-pattern='shader timing comparison'` failed its one budget
assertion and reported both overages, +1.210 and +1.216 ms p95 against
R27. It is separate from the passing module and rendering tests.

The directly affected Engine and Workers tests passed 132 cases over 16
files. Select test files importing the changed World or tile worker and
run them one file at a time:

```powershell
$files = rg -l 'engine/world\.js|workers/tile-worker\.js' test/engine test/workers -g '*.js' | Sort-Object
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern='dense|waterfront|benchmark' $file
  if ($LASTEXITCODE -ne 0) { throw "Engine or Workers validation failed in $file" }
}
```

The four GLES renders passed in 99.453 seconds with the unchanged
subprocess and enclosing case timeouts. The diagnostic below comes
from the executable shader compilation and driver-link phases:

| GLES case | Case time | Facade fragment compile | Facade program link | Glass fragment compile | Glass program link |
|---|---:|---:|---:|---:|---:|
| Facade filtering | 16.182 s | 220 ms | 13,651 ms | 27 ms | 845 ms |
| Historic Porto | 27.433 s | 217 ms | 12,891 ms | 317 ms | 13,144 ms |
| Évora | 27.546 s | 217 ms | 12,819 ms | 318 ms | 13,330 ms |
| Grazing-angle shutters | 28.214 s | 217 ms | 13,132 ms | 330 ms | 13,470 ms |

## Round 32 — Maintained Baixa paint and recessed commercial bays

The right of the original Rua Augusta view hits OSM 482118313. The
untagged source is classified as contemporary in the decoded tile and
the renderer previously assigned the concrete layer to the pale facade
field. The maintained Baixa paint path now bypasses coarse material
variation and modern panel dirt on the plaster or concrete field. Its
climate coefficients cap field, damp, runoff and deposits at .018,
.055, .048 and .022. The measured grade and eave still locate the
weathering. Limestone surrounds, ceramics, explicit masonry and the
non-Baixa material maps retain their own paths.

The three exact-range rays in [poses.json](../../test/buildings/r32/poses.json)
hit the same Rua Augusta facade point at 10, 20 and 40 m. The
[paint report](../../test/buildings/r32/baixa.json) samples a fixed
central 28 by 21 crop on the uninterrupted field, clear of the sash
and stringcourse. The wider reference crops show those details.

| Distance | R31 mean / sigma | R32 mean / sigma |
|---|---:|---:|
| 10 m | 188.435 / 13.525 | 197.707 / 0.000 |
| 20 m | 197.439 / 5.297 | 197.707 / 0.000 |
| 40 m | 197.707 / 0.000 | 197.707 / 0.000 |

The transparent shop appearance is still drawn by the opaque shell
shader. A lighter rear wall and the floor and display silhouette give
the side panes a separate depth cue from the central glazed door.
Where the existing near-shell budget admits a cut, the backing sits
0.12–0.35 m behind shaded returns. The more detailed bays include
a solid transom and shallow fascia. Short canopies with a shaded
underside are used only by the existing town styles in ground-floor
openings with clear headroom and no nearby commerce point that could
carry a Decor awning. The night emission and roller paths are retained.

The [owner-cell report](../../test/buildings/r32/shops.json) compares
committed R31 with R32 on decoded v10 tiles. The owner cells remain at
four building batches. Insets also use the existing 2,200-triangle
and 4,400-vertex relief bounds relative to detail 1. The street
and close views are separately recorded in the pose list.

Fascias are blank unless the input includes a named, active
`PT.POI_SHOP` inside the host footprint and aligned to the same bay.
The lettering is plain capitals, with Portuguese accent strokes.
Unsupported names, irrelevant point kinds, vacant shops and explicit
brand metadata are excluded. There are no invented labels or logos.
Adjacent glyph and board sections use one shallow plane in the existing
facade batch and fade using the projected glyph-cell footprint. At
Santa Catarina, Decor's Bazar Mabril fascia stands in front of the same
name at the integral bay. The owner-cell audit records the offset and
height difference. At Setubal there is no corresponding Decor fascia
and the 6.8 m replay renders the baked name **Anicha** in full.
The fixed native lettering crop reports 491 bright text pixels in R32
and zero in R31. The similarly focused Augusta replay shows a blank
fascia, transom and deep timber-toned picture windows.

The Rua Augusta evening emission-only replay uses the same fixed
geometry and 20:54 program hour in both versions. Pixels with active
emission were 74,190 and 73,926 respectively, or 99.64 percent retained.
The difference comes from the updated shop pane divisions.
[Night readback](../../test/buildings/r32/night.json).

| Owner cell | R31 triangles | R32 triangles | Recessed shops | Detailed transoms | Building draws |
|---|---:|---:|---:|---:|---:|
| Rua Augusta | 34,926 | 34,946 | 40 | 3 | 4 |
| Santa Catarina | 84,516 | 84,550 | 23 | 1 | 4 |
| Coimbra Ferreira Borges | 54,389 | 54,399 | 28 | 5 | 4 |
| Braga Rua do Souto | 30,653 | 30,673 | 20 | 7 | 4 |
| Setubal Bocage | 31,244 | 31,278 | 14 | 4 | 4 |

Recessed shop counts include the cuts that R31 already supplied. The
largest increase over R31 is 34 triangles, or 0.11 percent in the
Setubal cell. The largest relief supplements over detail 1 across
the five cells are 1,944 triangles and 4,136 vertices. The depth,
fascia provenance, neighbour protection and batch bounds have
separate deterministic assertions.

### Matched GPU measurements

ANGLE/D3D11 on RTX 5080, 2560 by 1440, with 24 warm-up frames and
120 queries for each version. The three timed shaders draw the same
R31 packets. This isolates fragment cost from the separately audited
geometry growth. No new texture layer or auxiliary building material
is used.

| View | Draws | R31 p50 / p95 | R32 p50 / p95 | p95 change |
|---|---:|---:|---:|---:|
| Rua Augusta | 73 | 3.9296 / 3.9747 ms | 3.8527 / 3.8959 ms | -0.0788 ms |
| Santa Catarina | 69 | 4.8502 / 4.8913 ms | 4.7987 / 4.8393 ms | -0.0520 ms |

[Timestamp query report](../../test/buildings/r32/gpu-profile.json).
The native PNGs are under `test/buildings/r32`.

### Reproduction

The committed R31 shader sources can be exported from `6eec39a`
without checking out a different tree. Set `W340_ROUND31` to the
exported `client/buildings` folder, and `W340_ROUND27` to its archived
control for the three-version comparison. Run commands in order:

```powershell
node --max-old-space-size=512 test/buildings/round32-proof.mjs --poses
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round32 --proof 0,1,2,3,4,5,6,7,9,10
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round32 --night --proof 8
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round32 --profile 0,2
node --max-old-space-size=512 test/buildings/round32-proof.mjs
node --max-old-space-size=512 --test --test-concurrency=1 test/buildings/round32.test.js
node --max-old-space-size=512 --test --test-concurrency=1 test/buildings/round31.test.js
```

The focused checks passed 7 of 7 for R32 and 6 of 6 for R31, run
one file at a time. The historical R31 worker test validates the
archived result against the committed build when its control is set.
It also verifies the three original targets against the current
worker geometry. The audit uses native ANGLE and decoded game data
without launching a browser.

The eligible Buildings module run passed 486 of 486 cases across 67
files in series, with zero failures. It used the Round 23–31 source
controls and the same scope filter as Round 31:

```powershell
# Set W340_ROUND23 through W340_ROUND31 to the saved source controls.
$filter = 'GLES|dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
$files = @('test/buildings/index.js') +
  @(Get-ChildItem 'test/buildings' -File -Filter '*.test.js' | ForEach-Object {$_.FullName})
foreach ($file in $files) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file
  if ($LASTEXITCODE -ne 0) { throw "Buildings validation failed in $file" }
}
```

The serial GLES command passed all four cases in 100.735 seconds with
the existing 120/140-second timeouts. The facade and glass diagnostic
times use the native shader compilation and driver program-link phases.

```powershell
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

| GLES case | Case time | Facade fragment compile / link | Glass fragment compile / link |
|---|---:|---:|---:|
| Facade filtering | 16.412 s | 222 / 13,972 ms | 27 / 894 ms |
| Historic Porto | 28.380 s | 225 / 13,521 ms | 321 / 13,324 ms |
| Evora | 27.786 s | 217 / 13,045 ms | 320 / 13,315 ms |
| Grazing-angle shutters | 28.075 s | 229 / 13,123 ms | 321 / 13,369 ms |

## Round 33 — Soft maintained paint and daylight shop displays

The maintained plaster finish uses broad, crossed trowel responses
with a seeded, weak repaint modulation. Their amplitude and normal
response are small, and the finish resolves out from 21 to 36 m. This
applies to painted Baixa concrete and plaster, and to Avenidas Novas
plaster. The previous light grade-based damp band, runoff and limestone
surrounds are retained. The [paint readback](../../test/buildings/r33/paint.json)
uses the same 28 by 21 Baixa field in both versions. A decoded nine-tile
audit around that camera found 969 Baixa facade owners with plaster or
concrete substrate, including 671 rendered as Pombaline. The shared
style gate makes them eligible for the maintained finish. Tiles and
actual masonry still take their own paths. The sigma measurements are
from the specific fields in the table.

| Field | R32 mean / sigma | R33 mean / sigma |
|---|---:|---:|
| Rua Augusta, 10 m | 197.707 / 0.000 | 199.271 / 3.415 |
| Rua Augusta, 20 m | 197.707 / 0.000 | 197.023 / 2.861 |
| Rua Augusta, 40 m | 197.707 / 0.000 | 197.707 / 0.000 |
| Avenidas Novas review field | 148.624 / 2.975 | 148.070 / 3.249 |

Daylight shop displays use the existing aperture coordinates and
building shader. A warm, shallow display band contrasts with the room
beyond it and with a cool, oblique-glass highlight. Filtered silhouettes
vary with a matched source shop's tags or baked point subtype. Unknown
shops keep neutral display stock. Mapping or sign text is unchanged.
Types share the existing profile word, on recessed shop backing faces;
the registered profile rows use only the low field of the word.
This adds no geometry, draw calls or textures. In the Setubal review
cell there is a source-matched cafe replay in the proof directory.

The [shop readback](../../test/buildings/r33/display.json) uses paired
display and rear-wall crops from the same view at each range. The
three display regions read about 104–106/255 versus 54–55/255 in R32.
The darker day interior stays visible at about 60–61/255. The Rua
Augusta 20:54 emission mask remained identical in the paired test
on fixed geometry. Both frames carry 73,928 active emission pixels.

The [reverse patch](../../test/buildings/r33/round32.patch) restores
the three Round 32 source files after copying the current directory.
All 70 sources then match the original snapshot after normalizing line endings.
Use the reconstructed source as the Round 32 control. Reproduce one
command at a time:

```powershell
$control = Join-Path ([IO.Path]::GetTempPath()) ('w340-r32-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $control | Out-Null
Get-ChildItem 'client/buildings' -File -Filter '*.js' | Copy-Item -Destination $control
git -C $control apply --reverse --ignore-space-change (Resolve-Path 'test/buildings/r33/round32.patch').Path
if ($LASTEXITCODE -ne 0) { throw 'Could not reconstruct Round 32 Buildings.' }
$env:W340_ROUND32 = $control
# Set W340_ROUND27 to the saved Round 27 building source directory.
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round33 --profile 0,2
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round33 --proof 5,6,7,10,11,12,13,14,15
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round33 --night --proof 8
node test/buildings/round33-proof.mjs
node --test --test-concurrency=1 test/buildings/round33.test.js
```

### GPU comparison and budget

The comparison uses identical packets at 2560 by 1440, with 120
paired samples for each program on the ANGLE D3D11 renderer.
R33 skips display calculations outside the aperture, balcony calculations
where the balcony has zero coverage, colour-map coverage work where
there is no material map and upper-window emission work in daylight.
The [profile](../../test/buildings/r33/gpu-profile.json) retains the
nearest profile with the intended 10?30 m display contrast:

| View | Draws | R32 p95 | R33 p95 |
|---|---:|---:|---:|
| Rua Augusta | 73 | 3.8833 ms | 3.8831 ms |
| Santa Catarina | 69 | 4.8033 ms | 4.8713 ms |

Santa Catarina exceeds the strict R32 limit by 0.0680 ms. An additional
31.5?42 m distance fade and tighter rail coverage gate raised the paired
cost in both views and was discarded. Set W340_REQUIRE_GPU_TARGET=1 to
exercise the strict assertion independently of the visual tests. The
existing geometry budget is unchanged, with the original five shop
cells still within their recorded triangle and vertex caps.

The eligible serial Buildings run passed 491 tests. The standalone
GLES strip fixture extracts the same door seam expression after the
aperture condition was added. Quality assertions and time limits are
unchanged.

The corrected four-case GLES replay passed in 150.102 seconds. The
existing 120/140-second timeouts remain unchanged.

| GLES case | Case time | Facade fragment compile / link | Glass fragment compile / link |
|---|---:|---:|---:|
| Facade filtering | 19.801 s | 336 / 16,829 ms | 31 / 894 ms |
| Historic Porto | 53.705 s | 249 / 28,915 ms | 344 / 23,205 ms |
| Evora | 36.155 s | 340 / 17,580 ms | 337 / 16,706 ms |
| Grazing-angle shutters | 40.341 s | 337 / 21,246 ms | 327 / 17,127 ms |

Run the native checks serially with:

```powershell
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
$env:W340_REQUIRE_GPU_TARGET = '1'
node --test --test-concurrency=1 --test-name-pattern='matched-packet timings' test/buildings/round33.test.js
Remove-Item Env:W340_REQUIRE_GPU_TARGET
```

The optional strict GPU invocation failed its one aggregate test on the
Santa Catarina p95 overrun reported above. The facade and filtering
tests all pass with the ordinary invocation.

## Round 34 — Clay courses and attached roof trim

The pitched roof batch uses a generated 128 by 128 texture array with four
layers for Marseille, canal, slate and schist. Clay selection honors the
existing roofing tags and distinguishes historic roofs from Lisbon suburban
roofs. The packed channels store albedo, tangent-space normal X and Y, and
roughness. They use the existing metre-scale roof UVs with separately
specified course dimensions, oriented gradients and mipmaps. The whole
array including its mip chain is 349,520 bytes. The procedural trim fallback,
thatch, flat deck shader and far roof batch retain their separate paths.
North-facing wet slopes mix a muted moss color into the lowest 0.72 m.

Close tiles receive one, two or three eave courses according to the existing
regional style. Hips and ridges use bevelled caps with their skirts seated
on the two pitched surfaces. Only convex seams get caps. Roof trim shares
the existing geometry batch and the camera-proximal streamed allowance;
it does not alter the surveyed footprint or replace the underlying roof.
The allowance is at most five percent of the already routed tile triangles,
also capped at 1,152 triangles. Shallow domestic tanks fit selected southern
flat decks. The existing regional chimney, skylight and modern roof plant
paths are reused.

The five audited owner cells retained four building draw batches each.
These are decoded review cells rather than the dense benchmark.

| View | Height above ground | R33 triangles | R34 triangles |
|---|---:|---:|---:|
| Campo de Ourique | 29.57 m | 27,758 | 28,236 |
| Bonfim | 64.05 m | 11,490 | 12,060 |
| Alfama | 50.09 m | 33,277 | 34,425 |
| Ribeira | 64.05 m | 49,446 | 50,596 |
| Funchal | 56.26 m | 21,193 | 22,249 |

The maximum increase was 4.98 percent. The native roof-mask comparisons
count changed RGB pixels on the candidate pitched roof batch. Those
counts were 41,512 in Campo de Ourique, 260,111 in Bonfim, 775,238 in
Alfama, 495,046 in Ribeira and 387,120 in Funchal. The local crop report
records a separate two-pixel vertical luminance RMS on comparable slopes.
It increased from 5.15 to 5.81 levels in Alfama. It fell from 3.29 to
1.51 on the closer Funchal front slope, from 4.17 to 1.17 on the dark
Funchal slope and from 8.80 to 2.73 on the Ribeira quay roof. The maps
retain visible courses on the closer slopes and suppress the old fine
checkering on some oblique surfaces. The visible improvement in the
Funchal close crop includes the new outlines, eaves and hip caps.

The fixture survey covers the 3 by 3 tile window of each camera and
counts emitting owners or geometry markers. It records 659 pierced
chimney owners around Tavira and 22 wide hearth chimney owners around
Serpa. Alto Alfama has 92 owners with the existing kerbed skylight
color marker. Campo de Ourique has 15 tank markers and 15 rooftop mast
markers. These marker counts describe the available rendered geometry
in the tile window. Occlusion and the camera frame limit which features
are visible.

The left-hand Rua Augusta probes hit OSM building 97035323 in the
standard building facade batch. The three-dimensional depth path and
daylight stock materials were already present. The low oblique angle
made the flat dark part of the window dominate at the original camera.
The Baixa response adds light to oblique side panes. Arcade shops also
receive a higher daylight floor under the existing arch mask. The central
door and shop emission rules are preserved.

[Geometry budget](../../test/buildings/r34/geometry.json),
[roof crop comparisons](../../test/buildings/r34/courses.json),
[roof fixture survey](../../test/buildings/r34/fixtures.json),
[roof camera positions](../../test/buildings/r34/poses.json).

The original street replay samples the receding left display panes above
the pavement in its paired crop. 8,485 of 19,366 sampled pixels gained
at least five luminance levels, and the mean rose from 67.953 to 79.378
out of 255. [Rua Augusta daylight readback](../../test/buildings/r34/shop.json).

The older historic-cell tests still compare all mesh bytes apart from
the approved wall-paint changes and the roof's Marseille-versus-canal bit.
A diagnostic comparison of all eight street controls found precisely
that one covering bit changed on their roof vertices. Other roof flags,
positions, normals, indices and UV streams are still compared.

### Reproduction

The reverse patch regenerates all 70 Round 33 building sources after
normalizing end of line. Copy the building source directory to a fresh
temporary directory, apply
[the reverse patch](../../test/buildings/r34/round33.patch) there, and
set `W340_ROUND33` to that directory. Set `W340_ROUND27` to the earlier
control for the matched ANGLE triplet. Run the operations sequentially.

```powershell
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round34 --proof 0,1,2,3,4,5,6,7
node --max-old-space-size=512 test/buildings/roofscape-readback.mjs --round34 --profile 0,1,2,3,4,6
node --max-old-space-size=512 test/buildings/round34-proof.mjs --report
node --test --test-concurrency=1 test/buildings/round34.test.js
```

The round's six tests verify deterministic packed maps, a seated ridge
and regional eave geometry, both chimney profiles, the measured tile
geometry and draw budgets, clay routing with explicit material overrides,
and the grazing-angle daylight shop readback. The serial historical
checks R24 and R25 each passed five cases. No test timeout changed.

### Paired GPU results

ANGLE D3D11 on an RTX 5080, 2560 by 1440, with 120 GPU queries per
variant after warm-up. These fixed-packet profiles isolate the render
changes while the separately measured owner-cell builds cover the added
near roof triangles.

| View | Draws | R33 p95 (ms) | R34 p95 (ms) |
|---|---:|---:|---:|
| Campo de Ourique | 49 | 1.7892 | 1.8017 |
| Bonfim | 54 | 1.6269 | 1.6191 |
| Alfama | 72 | 2.7590 | 2.8332 |
| Ribeira | 59 | 1.7371 | 1.7587 |
| Funchal | 49 | 1.3979 | 1.3908 |
| Rua Augusta | 73 | 3.9085 | 3.9665 |

Peak p95 growth was 0.0742 ms against the 0.3 ms ceiling. The
[raw profile](../../test/buildings/r34/gpu-profile.json) includes the
matched mesh checksums and p50. No browser, rebake or commit was used.

### Module validation

The eligible Buildings module run passed 497 of 497 tests in 69 files
with no failures, one file at a time. It used the Round 23 through
Round 33 controls and the scope filter documented in Round 32.

The standalone GLES selection passed four of four cases in 129.549 s.
The existing 120-second subprocess and 140-second enclosing timeouts
were unchanged.

```powershell
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
```

| Case | Duration (s) | Facade fragment compile / link (ms) | Glass fragment compile / link (ms) |
|---|---:|---:|---:|
| Facade filtering | 20.661 | 339 / 17,563 | 31 / 932 |
| Historic Porto | 36.104 | 341 / 16,771 | 334 / 17,523 |
| Evora | 36.561 | 336 / 17,458 | 349 / 17,289 |
| Grazing-angle shutters | 36.124 | 336 / 17,317 | 330 / 16,804 |

## Round 36

- **Óbidos.** The civic lime-painted range (OSM 298904566) and adjacent
  painted fronts were sampling the same two diagonal relief waves. The new
  relief uses overlapping, smoothly tapered trowel marks at two scales with
  seeded positions and orientations. A gentle coordinate warp breaks the
  atlas repeats across long walls. The lime-only normal amplitude also
  decreases with direct sun using the sky's existing direction and intensity
  uniforms. The pigment map, damp band and approved Baixa calibration are
  preserved.
- **Guimarães.** The front on OSM 473672486 is a historic granite row finish.
  The apparent veins came from the broad warp and crust in the granite
  generator. Local mineral grain and chipped joints now replace those terms.
  Irregular block widths and block-to-block tone remain. Limestone retains
  its fine veins. Brick, concrete and schist are byte-identical.
- **Matosinhos.** OSM 1231239598 and 1231239600 sample the modern render layer.
  Lower paint-batch variation, fine stipple and a readable panel seam replace
  the broad wash. The building-scale panel, sill and parapet shading remains.
- **Viseu.** The centre frontage profile reassigned untagged modern apartment
  627837028 (six floors) from AUTO to granite. Northern granite styles now give
  inferred high-rise apartment wall fields painted finishes while retaining
  the regional style and its dressing. Explicit stone, historic low houses
  and civic stone eligibility are preserved. The decoded Viseu owner cell has
  identical vertex, triangle and draw counts to 2b3c4fd. The paint palette
  applies only when replacing an inferred granite field. This preserves the
  existing plaster on Coimbra OSM 280094496 and the original Coimbra digest.
- **Lagos.** The ochre stripes are the recessed, framed ground-floor opening
  of OSM 158559307 seen at grazing incidence. The photo-tone and stripe
  boundaries are distinct from the plaster field. The opening is retained.

The packed facade atlas remains at **2,446,668 bytes including mips**,
with one texture fetch and a 4× anisotropy cap. Compared with 2b3c4fd, the
peak normal correlation at 32–64 texel offsets fell from 0.267 to 0.158,
the sampled within-block granite patch-mean spread fell from 17.04 to
13.59/255, and the between-joint modern render spread fell from 29.33 to
5.44/255. The final ANGLE comparison's facade fragment/program
compile/link changed from 264/17,223 ms to 311/16,303 ms. This is compilation
timing. Frame p95 was not measured.

The [native ANGLE comparisons](../../test/buildings/r36/) pair 2b3c4fd
on the left and Round 36 on the right, using the eight Round 36 poses and
all fifteen Round 26 poses. The [pixel readback](../../test/buildings/r36/readback.json)
is at 2560×1440. Only facade pixels changed. The roof counts and luminance
statistics are identical across each pair. The approved ashlar, azulejo,
paint colours, reveals and shop displays remain visible. Rua Augusta is
pixel-identical. These are native scene probes, distinct from an in-client
capture and frame-time profile.

Focused, serial validation with no `W340_*` environment variables:

```powershell
node --test test/buildings/round36.test.js
node --test test/buildings/round30.test.js
node --test test/buildings/settlement-heights.test.js
node --test --test-concurrency=1 --test-name-pattern=GLES test/buildings/wave15.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round36 --proof 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22
```

Round 36 passed 5/5, Round 30 passed 4/4 and the settlement-height reference
file passed 13/13 in focused runs. The final Buildings validation ran 70
files serially with `W340_*` and `PT1TO1_TEST_FACADE_REFERENCE` unset.
Of 508 cases, 506 passed and two skipped because the optional historical
controls for R24 and R25 were absent. There were no failures.

```powershell
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
```

All four GLES cases passed with the native fixtures' identity view matrix
declared. Facade fragment compile/link times in the final run were
328/16,871 ms (strips), 338/15,825 ms (Porto), 282/15,462 ms (Évora)
and 231/16,643 ms (shutters). GLES timeouts and thresholds are unchanged.
The archived material hashes for granite and modern render still refer to
the committed control.

## Round 37

The granite atlas now uses 15–22 mm-scale salt-and-pepper crystals and
isolated sub-block stains. The block tone comes from its bond seed. The
chipped joints carry the normal relief, with almost flat dressed faces.
The ashlar layout and nominal mortar width are unchanged. Inside 40
blocks, the worst standard deviation across nine 7×7 albedo patches went
from **11.30 to 3.90/255** (cap 4.2). Average grain deviation remains
9.84/255. Between-block deviation was 29.88 → 28.86/255, mortar
contrast 49.08 → 52.92/255 and relief deviation inside the face
4.85 → 0.82/255. The new cap fails on the pinned R36 control.

The rural dressed stone and schist farm fields also had a legacy joint
pattern, superimposed on the mapped joints at close range. The legacy
pattern now gives way to the atlas as its coverage increases. Projected
bands, cut corners and openings retain their own materials, and the
legacy course shading still works without maps. Pale lime in the
southern, island and Coimbra palettes now has 66% of the previous mapped
normal and albedo variation. This leaves base damp and sill drips in
place. Alfama, Baixa and the modern render are outside that adjustment.
The atlas allocation and number of texture reads are unchanged.

[The street survey](../../tools/qa/cameras/buildings-sample-r37.json)
uses terrain-relative eye height and 11:00 local sun in the native
ANGLE/D3D11 probe. Findings for the twelve additions:

| Camera | Observation |
|---|---|
| Montesinho, Trás-os-Montes | Granite house 445324104 showed overlapping courses and cloudy blocks. It now has one joint system with flatter stone faces and a slate roof. |
| Janeiro de Baixo, Beira Baixa | Dark schist house 1536549447 had crossed joints from compounded coursing. The atlas alone now reads as thin split-stone courses near the camera. |
| Monte, south of Évora | Uneven relief on the white wall of house 681746322 is softer. The blue base and ochre window trim remain distinct. |
| Coruche, Ribatejo | Lime and blue-grey surrounds on Rua de São Pedro looked consistent and are pixel-identical. |
| Alte, Algarve barrocal | Kept the blue trim, white lime and platibanda detail. Nearby lime gets the more restrained response. |
| Coimbra Alta | Reduced clouding in the pale upper field of house 841539091, Rua de Quebra-Costas. Plaster and stone base remain separate, and the stone front farther away gets the granite adjustment. |
| Bela Vista, Setúbal | The tall block is painted rather than ashlar. The new lime response affects nearby low houses only. |
| Curral das Freiras, Madeira | Pale lime on house 1108207295 is more even. Dark cantaria, shutters and the striped garage opening are distinct. |
| Sete Cidades, São Miguel | The large white field on house 1340730528 is more even. Dark basalt quoins, red trim and sill streaks remain. |
| Sistelo, Minho | Granite house 956292986 and adjacent fronts lose their double course lines. Kept the block tone variation, balcony and dark corner dressing. |
| Olivais Sul, Lisbon | The frame at Rua Cidade de Gabela, facing slab 310322028, remains pixel-identical. The municipal archive dates the [Olivais Sul plan to 1960](https://www.lisboa.pt/fileadmin/informacao/publicacoes/arquivo_municipal/Cadernos_Arquivo_Municipal_12.pdf#page=163). |
| Contumil, Porto | Rendered apartment block 1212499000 and adjacent 1212498992 on Rua de Antero de Araújo stay pixel-identical. The close return is stippled render on house 1212498999, while the base dressing on the opposite block has intentional stone courses. The [municipal housing estate was built in 1977–1980](https://www.domussocial.pt/bairros-lista/contumil). |

Olivais and Contumil have no encoded construction date on the sampled
footprints. Their survey labels refer to the documented estate periods.
Four granite controls follow the new cameras. Guimarães now shows
individual granular ashlar blocks, Ribeira retains the irregular quarry
wall courses, Braga keeps its stone dressing and azulejos, and Santa
Catarina is pixel-identical. The [paired readback](../../test/buildings/r37/)
uses committed R36 as the left-hand image. The probe compares terrain,
buildings and local street geometry and does not stand in for a live
client capture.

Native luminance standard deviation in plain lime patches (before → after,
8-bit codes) was 2.54 → 1.66 at the monte, 2.73 → 1.88 in Coimbra,
0.74 → 0.46 in Curral das Freiras and 2.68 → 1.77 in Sete Cidades.
The R36/R37 readback asserts that the roof coverage and luminance spread
remain identical. All measured pixel differences are on facade surfaces.
At Guimarães 59,060 pixels change by more than 20 luminance codes,
compared with 30,851 at Ribeira and 605 at Braga. The rural overlap
correction changes 165,659 such pixels in Montesinho, 127,609 in Janeiro de
Baixo, and 198,396 in Sistelo.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round37.test.js
node --test --test-concurrency=1 test/buildings/round36.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round37 --proof 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
```

The focused files passed 2/2 (R37) and 5/5 (R36). The native probe
passed all 16 comparisons on ANGLE/D3D11. Facade fragment compile/link
timings were 331/16,698 ms (R36) and 336/18,130 ms (R37). No timeout
was changed.

The final Buildings validation ran 71 files serially, including
`test/buildings/index.js`. Of 510 tests, 508 passed, two optional
historical replays (R24/R25) skipped and none failed.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
```

All four GLES tests passed. Facade fragment compile/link times were
345/16,609 ms (strips), 332/16,372 ms (Porto), 325/15,229 ms (Évora)
and 287/16,146 ms (shutters).

## Round 38

The facade shaders now carry a broad wash, material-specific contrast,
a darker socle and a lighter crown into the middle distance. The wash
uses the facade colour and seed already baked into each building and
interpolates across its metric coordinates. It adds no texture read.
Plaster keeps the softer field, dressed masonry reads darker and
ceramic keeps a cooler field. The response rises smoothly over
28–76 m of optical depth and stays readable beyond that interval.
The near material atlas still controls the fine relief and colour.

The compact shader now draws filtered opaque bays in the same pitch
used by its night windows. Rooms of an apartment vary by both bay and
floor. A subset has darker open bays or partly closed blinds, and
some balconies carry a small green accent. The full-detail apartment
shader uses its existing aperture, balcony and occupancy setting for
the same middle-distance cues. Glass curtain walls and retail cladding
keep their existing shaders and night response.

The compact kind shares the existing roofline word. Standard roof
heights retain centimetre precision through 72 m. Above that height
the night shader's eave limit is quantised in 0.6 m intervals, supporting
the previous roughly 655 m range. No attributes, textures, draw
batches or triangles were added. The new tests cover transmitted
material identity, the roofline encoding, occupancy inputs and the
fade endpoints. The largest one-metre weight increment is 0.03123.

The [controlled dolly](../../tools/qa/cameras/buildings-dolly-r38.json)
uses R37 at commit `e76fe12` on the left. The two street views travel
backwards along their viewing axis for 300 m. The 0 m entry is the
start pose. The readback records camera-to-wall ranges separately. The two axes follow the
street centre lines with eyes 1.77 m above the sampled terrain. Streamed
detail meshes stay frozen throughout the move, so the capture isolates
the material transition from a change of topology. A separate forced
compact pass checks the cheaper representation. Reprojected fixed
facade samples are accepted only when the rendered depth still matches.
The tracked residual is the frame-to-frame change in candidate minus
control luminance at the same visible surface point; this removes
the common perspective and most lighting shifts.

At 2560×1440, with 120 interleaved ANGLE/D3D11 GPU queries per version
and identical loaded level-0 geometry, the 200 m camera offset gave
the following facade-scene p95 timings.

| View | R37 | R38 | Delta | Draws |
|---|---:|---:|---:|---:|
| Rua Augusta | 3.8687 ms | 4.1335 ms | +0.2648 ms | 83 |
| Santa Catarina | 4.8920 ms | 5.1445 ms | +0.2525 ms | 80 |
| Amadora estate, 30 m above terrain | 2.0220 ms | 2.0704 ms | +0.0484 ms | 58 |

Across the one-metre steps around offsets 28, 40 and 76, the added
motion residual was at most 0.93/255 at p95 in both streets, with
at least 786 shared wall samples per pair. At the end of the run the
Lisbon view still tracked 220 samples at 308.8–399.0 m optical depth
and Porto 243 samples at 308.2–396.9 m. The raw Lisbon 108→109 m
step had a 14.07/255 residual at p95 on 57 shared samples. The
tracked wall depths for this step were beyond 114 m, past both
the atlas and the new colour fade. This later step is outside the
fade proof and the small common sample is sensitive to aperture
edges as the viewpoint moves. The [angular readback](../../test/buildings/r38/)
includes the raw residual series along the entire route.

The forced compact comparison at the same offsets preserved 48, 60 and
52 draws and added **0.0141, 0.0169 and 0.0244 ms p95**, respectively.
The Amadora compact apertures and colour breaks changed 6.92%, 6.48%
and 8.48% of frame pixels by more than 20 luminance codes at the 150,
200 and 300 m offsets. The corresponding detailed picture changed
0.46%, 0.45% and 0.39%. Only facade pixels changed. The probe includes
terrain and local street geometry and profiles the rendered probe scene,
distinct from total client frame time.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round38.test.js
$dolly = ((0..39) + @(55,57,59)) -join ','
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round38 --profile --proof $dolly
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round38 --compact --profile --proof 17,37,55,57,59
```

The focused file passed 3/3 tests. The native runs passed all 43 detailed
and five compact comparisons with the existing shader limits.

The final working-tree validation ran 72 Buildings files serially.
Of 513 cases, 510 passed, two optional historical replays skipped and
one failed. The failure at `test/buildings/index.js:206` exercises the
city park tree defaults: a concurrent change in `shared/regions.js`
returns broadleaf (0) for Lisboa Avenidas where the test expects
jacaranda (10). A process-local `node --import` register hook loading
just that shared file from R37 (`e76fe12`) gave 145/145 for the
filtered `index.js` replay. The shared file and assertion were left
untouched.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
```

The initial, isolated index diagnostic ran the synthetic budget case
before applying the filter. The official serial validation used the
filter above. All four GLES tests passed (5/5 for `wave15.test.js`).
Facade compile/link timings were 359/25,317 ms (strips), 320/24,503 ms
(Porto), 270/19,202 ms (Évora) and 379/19,201 ms (shutters).
## Round 39

The streamer requests resident fittings on high, medium and ultra quality
at levels 0 and 1. Level 0 keeps its existing detail promotion; level 1
reuses the compact rooftop and facade streams. Standalone builders opt in
through the same option. The Round 31 archived count check continues to
exercise the worker request with its original fixture set.

The roof selection uses a building-ID hash. A mapped construction year
selects 1950–79 or 1980–99; where dates are absent the existing apartment
generation classifier supplies an estimate. Earlier blocks get more TV
aerials. Later eligible blocks get more condensers. Solar water heating has
a much higher allocation in southern styles and on the islands. A fitting
uses the measured deck, or the top of an existing setback floor, and clears
parapets, lightwells, reserved lift cores and existing large service
equipment. Flat decks use the existing material group for the tilted
thermal collector and white tank, antenna and dish, condenser or stair
headhouse. A limited set of inner parapets receives tapered drip geometry.

Existing identifiable heritage and landmark flags, structural parts, and
explicit heritage or historic tags exclude the new pass. An ordinary home
in a historic quarter remains eligible. Pitched roofs use a sampled roof
plane for the foot of a domestic chimney or skylight, and optional short
ridge or hip courses reuse the existing roof-trim emitter. Only Algarve
styles can select the pierced chimney with its open diamond panels.
Granite stacks are confined to the northern stone styles. North-facing
clay in the Minho and the Azores can use the existing damp slope shader
even where the usual flight-roof detail is disabled. Slate and thatch
retain their own finishes.

The detailed facade uses two available bits to transport the apartment
generation. Selected balconies get broader aluminium-framed glazing;
selected service bays get a condenser face or a laundry line. Existing
metro profiles keep their original, more elaborate marquises and laundry.
The compact shader carries the same generation in its existing roofline
word and resolves a share of its upper bays as framed glass enclosures.
Night emission and retail glazing retain the existing paths.

The [survey cameras](../../tools/qa/cameras/buildings-sample-r39.json)
have absolute elevations. Amadora, Odivelas and Benfica are 120 m above
their validated terrain samples. Olhão and Ponta Delgada are 82 m above
terrain and Guimarães is 65 m above terrain.
[Paired ANGLE readbacks](../../test/buildings/r39/) use the approved
Round 38 source snapshot on the left. Counts below are candidate
installation anchors inside the frustum, before occlusion. The last
column counts roof pixels changing by over 20 luminance codes regardless
of whether their screen location previously held a roof.

| Survey camera | Solar collectors | Other installation anchors | Roof pixels over 20 codes |
|---|---:|---|---:|
| Amadora | 3 | 2 aerials, dish, condenser, stair headhouse, 2 rendered stacks | 223 |
| Odivelas | 1 | 5 aerials, 2 dishes, headhouse, skylight, 16 rendered stacks | 546 |
| Benfica | 2 | 6 aerials, dish, 2 skylights, 3 rendered stacks | 264 |
| Olhão | 4 | 3 aerials, skylight | 360 |
| Guimarães | 0 | 18 granite stacks, 6 skylights, 2 aerials, dish | 71 |
| Ponta Delgada | 1 | 2 headhouses, 2 skylights, 3 rendered stacks | 980 |

Both roof finishes and fittings contribute to the roof-only changes.
The low-flight comparisons show small roof silhouettes in the street
fabric. The Ponta Delgada view has 22,200 roof pixels with any luminance
change, mostly from the subdued damp slope response; the table uses the
higher threshold to expose the size of the strong changes.

The three existing 200 m camera offsets were profiled at 2560×1440 with
120 interleaved D3D11 queries per version. The terrain, scene draw groups
and starting poses are held fixed within each pair. The results are render
probe timings. The live client as a whole was outside this proof.

| GPU proof | R38 p95 | R39 p95 | Added p95 | Draw increase |
|---|---:|---:|---:|---:|
| Rua Augusta | 5.0759 ms | 5.4279 ms | 0.3520 ms | 0 |
| Santa Catarina | 5.9484 ms | 6.2413 ms | 0.2929 ms | 0 |
| Amadora | 2.6405 ms | 2.6700 ms | 0.0295 ms | 0 |

The forced compact comparison uses the same three camera poses. The
largest increase is **+0.0004 ms p95**, with no added draws. The original
compact building path skips footprint area for ordinary suburban styles.
The R39 selection resolves it from the compact ring only when that
fitting requires it. Amadora's compact view includes three solar
collectors, three aerials, six rendered stacks, two condensers, two
headhouses and two dishes in the frustum. Roof visibility is sparse at
that street-facing offset, with four roof pixels changing by over 20
codes. The corresponding change across the entire frame is 30,563
pixels, mainly from the apartment enclosures.

| Compact GPU proof | R38 p95 | R39 p95 | Delta | Draws |
|---|---:|---:|---:|---:|
| Rua Augusta | 0.3678 ms | 0.1154 ms | -0.2524 ms | 79 |
| Santa Catarina | 0.1439 ms | 0.1443 ms | +0.0004 ms | 75 |
| Amadora | 0.1101 ms | 0.0967 ms | -0.0134 ms | 60 |

The deterministic tests check site selection, date and region densities,
heritage exclusion, deck support, live worker request levels, compact
encoding, triangle and draw bounds, and the recorded GPU ceiling.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round39.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --profile --proof 0,1,2,3,4,5,6,7,8
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --compact --profile --proof 0,1,2
```

The focused file passed 5/5. ANGLE rendered nine detailed pairs and
three compact pairs. The six survey PNGs and three `-compact` profile
PNGs are archived. The detailed profiles retain their numeric readbacks.
The native proof resolves the Round 38 commit by its integration
message. While that commit is pending, it uses the checksummed archive
of the three Round 38 source files over the pinned Round 37 baseline.
`W340_ROUND38` can point to an approved alternate source snapshot.
The unit tests use the recorded JSON and run without snapshot variables.

The final serial module pass covered 73 Buildings files in a clean
process. Of 518 cases, 516 passed and the two optional R24/R25 historical
replays skipped. All 18 cases in the four Workers files passed. The GLES
facade fragment compile/link times were 883/45,010 ms (strips),
368/28,089 ms (Porto), 588/22,833 ms (Évora) and 360/22,938 ms
(shutters). Existing timeouts remain unchanged.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
foreach ($file in (Get-ChildItem test/workers -File -Filter '*.test.js')) {
  node --max-old-space-size=512 --test --test-concurrency=1 $file.FullName
}
```

### Round 39 visibility review

The original plan used one mutually exclusive fixture per roof and a
480-triangle tile allowance. Earlier roof decoration also rejected whole
terraces, including many existing Olhão stair towers. Those two filters
left some large residential blocks empty even after their wall and roof
meshes had streamed at full detail. Tile selection at High uses level 0
around all six aerial cameras for intersecting cells within 250 horizontal
metres. The selected requests all lie inside the existing detail-2 tile
promotion threshold, even though its near opening relief has a smaller
radius. The roof queue is shared by details 0, 1 and 2, outside that relief
gate. A decoded level-1 parent now gets resident fittings while the
detailed child cells are still arriving.

The revised per-roof plans allocate arrays of antennas and collectors on
roomy apartment blocks. Coverage stages distribute the allowance across
roofs and leave a share for ordinary houses. The level-1 parent alternates
which type it tries first so large bulkheads cannot consume the allowance
before the first solar kits. Legacy service cores, terrace structures,
lightwells and neighbouring fittings constrain the placement. Algarve
terraces commonly receive solar collectors and white tanks, and some
also receive openwork chimneys if there is no regional stack already.
Marked heritage, landmarks, and structural parts remain excluded.

The aerial is 2.72 m high with two orthogonal crossbars. The dish has an
approximately 0.94 m diameter. The condenser body is 0.80 × 0.60 × 0.30 m.
The thermal collector occupies a 2 × 1 m footprint and carries a 1.50 m
white cylinder. Added bulkheads are 2.76 m high and chimney crowns are
1.69–2.32 m above the highest attachment sample for plain and granite
stacks. The Algarve stack is about 2.5–2.7 m high. Paint contrast, darker
aerials and more substantial aluminium muntins carry cues at 720p. Darker
frames, exposed roof surfaces and existing course details remain distinct.

The real Amadora level-0 worker test sees five antennas and three
collectors on OSM 813667483, plus five antennas and two collectors on
OSM 1307747382. The decoded level-1 parent emits 119 antenna meshes and
103 collector meshes into its existing batches, along with 34 chimneys
and six skylights. The same geometry test covers details 0, 1 and 2.
Olhão's simple vertical insulated tanks reuse the flat roof stream at
seven triangles each. In the actual camera's 67-degree vertical frustum
and within a 250 m three-dimensional range, 408 of 518 unprotected flat
terraced-house roof centres have a fitted tank or tank and collector.
The scope counts up to three storeys and excludes landmarks, historic
records, non-house uses and partial structures. Restoring that density
required a separate terrace allowance from the nearby apartment equipment.

The browser capture was attempted via the existing isolated headless
launcher. The sandbox denied the launcher's preflight access to
`Win32_Process` before it could start a browser. The browser-independent
captures below use the production High tile selector, decoded tile data,
worker build request, merge step and building material shaders. The
surroundings are the native proof scene and do not include the full
client's post-processing or render loop.

The [720p review pairs](../../test/buildings/r39-review/) use the same
1280 × 720 frame on each side. R38 is on the left. The metropolitan aerial
poses are unchanged. The new Amadora street pose exposes the altered
marquise frames, and the Guimarães street pose on Rua João Lopes Faria
shows both a near chimney silhouette and a smaller one beyond it.
The survey [readback](../../test/buildings/r39-review/readback.json)
keeps roof-only and whole-frame changes separate.

| 720p survey | Roof pixels changing by over 20 luminance codes |
|---|---:|
| Amadora aerial | 2,427 |
| Odivelas aerial | 3,071 |
| Benfica aerial | 2,706 |
| Olhão aerial | 9,102 |
| Guimarães aerial | 645 |
| Ponta Delgada aerial | 8,195 |
| Amadora street | 118 |
| Guimarães street | 1,169 |

Across the whole Amadora street frame, including the marquises, 25,442
pixels cross the 20-code threshold. The Guimarães street frame has
33,716 such changes, including 1,169 classified roof pixels.

| 2560 × 1440 ANGLE view | Detailed p95 R38 → revised R39 | Compact p95 R38 → revised R39 | Added draws |
|---|---:|---:|---:|
| Rua Augusta | 4.1722 → 4.2228 ms | 0.1174 → 0.1170 ms | 0 |
| Santa Catarina | 5.1341 → 5.3343 ms | 0.1504 → 0.1479 ms | 0 |
| Amadora | 2.0951 → 2.1563 ms | 0.1540 → 0.2488 ms | 0 |

These are 120 interleaved D3D11 queries per version in each of the
established R38 views. The observed ceilings are +0.2002 ms in detailed
view and +0.0948 ms in compact view. The compact timing simulates
detail 0 on the same view coordinates while the separate test decodes
and builds the actual level-1 parent. None measures full-client p95.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round39.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --live-roofs --720p --proof 3,4,5,6,7,8,9,10
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --profile 0,1,2
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --compact --profile 0,1,2
```

Final validation used the clean per-file commands and filter listed above.
Buildings reported 518 passes, zero failures and two optional historical
snapshot skips across 73 files and 520 cases. The revised Round 39 file
passed all seven tests. Workers passed all 18 cases across four files.
The four GLES fragment compile/link times in milliseconds were
285/32,830, 359/24,978, 351/20,000 and 531/43,414. The timeouts were unchanged.
## Round 41 — Lisbon apartment roof contrast

The visibility pass applies to Lisbon apartment roof stock selected by the
existing resident plans. It changes the thermal glass to blue-black and uses
high-albedo white across the cylindrical tank and lit end. The dish aperture
tilts farther upwards and gains a brighter face and back. Aerial crossbars
and masts stay dark graphite at both distances. The compact strip is 28.6 cm
wide rather than 22.8 cm in detail 1/2, with the original 2.72 m mast
height and 16-triangle count.

The stair housing has a rust-brown runoff streak under the cap, and selected
parapets have deeper, broader drip stains. Each roof membrane repair is an
irregular patch overlaid by a darker repair strip. The deck clearance test
keeps the outline inside the roof and clear of courtyards, lift cores and
other roof structures. Up to 48 repairs per cell reuse the existing flat-roof
batch, at five triangles each and with a separate bounded allowance. This
preserves antenna and solar placement density. The Algarve terrace palette
and northern chimney meshes retain their existing colours and geometry.

The Quinta Nova review pose is on the Rua de Macau pavement. The view looks
up at the apartment building OSM 813435218 from 24.28 m and is normal to
the chosen edge. The camera height is 1.70 m above the v10 ground. Decoded
vehicle-lane clearance exceeds 1 m along the entire sightline, including
where it crosses a tile border. The existing Amadora and Benfica aerial
poses are unchanged. Reboleira includes a matched sequence at 120, 200
and 250 m above the sampled terrain.

The [720p proof](../../test/buildings/r41/) uses the worker-built High
geometry and the production material shaders in the existing native ANGLE
capture. Each side is 1280 × 720, with R38 on the left. The native proof
does not draw dynamic traffic or the browser client post-processing.

| Aerial pose | Roof pixels changing by over 20 luminance codes versus R38 |
|---|---:|
| Amadora, 120 m | 3,776 |
| Benfica, 120 m | 4,043 |
| Reboleira, 120 m | 4,158 |
| Reboleira, 200 m | 2,854 |
| Reboleira, 250 m | 2,771 |

Compared with the archived right-hand panels from the previous review at
the same two poses, 1,404 Amadora pixels and 1,343 Benfica pixels change by
more than 20 luminance codes. This compares the entire rendered frame.
The R38 control panels are identical for Amadora and differ in five pixels
for Benfica across the two runs. The new Rua de Macau street frame contains
3,915 pixels changing by more than 20 luminance codes versus R38.

The 2560 by 1440 ANGLE timing uses 120 frames for each control and
candidate. Draw counts are identical within each pair.

| Timing pose | Detail 2 p95, R38 to R41 (ms) | Detail 2 draws | Compact p95 delta (ms) | Compact draws |
|---|---:|---:|---:|---:|
| Rua Augusta | 5.4248 to 5.4224 | 83 | -0.0637 | 79 |
| Santa Catarina | 7.4786 to 7.4802 | 80 | -0.0012 | 75 |
| Amadora | 3.6073 to 3.2433 | 66 | +0.0044 | 60 |

The Round 39 roof tests passed 7 of 7 cases and the Round 41 tests
passed 5 of 5 cases with the historical snapshot environment cleared.
An earlier measurement before the stair housing's stain faces were
oriented outwards recorded a maximum detail 2 p95 increase of 0.3393 ms.
The final geometry measured a maximum detail 2 increase of 0.0016 ms.

The clean Buildings run covered 74 files and 525 cases with 523 passes,
zero failures and two optional historical snapshot skips. The five
`wave15.test.js` cases passed. GLES fragment compile/link times in
milliseconds were 669/29,718, 478/19,004, 376/18,621 and 372/21,477.
The test timeouts were unchanged. The serial Buildings run used the
per-file command and skip filter from Round 39, with both `W340_*`
and `PT1TO1_TEST_FACADE_REFERENCE` removed from the environment.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round41.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --roof-contrast --live-roofs --720p --proof 3,5,9,11,12,13
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --roof-contrast --profile 0,1,2
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs --round39 --roof-contrast --compact --profile 0,1,2
```

### Round 42 — Metropolitan apartment facades

The resident-stock route in the live worker also selects an upper-wall finish
for ordinary mainland apartment blocks of at least four storeys. Known dates
are bounded to 1960–1999; undated buildings reuse the existing seeded resident
era classification. The first era uses beige, muted blue, green or brown
pastilha as full coats or under-window bands. The second uses cream, ochre,
salmon, pale yellow and restrained greys. Porto's palette is cooler and its
new socles use grey masonry. Algarve paint is lighter. Authored wall materials
and colours, existing azulejo, protected buildings and historic-centre styles
retain their finishes.

The shared wall term varies paint across stair cores and storeys and adds
filtered ceramic joints, under-sill runoff, soft repaint areas, faded upper
storeys and basal damp. North-facing walls and older stock weather more
strongly. Detailed walls apply the new coat before the existing stone bases,
cladding, fascia and shaft paint. Their original wall RGB, substrate and
appearance words remain intact. The detailed path reuses its wall atlas;
the compact path carries the coat in its vertex RGB and packs the finish,
orientation and Porto socle bit into the existing window-grid word. Neither
path adds attributes, textures, triangles or batches.

Ten [review cameras](../../tools/qa/cameras/buildings-sample-r42.json) pair
street-level and 60 m above-ground views in Amadora, Odivelas, Benfica,
Ramalde and Faro. The absolute altitudes are checked against the v10 terrain
sampler. The native ANGLE [proof](../../test/buildings/r42/) uses the worker
and production building materials, with the archived Round 41 source as
control. The capture isolates the building scene and does not render traffic
or browser post-processing. The source archive reverses only the Round 42
edits to the working tree; unchanged dependencies are pinned to `a16eb0d`.
The Benfica street camera views OSM 155584283 from Rua Ernesto da Silva,
20.2 m from the wall, with at least 1.65 m of decoded lane clearance along
the sightline. The blue window-stack bands in Faro and the old ashlar base
in Odivelas remain visible. The 720p proof checks 952 pixels inside that
ashlar base, clear of the window surround, and records zero change there.
Every measured change in the ten frames belongs to the facade surface.

| Camera pair | Street pixels changing by over 20 luminance codes | Aerial pixels changing by over 20 |
|---|---:|---:|
| Amadora | 59,260 | 24,628 |
| Odivelas | 177,679 | 23,007 |
| Benfica | 13,000 | 34,030 |
| Ramalde | 6,305 | 2,652 |
| Faro | 1,951 | 1,983 |

| Sample cell | Detail 2 triangles / batches | Compact triangles / batches |
|---|---:|---:|
| Amadora | 18,396 / 4 | 5,915 / 3 |
| Odivelas | 17,920 / 4 | 6,630 / 3 |
| Benfica | 26,856 / 4 | 11,275 / 3 |
| Ramalde | 18,879 / 4 | 6,917 / 3 |
| Faro | 27,838 / 4 | 8,699 / 3 |

Each tile is unchanged in triangle count, batch count and buffer bytes with
the Round 42 finish on or off. An actual level-1 Amadora request exercises
16,520 affected compact vertices at the unmodified cost of 39,748 triangles,
three batches and 2,869,872 buffer bytes.

The 2560 × 1440 ANGLE timing paired 120 frame queries per version on the
RTX 5080. Candidate and control draw counts were identical in every pair.

| Timing pose | Detailed p95, R41 to R42 (ms) | Compact p95, R41 to R42 (ms) | Draws, detailed / compact |
|---|---:|---:|---:|
| Amadora, Rua de Macau | 3.0204 to 3.1568 | 0.1604 to 0.2940 | 54 / 50 |
| Amadora, 200 m | 2.1773 to 2.2872 | 0.0911 to 0.1044 | 51 / 46 |
| Benfica | 3.4143 to 3.4666 | 0.0702 to 0.0880 | 54 / 50 |
| Faro | 2.3377 to 2.5168 | 0.0844 to 0.0944 | 52 / 48 |
| Rua Augusta, 200 m | 4.4420 to 4.5683 | 0.0989 to 0.0976 | 58 / 56 |
| Ramalde | 2.3025 to 2.4135 | 0.0780 to 0.0903 | 57 / 54 |
| Santa Catarina, 200 m | 5.3628 to 5.4062 | 0.1251 to 0.1290 | 61 / 57 |

The largest increases were 0.1791 ms for detailed walls and 0.1336 ms for
compact walls, within the 0.4 ms p95 budget. The compact profile replays
the same worker tiles with detail 0 to isolate the compact shader.
The six Round 42 cases passed in a clean environment with no skips or
failures. The serial Buildings run covered 75 files and 531 cases, with
529 passes, no failures and two optional historical-snapshot skips.
The five GLES cases in `wave15.test.js` passed. Facade compile/link times
in milliseconds were 499/27,545, 425/25,829, 395/24,165 and 384/24,575.
The existing timeouts were unchanged. The dense and waterfront
benchmarks and the repository-wide suite were excluded.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round42.test.js
node --test --test-concurrency=1 test/buildings/wave15.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-facades --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-facades --live-roofs --profile 0,1,2,3,7,9,11
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-facades --live-roofs --compact --profile 0,1,2,3,7,9,11
```

### Round 43 — Suburban street surfaces

The approved Round 42 finish selection and colour bytes stay intact.
Resident-age eligible apartment facades now get soft, aperture-aligned
runoff approximately 1.1–2.9 m long, shadowed balcony fascias and darker
damp at the measured pavement. Orientation is carried in the sign of the
existing climate word, and the original climate magnitude is restored for
the other weathering functions. Damp is 0.51–1.00 m high and stronger on
north-facing walls. The extra treatment fades from 29 m, reaching zero
around 63–66 m. Window frames, glass, balcony rails and slabs mask the
streaks. The 112 mm pastilha joints have derivative-filtered coverage and
the resolved enamel lowers material roughness towards 0.39 without
introducing a texture or changing plaster roughness. The compact path
shares the new filtered joint but omits near-only gloss and runoff.

Existing stone bases, cladding and trim retain their original layering.
Plain eligible walls without a previous full-height socle get dark
masonry to first-floor height, and the existing entrance mask uses
aluminium mullions and cool glass. Tile commerce points bind to a single
road-facing wall of their containing building. Vacant shops, neighbouring
buildings, courtyards, protected walls and commercial points carried only
by their name are excluded. Pharmacy crosses are integral green panes,
the café awning is a shallow folded canvas, and slatted metal shutters
descend using the existing evening schedule. No new names or brands are
generated. The wall panels stand 48 mm forward of the host plane.

Up to sixteen storefronts per cell reuse the existing facade draw and
cost no more than six triangles each. Their vertices are appended after
the existing roof allocation, so the accepted roof budget cannot change.
Across the twelve camera cells the largest measured addition was
34 triangles, 5,440 transfer bytes and 0.185 percent. Each cell retains four
building batches. The two new review cells add 34 triangles for 15 shop
fronts in Odivelas and 28 for ten in Ramalde; both sites also have the
correct mapped shop type in the normal Level 0 detail-1 worker path.

The camera file keeps the ten approved poses and adds two 1.70 m street
poses, at Rua dos Bombeiros Voluntários, Odivelas, and Praça do Exército
Libertador, Ramalde. The new views target a mapped pharmacy and a mapped
café and pharmacy respectively. The native ANGLE replay compares the
production worker and shaders with the exact Round 42 building source
archive pinned in the test harness. The replay uses the native simplified
scene, without browser post-processing or dynamic traffic.

At 1280 × 720, the number of pixels with over 20 codes of luminance change
was:

| Pose | Street | 60 m above ground |
|---|---:|---:|
| Amadora | 19,597 | 858 |
| Odivelas | 23,867 | 3,127 |
| Benfica | 20,013 | 4,078 |
| Ramalde | 22,499 | 2,079 |
| Faro | 8,680 | 2,236 |
| Odivelas, Bombeiros | 21,769 | — |
| Ramalde, Exército Libertador | 4,427 | — |

No roof pixels changed in these captures. A 96-pixel patch below a sill on
the Odivelas street control changed from 159.769 to 124.333 luma codes.
An equal-area patch of the same paint next to the streak stayed at 159.513.
Both rectangles use top-left coordinates on each 1280-pixel panel,
`[138,473,150,481)` and `[218,473,230,481)`, with BT.709 RGB weights.
The images establish the combined finish and weathering change; they do not
isolate specular energy from reflected light and the diffuse tile grid.

The RTX 5080 ANGLE profiles pair 120 queries per version at 2560 × 1440.
The detailed path used the live tile worker request; the same tile geometry
routing was replayed at detail 0 to measure the compact material.

| Timing pose | Detailed p95, R42 to R43 (ms) | Compact p95, R42 to R43 (ms) | Draws, detailed / compact |
|---|---:|---:|---:|
| Amadora, Rua de Macau | 2.6843 to 2.7737 | 0.0779 to 0.2224 | 54 / 50 |
| Amadora, 200 m | 1.8738 to 1.9233 | 0.1058 to 0.2905 | 51 / 46 |
| Benfica | 2.9956 to 3.1071 | 0.1577 to 0.2826 | 54 / 50 |
| Rua Augusta, 200 m | 4.0838 to 4.0883 | 0.0973 to 0.1038 | 58 / 56 |
| Odivelas, Bombeiros | 1.6727 to 1.7329 | 0.2071 to 0.2205 | 43 / 40 |
| Santa Catarina, 200 m | 4.8796 to 4.9353 | 0.3783 to 0.1321 | 61 / 57 |
| Ramalde, Exército Libertador | 1.9981 to 2.0386 | 0.2042 to 0.1234 | 39 / 36 |

The maximum positive increases were 0.1115 ms for detail 2 and 0.1847 ms
for compact, below the 0.4 ms p95 budget. Draws match in every pair.

The clean sequential Buildings run covered 76 files and 536 unique
cases, with 534 passes, zero failures and two optional historical replays
skipped. Round 26's four cases passed after restoring its source contract.
Round 43 and Wave 15 each passed all five cases. The four measured GLES
fragment compile/link pairs were 414/38,014, 433/26,113, 463/27,773 and
450/28,491 ms. No timeout changed. The repository-wide suite and dense
and waterfront benchmarks were excluded.

```powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round43.test.js
node --test --test-concurrency=1 test/buildings/wave15.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-street --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-street --live-roofs --profile 0,1,2,3,7,13,14
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --suburban-street --live-roofs --compact --profile 0,1,2,3,7,13,14
```

### Round 44 — Regional apartment envelopes

Rounds 42–43 retain their metropolitan palettes, weathering and shopfront
selection. The dated 1960–1999 stock (and the existing deterministic era
inference for undated blocks) gains a separate set of regional palettes.
Ordinary rendered apartment blocks qualify from three storeys; the Alentejo
policy applies to three- and four-storey blocks without altering their
massing. Explicit material and colour, existing ceramic and ornament
words, specialist variants, historic fabric and landmarks keep their finish.
The same age weighting also drives street runoff on ordinary regional stock
whose existing wall colour remains protected.

| Style family | Wall and trim |
|---|---|
| Beiras and Trás-os-Montes | Cooler grey render, stone bases with filtered granite joints, stone corners and window trim |
| Alentejo | Whitewashed render with ochre or blue barras and floor bands, no new pastilha |
| Algarve | White and cream, stronger upper-floor bleach, shade under the existing balconies, retained southern terrace geometry and stone socles |
| Madeira | Warm lime and ochre render, warm stone base and corners, retained hillside massing |
| Azores | White render, dark basalt bases, corners and opening trim |

In the interior granite family, north-facing walls above 610 m gain a light
pavement-height winter residue. Its dry-season fade uses the engine's seasonal
uniform and the existing per-face orientation sign. It affects the base coat,
with no snow geometry, snow on doors or windows, or new roof treatment.
The compact path carries a regional family code in the existing uint16 bay
word and uses the same base palette and pigment bands. No new vertex buffers,
textures, batches or draw calls were introduced.

The [12 review cameras](../../tools/qa/cameras/buildings-sample-r44.json) use
1.7 m and 60 m above the v10 sampled terrain at Marzovelos (Viseu), Rua
Rainha Santa Isabel (Bragança), Malagueira (Évora), Rua 25 de Abril (Beja),
Alto do Quintão (Portimão), and São Martinho (Funchal). Every requested town
is checked in the decoded tiles, including the additional towns Guarda, Vila
Real, Elvas, Faro, Olhão and Ponta Delgada. The Bragança pair uses January and
faces a north-facing eligible block. The cameras in the other towns use June.

The [native ANGLE proof](../../test/buildings/r44/) uses the worker and the
production Building materials with a pinned snapshot of the approved Round 43
source. The simplified scene does not include dynamic traffic or browser
post-processing. For the compact profile the same decoded inputs run through
detail 0, and separately the real L1 worker path is asserted in the tests.
The comparisons retain the approved roof geometry and surface colours.

At 1280 × 720, the number of pixels with more than 20 codes of luminance
change was:

| Review town | Street | 60 m above ground |
|---|---:|---:|
| Viseu | 50,159 | 3,757 |
| Bragança | 23,801 | 3,111 |
| Évora | 10,236 | 1,077 |
| Beja | 22,484 | 3,977 |
| Portimão | 16,429 | 6,002 |
| Funchal | 15,449 | 1,914 |

All measured differences belong to the facade surface. Roof-pixel changes
are zero in the twelve paired frames. Geometry and transfer bytes are
unchanged against the pre-round source in all twelve camera anchor cells.

For the Bragança seasonal isolation, the same January sun, frame and
geometry were replayed with only the seasonal uniform changed to its
dry-season value. The Round 43 panel was bit-identical. Round 44 changed
5,099 pixels, of which 1,222 gained more than 4/255 luma. Mean gain in
the affected pixels was 2.718/255 and the maximum was 9.787/255. The
lower-frame bounds were x=659–974 and y=490–719, so the result is a soft
surface residue rather than an overall winter colour shift. See
[frost.json](../../test/buildings/r44/frost.json).

The RTX 5080 native ANGLE pass recorded 120 paired time queries per version
at 2560 × 1440. Every pair kept the same draw count.

| Timing pose | Detail 2 p95, R43 to R44 (ms) | Compact p95, R43 to R44 (ms) | Draws, detailed / compact |
|---|---:|---:|---:|
| Viseu | 2.6815 to 2.7857 | 0.0700 to 0.0727 | 46 / 46 |
| Bragança | 4.9414 to 5.1949 | 0.0757 to 0.0754 | 38 / 37 |
| Évora | 2.5939 to 2.7028 | 0.0681 to 0.0687 | 43 / 43 |
| Beja | 1.6968 to 1.7868 | 0.1130 to 0.1433 | 46 / 45 |
| Portimão | 2.1618 to 2.2131 | 0.0532 to 0.0529 | 37 / 33 |
| Funchal | 1.8450 to 1.9265 | 0.0625 to 0.0590 | 43 / 41 |
| Amadora, 200 m | 2.2339 to 2.3245 | 0.1035 to 0.1036 | 51 / 46 |
| Rua Augusta, 200 m | 4.4227 to 4.6244 | 0.1054 to 0.1066 | 58 / 56 |
| Santa Catarina, 200 m | 5.3601 to 5.5348 | 0.1338 to 0.1287 | 61 / 57 |

The largest p95 increases were 0.2535 ms in detail 2 (Bragança) and
0.0303 ms in the compact replay (Beja), below the 0.4 ms limit.

The serial clean Buildings run covered 77 files and 541 cases, with 539
passes, two optional historical controls skipped and no failures.
Round 44 and wave15 each passed all five cases. The native facade GLES
compile/link times in milliseconds were 448/30,480, 432/25,309,
437/23,311 and 421/23,771. Existing timeouts were unchanged. The
repository-wide suite and dense/waterfront benchmarks were excluded.

~~~powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/wave15.test.js
node --test --test-concurrency=1 test/buildings/round44.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-apartments --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-apartments --live-roofs --profile 0,1,2,3,5,7,9,11,13
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-apartments --live-roofs --compact --profile 0,1,2,3,5,7,9,11,13
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-apartments --live-roofs --summer-facades --720p --proof 5
~~~

### Round 45 — Bright coastal lime, stone and painted surrounds

The approved metropolitan build, shopfronts and roof treatments retain their
existing policy. The Algarve has the lightest generated apartment wall
palette. Its white and pale cream render replaces the previously generated
dark ashlar base, with narrow ochre or blue-grey wash bands. The roller,
blind and louver variants use warm off-whites, independently of the dark
glass. Explicit stone, painted colours, ceramic and specialist finishes
remain in their existing layers.

Eligible Alentejo apartment blocks use 14–20 cm ochre or blue opening
surrounds, with an occasional grey. Casings, sills, reveals and generated
frames use the same local materials without repainting the approved base
band. Viseu and the granite family use brighter cool-grey cantaria with a
stone base. The profile keeps the winter-weather rule, without changing
roof or facade geometry.

| Audit street | Regional finish |
|---|---|
| Leiria, Quinta de Santo António | Central coast creams and muted coastal pigments |
| Santarém, Vale de Estacas | Warm sand and limestone in the Tagus family |
| Castelo Branco, O Raposinho | Beira granite and a cool facade field |
| Setúbal, Bela Vista | Lower Sado cream and limestone |
| Aveiro, Forca | Central coast pale mineral and cool glazed tones |
| Braga, Picoto | Pale granite openings and stone socles |
| Guimarães | Minho stone and neutral mineral paint |

Castelo Branco and Setúbal are both broadly tagged as the Alentejo style in
the baked stock. Their CAOP municipality refines the new finish without
changing unrelated interpretation of that style word. If a level-one tile
omits CAOP, the existing urban anchors locate ordinary legacy style-15
blocks within 4.2 and 4.9 km respectively. This preserves the interior
granite and maritime limestone selection as the worker changes detail.
The low style mode and the compact bay word carry the override, with the
curtain bit reserved as before. No new attributes, materials or draw batches
are required.

The 13 [street poses](../../tools/qa/cameras/buildings-sample-r45.json)
include six unchanged Round 44 poses and seven new terrain-checked poses.
Native ANGLE samples use the existing production worker and shaders with
an exact pre-change Round 44 source snapshot as the control. The snapshots
omit client post-processing and dynamic traffic.

The rectangles in [colour-rois.json](../../test/buildings/r45/colour-rois.json)
use exclusive upper bounds and top-left coordinates in each 1280 × 720
panel. Rec.709 mean luma increased from 90.581 to 176.633 in the Portimão
former plinth patch and from 107.348 to 137.469 in the upper blind patch.
In Viseu the ground-floor window and cantaria crop increased from 72.656
to 79.550. At Beja the isolated ground-floor window has zero red pixels
against 977 in Round 44. The larger crop counts 16,561 versus 1,790 under
the rule R−G ≥ 18 and G−B < 27; it also includes adjacent balcony elements.
The approved ochre base is outside the opening crops and remains visible.

The baseline archive contains the full pre-edit Building source module set
and its SHA-256 is checked by the capture command. Native camera controls
for metropolitan contexts retain their existing draw counts. The review
keeps January in Bragança and June elsewhere.

The worker camera cells retain the same triangle counts, draw batches and
transfer bytes as their archived Round 44 controls. The compact working
tiles in Castelo Branco and Setúbal confirm their overrides independently
of municipal tags.

| 720p street pose | Pixels changing by more than 20 luma codes |
|---|---:|
| Viseu | 16,774 |
| Bragança | 115,340 |
| Évora | 11,116 |
| Beja | 31,314 |
| Portimão | 107,107 |
| Funchal | 0 |
| Leiria | 24,609 |
| Santarém | 11,436 |
| Castelo Branco | 90,341 |
| Setúbal | 730 |
| Aveiro | 38,932 |
| Braga | 104,384 |
| Guimarães | 13,764 |

All changes belong to the facade surface. Roof-pixel differences are zero,
with the Funchal control fully preserved. On the lower-contrast Setúbal
pose, the low blocks lose the repeating Alentejo ochre bands and retain the
separately authored blue trim on neighbouring houses.

| Timing pose | Detail 2 p95, R44 to R45 (ms) | Compact p95, R44 to R45 (ms) | Draws, detailed / compact |
|---|---:|---:|---:|
| Viseu | 3.0015 to 3.0569 | 0.1435 to 0.1784 | 46 / 46 |
| Beja | 2.0273 to 2.0540 | 0.2057 to 0.1972 | 46 / 45 |
| Portimão | 2.5188 to 2.3689 | 0.0536 to 0.0584 | 37 / 33 |
| Castelo Branco | 2.1101 to 2.0198 | 0.2210 to 0.2050 | 51 / 50 |
| Setúbal | 1.6416 to 1.6663 | 0.1723 to 0.1968 | 38 / 38 |
| Braga | 2.1853 to 2.3146 | 0.2228 to 0.2579 | 67 / 65 |
| Amadora, 200 m | 2.5093 to 2.4812 | 0.1365 to 0.1051 | 51 / 46 |
| Rua Augusta, 200 m | 4.9962 to 5.0998 | 0.1019 to 0.1050 | 58 / 56 |
| Santa Catarina, 200 m | 5.8707 to 6.0419 | 0.1426 to 0.1304 | 61 / 57 |

The RTX 5080 native ANGLE pass records 120 paired time queries per version
at 2560 × 1440. The worst p95 rises were 0.1712 ms in detail 2 and
0.0351 ms compact, within the 0.4 ms budget. Draws match in every pair.

The clean serial Buildings checks covered 78 files and 546 cases, with 544
passes, two optional historical replays skipped and zero failures. Round 45
and wave15 each passed all five cases. GLES facade compile/link times in
milliseconds were 571/34,883, 440/27,568, 464/25,597 and 463/27,072.
Timeouts remain as before. The repository-wide suite and dense/waterfront
benchmarks were excluded.

~~~powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/wave15.test.js
node --test --test-concurrency=1 test/buildings/round45.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-casings --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14,15
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-casings --live-roofs --profile 0,1,2,3,6,7,11,12,14
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-casings --live-roofs --compact --profile 0,1,2,3,6,7,11,12,14
~~~

### Round 46 — Regional finishes for ordinary houses

The v10 review found that detached and village homes already have regional
roof and stair geometry. The compact wall path could still flatten a granite
house, a painted monte and an Atlantic whitewashed house to similar walls.
Both wall paths now carry an ordinary-house finish code in the existing
facade payload. The shader uses metres and antialiased widths for base bands,
corner masonry, simple eave stripes and window casings. No extra mesh,
texture, sampler or draw call is required.

- **Minho and Douro** use granite plinths and casings on older houses, with
  dark green or timber shutters and stone balcony edges. The dated 1970–99
  two-storey detached stock can use a small ceramic grid, aluminium frames
  and a broad stone-clad ground floor. Where the source has no date, the
  existing appearance era and a deterministic share guide the choice.
- **Beiras and Trás-os-Montes** retain the granite and schist materials,
  slate or clay roofs, and the guarded exterior stair planner. The stone
  casing and shutter colours carry to distance. The Babé sample still has a
  checked open stone flight, while the Montesinho review shows a one-storey
  house and keeps its existing gable.
- **Alentejo and Algarve** use a fuller ochre or blue barra and compact
  apertures for the low montes. Algarve whitewash takes a coloured cap and
  rail line under the existing roof and platibanda massing. The existing
  rendered and lace-stack planners, terraces and roof tanks still determine
  the skyline.
- **Islands and Azeitão** show dark basalt corners and socos with white
  plaster in the Azores, and warm white to pale ochre in Madeira. The
  Azeitão review uses the existing Setúbal municipality mapping and a
  lime-plaster family. Heights, terrain placement and approved apartment
  treatments are unchanged. Bela Vista's social-housing colour fields
  remain a separate neighbourhood follow-up.

Landmark, heritage, historic-row, part, commercial and explicitly coloured
buildings are excluded. Explicit stone in granite/schist country retains its
substrate and baked colour. The regional house profile does not select on
camera, tile address or level. Seven town pairs use one street view at
1.7 m above sampled terrain and one 150 m line of sight to the same house.

The exact pre-edit Round 45 building sources are pinned in
`test/buildings/r46/round45-source.json.gz`. The real tile-worker test checks
positions, indices and buffer cost against that snapshot in seven level-zero
and seven level-one cells. The largest detailed cell was Moncarapacho
(12,774 triangles, 1,356,728 bytes, four batches). The largest compact cell
was Azeitão (16,515 triangles, 1,122,196 bytes, three batches). All cell
deltas were zero.

The 1280 × 720 native ANGLE readbacks use live worker buildings, simplified
terrain and road surfaces, and tree occluders. Counts below apply to the
whole frame and use a strict luminance difference greater than 20/255.
The low isolated monte occupies a small part of its 150 m frame.

| Review house | Street pixels | 150 m pixels |
|---|---:|---:|
| Feitosa, Ponte de Lima | 20,064 | 8,710 |
| Montesinho | 5,160 | 1,350 |
| Monte outside Évora | 9,893 | 418 |
| Moncarapacho | 62,816 | 14,284 |
| Brejos de Azeitão | 7,731 | 1,904 |
| Sete Cidades | 6,080 | 4,497 |
| Curral das Freiras | 21,061 | 10,961 |

Every changed pixel belongs to a facade. The published camera pairs and
metrics use the re-aimed Sete Cidades street pose, looking from the other
end of Caminho das Ruas toward the house, clear of the original near wall.

The RTX 5080 ANGLE profiles at 2560 × 1440 compare seven poses with 120
paired queries per version. The worst detailed increase was +0.2672 ms
p95 at Curral das Freiras (0.6870 to 0.9542 ms). The worst forced compact
increase was +0.0047 ms p95 at Rua Augusta (0.1006 to 0.1053 ms). Draw
counts matched in every pair. No new GPU texture bytes were allocated.

The clean serial Buildings checks ran 79 files and 550 cases, with 548
passes, two optional historical replays skipped and zero failures.
Round 46 passed four cases and wave15 passed five. GLES facade compile/link
times in milliseconds were 498/57,932, 489/40,724, 483/39,231 and
520/45,338. The repository-wide suite and dense/waterfront benchmarks
were excluded.

~~~powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round46.test.js
node --test --test-concurrency=1 test/buildings/wave15.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-homes --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14,15,16
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-homes --live-roofs --profile 0,1,2,3,6,9,16
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --regional-homes --live-roofs --compact --profile 0,1,2,3,6,9,16
~~~

### Round 47 — Bela Vista, village roofscapes and island street fronts

The Setúbal palette follows the six verified OSM housing footprints and
the surrounding residential slabs in the local Bairro Amarelo street
envelope. The v10 metadata identifies Bela Vista by its neighbourhood
label but omits residential tags on the large two-storey estate blocks.
The municipal rehabilitation boundary names Avenida da Bela Vista,
Avenida Francisco Fernandes, Rua do Moinho, Alameda do Pinheiro,
Rua Padre José Maria Nunes da Silva and Rua do Antigo Olival/Rua do Monte.
The implementation therefore uses a small geographic envelope, residential
forms and minimum bulk, with explicit colours and materials protected.
Ochre is the common field, with dusty pink, blue and green stair-core
panels. The source does not map each unit's actual paint, so the colour
assignments are deterministic procedural choices. The same profile
occupies existing words on the detailed and compact streams.

Municipal sources for the estate boundary and the colour-named groups:

- https://www.mun-setubal.pt/requalificacao-do-bairro-amarelo-na-bela-vista-lotes-1-2-3-e-4/
- https://www.mun-setubal.pt/wp-content/uploads/2024/11/RPDMS_A_AL21_Diagnostico-Bela-Vista.pdf#page=12

Ordinary clay roofs receive building-seeded tones from fresh clay to
weathered brown. Existing north/eave shader weathering and slope UVs
show ridge and lip contrast, while the compact roofs bake ridge tone and
north-facing moss into their existing vertex colours. Only untagged,
estimated, simple roofs can change the gable-to-hip choice. The regional
preferences favour gables in the north and the Azores, hips in Madeira and
the south. Transmontane roofs carry a minority of slate and grey sheets
alongside tiles, with the existing atlas for slate and a filtered sheet
course for fibre cement. Algarve flat decks take white and warm
off-white finishes. Existing roof paint and special roofs retain priority.

Compact roof fitting recovers a bounded share of small positive-rise
hipped/gabled roofs whose notched footprint made the simple fitter fall
back to a lid. It uses the sampled building's existing roof rise, preserves
its footprint and maximum height and leaves the roof in the packed flat
batch that it occupied previously. Landmark, historic and split buildings
are excluded from the new fallback. No additional attribute, texture or
draw group is needed. Positive-rise roofs retained as lids after the fitting
allowance keep their intended seeded tile or slate colour. At Feitosa, all
47 pitched-source owners that previously drew as flat now show varied
colours in the actual level-one worker. In the compact linear colour
stream, the mean roof luminance spans 18.2–85.5 bytes, compared with a
constant 95.8 before. The owner cell grows from 1,354 to 1,395 triangles
with the same three draw groups.

At street level the island-specific render takes priority over the general
house finish when available. It retains the stronger stepped basalt
corners, dark surrounds and socos in the Azores and green joinery with
pale lime or ochre in Madeira. The fallback Azores finish now has wider,
staggered quoins and deeper basalt tones. The fallback Madeira finish
adds green shutters. Existing sloped plots, island terrace work, Pico
stone houses and the Santana/império variants are kept.

The 16-camera set retains the 14 Round 46 poses and adds the Bela Vista
pedestrian courtyard and a steep 150 m Feitosa roof survey. The optional
Olhão replay uses the pre-existing Round 39 pose. Native ANGLE uses the
production tile worker and shader code, with simplified terrain, road
and vegetation occluders. The exact pre-edit working tree is pinned as
the Round 46 source archive in the proof directory.

The detailed 720p comparison finds 27,356 roof pixels above 20/255
luminance difference in the steep Feitosa view, 5,857 in Montesinho,
17,361 in Moncarapacho and 107,243 in Olhão. Bela Vista's courtyard
has 314,269 pixels above the same threshold, all on the facade.
The forced-compact comparison shows 40,102, 13,375, 33,453 and 3,091
roof pixels above the threshold in those four roof views, respectively.
Only three compact images are retained alongside the 17 detailed images.
At street level the respective total and roof-only counts are
15,605/10,043 in Sete Cidades and 24,279/833 in Curral das Freiras.
The black stone was already present on the main Sete Cidades house, so
the strongest change there is the roof and the facade change is smaller.
The additional real-v10 audit found fibre-cement finish on Boticas
footprints 1347412509 and 1347551074 and 55 slate roofs in the same cell.

The RTX 5080 ANGLE profiles use 2560 × 1440 and 120 queries per version
in the existing alternating ABBA order. All nine detailed and nine
compact comparisons used the same number of draw calls in both versions.
The first detailed pass had occasional multi-millisecond p95 spikes with
little change to p50 and is retained in `gpu-contended.json`. The complete
detailed set was rerun three times, with every pair retained in `gpu.json`.
The maximum median paired p95 increase was 0.2233 ms at Santa Catarina
(12.2482 to 12.4715 ms in that pair). Curral's median increase was
0.1186 ms, with a 4.6053 ms outlier among the three trials. The one-pass
forced-compact maximum increase was 0.0063 ms at Curral das Freiras
(0.0604 to 0.0667 ms).

The 34 measured worker requests retained their draw groups. Montesinho
L1 had the highest proportional triangle and transfer costs, 2,583 to
2,745 triangles (+6.27%) and 187,182 to 197,886 bytes (+5.72%).
Curral L1 had the largest absolute increases, 166 triangles and 13,692
bytes. Feitosa's steep L0 view retained 7,557 triangles and four groups.
The Bela Vista estate owner in L0 used 19,825 triangles versus 19,829
and four groups. In L1 it used 53,169 versus 55,309 and three groups.

Serial validation in a clean environment ran 80 building test files:
554 passes, two optional historical replays skipped and zero failures
across 556 cases. Round 47 passed all six cases and wave15 passed all five.
The four GLES facade compile/link measurements in milliseconds were
464/29,272, 500/31,267, 512/29,647 and 470/27,914. Timeouts remained
unchanged. The full repository suite and dense/waterfront benchmarks
were excluded.

~~~powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round47.test.js
node --test --test-concurrency=1 test/buildings/wave15.test.js
$filter = 'dense routed|dense Lisbon|regional chimneys use the roof batch|dense Baixa|waterfront|benchmark'
foreach ($file in (Get-ChildItem test/buildings -File | Where-Object Name -Match '(^index\.js$|\.test\.js$)')) {
  node --max-old-space-size=512 --test --test-concurrency=1 --test-skip-pattern=$filter $file.FullName
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --village-roofs --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --village-roofs --live-roofs --compact --720p --proof 4,6,8,10,14,16,17,18,19
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --village-roofs --live-roofs --profile 0,1,2,6,13,15,17,18,19
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --village-roofs --live-roofs --compact --profile 0,1,2,6,13,15,17,18,19
~~~
### Round 48 — Period street fronts

Ordinary old buildings on the surveyed streets now take a local frontage
treatment in the existing facade stream. Eligibility combines the established
residential archetypes and age data with compact historic street catchments in
Ovar, Aveiro, Bonfim/Ribeira, Graça/Alfama, Guimarães, Braga, Viseu, Ponte de
Lima, Tavira and Olhão. Explicit monuments, heritage records, landmarks,
building parts, civic fabric and known modern construction are excluded.
The historic flag itself is retained because the bake also uses it for
ordinary townhouses.

The plaster/ceramic mix is seeded by building ID and varies by district.
Recorded finishes retain priority. Ceramic variants retain the existing
atlas treatment and its filtered pattern. Eligible unrecorded tiled fields
reuse the existing azulejo flower and diamond pattern. The minority mix in
Alfama keeps the approved painted lime streets legible. Limestone or granite
frames, a cornice lip and its underside separate the facade field from the
openings and the roof. In the granite centres the patterned ashlar is seated
on the full ground storey. Upper-storey French doors extend to the sill with
wooden portadas and an iron rail and stone slab, while the entry leaves have
a glazed fanlight above their timber panels. Guimarães shares the masonry
ground storey and uses timber rails on a seeded share of its upper balconies.
The existing Minho and Porto projected rails retain their first-floor
coverage. Ordinary near fronts can project solid stone slabs on clear upper
bays using the existing roof batch, up to 216 additional triangles and 2.1%
of the tile's geometry. The reveal cut and the shader share the same upper
opening dimensions where existing relief is permitted.

Tavira and Olhão retain the existing unbroken white or coloured lime fields
and their masonry door cases. The new crown treatment reuses the Algarve
platibanda ornament and brings out the lip and shadow. Whitewashing only
brightens inferred coats, leaving recorded colours in place. The Tavira
review frontage, OSM 527370852, retains the existing three hipped tesoura
rooms at its surveyed eave and ridge. The compact rendering, existing roof
terraces and tile palette remain compatible with the approved R47.

References for the locality and architectural details:

- https://www.cm-ovar.pt/pt/menu/2880/azulejo.aspx
- https://redeazulejo.letras.ulisboa.pt/pesquisa-az/ficha.aspx?IPR=9254&id=1752&lang=PO&ns=204000
- https://www.cm-aveiro.pt/cmaveiro/uploads/document/file/10611/3_estcaraterizacaosistemaurbano_201911.pdf#page=92
- https://educapes.capes.gov.br/handle/10400.2/21018
- https://www.am-lisboa.pt/101000/1/005134%2C062016/index.htm
- https://www.visitguimaraes.travel/descobrir/lugares-imperdiveis/geo_artigo/rua-de-santa-maria
- https://cm-tavira.pt/site/wp-content/uploads/2021/04/Estudos-de-Caracterizacao-e-Diagnostico-da-Revisao-do-PDM-de-Tavira-%E2%80%93-Vol.-III.pdf#page=29

The paired resource under `test/buildings/r48` archives the exact pre-edit
Round 47 building sources (SHA-256
`aed67c0a839298c5ebbf0df13f2bc6f54e20a926762f9157e1383f5de04e25f8`).
The native ANGLE readbacks use live worker
geometry and the production shaders with simplified surroundings. The six
street poses are 1.7 m above decoded terrain. The existing Alfama and Olhão
poses are supplemental controls. The renderer and profile inputs allocate
no new texture or material batch.

The 720p native comparison counts pixels whose luminance changes by more
than 20/255 across the frame. The main changes occur on facade surfaces
and on the newly projected slab geometry. Current Tavira roof pixels are
identical in the chosen street view, because its three tesoura rooms had
already been fitted.

| View | Pixels above threshold | Frame share |
|---|---:|---:|
| Ovar, Alexandre Herculano | 169,740 | 18.42% |
| Aveiro, Beira Mar | 107,330 | 11.65% |
| Porto, Bonfim | 63,644 | 6.91% |
| Lisbon, Graça | 109,129 | 11.84% |
| Guimarães, Rainha Dona Maria II | 128,377 | 13.93% |
| Tavira, Almirante Cândido dos Reis | 12,072 | 1.31% |
| Olhão, Moinho da Barreta | 35,042 | 3.80% |
| Olhão, terrace roofs | 33,502 | 3.64% |
| Lisbon, Alfama São Miguel | 165,141 | 17.92% |

Ovar's sampled house has three projecting stone slabs. The Graça sample
neighbour 245171734 carries nine slabs across its three upper storeys,
and Bonfim's 1012048226 has four across two. The existing coloured lime
and jamb relief are visible in the Alfama comparison. The close Guimarães
view shows wood on the existing projected balconies while preserving the
street's open arcades.

The decoded-tile replay exercises the actual worker options for each street
and checks both the camera cell and the visible building's owner cell when
they differ. The largest observed geometry increase was 108 triangles in
Graça, from 32,918 to 33,026 (+0.328%). The largest attribute and index
buffer increase was 9,504 bytes. All compared cells retained four building
batches.

The 1440p forced-compact ABBA profile measured nine scenes at 120 queries
per version. Its maximum observed increase was +0.0357 ms p95 at Aveiro,
from 0.0687 to 0.1044 ms. All draw counts were identical.

The detailed shader uses the same facade texture set. The optical rail
replaces the generic and period rail calculations on rows it handles.
The new rail math runs inside its antialiasing support, the ashlar course
only at pavement level and the door infill only inside the aperture.
The first detailed measurement before these changes is retained as
`gpu-initial.json`. The first optimised series is retained as
`gpu-optimized-first.json`.

The detailed 1440p profile uses three alternating-order 120-query pairs
per view. The largest median increase across the six new streets was
+0.3220 ms at Ovar (9.7690 to 10.0910 ms p95). The other street medians
were +0.0205 ms at Aveiro, +0.1357 ms at Bonfim, +0.2820 ms at Graça,
+0.1841 ms at Guimarães and +0.0467 ms at Tavira. The legacy Rua Augusta
200 m control measured +0.7079 ms across the first three pairs and
+0.3812 ms across the identical repeat. The median of all six pairs
was +0.3822 ms. Both sets of raw control values are retained. The other
two legacy controls, Amadora and Santa Catarina, measured −0.3069 and
−0.0632 ms respectively. All nine detailed scenes kept the same draw
counts, from 34 to 66 draws.

On the RTX 5080 via ANGLE D3D11, the primary detailed profile reported
499 ms to compile and 81.612 s to link the Round 47 facade. The paired
candidate took 600 ms to compile and 107.523 s to link. On the focused
repeat these were 531 ms and 86.027 s against 685 ms and 52.634 s,
respectively. These cold-link times are separate from steady-state p95.

All 81 building test files ran individually in a clean environment.
Of 562 cases, 560 passed and two optional historical comparisons were
skipped, with no failures. Round 48 passed six of six, and Wave 15
passed five of five. A focused six-file repeat after the shader
optimisations passed all 28 cases. The final Wave 15 GLES facade
compile/link timings were 468/38,176, 592/44,833, 539/43,741 and
519/37,416 ms, with the original timeouts.

~~~powershell
Remove-Item Env:W340_* -ErrorAction SilentlyContinue
Remove-Item Env:PT1TO1_TEST_FACADE_REFERENCE -ErrorAction SilentlyContinue
node --test --test-concurrency=1 test/buildings/round48.test.js
node --test --test-concurrency=1 test/buildings/wave15.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --historic-streets --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --historic-streets --live-roofs --compact --profile 0,1,2,3,4,5,6,7,8
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --historic-streets --live-roofs --profile 0,1,2,3,4,5,6,7,8
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --historic-streets --live-roofs --profile 0
~~~

### Bela Vista architect rework

The Bairro Amarelo comparison uses the unchanged R47 street pose and a
150 m oblique view, about 90 m above the local terrain. The source tile
`0/0/-126/-248` has seven estate footprints with only `building=yes`.
Their heights are estimated and their decoded `facadeColor` is -1.
The Setúbal municipality describes the blocks as three storeys in its
[Bairro Amarelo renovation notice](https://www.mun-setubal.pt/requalificacao-do-bairro-amarelo-na-bela-vista-lotes-1-2-3-e-4/).
Render three storeys where at least 6.9 m fits below the existing eave.
Explicit levels and source roof and footprint geometry take priority.

The game assigns the colours where OSM has no paint data. The old
full-façade saturation is replaced with muted cores, balcony fronts and
light plaster with modest colour variation between lots. Existing source
paint stays the wall colour when it is available. Ground-floor door and
stair glazing align with the façade divisions. Estores vary by floor and
bay. The sill edges, localized rain streaks and dark socle sit in the
shared detailed and compact façade response. Projecting canopies and
balcony slabs with opaque metal rails sit in the existing roof batches
on clear faces. Detect party walls before extruding. The visible 40.1 m
front has three physical canopies and three 0.76 m balcony slabs.

The sandy court should be routed to Ground. Nine samples between the
camera and 14 m ahead are `LC.RESIDENTIAL` (4) both before and after the
ground-surface resolver. No beach or sand polygon covers the court.
Seven samples have a pavement override weight of zero and two nearest
the building strips have weight 255. Dense settlement suppresses the
yard inference, exposing generic residential substrate `0xa39b88` and
the ground shader's generic grain and slope/rock modulation. The native
building comparison simplifies the court and cannot validate the ground
material seen in the architect's real-client capture.

The frozen R48 source replay gives 19,825 → 21,691 triangles and four
draw groups for the level-zero cell (+9.41% triangles, +8.88% bytes).
The compact parent gives 53,169 → 55,125 triangles and three draw groups
(+3.68% triangles, +2.59% bytes). The R47 cap remains green against R46.
Round 48's historic profiles and fixtures remain independent of this
estate profile.

The 1280 × 720 native ANGLE/D3D11 worker pairs changed by more than
20 luma levels at 289,452 pixels at street level (31.41% of the frame)
and 23,261 pixels in the oblique view (2.52%). The street image has three
window rows on the principal wing, visible guards and entrance canopies,
and stronger shadow relief. The darker socle reads along the pavement.
The roof silhouette is largely unchanged and the balcony hardware is
subtle in the air view. Each PNG shows the R48 source replay on the left
and the revision on the right. The companion JSON records surface masks
and exact counts.

The detailed 2560 × 1440 ANGLE profile uses the middle delta from three
paired trials of 120 queries each. Draw counts match in all five views.
The largest median regression is +0.1219 ms p95 on Rua Augusta.
Bela Vista street measures 8.5246 → 1.1653 ms p95 and the oblique
view 6.2862 → 1.9871 ms p95 for the selected pairs. One oblique trial
regressed by +5.3888 ms p95 while all three oblique p50s improved.
The report retains the three pairs to show that run-to-run tail variance.

The compact capture has one paired trial of 120 queries per case.
The maximum delta is +0.0042 ms p95 on Bela Vista street. The oblique
view changes by −0.0036 ms p95. All five draw counts match R48.

Reproduction commands for the repository root in an environment without
`W340_*` variables.

```powershell
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --bela-vista-rework --live-roofs --720p --proof 3,4
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --bela-vista-rework --live-roofs --profile 0,1,2,3,4
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --bela-vista-rework --live-roofs --profile --compact 0,1,2,3,4
node --test test/buildings/round49.test.js
```

The original Wave 15 Porto case also timed out when replaying frozen R48
sources. Three full-façade fixtures draw kind 1 exclusively, but their
setup sent the entire façade program to both slots and the native helper
eagerly compiled both. The unused kind 2 slot now links a minimal shader.
The real façade and assertions stay the same, as does the separate
real-glass fixture. The timeouts are unchanged.

The clean serial Buildings run covered 82 files individually. It passed
566 tests with two optional skips and no failures. The full repository
suite and dense performance checks were excluded. The final Wave 15
rerun passed all five cases. ANGLE linked the façade in 69.572 s for
the pattern probe, 77.010 s for Porto, 111.191 s for Évora and 64.908 s
for the roller-shutter probe. The unused glass slots linked in 2 ms.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/wave15.test.js
```

### Round 50 – Bela Vista and historic street review

The rejected real-client street image already contains two narrow balcony
edges with dark rails and thin canopy edges. Their small single-row
silhouettes and low contrast in shadow make them easy to miss. The
relief now uses 1.24 m-deep slabs, up to 2.84 m in width, with 0.66 m
painted fronts, dark metal rails and tapered end returns. An alternating
balcony appears on the second floor in selected lots. Clear entrances
receive 1.12 m projections and a distinct surround. Taller stair glazing,
brighter adjustable shutters and broader shaded sills reinforce the
relief in both facade paths. The occupied footprint and roof elevation
follow the mapped envelopes.

The two dominant courtyard relations, 5718709 and 5718710, have only
`building=yes` in the source. Their decoded gables are estimated, as are
the adjacent untagged residential strips. The estate uses muted gravel
and membrane tones under low parapets on this stock, preserves explicit
roof data and excludes the tagged school. The compact tile omits the
inner courtyard rings, so the very large low footprint still qualifies
for the same grey treatment using its retained area and location. The
simulation selects the colours where OSM has no paint data. The sampled
court remains residential ground under Ground ownership.

The unchanged review poses are in
`tools/qa/cameras/buildings-sample-r49.json`. The real-client capture
attempt stopped before Chromium launch because the stock Windows
isolated-launch guard received `Win32_Process: Access denied`. See
`test/buildings/r50/real-before/summary.json` for the failed attempt.
The supplied rejected captures establish the behaviour in the real
client. Fresh verification uses the native worker and shader replay
with simplified terrain. Real-client verification remains pending.

The R48 replay cell counts at High quality are 19,825 to 21,769
triangles in `0/0/-126/-248` (+9.81%, four draw groups) and 53,169 to
56,179 in `0/1/-32/-62` (+5.66%, three draw groups). The latter
includes the oversized courtyard shell with its neutral deck. Authored
roof colour and explicit pitch protection are checked in both source
and compact cells. The southern view owners record 10,035 to 9,915
triangles in `0/0/-126/-249` (four draw groups) and 7,529 to 7,609 in
`0/1/-32/-63` (three draw groups). Tests confirm a neutral
recessed deck and the flat roof batch for both untagged courtyard
relations at both levels, plus physical slabs on two upper floors
of the street-facing 40 m edge.

The new 720p street replay shows the pink balcony fronts as broad
panels, dark guards at the slab edges, off-white eaves and canopies,
and doors with pale surrounds. From 150 m, the two large perimeter
roofs and nearby estate strips are neutral grey with light edges.
Against the archived R48 source, 322,043 street pixels (34.94%) and
202,902 aerial pixels (22.02%) change by more than 20 luminance levels.
Comparing the candidate half of the published R49 native pairs with
the candidate half of the new R50 pairs at the same poses gives
115,716 street pixels (12.56%) and 192,536 aerial pixels (20.89%) above
the same threshold. The source baselines and the two independent
comparisons are identified separately.

The 1440p detailed profile uses three alternating samples of 120 GPU
queries per variant for each of the seven views. The largest median
increase is +0.2178 ms at Amadora. Aveiro and Graça measure −0.4220
and −0.0917 ms. The Bela Vista street and aerial medians are −9.0954
and −6.6722 ms against the frozen R48 source, matching 35 draws at
street level and reducing the detailed aerial count from 32 to 31.
One aerial trial reports +6.1975 ms p95 and all three aerial p50
values improve. All trial summaries are retained. The first detailed
profile completed its GPU queries and printed the raw values before
an exact-equality assertion rejected the reduced count. Those values
were recorded in `gpu.json`. The Round 50 runner now permits a draw
reduction and retains the exact-equality assertion for earlier rounds.

At compact detail the largest increase across the seven views is
+0.0758 ms p95 at Santa Catarina. The two Bela Vista views measure
+0.0077 and −0.0070 ms. Compact draw counts match in all seven cases.
See `test/buildings/r50-estate/gpu-compact.json` for the individual
120-query pairs.

#### Historic streets

The historic review retains the four original street poses and adds
an 8.5 m oblique view of the Largo da Oliveira arcade. The previously
blank Sobrado rear is divided into shaded door and shop bays in the
existing facade draw, under the timber soffit. Aveiro and Graça use
deterministic open, half-closed and shut leaves with white, green and
timber variants and occasional curtains. Ovar uses a 0.14 m blue glaze
and grout grid with a far fade.

Native worker ANGLE before/after pairs show changes above 20 luminance
levels at 8,495 pixels in Ovar, 69,825 in Aveiro, 75,260 in Graça,
82,296 at the original Guimarães pose and 85,863 in the close arcade
view. See `test/buildings/r50-historic`. Round 48 passed 7/7 in a clean
environment. The Guimarães owner stayed at four groups with 96 added
triangles against the R47 replay.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/round48.test.js
node --test --test-concurrency=1 test/buildings/round49.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --historic-review --live-roofs --720p --proof 3,4,5,6,7
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --estate-review --live-roofs --720p --proof 3,4
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --estate-review --live-roofs --profile 0,1,2,3,4,5,6
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --estate-review --live-roofs --profile --compact 0,1,2,3,4,5,6
```

The clean sequential Buildings run covered 82 files, with 568 cases
passed, two optional skips and no failures. The focused Wave 15 and
Round 49 repeat passed all ten cases. Facade compile/link timings in
Wave 15 were 624/41,767, 585/40,592, 597/40,608 and 566/38,596 ms.
The existing timeouts remain in effect. The full repository suite and
dense performance benchmarks were excluded.

### Round 51 – Bela Vista facade and physical window reveals

The supplied Round 50 client capture showed the broader cores, new
parapets, canopies and a few small balconies. The regular wall openings
still had nearly uniform contrast. The detailed Bela Vista shader
brightens the unpainted render, shows white sills and fitted roller
boxes, separates three roller states and adds rain streaks below the
sills. Louvred rollers and window shapes remain deterministic by bay
and storey. The living-room wing uses taller, wider apertures, with the
first opening reaching the balcony slab. Its coloured bands stack
vertically across all habitable upper floors of clear, eligible wings.
An occasional service bay carries the existing resident AC condenser.
Explicit source paint and the accepted grey courtyard roof rule remain
in place. Compact geometry and the compact facade appearance use the
previous shape and shading.

The combined worker budget comparison uses the frozen Round 50 source
archive at `test/buildings/r51/round50-source.json.gz`. The Round 47
and Round 49 historical Bela Vista budget assertions retain their old
controls and compare them with the approved Round 50 estate. The new
comparison measures current production output against Round 50.

| Bela Vista cell | R50 triangles | R51 triangles | Draw groups |
|---|---:|---:|---:|
| `0/0/-126/-248` | 21,769 | 22,247 | 4 -> 4 |
| `0/0/-126/-249` | 9,915 | 9,915 | 4 -> 4 |
| `0/1/-32/-62` | 56,179 | 56,179 | 3 -> 3 |
| `0/1/-32/-63` | 7,609 | 7,609 | 3 -> 3 |

The street owner grows by 478 triangles (2.20%) for both tasks
combined. Forty-four of them are due to physical reveals. Up to one
condenser may sit on each eligible frontage of at least 24 m. The
worker test requires a unit on the photographed wall.

New paired images use the production tile worker and native ANGLE.
The street and 150 m control come from `buildings-sample-r49.json`.
The other poses are the seven street cameras in
`buildings-sample-r43.json`. The comparison omits the full game
lighting and terrain compositor. The Windows process-discovery guard
still prevents an isolated browser launch on this host. Real-client
verification of this round remains pending.

The final paired proof includes the existing Render window-depth hook.
It shows two long, coloured balcony bands on the photographed wing,
more distinct roller positions, pale sills and rain streaks. A small
condenser is visible left of the lower band. The strongest nearby
reveal differences in the other poses are on the Amadora and Odivelas
frontages. The new neutral return plaster reads as depth rather than
a saturated frame. This Faro pose has no visible pixel difference.

| 720p pose | Pixels differing by more than 20 luminance levels |
|---|---:|
| Bela Vista street | 24,846 |
| Bela Vista 150 m | 6,245 |
| Amadora Macau | 16,986 |
| Odivelas facade | 8,761 |
| Benfica facade | 3,380 |
| Ramalde facade | 2,582 |
| Faro Alto Rodes | 0 |
| Odivelas Bombeiros | 1,142 |
| Ramalde café | 1,097 |

Original pairs, comparison JSON and profiles are in
`test/buildings/r51`. Run with a clean environment from the repository
root.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/round49.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --near-window-review --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --near-window-review --live-roofs --profile 0,1,2,3,5,6
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --near-window-review --live-roofs --profile --compact 0,1,2,3,5,6
```

The 1440p detailed profile uses the median delta across three pairs of
120 GPU queries. Amadora at 200 m had the largest median increase,
+0.1252 ms (7.5386 to 7.6638 ms). Bela Vista street changed by
+0.0325 ms (0.7980 to 0.8305 ms), with 35 draws in both measurements.
Odivelas street had a +0.0998 ms median increase and one +0.4415 ms
trial. The compact profile ran one 120-query pair per view. Its largest
p95 increase was +0.1829 ms on Rua de Macau (0.0775 to 0.2604 ms),
with nearly identical p50 (0.0663 to 0.0665 ms). Bela Vista compact
changed by +0.0004 ms p95 (0.0583 to 0.0587 ms). Every scripted view
preserved its draw count.

The final clean, file-by-file Buildings run covered 83 files. It
passed 570 cases, with two optional skips and no failures. The focused
Round 49 and Wave 15 repeat passed all ten cases, with facade
compile/link times of 569/37,032, 612/34,183, 553/39,610 and
561/34,811 ms for the four Wave 15 probes. The five Workers files
passed all 21 cases after excluding the dense benchmark. The runs
cleared the `W340_*` environment variables. The full repository suite
was excluded.

#### Physical window reveals

The starter pass reuses the existing aperture tessellation and
`bld.facade` batch. It operates on selected ordinary upper service
windows and stair sashes of modern apartment blocks and Bela Vista,
avoiding moving loggia enclosures and balcony doors. The visible wall is
cut around each rectangular opening. Its shader-driven frame and glass
move 0.18 m behind the original wall plane. Both vertical jambs, the
downward-facing head and the sill connect the sash to the outside edge.
The existing landmark, part, underground and party-wall guards still
apply. The same compact worker buffers are emitted with the starter
option off or on.

The 60 m cut is horizontal distance from the aperture centre to the eye
attached to the L0 build request. Loading an entry from the current cache
keeps that entry's original build-time selection; the window plan itself
does not invalidate the tile as the player walks. The unchanged ranked
tile allowance pays for the new openings by allocating the existing
facade triangle budget, so a net change may be smaller than the sum of
the new cuts.

| Street owner | Triangles, starter off | Triangles, starter on | New physical apertures |
|---|---:|---:|---:|
| Amadora `0/0/-187/-197` | 18,430 | 18,586 | 22 |
| Odivelas `0/0/-178/-189` | 17,922 | 18,036 | 14 |
| Benfica `0/0/-182/-198` | 26,890 | 27,062 | 30 |
| Ramalde `0/0/-82/325` | 18,887 | 18,877 | 14 |
| Faro `0/0/36/-574` | 27,882 | 27,896 | 5 |
| Bombeiros `0/0/-178/-190` | 25,138 | 25,102 | 35 |
| Ramalde café `0/0/-81/325` | 21,683 | 21,781 | 16 |
| Bela Vista `0/0/-126/-248` | 22,203 | 22,247 | 23 |

The table compares the same Round 51 worker with the starter pass on and
off. All eight cells retain four draw groups. The worker test checks
packed vertices in the facade actually used by the renderer, confirms
the inset plane and both jamb and head normals, and checks that no
front-facing outer triangle covers each aperture centre.

The original street poses were also replayed with neighbouring tiles
available to the production worker, against the frozen Round 50
source. This comparison includes all Round 51 changes. The two
comparisons may differ when the party-wall or facade budget selects a
different set of openings with more neighbours.

| Street owner | R50 triangles | R51 triangles | Draw groups |
|---|---:|---:|---:|
| Amadora `0/0/-187/-197` | 18,430 | 18,586 | 4 -> 4 |
| Odivelas `0/0/-178/-189` | 17,948 | 18,062 | 4 -> 4 |
| Benfica `0/0/-182/-198` | 26,890 | 27,062 | 4 -> 4 |
| Ramalde `0/0/-82/325` | 18,893 | 18,881 | 4 -> 4 |
| Faro `0/0/36/-574` | 27,882 | 27,896 | 4 -> 4 |
| Bombeiros `0/0/-178/-190` | 25,136 | 25,100 | 4 -> 4 |
| Ramalde café `0/0/-81/325` | 21,685 | 21,783 | 4 -> 4 |
| Bela Vista `0/0/-126/-248` | 21,769 | 22,247 | 4 -> 4 |

Packed attributes, indices and colours matched byte for byte in the
seven unique compact owners inspected. Direct worker-module validation
passed 21 cases across five files in a clean environment. The dense
Baixa performance check was excluded.

Render handoff for the architect: in the `gather` block in
`client/render/window-depth.js`, replace `(profileWord & 16384) == 0`
with `(profileWord & (16384 | 32768)) == 0` in the
`renderWindowMask` expression. This explicitly zeroes the analytic
shadow/reveal weight on both a physical sash (`RELIEF_BACK`, 16384)
and a physical return (`RELIEF_SOLID`, 32768). Today the sash is already
excluded and the solid-return shader exits before the gather, so this is
a defensive coordination guard. Uncut windows keep their current
analytic strength and distance fade. Buildings does not edit Render.

### Round 52 – Tile-owned complete window reveals

The accepted Bela Vista finishes remain in place. The physical sash and
18 cm returns use the existing facade draw and Render hook. The worker now
enables window plans on every non-low L0 request, including requests with
an absent eye or a large load distance. The aperture planner makes the same
choice at all eye positions and survives tile cache reuse while walking.
Compact output is byte-identical to Round 51 in the audited parents.

The allocation is atomic per facade. A selected modern apartment facade
gets all ordinary apertures in its first two residential storeys. The mixed
entrance, retail and garage level stays on its separate path. Other ordinary
fronts use the lowest four storeys and Bela Vista uses its ordinary window
and stair aperture pattern. Loggia enclosures, curved apertures, protected
parts and unsafe edges are outside the ordinary window plan. A coplanar
second extrusion that would cover an aperture disqualifies the whole face.
The stable allocation uses street access and setbacks, footprint geometry
and spatial distribution across the tile. The remaining triangle allowance
can reject a whole face, without breaking apart its planned storeys.
The original Amorosa salmon facade is outside the selected allocation and
therefore consistently flat in the new near mesh, including the two sashes
that had been selected at load time by Round 51.

The additional camera is exactly 40 m north along Avenida Professor Doutor
Augusto Abreu Lopes, on its continuation as OSM way 1008788461.
The same L0 tile is visible at both poses. The added camera is 1.7 m above
the sampled terrain. Four unobstructed sash-centre rays on OSM building
1361433135 fall at 47.9–58.7 m from the added pose and 86.9–98.4 m from
the original load eye. Both native renders use that original eye for the
worker request. Their image pose still moves 40 m, so the baseline replays
the stale cached selection instead of silently rebuilding it at the new
camera. The camera coordinates are in
`tools/qa/cameras/buildings-sample-r52.json`.

Figures below compare the actual high-quality L0 worker owners with
their baked neighbours and the frozen Round 51 source replay.
Four draw groups are used in each cell before and after the change.

| Street owner | Round 51 triangles | Round 52 triangles | Delta |
|---|---:|---:|---:|
| Amadora `0/0/-187/-197` | 18,586 | 18,807 | +221 |
| Odivelas `0/0/-178/-189` | 18,062 | 18,816 | +754 |
| Benfica `0/0/-182/-198` | 27,062 | 27,260 | +198 |
| Ramalde `0/0/-82/325` | 18,881 | 19,115 | +234 |
| Faro `0/0/36/-574` | 27,896 | 28,116 | +220 |
| Odivelas Bombeiros `0/0/-178/-190` | 25,100 | 25,342 | +242 |
| Ramalde café `0/0/-81/325` | 21,783 | 22,029 | +246 |
| Bela Vista `0/0/-126/-248` | 22,247 | 22,398 | +151 |

The eight owner cells contain 1,006 physical apertures across 116 whole
facade plans. The largest increase is 754 triangles (+4.175%) in Odivelas.
The worker tests compare plans at the original and moved eyes and with an
absent eye at an 800 m load distance. They validate the plane, head and
jamb cut at the first and last opening per selected front, check that the
callback emitted its complete plan, and compare the compact buffers to
Round 51. The browser process-discovery guard still prevents live-client
capture here. Visual proof is the native worker and Render-hook replay.

The same transfer test includes two owners without supplied neighbours.
Évora's rural owner goes from 1,124 to 826 triangles and 149,742 to
102,174 bytes. The Guimarães historic owner goes from 22,470 to 23,620
triangles and 2,201,674 to 2,385,354 bytes. Both retain their previous
draw counts. The final Round 52 file passes 3/3 tests in a clean shell.
The affected historical checks pass 5/5 in Round 27, 6/6 in Round 31,
6/6 in Round 47 and 7/7 in Round 48.

The original Amorosa image no longer shows the isolated dark pair on the
salmon facade. The allocator keeps that facade entirely flat and spends
the cell budget on other complete fronts, including the terraced
facade across the same avenue visible from the shifted camera. The added
jamb lines there are subtle at 720p. Across the whole shifted frame,
2,053 pixels differ and 230 exceed 20 luminance levels. Bela Vista's
balconies and colour bands remain visible; the grouped opening contrast
changes by more than 20 levels in 3,893 pixels. The Faro replay is
effectively unchanged (six differing pixels, none above 20 levels).

On the RTX 5080 with ANGLE/D3D11 at 2560×1440, the detailed replay used
the median of three paired runs with 120 GPU queries per version per run.
All six view medians are within the +0.4 ms p95 budget, with equal draws.

| Profile view | Round 51 p95 (ms) | Round 52 p95 (ms) | Delta (ms) | Draws |
|---|---:|---:|---:|---:|
| Amadora | 10.4685 | 10.2639 | −0.2046 | 54 |
| Rua Augusta | 14.4171 | 14.3378 | −0.0793 | 58 |
| Amorosa, 40 m further | 8.4548 | 8.5628 | +0.1080 | 41 |
| Amorosa, original | 11.1960 | 11.0326 | −0.1634 | 54 |
| Santa Catarina | 19.4720 | 19.0737 | −0.3983 | 61 |
| Bela Vista | 3.2064 | 3.4697 | +0.2633 | 35 |

Individual runs spread above and below the view medians, including a
+1.9520 ms run at shifted Amorosa. The paired results and all replicates
are recorded in `test/buildings/r52/gpu.json`.

The compact replay retained all draw counts and byte-identical mesh
buffers. The single 120-query paired run gave p95 deltas ranging from
−3.6237 ms (Amadora) to +0.4704 ms (Rua Augusta). Rua Augusta's p50
shifted by +0.0007 ms, consistent with the variability in the unchanged
control. The raw compact timings remain in
`test/buildings/r52/gpu-compact.json`.

The clean serial sweep of 83 Buildings test files finished with 569
passes, two optional skips and two unresolved timeouts. Wave 15 passed
two of its five cases on the first attempt. The focused retry recovered
Évora (facade shader compile 1,540 ms, link 108,325 ms). The facade
strips and historic Porto cases repeated `spawnSync powershell ETIMEDOUT`.
All 21 tests in the five directly affected Workers files passed. Existing
timeouts were used throughout, and the repository-wide suite and dense
benchmarks were excluded.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/near-window-reveals.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --whole-facade-review --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --whole-facade-review --live-roofs --profile 0,1,3,5,6,12
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --whole-facade-review --live-roofs --profile --compact 0,1,3,5,6,12
```

### Round 53 – Dedicated window-reveal allowance

The L0 worker requests physical openings at every quality. The existing
facade grammar uses building tags to generate opening sizes and positions
on every storey, including glazed ground-floor doors and shops. Enclosed
loggias and openings narrower or shorter than 40 cm stay on their existing
paths. A cover test keeps the
wall solid where a second coplanar surface would fill the cut. Structural
aperture recipes are independent of the camera position used for the load;
the existing radius still controls separate decorative placement.

The wall is cut into planar panels. Each physical opening has four return
quads and one backing quad 18 cm behind the wall, using the existing facade
batch, painted frame and glass. Ground cuts follow the facade's sash profile
so their contours sit inside the existing surrounds. No additional material
pass is used.

The allocator counts the previous ranked reveal cost and adds a separate
allowance of 15% of the reconstructed Round 52 L0 base. The report lists the
reclaimed and dedicated amounts separately. If all lowest bands fit, it
removes complete upper storeys from the highest first. In cells where even
the lowest openings do not fit, it keeps complete visible facade bands and
spreads them among public corridors and across the tile perimeter. This
fallback can trim a building's lower floors on some faces. A fixture with
one isolated tiny shell confirms that a strict percentage limit can leave
too little allowance to buy even the first four returns.

Amorosa illustrates the gap between complete coverage and the percentage
limit. Its 11,562 eligible openings need at least 92,496 triangles for
the four return quads alone. The extra 15% allows 2,822 triangles in the
18,816-triangle Round 52 owner. The backing planes and wall cuts increase the
cost further. Trimmed floors keep the existing facade material response.

The renderer proof uses production tile selection, the tile worker, the
existing Render window-depth hook and the local native ANGLE/D3D11 renderer.
It uses the frozen Round 52 Buildings source as the historical worker
builder. The native harness renders simplified terrain and street furniture,
so these pairs are evidence from the geometry path and do not replace a
visual review in the complete client.

The standalone `tools/qa/cameras/buildings-sample-r53.json` preserves the old
review poses including the 40 m move on the Amorosa avenue. The Graça eye
looks obliquely from OSM footway 1189814231 at the glazed facade of historic
row -3314804, 12.34 m away. The original ground and aerial Bela Vista eyes
are retained. The additional eye on the pavement of OSM road 525961834
faces the ordinary ground and upper openings of building 384409353 from
18.10 m. Both added street eyes are 1.7 m above sampled terrain.

The final native 720p rerun reproduced all 17 PNGs byte for byte. The
Amorosa pink wall has shaded returns inside the original surrounds on the
ground and first two upper rows (12,581 pixels changed by more than 20
luminance levels across the frame). Quinta Nova shows thin returns around
the stair and open bays (1,974 pixels). The eye 40 m along the avenue shows
subtle changes, with 1,173 marked pixels in the frame and 47 in the more
distant central facade crop. The camera test independently locates newly
recessed aperture centres beyond the former load-eye ring. Graça shows
recessed tall openings and shadowed shop thresholds (31,295 pixels).
The original Bela Vista street view is unchanged. The added pavement view
shows jamb and threshold shading at the entrances (3,884 pixels), while
the matched roofscape's differences are slight (220 pixels at 150 m).
Benfica was unchanged in the native frame. Ramalde's first view had no
pixels over the twenty-level threshold. The paired frames, native crops
and raw pixel metrics are in `test/buildings/r53/`.

Each sampled owner retained its four building draw groups. All ten
exhausted complete-coverage capacity and used the public-corridor fallback.
The audit counted eight covered apertures in the Bela Vista owner.

| L0 owner | R52 triangles | R53 triangles | Delta | Eligible apertures | Physical | Buildings trimmed |
|---|---:|---:|---:|---:|---:|---:|
| Amadora `0/0/-187/-197` | 18,807 | 19,462 | +3.48% | 10,731 | 198 | 175 |
| Amorosa `0/0/-178/-189` | 18,816 | 19,466 | +3.45% | 11,562 | 205 | 180 |
| Benfica `0/0/-182/-198` | 27,260 | 29,604 | +8.60% | 17,978 | 273 | 413 |
| Ramalde `0/0/-82/325` | 19,115 | 20,093 | +5.12% | 15,341 | 204 | 201 |
| Faro `0/0/36/-574` | 28,116 | 30,268 | +7.65% | 14,078 | 280 | 333 |
| Odivelas Bombeiros `0/0/-178/-190` | 25,342 | 27,400 | +8.12% | 17,536 | 257 | 408 |
| Ramalde Café `0/0/-81/325` | 22,029 | 23,649 | +7.35% | 15,422 | 226 | 180 |
| Bela Vista `0/0/-126/-248` | 22,398 | 24,171 | +7.92% | 9,605 | 243 | 146 |
| Graça `0/0/-170/-206` | 33,086 | 36,156 | +9.28% | 22,037 | 355 | 537 |
| Quinta Nova courtyard `0/0/-186/-197` | 19,400 | 20,352 | +4.91% | 10,106 | 204 | 230 |

The RTX 5080 ANGLE/D3D11 replay ran at 2560×1440 with three paired
repeats and 120 queries per build in each repeat. Each table row is the
median paired p95 difference, using the baseline and candidate values
from that repeat. Frame draw counts were identical in every pair. The
largest individual increase was 0.3161 ms. The raw trials are in
`test/buildings/r53/gpu.json`.

| Profile view | R52 p95 (ms) | R53 p95 (ms) | Delta (ms) | Draws |
|---|---:|---:|---:|---:|
| Amadora | 3.4986 | 3.5706 | +0.0720 | 54 |
| Amorosa | 3.6907 | 4.0042 | +0.3135 | 54 |
| Benfica | 3.9839 | 4.0057 | +0.0218 | 54 |
| Ramalde | 2.6130 | 2.6036 | −0.0094 | 57 |
| Faro | 2.7581 | 2.7138 | −0.0443 | 52 |
| Odivelas Bombeiros | 2.3306 | 2.4034 | +0.0728 | 43 |
| Ramalde Café | 2.9634 | 2.7724 | −0.1910 | 39 |
| Bela Vista | 0.6443 | 0.6752 | +0.0309 | 35 |

The focused serial run covers 13 Buildings files (79 passes) and the
five directly affected Workers files (22 passes) with no `W340_*`
environment settings. Existing timeouts remain unchanged. The full suite
and dense and waterfront benchmarks were excluded.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/near-window-reveals.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --all-window-review --live-roofs --720p --proof 3,4,5,6,7,8,9,10,11,12,13,14
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --all-window-review --live-roofs --profile 3,5,6,7,8,9,10,11
```

### Round 54 – Geometry budgets by quality tier

The reference is the Buildings source at the end of Round 53. Low and
Medium are compared with the same quality's frozen geometry. The High
and Ultra ceilings use two and four times the reference High capacity,
while compact and far LODs retain their previous mesh path.

The shared engine budget helper determines the tier additions. The L0
street pass places projecting balcony slabs with open rails, cornices
and string courses, roof edges with gutters, and framed doors with
steps where terrain provides support. It writes into existing batches.
The physical and optical recesses use the existing window layout. The
selective physical work reaches upper storeys on continuous fronts.
Ordinary apertures that cannot fit the geometric ceiling retain the
deeper shader panel where the facade path supports it. The analytical
return is a visual approximation. For scale, Amorosa's 11,562 eligible
Round 53 openings would cost 92,496 triangles for four returns alone,
before rebuilding the enclosing wall or adding glazed backs. That is
above even four times the entire Round 53 High owner of 19,466 triangles.
The estate's dedicated Bela Vista shader retains its existing pane inset
where the allocator has no physical cut. Ultra now uses the approved
High structural facade recipe before adding its extra geometry, so some
large visual changes from the previous Ultra concern glazing and finishes.

The camera list in `tools/qa/cameras/buildings-sample-r54.json` contains
all fourteen street poses from Rounds 43, 48, and 49 in their original
order. The 720p pairs and 1440p profiles go under
`test/buildings/r54/high/` and `test/buildings/r54/ultra/`. Each compares
the current Buildings worker with the frozen source at the same quality,
using production LOD selection and the existing window-depth Render
hook. The left panel is Round 53 and the right panel is Round 54.
ANGLE measures the entire captured frame's draws, including the
harness's simplified ground and street furniture. It does not measure a
complete client frame with all game layers.

At street level the Amorosa pair shows dark heads and side returns on the
upper rows of the pink block. The projecting slab and black guard on the
nearest tiled facade in Bonfim are visible in High. In Ultra, more of the
green-shutter block farther up the street receives such details. In
Aveiro the corner balcony separates from the wall. Tavira's corner
shows a dark roof underside and a small doorstep. The tested view into
Bela Vista has no change at High and only a small one at Ultra. The
final Faro pairs at both tiers retain ivory opening edges around
shutters and preserve the blue elsewhere in the regional facade palette.

The native profiles use three paired runs of 120 GPU queries for each
quality and view at 2560×1440. Each candidate sample is checked against
the High (11 ms) or Ultra (16.6 ms) limit. The paired draw count is
checked independently of the time limit.

All fourteen cameras met both ceilings. The highest individual p95 was
7.2457 ms at High and 6.8593 ms at Ultra, both in Guimarães. Median
paired p95 there was 7.2596 → 7.1245 ms at High and 7.0338 → 6.8514 ms
at Ultra. The largest observed paired increases were 0.7373 and
0.9516 ms, both in Aveiro. Each native frame kept its Round 53 draw
count in every sample (34–65 draws depending on the camera). The
per-camera data and all repeats are in the tier folders' `gpu.json`.

The fourteen reviewed L0 owner meshes kept their four draw groups.
The largest total triangle ratio versus Round 53 High was about
1.775× at High and 3.563× at Ultra, both in Aveiro (24,365 → 43,237
and 86,823 triangles). Amorosa goes from 19,466 triangles at Round 53
High to 28,374 at Round 54 High and 47,456 at Ultra. The physically
recessed opening counts on that owner are 718 and 1,885 of 11,562.
Across the fourteen owners they are 14,876 and 41,602.

| Geometry added in the fourteen L0 owners | High triangles | Ultra triangles |
|---|---:|---:|
| Slabs and rails | 5,466 | 19,062 |
| Eaves and gutters | 4,260 | 13,000 |
| Frames and steps | 3,090 | 9,950 |
| Cornices and string courses | 6,170 | 13,520 |

The clean serial run covered 23 Buildings files with 129 passes and one
pre-existing failure. The Round 39 minimum of five antennas on two
Amadora roofs is unmet in both the frozen Round 53 control and new
source (three and four antennas, same sequences on both). The threshold
was retained. The live reveal file passes 19/19 and the quality-tier
file passes 3/3. The targeted checks preserve the previous byte streams
on Low and Medium, plus compact and far streams on both higher tiers.
No full suite or dense benchmark was run.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/quality-tiers.test.js
$views = '3,4,5,6,7,8,9,10,11,12,13,14,15,16'
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --quality-tier-review --live-roofs --720p --proof $views
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --quality-tier-review --live-roofs --profile $views
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --quality-tier-review --live-roofs --ultra --720p --proof $views
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --quality-tier-review --live-roofs --ultra --profile $views
```

### Round 55 – Complete L0 facade coverage

`client/buildings/quality-budgets.js` exports the Buildings-only
`scaleBuildingBudget` override. It uses the shared engine table as a
starting point and expands only the High or Ultra L0 aperture allowance
to the measured demand of the requested facade set. The per-cell
multiplier is demand-driven. Low and Medium use the existing reduced
allocation and the compact and far streams retain their previous geometry.

High requests every storey of road-exposed facades and every facade of
the mapped Bela Vista estate. Ultra requests every eligible opening.
Only projected overlaps with a separate opaque wall are excluded from
emission after admission, recorded separately from unsupported styles in
the coverage report. Each requested aperture has a cut wall, four returns
and a glazed backing where there is sufficient clearance. The blocker
index localizes these hidden-wall checks before geometry emission.
Completed apertures retain the existing merged building draws.

At Bela Vista, deeper 1.62 m balcony slabs and 1.52 m entrance canopies
have closed side faces and downward-facing coloured soffits wherever
the existing footprint has room for the projection. The original street
view includes the ordinary windows and narrower stair-core apertures.
The structural check projects 52 physical aperture centres on the
photographed building, with 36 ordinary windows, eight stair-core
windows and eight doors, in both High and Ultra.

Measured whole-cell triangle multipliers are relative to the Round 53
High cell, the same denominator used by the shared tier rule in Round 54.
These are actual geometry ratios, separate from the aperture allocator's
shell-based allowance multiplier.

| Audit owner | High cell ratio | Ultra cell ratio | High aperture allowance ratio | Ultra aperture allowance ratio |
| --- | ---: | ---: | ---: | ---: |
| Amadora | 8.466× | 9.329× | 17.355× | 19.163× |
| Amorosa | 9.194× | 9.897× | 18.925× | 20.341× |
| Porto Bonfim | 6.057× | 7.407× | 9.933× | 12.248× |
| Guimarães | 9.948× | 11.593× | 13.583× | 15.511× |
| Tavira | 5.277× | 5.893× | 9.409× | 10.446× |
| Bela Vista | 6.121× | 7.081× | 7.758× | 8.953× |

Amorosa emits 178,968 triangles and all 10,746 requested High apertures,
and 192,658 triangles and all 11,562 eligible Ultra apertures, with four
draw groups in each build. Larger cells use more of the allocation to
fund all their eligible floor rows.

Before the final small balcony priority adjustment, across all 14 reviewed
owners, the Round 54 High control totals 560,534
triangles. Round 55 High totals 2,985,354 triangles, a 5.326× weighted
increase over that control (individual ratios 3.513× in Tavira to 7.230×
in Aveiro). Of 206,283 model-eligible openings, 177,996 face streets or
belong to the estate and are requested. The worker emits 177,575 of them;
421 are covered by another wall. Ultra totals 3,472,331 triangles, 6.195×
weighted against the same Round 54 High control (3.924× in Tavira to
8.451× in Ramalde). It requests all 208,778 model-eligible openings and
emits 208,283, with 495 covered by another wall. The peak one-owner
transfer is 50,198,678 bytes in High (Aveiro) and 54,972,148 bytes in
Ultra (Graça). Every owner retains four draw groups.

The native ANGLE replay compares frozen Round 54 with the current worker
at the same quality, reusing the 14 street cameras from Rounds 43, 48 and
49. Both sides include production-selected L0 tiles through the complete
quality-dependent radius, conservatively culled against a padded horizontal
frustum, and L1 backgrounds within 2048 m. Neighbour-only tiles provide
worker context without issuing a draw. Packet creation and comparison
stream tile batches to disk to bound memory. This harness includes
simplified terrain and street furniture rather than all client systems.

Each paired 2560×1440 profile ran three repetitions with 120 GPU queries
per version. The table shows the median-delta pair and the largest
candidate p95 across its three repetitions. All 84 paired samples have
unchanged draw counts. The highest candidate p95 is 7.7905 ms in High
(Graça, 11 ms limit) and 12.8520 ms in Ultra (Ramalde Café, 16.6 ms
limit). Raw measurements are in `test/buildings/r55/high/gpu.json` and
`test/buildings/r55/ultra/gpu.json`.

| View | High R54 → R55 p95 (ms) | High peak (ms) | High draws | Ultra R54 → R55 p95 (ms) | Ultra peak (ms) | Ultra draws |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Amadora | 4.2345 → 5.2213 | 5.2213 | 105 | 4.9127 → 7.2469 | 7.2857 | 165 |
| Amorosa | 4.8653 → 6.5120 | 6.5646 | 105 | 5.0162 → 6.7446 | 6.8204 | 105 |
| Benfica | 4.7456 → 6.4875 | 6.5442 | 97 | 5.4322 → 7.2686 | 7.2812 | 126 |
| Ramalde | 3.0663 → 3.9116 | 3.9193 | 80 | 5.3110 → 8.8372 | 8.8549 | 181 |
| Faro | 3.7233 → 6.1016 | 6.1016 | 115 | 4.2625 → 6.6362 | 6.6482 | 140 |
| Odivelas Bombeiros | 3.0314 → 4.5283 | 4.5986 | 108 | 3.6237 → 5.5074 | 5.5918 | 120 |
| Ramalde Café | 3.3642 → 5.4618 | 5.4727 | 92 | 7.4197 → 12.7825 | 12.8520 | 188 |
| Ovar | 5.0506 → 5.9206 | 5.9206 | 106 | 5.7741 → 6.4306 | 6.4306 | 110 |
| Aveiro | 4.2477 → 4.3849 | 4.4099 | 87 | 4.5973 → 4.5339 | 5.6332 | 121 |
| Porto Bonfim | 2.8285 → 4.5660 | 4.5660 | 102 | 3.3346 → 5.1574 | 5.2683 | 105 |
| Graça | 4.6380 → 7.7326 | 7.7905 | 100 | 5.5193 → 8.4011 | 8.4069 | 117 |
| Guimarães | 7.5172 → 6.0711 | 6.0809 | 81 | 7.8557 → 7.6856 | 7.9320 | 165 |
| Tavira | 1.7082 → 2.1692 | 2.3070 | 97 | 1.9157 → 2.4365 | 2.5963 | 99 |
| Bela Vista | 1.0382 → 2.4766 | 2.4814 | 104 | 1.5953 → 2.9757 | 2.9757 | 130 |

In the original Bela Vista camera, the 720p High comparison shows
side returns on the pink stair cores, deeper slabs with dark soffits
and thicker entrance canopies. 17,367 pixels exceed the 20-luminance
difference threshold (1.88% of the frame). Amorosa keeps the already
recessed pink wall and extends visible depth to the cream neighbour and
ground storefronts. Benfica shows shaded returns along the tall windows
and lower granite-clad frontage. The tall Graça windows and the
ochre/blue openings in Tavira read more deeply inside their surrounds.
The nearest tiled Bonfim balcony was visible in the earlier 450 m
comparison. Expanding the physical aperture set gave other eligible
slabs precedence, so the final allocator gives an existing first-floor
French balcony extra priority if its short wall segment belongs to a
longer gable-split frontage. This uses the same quota and the same draw
group. The Bonfim regression assertion requires a real slab and rail in
the existing tiled roof group from the camera owner's worker output, with
34 triangles in High and 44 in Ultra. Final 720p rerenders show the slab
and rail in both tiers. The comparison crop places High above Ultra, with
the Round 54 reference on the left and the final build on the right.

The full 14-view table above measures the complete-opening build before
that small balcony-priority adjustment. The paired follow-up measures
Bonfim and Bela Vista in both tiers, the worst High camera (Graça) and
the worst Ultra camera (Ramalde Café) on the final source. Some Ground,
Props and Landscape assets changed in the shared workspace between
these runs, which can change draws even in the frozen Buildings side.
Paired draw equality is therefore checked within each run. The two
`gpu-before-balcony-priority.json` files preserve the original full pass.

| Final-source follow-up | High peak (ms) / unchanged draws | Ultra peak (ms) / unchanged draws |
| --- | ---: | ---: |
| Bonfim | 3.9182 / 105 | 4.3114 / 105 |
| Bela Vista | 7.2414 / 106 | 5.8692 / 130 |
| Graça | 6.8960 / 100 | — |
| Ramalde Café | — | 11.3373 / 189 |

The conservative maxima across the full and focused runs are still
7.7905 ms in High and 12.8520 ms in Ultra. The final focused profiles
replace their corresponding entries in `gpu.json`.

The serial Buildings test pass covered 23 files with 129 passes and the
same pre-existing antenna-bank shortfall as Round 54. Test runs kept all
existing timeouts and skipped the full suite and dense benchmarks.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/quality-tiers.test.js
node --test --test-concurrency=1 test/buildings/near-window-reveals.test.js
node --test --test-concurrency=1 test/buildings/round49.test.js
$batches = @('3,4,5,6,7,8,9','10,11,12,13,14,15,16')
foreach ($views in $batches) {
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --profile $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --ultra --profile $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --720p --proof $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --ultra --720p --proof $views
}
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --profile 12,13,16
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --ultra --profile 9,12,16
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --720p --proof 12
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --complete-opening-review --live-roofs --ultra --720p --proof 12
```

### Round 56 – World-space facade finishes

High and Ultra evaluate render relief and patina in metre-scale facade coordinates.
The fine grain fades as the pixel footprint grows. Soft trowel variation is local;
water trails start at opening edges, slabs and the roof line, and the pavement
band is measured from the building base. At Bela Vista, the existing panel colours,
shadows and openings still come from the approved geometry. The post-war finish
used in Quinta Nova also gives the window metal and concrete edges more contrast.
Low and Medium keep the Round 55 shader and texture path.

The existing material-array sampler stays at 4× anisotropy, growing from
256² to 512² per layer on High and 1024² on Ultra. Including every mip, its seven
RGBA8 layers occupy 2,446,668, 9,786,700 and 39,146,828 bytes respectively.
The stock ceramic library re-rasterises from its existing patterns at 128²,
256² or 512² per layer, using 3,145,680, 12,582,864 or 50,331,600 bytes
for its 36 RGBA8 layers and their mip chains. Custom ceramic sources keep
their original pixels. The material tests compare Low/Medium packed bytes
against frozen Round 55, check the stock ceramic reraster path and anisotropy,
verify unchanged sampler names and binding, exercise live quality changes, and
compare actual tile vertex/index/attribute packets on Quinta Nova and Bela Vista
at all four quality tiers.

The paired ANGLE replay uses the same 14 street poses as Round 55 and runs
frozen Round 55 and Round 56 material programs on identical geometry with their
respective packed arrays enabled. It renders a padded live tile-worker frustum
with ground and simplified surroundings and does not execute the entire game
engine. This pass exercises the packed stone and plaster textures on the GPU;
stock ceramic density is verified through the separate Canvas-contract test.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --test --test-concurrency=1 test/buildings/street-surface-quality.test.js
$batches = @('3,4,5,6,7,8,9','10,11,12,13,14,15,16')
foreach ($views in $batches) {
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --street-surface-review --live-roofs --profile $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --street-surface-review --live-roofs --ultra --profile $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --street-surface-review --live-roofs --720p --proof $views
  node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --street-surface-review --live-roofs --ultra --720p --proof $views
}
```

At 2560x1440 on ANGLE D3D11 (RTX 5080), every pose ran three paired samples
of 120 frames per version. The table shows p95 in milliseconds from the sample
with the median paired difference, followed by the unchanged draw count.

| Camera | High R55 -> R56 / calls | Ultra R55 -> R56 / calls |
| --- | ---: | ---: |
| Amadora, Quinta Nova | 6.86 -> 6.56 / 106 | 6.57 -> 6.55 / 166 |
| Odivelas, Amorosa | 8.79 -> 8.83 / 106 | 6.11 -> 6.11 / 106 |
| Benfica | 8.07 -> 8.14 / 98 | 6.49 -> 6.52 / 127 |
| Porto, Ramalde | 4.31 -> 4.16 / 81 | 7.80 -> 7.79 / 182 |
| Faro, Alto Rodes | 8.12 -> 7.76 / 117 | 5.82 -> 5.82 / 142 |
| Odivelas, Bombeiros | 4.54 -> 5.08 / 108 | 4.91 -> 4.90 / 120 |
| Porto, Ramalde café | 5.13 -> 5.08 / 93 | 11.30 -> 11.32 / 189 |
| Ovar | 5.28 -> 5.32 / 110 | 5.37 -> 5.43 / 110 |
| Aveiro | 3.90 -> 3.92 / 87 | 3.92 -> 3.97 / 121 |
| Porto, Bonfim | 3.91 -> 3.92 / 105 | 4.31 -> 4.30 / 105 |
| Lisboa, Graça | 6.92 -> 6.91 / 100 | 7.14 -> 7.19 / 115 |
| Guimarães | 5.54 -> 5.59 / 82 | 6.91 -> 7.01 / 165 |
| Tavira | 1.80 -> 1.81 / 99 | 1.96 -> 1.98 / 99 |
| Setúbal, Bela Vista | 2.07 -> 2.11 / 106 | 2.42 -> 2.47 / 130 |

The maximum candidate p95 across every sample was 10.1112 ms on High (Faro,
R55 10.8663 ms in the same trial) and 11.3216 ms on Ultra (Ramalde café,
R55 11.2948 ms in the same trial). All 28 paired views kept their draw counts.
Raw results are in `test/buildings/r56/{high,ultra}/gpu.json`.

The serial targeted test runs passed 86 checks across 19 files with no
`W340_*` environment variables. Existing timeouts stayed in place. The complete
repository suite and dense benchmarks were outside this pass.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
$files = @(26,27,28,29,30,31,32,33,34,36,37,38,42,43,49 | ForEach-Object { "round$_.test.js" })
$files += @('wave6.test.js','quality-tiers.test.js','suburban-belts.test.js','street-surface-quality.test.js')
foreach ($file in $files) {
  node --test --test-concurrency=1 "test/buildings/$file"
  if ($LASTEXITCODE -ne 0) { throw "Failed $file" }
}
```

The 1280x720-per-side comparisons put R55 at left and R56 at right. In
Amorosa the broad dark marks break down to restrained streaks under the sills;
the plain pink patch's 5th-to-95th percentile luma span falls from 14 to 4 of
255, and the under-sill span falls from 55 to 31 on High. In Bela Vista the
pink cores, balcony undersides and reveals remain legible. The white wall gains fine
variation (plain-patch span 0 to 3) and the heavy streak below the upper sill
softens (span 14 to 2). In Quinta Nova the court remains in shade, but the
slab patch gains contrast (mean luma 100.37 to 119.60 of 255), and the slimmer
mullions are distinct against the glass. The Graça render keeps its colours
and shutters, and the Bonfim railing and slab keep their silhouettes. The
Amorosa and Quinta Nova patch measurements are effectively identical in Ultra
at this framing. Patch rectangles and sample counts are in the tier's `readback.json`.

### Round 57 - Roofscape on High and Ultra

The pitched pass uses the existing roof streams for overlapping ridge and hip
caps and projecting eave courses. Southern styles get two or three courses.
A packed roof finish word selects Marseille or canal clay, tile firing tones
and wetter north-facing pitches. Compact roofs reproduce the metre-space
tile pattern from the roof plane, within the L1 allowance. Skylights, dormers
and regional capped stacks use the existing roof mesh and placement checks.
Authored roof finishes and protected models retain their existing handling.

The flat pass uses a folded coping along the existing mitred parapets.
Apartment roofs get an oriented deck finish with bitumen laps, patches or
gravel. Ordinary southern and island terraces get soft mineral variation
across the lime-coloured surface. The existing
resident fittings run first, followed by a separate tier budget for stairs,
lift rooms, tanks, dishes, antennas, AC, drains and southern solar heaters.
The Bela Vista estate gets the same palette and deck silhouette as before
with the added roof detail. Low and Medium use the earlier geometry and
material path. The current material batches and sampler names are retained.

The four cameras in `tools/qa/cameras/buildings-sample-r57.json` reuse the
approved flight poses. Heights are absolute in the camera file. The Bela Vista
label is the original view range, and its camera is 89.97 m above sampled terrain.

| Camera | Absolute height (m) | Height above terrain (m) |
| --- | ---: | ---: |
| Setubal, Bela Vista | 136.71 | 89.97 |
| Lisboa, Alfama | 147.98 | 110.00 |
| Porto, Ribeira | 109.00 | 105.00 |
| Olhao | 88.39 | 82.00 |

The paired ANGLE readback independently builds R56 and R57 geometry through
the live tile-worker entry point. The R56 control is the frozen 82-module
archive at `test/buildings/r57/round56-source.json.gz`. The two sides share
the terrain fixture, frustum and sun. Roof surfaces use the production shaders,
with simplified surroundings and lighting in the native renderer. GPU timings
measure this full native frame at 2560x1440. The comparison PNGs show R56
on the left and R57 on the right, with each side downsampled to 1280x720.

Bela Vista's courtyard wings show a pale coping line, membrane laps and
small tonal repairs. Stair housings, tanks, dark collectors and thin antenna
masts break up the roof silhouettes. Alfama's near orange roofs show tile
courses, hips and ridges. Ribeira has local darker patches on northern
pitches, with sharper courses and eaves. Olhao retains light terraces with
subtle mineral patches and pale coping. Dark collectors and tanks stay
distinct, and the lap lines are confined to the modern apartment decks.

The mineral finish was introduced after the first pass made the small
white terraces look striped. The live deck audit counted 17,047 High
and 16,822 Ultra mineral vertices in the Olhao tile frustum and 398 and
435 in the wider Bela Vista frustum. Alfama and Ribeira both had zero.
Both tier captures and profiles were repeated after the adjustment.

At 2560x1440 on ANGLE D3D11 (RTX 5080), every pose ran three paired
samples of 120 frames per version. The table shows the p95 in milliseconds
from the sample with the median paired difference, then the unchanged
frame draw count.

| Camera | High R56 -> R57 / draws | Ultra R56 -> R57 / draws |
| --- | ---: | ---: |
| Bela Vista | 3.6821 -> 3.8128 / 104 | 4.0982 -> 4.3039 / 103 |
| Alfama | 5.4957 -> 5.5820 / 73 | 6.7956 -> 6.9031 / 73 |
| Ribeira | 3.7815 -> 3.8067 / 59 | 6.3526 -> 6.6670 / 59 |
| Olhao | 5.3798 -> 5.4104 / 50 | 5.5759 -> 5.6064 / 49 |

Across all individual samples, the worst p95 values were 5.5820 ms
on High (Alfama, paired R56 5.4957 ms) and 7.1577 ms on Ultra
(Olhao, paired R56 7.5124 ms), below the 11 and 16.6 ms ceilings.

| Camera | High roof triangles R56 -> R57 | Ultra roof triangles R56 -> R57 | Roof pixels changing >20 luma, High / Ultra |
| --- | ---: | ---: | ---: |
| Bela Vista | 225750 -> 520797 | 229696 -> 772685 | 7.06% / 7.70% |
| Alfama | 155129 -> 380319 | 162168 -> 473031 | 4.03% / 4.17% |
| Ribeira | 203345 -> 294780 | 205303 -> 335418 | 7.37% / 7.56% |
| Olhao | 147472 -> 250537 | 149476 -> 305058 | 7.08% / 7.01% |

Triangle totals count all submitted roof material batches in the padded
frustum at each pose. Pixel shares cover positions classified as a roof
in either frame at 1440p. The eight captures, raw GPU trials, triangle
groups, pixel readbacks and mineral audits are in
`test/buildings/r57/{high,ultra}/`.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roofscape-review --deck-audit 0,1,2,3
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roofscape-review --ultra --deck-audit 0,1,2,3
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roofscape-review --profile --proof 0,1,2,3
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roofscape-review --ultra --profile --proof 0,1,2,3
```

Serial targeted tests passed 77 checks across 14 files, with no environment
snapshot variables or skips. The frozen controls keep the historical rooftop
and aperture tests comparable. The active worker tests also check reduced-tier
buffers, compact non-roof buffers, exact L2 buffers and draw groups.

```powershell
Get-ChildItem Env:W340_* | Remove-Item
$files = @('roof-paint','roof-flight','round34','round41','street-surface-quality','quality-tiers',
  'near-window-reveals','roofscape-quality','round49','pitched-roof-detail','roofscape',
  'regional-roofscapes','flat-roofs','round39')
foreach ($file in $files) {
  node --test --test-concurrency=1 "test/buildings/$file.test.js"
  if ($LASTEXITCODE -ne 0) { throw "Failed $file" }
}
```

### Round 58 - Roof patina, aerial equipment and Olhao terraces

Historic-core pitched roofs (Lisboa Baixa/Alfama/Bairro Alto, Porto) carry a
separate finish code range. Their clay is desaturated and darkened by roof age,
with a per-building hue shift of at most about two percent, replaced-tile
patches on roughly one roof in eleven, and grey lichen and soot on the northern
damp styles. Modern interlocking tile keeps the earlier colouring. The finish
word keeps six seed bits below the historic bit, so the two slope flags and the
tile-family bit are unchanged.

Flat apartment decks mix toward a lighter membrane grey with stronger lap and
stagger lines, darker repaired seams and the existing gravel flag. Bela Vista
estate blocks get a darker coping edge as a shadow line, larger and taller
antennas, hex tanks, wider solar collectors with frame ribs, stair housings with
doors and a plinth, and more tanks on the largest blocks. Olhao terraces add
contra-mirantes with stairs, laundry lines and planters, plus a warmer coping.

Every addition stays in the existing `bld.roof.flat` and `bld.roof.tile`
streams. Low and Medium keep the Round 57 path: the paired builds are
byte-identical for the Olhao fixture at all three detail levels. A stepped upper
level on every Olhao terrace was dropped because it pushed three tiles past
their submitted-mesh threshold, raising the Olhao frame from 50 to 53 draws.
The frame draw counts are asserted equal by `--roof-patina-review`.

The r58 readback uses the four Round 57 cameras plus the Bela Vista estate
street pose, with the frozen Round 57 source at `test/buildings/r58/round57-source.json.gz`.
High-tier captures, profiles and readbacks are in `test/buildings/r58/high/`.
The Ultra captures were not regenerated in this pass. Targeted tests passed
80 checks across 15 files (roof-paint, roof-flight, round34, round41,
street-surface-quality, quality-tiers, near-window-reveals, roofscape-quality,
round49, pitched-roof-detail, roofscape, regional-roofscapes, flat-roofs,
round39, roofscape-r58).

```powershell
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roof-patina-review --profile --proof 0
```

### Round 59 - Weathered historic patina, flat-deck detail and Olhao whitewash

The architect review of Round 58 rejected the historic-centre patina: the
product of two broad sinusoids painted round grey blotches on every Ribeira
roof. That term is gone. Historic roofs keep the existing per-building age and
hue, then receive a further quarter desaturation and fifteen percent darkening
towards warm brown brick, one wash per roof, along-slope streaks (noise
stretched along the fall line, stronger towards the eave), course-by-course
firing variation and sub-tile grey-green lichen speckle. The north-facing
block keeps damp lichen colonies and soot in the seams, keyed on the measured
north-facing slope bit and the regional damp flag. No round feature is wider
than about half a metre. Modern Marseille clay is unchanged, and the finish
code layout is untouched.

Flat apartment decks now carry membrane sheet seams, darker pooled stains and a
slight per-block tint from the existing age index. The screed border inside the
parapet is real geometry: a pale band 0.62 m wide on the deck at each outer
contour, with the darker parapet cap retained. Drains get a stain ring on the
deck. Açoteias are lime-washed near-white with a faint warm cast instead of a
grey slab, and their parapet caps are lighter. The Olhão counter-mirante is
taller, with its own parapet ring, a shaded door, a framed window and a sill.

Low and Medium keep the Round 57 path: the shaders and the added geometry only
exist on High and Ultra, and the paired builds are byte-identical at all three
detail levels for the Olhão fixture at Low and Medium.

The four Round 57 cameras were re-run through the paired readback
(`--roof-patina-review --proof <index>`), each pairing the frozen Round 57
source with the current build. Frame draw counts are equal on every camera.
Roof triangles, summed over the submitted roof batches in the padded frustum:

| Camera | Draws | Roof triangles R57 -> R59 | Ratio | Roof pixels changing >20 luma |
| --- | ---: | ---: | ---: | ---: |
| Setúbal, Bela Vista 150 m | 104 -> 104 | 521,079 -> 531,713 | 1.020 | 461,474 |
| Lisboa, Alfama 110 m | 73 -> 73 | 384,081 -> 416,110 | 1.083 | 47,565 |
| Porto, Ribeira 105 m | 59 -> 59 | 294,780 -> 301,096 | 1.021 | 50,599 |
| Olhão 88 m | 50 -> 50 | 262,287 -> 267,475 | 1.020 | 40,564 |

The largest increase, Alfama, stays far inside the High 2x triangle budget. The
readback outputs overwrite `test/buildings/r58/high/`; the Round 58 originals
are preserved at `test/buildings/r59/round58-high-control/`. The new GPU views
were not regenerated at Ultra, and no live browser session was run. The
patina's final look was checked numerically (changed-pixel shares and a visual
pass on the Ribeira pair) rather than by the architect.

```powershell
node --test test/buildings/roofscape-r59.test.js
node --max-old-space-size=700 test/buildings/roofscape-readback.mjs a16eb0d --round39 --roof-patina-review --proof 0
```

The new test checks the removed blotch term, the brick stage, the streak and
speckle scales, the slope-bit lichen mask, the lime-wash and block-tint
branches, the screed border, drain and counter-mirante additions, roof-only
compact changes and byte-identical Low and Medium.

### Round 59 budget fix: tile-proportional High/Ultra detail

The Round 58/59 High/Ultra additions (ceramic stacks, flat-roof fittings, pitched
fittings) used absolute allowances (about 16200 stack triangles at High), so a
tile of 7-15k triangles grew 2.4-3.2x, past the High 2x cap. They now draw from
one shared `detailBudget` = max(2400, 0.85 x tile triangles before the pass) x
(tier multiplier - 1). Stacks may take 70% of it; the rest is kept for the
flat-roof and fitting passes. The Round 45 resident-fitting share no longer
counts the stack triangles. Low and Medium budgets are 0 and stay identical.
Measured on the six Round 45 street tiles against the Round 44 build: High
1.54-1.73x (was 1.90-2.35x), Ultra 1.9-2.6x, Low and Medium 1.00x.

## Facade render and weathering (High and Ultra)

Why the earlier street-tier plaster looked flat. At High and Ultra the atlas
lime and modern-render layers were switched off (`limeField || modernField`
forced `wallMapWeight` to 0 under `BLD_STREET_SURFACE`), and the maintained
Baixa and Avenidas paint never used the atlas at all. The only plaster signal
left was `bldStreetWall`: one 1 m value-noise term at roughly +-1% and a 3 cm
hash grain. Nothing wrote `bldWallResponse`, so no plaster had a normal or a
roughness response and the grazing sun had nothing to catch. The weathering was
present but weak: the damp band stopped near 0.75 m and was multiplied by
`weather` (about .6 for Baixa), eave grime stopped at 1.4 m, the sill runoff was
scaled by `.10+.26*climate.z` (4% for Baixa at z=.048) and limited to the
storey cell, and every term was tied to the profile values that are small for
the repainted Lisbon styles. There was no repaint variation, no per-bay tone,
no repair patches and no bleaching.

What `uBldFacadeFx` does (`facade-surfaces.js`, `materials.js`):

- `uBldFacadeFx` 0 is the legacy wall, 1 swaps the legacy plaster term for the
  new render, 2 also replaces the legacy damp and eave bands and the sill
  runoff with the new weathering. It defaults to 2 and is read from
  `globalThis.__facadeFx` only when the frame profiler exists (`?profile=1`).
  The uniform is a getter on the shared uniform object, as `uBldHour` is, so it
  costs one float upload. Low and Medium do not define `BLD_STREET_SURFACE` and
  are unchanged.
- `bldFxPlaster`: three octaves of quintic value noise with analytic gradients
  (1.8 m undulation, 0.5 m floats, 12 cm grain) plus a 3 cm hash grain. Tone is
  zero-mean. The gradients become `bldWallResponse.xy` (the normal tilt that
  `bldMapNormal` already applies) and `.z` (roughness). Each octave leaves
  before its wavelength reaches the pixel footprint, and the whole field relaxes
  to the mean between 30 and 62 m, so no distance shimmer.
- `bldFxRepaint`: per-owner repaint strips (1 to 3 bays wide, tone and slight
  hue from `facadeBayState`-style hashes), a separate ground-floor shift,
  per-bay and storey variation, and rectangular repair patches that are smoother
  and slightly differently tinted. All keyed on the building seed and bay.
- `bldFxWeather`: uneven rising damp 0.3 to 1.3 m with a ragged tide line,
  eave grime that is heavier close to the cornice, dark runoff lanes from the
  building corners, faint vertical rain grain, and sun-bleached upper storeys
  (never applied to near-white paint). The climate vector is floored by
  `fxClimate` so the repainted Baixa and Avenidas styles are not at zero.
- `bldFxStreak` in the opening code: narrow tracks leave both ends of the sill
  and carry into the storey below (the window above is evaluated from its own
  hash), plus balcony slab corner drips. Both are masked by casing and aperture.
- `bldFxLime`: Alentejo, Evora and Algarve are 1 (damp band at 60%, everything
  else at 28%, plaster amount at 40%, no bleaching); Coimbra, Madeira and
  Azores are .5. Granite, stone and ceramic walls (`coated` false) are untouched.

Capture switch: `node street-fx.mjs` style captures set `globalThis.__facadeFx`
to 0, 1 or 2 on a `?profile=1` page. The effect is gated by distance exactly like
the legacy weather (`bldSurfaceFade` 37 to 128 m) and the plaster by 30 to 62 m.
Not covered: Telheiras trims and suburban cornices (`suburban-surfaces.js`),
which still look blocky, and stone-faced walls.

## Wall clutter (High and Ultra, detail 2)

`wall-clutter.js` adds everyday facade clutter as near-detail geometry:
drainpipes with gutter heads and brackets, window air-conditioning units, sagging
cables (along a wall or across a narrow street to the facing building),
satellite dishes, laundry lines with cloth quads and small meter boxes. It is
hooked into `build.js` through one sink per wall (`walls(..., clutterSink)`) and
one emit step after `streetExtras`.

- Gate: `opts.detail === 2`, level 0, quality high or ultra. Low and Medium emit
  nothing and keep their exact legacy geometry and budgets.
  The live client requests `detail: 2` and clamps it to 1 internally when
  `streamedFacadeRelief` is set, so the module reads the requested value.
- Budget: `WALL_CLUTTER_BUDGET` (0 medium, 1800 high, multiplied by the
  quality scale: 0, 3600 and 7200 triangles per tile). The cap is soft by one
  item. Candidates are ranked by
  distance to `detailCenter` when the tile worker sends one, otherwise by a
  hash, and each kind first takes its own share before the remainder is pooled.
- No new material or draw call: items are appended to `bld.roof.tile` (fallback
  `bld.roof.flat`) with `roofDetail = ROOF_SURFACE.stack`, so they share the
  existing roof buffer group and vertex colours.
- Determinism: only `finish.rawSeed`, the wall geometry and the existing
  `hash32`. No random calls, no clock.
- Placement: items sit on the wall plane offset outward. The module rebuilds the
  bay grid (`count`, window width, irregular rhythm) and uses only the piers
  between windows (shutter leaves and balcony rails reduce the free width), the
  wall ends and the spandrel under a floor line. Modern fronts, which have
  almost no pier, take units under the sill of a plain window. Metro and belt
  walls (loggias drawn per window in the shader), walls with a shop fascia
  (units, lines) and courtyard-only cases are excluded where the shader would
  draw an opening. Neighbours standing in front of a wall are respected through
  `street().partyRanges`.
- Regional odds (`REGION`): units are common in Avenidas, modern Lisbon and
  modern Porto, rare in historic centres and absent on whitewashed Alentejo.
  Laundry belongs to Alfama, Mouraria, Porto historic, Madeira, Bairro Alto and
  Coimbra. Dishes lean to southern walls of upper floors.
- Not implemented on purpose: wall lamp brackets, because `props/street-lamps.js`
  already places `lamp-wall` on narrow historic streets. No logos or text.
- Overlap with `client/decor`: decor already hangs its own window units, dishes
  and drying racks on some walls. The module does not read decor placement, so a
  decor item and a clutter item can occasionally share a wall.

Switch for A/B captures (default on):

- `?clutter=0` in the page query (page threads, preview, tests).
- `globalThis.PORTUGAL_WALL_CLUTTER = 0` before the first tile is built. The tile
  worker has no page query, so a capture prepends that line to the worker script
  (the CDP `Fetch` interception in the scratch `street-clutter.mjs` does this).
- `opts.wallClutter = false` (or `true` to force on) for direct `buildBuildings`
  calls. `opts.onWallClutter(report)` receives `{ triangles, counts, items }`.

Measured on the Lisbon test tiles at High: about 3.6k triangles on a 500 to 900
building tile (about 10 percent of the building mesh), 7.2k at Ultra, none at
Medium and Low.
