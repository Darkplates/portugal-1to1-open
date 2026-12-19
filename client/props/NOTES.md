# W08 · Vegetation and street furniture

## Deliverables

- A worker-safe placement module for baked point features, procedural vegetation and parked cars.
- A catalogue of 41 procedural models and 41 matching far variants. The catalogue covers all 17 tree enums, including the general broadleaf and conifer entries, 19 furniture and landmark prop shapes, and five car bodies.
- A standalone preview with orbit, pan and zoom controls, a labelled catalogue, a synthetic street and an LOD toggle.
- Eight Node test cases with a dense synthetic L0 benchmark.

## Public API

```js
// client/props/build.js
buildProps(tile, opts = {}) // => { instances: [{ model, matrices, colors? }] }
// tile uses the decoded contract in ARCHITECTURE.md.
// opts = { detail?: 0 | 1 | 2, level?: number, time?: number }

// client/props/models.js
createPropModels({ THREE, renderer, scene, uniforms })
// => { [model]: { geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial } }
// Only THREE is required by this factory.
```

Each placement batch has an exact-length `Float32Array(16 * count)` of column-major matrices. Translation is `(tileX, elevation, -tileY)`. A direction in degrees clockwise from north aims the local `-Z` face of the model. Vehicle batches include `Float32Array(3 * count)` of linear RGB values for `InstancedMesh.setColorAt`. The two shared materials use vertex colours. The vehicle shader applies instance colour to the paint mask so the glazing, lights and tyres keep their vertex palette. Dispose of the geometry per model and the two shared materials when retiring the catalogue.

Detail 0 selects `@far` keys without changing L0 placement. Details 1 and 2 use the full L0 meshes. L1 and L2 scatter progressively sparser vegetation with far meshes. L3 emits no props. The optional time value has no effect on placement.

The vegetation pass visits eligible landcover cells in a seeded permutation and samples the inclusive terrain grid bilinearly. Mapped trees occupy their own cells and get priority within the 6,000-tree cap. Where available, W05's `styleAt` and `defaultTreeSpecies` supply regional choices. The fallback covers landcover classes, island defaults, and approximate historic areas of Lisbon and Porto. The 800-car cap applies to L0. Parking uses seed-based curb gaps, an 11 m junction clearance, one curb on narrow streets, and both curbs where the carriageway is wide enough. Bridges, tunnels, area edges and roads with embedded tram tracks are omitted from parking candidates. Model pitch follows the baked road elevations.

## Run

From the repository root with Node 24:

```text
node --test test/props/
```

Serve the repository root over local HTTP, for example with `python -m http.server 8080 --bind 127.0.0.1`, then open `http://127.0.0.1:8080/client/props/preview.html`. With the project server, use `/props/preview.html`. The preview uses the prescribed three.js 0.170.0 import map and needs WebGL and access to those modules. It uses no tile or DEM data.

## Validation

- The prescribed Node command was attempted. The installed `node.exe` also failed on `--version` with Windows code `0xC0000142`, before JavaScript ran. The Node 24 result and budget remain unverified on this machine.
- A separate V8 harness ran all eight test bodies with local module and Node test adapters. Eight passed. Its millisecond-resolution clock measured a **4 ms median** and **8 ms p90** across 31 warm L0 builds. Each build emitted **7,050 instances**, **23 batches** and **460,800 bytes** of matrix and colour buffers. This is a V8 measurement.
- Geometry checks measured **60–452 triangles per full model** and **36–168 per far model**, with **two shared materials**. The checks exercised geometry and the paint shader patch with minimal three.js stand-ins.
- The smoke test with DOM and three.js stand-ins switched between **44 street instances**, **41 labelled full models**, and **41 labelled far models**. The local HTTP server returned 200 and the expected MIME types for the page and four sampled modules. Chrome and the browser automation runtime failed to launch, leaving live WebGL shader compilation, camera interaction and the visual pass unverified.

## Known limitations

- The tile format provides no legal parking or curb survey. Parking is an inference from carriageway width, road class and adjacent segments in the same tile. It can leave gaps near boundaries, and a junction in an unloaded or adjoining tile is outside the check.
- Vegetation uses one regional default per landcover class per tile and excludes the cells with mapped trees. It does not check every footprint or a neighbouring tile's tree crown.
- Street fixtures are static and use the point orientation where provided. Gallery terrain and streets are synthetic. At validation time `shared/regions.js` and a baked tile set were absent, so live regional and bake integration remain to be verified.

## Enum requests

None.

## Wave 6

`createPropModels({ THREE })` keeps both `jacaranda` variants on the shared
prop material. Their base canopy uses green vertex colours. Their geometry
carries `aJacarandaFoliage` as a scalar Float32 attribute, 1 on canopy
vertices and 0 on wood. The mask is assigned from the emitted canopy ranges
and survives the W26 geometry swap. The W26 batch tags remain
`prop.jacaranda` and `prop.jacaranda@far`. W48 uses the attribute to tint
the canopy in bloom and restores the green material at season exit.

The directed Node 24.19.0 run passed 32 tests across props, heritage and
events in 0.660 s. The props catalogue still reported 41 models, with
60–452 triangles at full detail and 36–168 at far detail. The 31 dense
synthetic L0 placement runs had a 2.49 ms median, 3.49 ms p90, 7,050
instances in 23 batches and 460,800 bytes of matrix and colour buffers
under concurrent jobs. Before the change the same 31-run benchmark
reported 1.46 ms median and 1.75 ms p90. Placement code was unchanged.
The palette and vertex mask were checked on the actual emitted
model buffers. WebGL inspection was blocked by the isolated browser's
GPU startup error `0xC0000022`.

### Integrated camera

Use the v3 server with `/?manual=1`, High quality, and the same paused
time of 14:30 on 14 June 2026 and 4 December 2026. Start with
`__game.teleport(38.71470, -9.13920)` at Rossio, just below the Avenida
da Liberdade. Step until the L0 tile and its extension arrive, then set the
same fly pose in both seasons.

```js
Object.assign(__game.player, {
  mode: 'fly', e: -87504.01, n: -105382.69, h: 17, yaw: 3.07424, pitch: 0.09,
});
__game.step();
```

The camera faces a mapped jacaranda at (38.71447686, −9.13921607), about
25 m down the square. Check purple bloom on 14 June and green leaves on
4 December, with brown wood in both captures. A v3 tile inspection found
14 mapped jacarandas in this L0 tile. The same geometry attribute is
available when the engine selects the far model.

### Integration requests

None.

### Enum requests

None.

## Wave 8

`planStreetLamps(tile)` in `street-lamps.js` returns `{ lamps, nearest }`.
Each L0 lamp records tile-local x/y coordinates, absolute z, yaw, scale, model
and projected lens centre `headX/headY`. The lookup
`nearest(x, y, z, radius?)` returns up to two candidates in range on the same
elevation band. The plan is cached per decoded tile and shared between
`buildProps` and the road builder.

Mapped lamps have priority. A roughly 30 m pitch fills gaps on lit roads and
settled roads with mapped land cover or adjacent buildings. Narrow historic
streets use the exposed facade when a valid wall is available. Wider roads
use a verge or sidewalk pole. Rural motorway and trunk sections require an
explicit light flag or proximity to a connecting ramp. Synthetic locations
are derived independently for each L0 tile, and only its own fixtures are
available to the road shader near a tile edge.

The existing lamp meshes and near/far instances carry an `aLampGlass`
vertex mask. `createPropModels({ THREE, uniforms })` binds lens emission to
`uniforms.uNight`, falling back to daylight when omitted. The lens geometry
and housing share a material and an instance draw per model. The render
plugin culls fixture batches. See [the rendering report](../render/NOTES.md)
for the measured Alfama counts and camera checks.

### Integration requests

None.

### Enum requests

None.

## Wave 9

`planStreetLamps(tile) → { lamps, nearest }` keeps the fixture mount, yaw,
scale and `headX/headY` and adds `poolX/poolY` in tile-local metres.
`nearest(x, y, z, radius = 30)` ranks pool centres on the same elevation
band and returns up to two lamps. Historic lamps centre their pool below
the lens. Modern street heads aim it 3.2 m into the road along the model's
forward axis. The mesh remains aligned to the actual fixture mount. Both
the worker and the area sampler share the model's reach constants.

Mapped lamps retain priority. Inferred candidates retain the approximately
30 m pitch on longer road stretches, with 15–16 m rejection tests to reduce
overlapping pools at intersections and beside divided carriageways. Open
plaza interiors get additional ornate fixtures on a 26 m grid in zone
coordinates. The planner checks space around each candidate within the
polygon, including its holes, and skips buildings and existing pools.

`createPropModels({ THREE, uniforms })` uses the existing glass mask and
instance batches. At full night the lens emission rises from 1.28 to
3.6 linear units. The modern lens extends just beyond the metal housing so
an aerial camera sees its edge. No additional light objects, meshes or
fixture passes are required.

The v6 Ribeira tile `0/0/-79/319` contains 63 wall lanterns after planning.
At 41.1405 N, 8.6125 W, ground height is 4.00 m. Rays from a 1.68 m walking
eye clear the terrain and baked building footprints to two facing lanterns
49.07 and 52.17 m away. The v5 replay found the same two targets and 64 wall
lanterns in the tile. The line-of-sight probe excludes landmark and prop
occlusion. See [Render Wave 9](../render/NOTES.md#wave-9) for the camera,
commands and test results.

### Integration requests

None.

### Enum requests

None.

## Wave 13 (W99)

Defect 27. Broadleaf and conifer props use irregular ellipsoid lobes with
shared outward normals at face boundaries in both LODs. Crown bases and
intersecting lobes have baked contact shade. A single shared foliage material
adds model-space leaf clusters and short-range openings. Screen-space
derivatives fade both effects as the pattern approaches pixel size. The
jacaranda has a low, wide umbrella, with separate outer lobes along the
branches. The plane has a taller central crown and the poplar stays narrow.
Palm geometry and its material are unchanged.

`createPropModels({ THREE, uniforms })` retains the model keys and returns
`{ [model]: { geometry, material } }`. The rounded tree variants add
`aCrownLight`, a scalar Float32 attribute with foliage brightness in
`(0, 1]` and zero on bark and fruit. The jacaranda continues to carry the
binary `aJacarandaFoliage` mask in both LODs. Its base palette is green and
the W48 material chains the foliage shader in its existing Lisbon bloom
window. The catalogue has four shared materials and still submits one
instanced draw per visible prop batch. `buildProps(tile, opts = {})`, its
placement buffers, fixture plans and masks keep their existing contracts.

The silhouette references are the municipal descriptions of the wide,
irregular jacaranda and the tall, rounded plane. The proportions below are
model-space design targets for representative street trees. [Lisbon tree
guide, jacaranda](https://cidadania.lisboa.pt/fileadmin/atualidade/publicacoes_periodicas/ambiente/Guia_das_25_arvores_de_Lisboa.pdf#page=22) ·
[Lisbon tree guide, plane](https://cidadania.lisboa.pt/fileadmin/atualidade/publicacoes_periodicas/ambiente/Guia_das_25_arvores_de_Lisboa.pdf#page=28)

### Measurements

The v7 High replay used the Rossio position in the table below. It runs the
engine's tile and prop LOD selection with the landscape prop filter, then
counts the tree instance batches before frustum culling and shadow passes.
The catalogue comparison used the original W08 meshes and their Wave 13
replacements with the same placement code. The table excludes other props
and geometry.

| Scope | Tiles | Trees before → after | Tree draws before → after | Tree triangles before → after |
|---|---:|---:|---:|---:|
| Camera L0 tile | 1 | 328 → 328 | 11 → 11 | 60,750 → 60,750 |
| Selected L0–L2 tiles present on disk | 138 | 14,738 → 14,738 | 523 → 523 | 967,824 → 967,824 |

The camera tile `0/0/-171/-206` yielded the same tree counts with the
Wave 13 catalogue on v5, v6 and v7.

Each jacaranda and plane still uses 222 near and 52 far triangles. Across all
41 model pairs, the range is 60–452 near and 36–168 far. Maximum angles
between adjacent geometric face normals are 81.63° near and 92.93° far.
Duplicated crown vertices share identical shading normals. Measured crown
width:height is 2.41 / 2.03 for jacaranda, 1.28 / 0.87 for plane and
0.31 / 0.19 for poplar, in near / far order.

```powershell
node --test 'test/props/*.test.js'
node --test test/props/build.test.js
node --test test/props/rossio.test.js
```

Node 24.19.0 passed all 18 props tests. In 31 timed dense L0 builds after
warm-up, worker placement measured 1.81 ms median / 2.25 ms p90 in the
isolated file and 2.04 / 2.52 ms in the full suite, against a 10 ms median
budget. The pre-change props suite measured 1.55 / 1.91 ms. All runs
produced 7,425 instances in 25 batches with 484,800 bytes of packed placement
data. The placement implementation was identical in these runs.

The full suite ran 106 explicit entry points with `node --test --test-concurrency=2`
to avoid discovery through the national bake. It finished in 202.83 s with
1,772 passes, 2 skips and 14 failures outside props. Failures covered the
older-bake Pinhão and Alqueva water colour checks, the Régua flow order,
a missing lake module export, and the Ribeira das Naus waterfront timing
check with its parent suite. Ribeira das Naus measured 31.33 ms p95 against
30 ms in the full run. The isolated `test/ground/waterfront.test.js` rerun
recorded 36.50 ms p95 there, 33.83 ms at Ribeira and 31.33 ms at Cais do
Sodré. The three cases and their parent timing test failed in isolation.

ANGLE on the RTX 5080 compiled and linked the dormant and flowering
shader hooks with the sky hook in a minimal GLSL ES 3 harness. The isolated
browser launcher stopped at the `Win32_Process` preflight with access
denied. Integrated WebGL captures and GPU frame times remain unmeasured.
The regular shadow pass follows the crown hull. The short-range leaf
openings are limited to the visible surface.

### Camera replay

Use the v7 server at `/?manual=1`, High quality, clear weather, 21 June
2026 and 12:00 local civil time. Set the date in Settings and call
`__game.setTime(12)`. At each site, await
`__game.teleport(lat, lon, {exact: true})`, set
`__game.player.mode = 'fly'` and apply the table's `h`, `yaw` and `pitch`.
Step `__game.step(1, 1 / 30)` while extending the tiles.

| Site | Latitude | Longitude | h (m ASL) | Yaw | Pitch | Target in v7 |
|---|---:|---:|---:|---:|---:|---|
| Rossio | 38.7139 | -9.1394 | 40 | 0 | -0.90 | Jacarandas in the square, nearest forward target 31.59 m |
| Avenida da Liberdade | 38.7195 | -9.1452 | 54 | -2.52 | -0.26 | Plane crowns; palms in the surrounding avenue |
| Praça do Comércio | 38.7073 | -9.1371 | 52 | 2.06 | -0.22 | Sparse control facing the quay; nearest forward broadleaf 164.92 m |
| Avenida da Boavista, Porto | 41.1591 | -8.6388 | 95 | -1.48 | -0.32 | Roadside plane, 11.41 m from the camera horizontally |

Repeat the Rossio pose on 4 December 2026 at 12:00 for the green jacaranda
control. The tile placement and the wood colour are shared between the
seasonal passes.

### Integration requests

Replay the four cameras and the December Rossio control in WebGL. Check the
canopy edges, leaf openings at Boavista and frame timings on the game host.

### Enum requests

None.

## Wave 14 (W108)

Defect 34. Near broadleaf lobes use an eight-vertex equator between two
staggered seven-vertex shoulders. The shoulder height follows lobe
proportions. The shared normals and the overlap between lobes retain the
species-specific silhouettes. Moving two triangles per lobe from its branch
to the foliage rim keeps the per-model triangle counts. The existing
conifer, far, and palm geometry keeps its triangle budget.

Each near broadleaf lobe has one irregular oblique aperture near its
branch. A dark opaque shoulder surrounds the opening. The centre is
alpha-tested at close range and closes as its screen footprint contracts.
Two filtered scales of leaf shading attenuate the crown colour. The
RGB multiplier is bounded by 1 for both green and flowering foliage.
Through an aperture, ordinary depth testing can reveal a branch, another
lobe, or the background. The shadow map uses the closed geometric crown.
Coverage uses a binary alpha cut followed by the scene's existing
antialiasing. Alpha-to-coverage requires MSAA, and the HDR scene target
does not request multisampling. [Three.js Material](https://threejs.org/docs/pages/Material.html#alphaToCoverage)

`createPropModels({ THREE, uniforms })` returns the existing
`{ [model]: { geometry, material } }` catalogue. Geometries using the
shared foliage material add `aCrownPocket`, a two-component
`Float32BufferAttribute` with dimensionless aperture-plane coordinates.
Bark, needles and far variants use a constant closed coordinate. The extra
attribute occupies 86,496 bytes across all shared models. The existing
`aCrownLight` and `aJacarandaFoliage` contracts and the
`buildProps(tile, opts = {}) → { instances }` contract remain compatible.

### Measurements

The Rossio v7 High replay uses the engine's tile and prop LOD selection
and the landscape tree filter. The counts cover submissions before frustum
culling and shadow passes.

| Scope | Tiles | Trees before → after | Draws before → after | Triangles before → after |
|---|---:|---:|---:|---:|
| Camera L0 tile `0/0/-171/-206` | 1 | 328 → 328 | 11 → 11 | 60,750 → 60,750 |
| Selected L0–L2 tiles on disk | 138 | 14,738 → 14,738 | 523 → 523 | 967,824 → 967,824 |

Both focal species use 222 near and 52 far triangles per model. The same
camera L0 tile yields 328 trees, 11 draws, and 60,750 triangles on v5, v6,
v7, and v8 with the Wave 14 catalogue.

Maximum angle between adjacent edges of the projected lobe outlines.
Each value is the maximum over all four lobes at 36 evenly spaced yaw
angles, using an orthographic projection and the stated elevation.

| Species | 0° before → after | 22.5° before → after | 45° before → after | 67.5° before → after | 90° before → after |
|---|---:|---:|---:|---:|---:|
| Jacaranda | 62.02° → 68.60° | 66.12° → 59.18° | 80.73° → 61.25° | 77.24° → 54.40° | 72.86° → 50.81° |
| Plane | 69.32° → 56.02° | 61.23° → 56.06° | 66.31° → 56.19° | 76.49° → 54.40° | 72.86° → 50.81° |

The shallowest jacaranda projection has a sharper worst turn than Wave 13.
Its worst turn over all measured views falls by 12.13°. The plane's
worst turn falls by 20.30°.

### Validation

```powershell
node --test 'test/props/*.test.js'
node --test test/props/build.test.js
node --test test/props/rossio.test.js
node client/props/shader-smoke.mjs
```

Node 24.19.0 passed all 21 props tests. In 31 timed dense L0 builds,
isolated median/p90 moved from 1.40/1.69 ms before to 1.93/2.75 ms after,
against a 10 ms median budget. The parallel props run measured 1.81/2.33 ms
after. All runs produced 7,425 props in 25 batches with 484,800 bytes of
placement data. The worker placement code is the same in both runs.

The full suite ran once with two test processes and explicit discovery to
avoid traversing the national bakes.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

In 225.45 s it recorded 1,819 passes, 2 skips and 7 failures with other
Wave 14 work in progress in the checkout. The props benchmark measured
1.88 ms median and 2.25 ms p90. The failures were outside props.
The water shader scope test appeared twice and flagged
`coastSurfaceOccupancy` and `coastVectorDistance`.
Four waterfront CPU budgets exceeded 30 ms p95, and their parent test
also failed. The four measured p95 values were 36.33 ms at Ribeira,
36.50 ms at Ribeira das Naus, 33.83 ms at Cais do Sodré, and 31.33 ms at
Aveiro. The isolated `node --test test/ground/waterfront.test.js` rerun
recorded 36.50, 39.00, 28.67, and 31.33 ms p95, respectively. Three
locations and the parent test failed again.

On the RTX 5080, ANGLE D3D11 compiled and linked the standalone, dormant,
and flowering GLSL ES 3 harnesses. The latter two include the sky hook.
Integrated WebGL pixels and GPU frame times are pending host verification.

### Camera replay

Use the existing `tools/qa/cameras/wave13-trees.json` with v8, High quality
and clear weather on 21 June 2026. Set the date in Settings for a manual
replay. At noon the Rossio shows flowering jacarandas. Repeat that view
on 4 December 2026 for green foliage. Verify the shadows around visible
openings and the silhouette at Boavista, where the nearest forward plane
is 11.41 m away horizontally.

```json
[
  {"name":"rossio","lat":38.7139,"lon":-9.1394,"h":40,"yaw":0,"pitch":-0.9,"time":12,"wait":30},
  {"name":"liberdade","lat":38.7195,"lon":-9.1452,"h":54,"yaw":-2.52,"pitch":-0.26,"time":12,"wait":25},
  {"name":"boavista","lat":41.1591,"lon":-8.6388,"h":95,"yaw":-1.48,"pitch":-0.32,"time":12,"wait":30}
]
```

### Integration requests

Replay the three v8 cameras and the December Rossio control on the game
host. Compare integrated WebGL appearance and GPU timings at the same poses.

### Enum requests

None.

## Wave 15 (W113)

Defect 46. Near plane and jacaranda lobes use five eight-vertex rings with
latitudes adapted to the lobe proportions. Mild deterministic vertex
displacement varies the contours. Analytic ellipsoid normals are shared
across triangles. The denser hull stays in the existing instanced draw.
The extra triangles are limited to the two near street-tree models.

Broadleaf foliage uses an opaque core with filtered model-space leaf
clusters and overlapping-lobe contact shading. Near the outer rim, small
irregular cutouts give the foliage a broken contour. The cutouts fit inside
separate 20 cm cells and fade with screen footprint and view angle.
Ordinary depth testing reveals any geometry behind them. The shadow map
uses the closed hull. Broadleaf trunks and branches use smooth normals.
The bark shader shades the base and adds directional grain to brown bark
or mottled olive-grey and cream plates to planes. The plane and jacaranda
palettes follow the published bark descriptions. [Kew, London plane](https://www.kew.org/plants/london-plane) ·
[Lisbon municipal tree guide, plane](https://cidadania.lisboa.pt/fileadmin/atualidade/publicacoes_periodicas/ambiente/Guia_das_25_arvores_de_Lisboa.pdf#page=29) ·
[Lisbon municipal tree guide, jacaranda](https://cidadania.lisboa.pt/fileadmin/atualidade/publicacoes_periodicas/ambiente/Guia_das_25_arvores_de_Lisboa.pdf#page=22)

### Interfaces

```js
createPropModels({ THREE, uniforms }) // => { [model]: { geometry, material } }
buildProps(tile, opts = {}) // => { instances: [{ model, matrices, colors? }] }
```

In the shared foliage material, private scalar Float32 attribute
`aTreeSurface` replaces `aCrownPocket`. Values are 1 for near
broadleaf cutouts, −1 for brown bark, −2 for plane bark and 0 for
closed foliage and unmarked surfaces. Existing `aCrownLight` and
`aJacarandaFoliage` still drive shading and the seasonal bloom. The
placement and tile formats carry the same fields as in Wave 14.

### Measurements

The Rossio High camera replay uses the engine's tile and prop LOD
selection and the landscape tree filter. These are tree submissions
before view culling and shadow passes, using Wave 14 on v7 and Wave 15 on
v8. In the Rossio L0 camera tile the v5, v6, v7 and v8 bakes each
yielded 14 jacarandas and 21 planes.

| Scope | Tiles | Trees | Draws | Triangles before → after |
|---|---:|---:|---:|---:|
| Camera L0 tile `0/0/-171/-206` | 1 | 328 | 11 | 60,750 → 65,790 (+8.30%) |
| Selected L0–L2 tiles on disk | 138 | 14,738 | 523 | 967,824 → 1,022,688 (+5.67%) |

Each plane and jacaranda uses 366 near triangles (up from 222) and
52 far triangles. Across the models sharing the canopy material, the
vertex attribute arrays total 518,760 bytes, down from 522,264 bytes.
The catalogue continues to use four materials.

The maximum turn along the orthographically projected convex lobe
outline fell from 68.60° to 55.79° for jacaranda and from 56.19° to
53.88° for plane, over 36 yaw angles at each of five elevations. The
maximum angles between geometric face normals rose from 46.56° to 51.61°
for jacaranda and from 47.04° to 51.12° for plane. Adjacent faces share
identical shading normals along their edges. The tests cap geometric
face turns at 61° and the projected outline turns at 57°.

The screen-area test bounds any one cutout by projecting its enclosing
sphere against the convex lobe silhouette. Across 1,440 views at 8 m,
720p and 67° vertical FOV, the worst upper bounds are 265.47 px² and
0.311% of one lobe, against caps of 300 px² and 0.6%. This is a geometric
bound before applying the shader's rim and pixel-size gates. The plane
bark plate albedos range between the linear RGB anchors
`[0.113, 0.129, 0.089]` and `[0.43, 0.39, 0.28]`. The jacaranda's
base wood uses `[0.130, 0.084, 0.047]`.

### Validation

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node --test test/props/build.test.js
node client/props/shader-smoke.mjs
```

On Node 24.19.0 all 23 props tests passed in 1.89 s. The synthetic L0
placement benchmark (31 timed builds) ran at 1.62 ms median / 2.08 ms p90
before, and 2.26 / 3.36 ms after, in sequential props runs. The isolated
post-change placement file measured 1.40 / 1.72 ms against a 10 ms median
budget. Placement code was identical. All measured runs emitted 7,425
props in 25 batches with 484,800 bytes of packed placement data.

The repository suite used the explicit test glob and the two regional
landmark entries to avoid recursive discovery through the national bakes.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

In 176.49 s it reported 1,834 passes, two missing-Copernicus skips and
nine failures outside props while other Wave 15 edits were in progress.
The props placement benchmark in that run measured 1.49 ms median and
1.75 ms p90. The failures were four paving checks, three landscape
cliff checks (including a duplicated entry), and the Ribeira das Naus
timing subtest and its parent. Ribeira das Naus measured 41.67 ms CPU
batch p95 against a 30 ms budget. A later isolated run of
`node --test test/ground/waterfront.test.js` passed all 18 tests in
34.57 s and measured 26.00 ms p95 at Ribeira das Naus.

Native ANGLE/D3D11 on an RTX 5080 compiled and linked the standalone,
dormant, and flowering GLSL ES 3 harnesses. The latter two compose with the
sky hook. Browser appearance and frame timings await integrated capture.

### Camera replay

Use [the four capture poses](../../tools/qa/cameras/wave15-W113.json) with
the v8 server at High quality, 67° vertical FOV, clear weather, 21 June
2026 and 12:00. The Boavista crown pose looks at the same plane from 95 m
ASL as Wave 14. The bark pose targets its trunk from 82.7 m ASL, about
1.81 m above the local ground and 11.41 m from the tree horizontally.
Repeat Rossio on 4 December 2026 to check the green foliage and bark.

### Integration requests

Replay the four poses and December Rossio on the host using the isolated
browser launcher. Inspect the nearest Boavista rim and bark at both heights
and compare GPU frame times at the same camera poses.

### Enum requests

None.

## Wave 18 (W127)

### Diagnosis

The national tour's Évora camera sits in v8 tile `0/0/21/-240`. The tile has
16,384 `GRASS` cells, no mapped trees and zero built tree props. Its 64
overlapping 64 m source cells in `data/enrich/landcover-cos/0/1_-15.bin` are
all `CORK_OAK`. OSM relation 7725827 is tagged `natural=grassland`. It
covers the camera tile, and the bake currently uses the COS base only
where OSM and other overrides leave the raster empty. Four other nearby
tiles are all grass. The loss is already present at L0, so camera culling
cannot explain it. `CORK_OAK` survives elsewhere and is common west of
Montemor-o-Novo. The legacy 0.10 probability per 4 m cell targets 62.5
props per hectare where that class survives, before the landscape oaks.

| v8 L0 key | Baked class cells | Tree props before → after |
|---|---|---:|
| `0/0/20/-241` | Grass 15,307, cork oak 668, broadleaf 341, water 68 | 200 → 757 |
| `0/0/21/-241` | Grass 16,384 | 0 → 697 |
| `0/0/22/-241` | Grass 16,350, water 34 | 0 → 712 |
| `0/0/20/-240` | Grass 16,096, cork oak 141, water 147 | 14 → 720 |
| `0/0/21/-240` | Grass 16,384 | 0 → 747 |
| `0/0/22/-240` | Grass 16,384 | 0 → 740 |
| `0/0/20/-239` | Grass 16,384 | 0 → 700 |
| `0/0/21/-239` | Grass 16,384 | 0 → 779 |
| `0/0/22/-239` | Grass 16,266, water 118 | 0 → 785 |

The existing COS label matcher resolves `SAF de sobreiro` and
`SAF de sobreiro com azinheira` to `CORK_OAK`. A standalone
`SAF de azinheira` label returns no override. The current national
sidecar manifest reports one unmatched code, `7.1.2.1`, across 1,305
polygons. The label test is a separate crosswalk gap and does not
explain the proven overwrite in the camera tile.
[DGT COS nomenclature](https://www.dgterritorio.gov.pt/sites/default/files/ficheiros-artigos/Especificacoes-tecnicas-e-metodologia-producao-COS2023-20250716.pdf#page=11)

### Placement and LOD

`buildProps(tile, opts = {}) → { instances: [{ model, matrices, colors? }] }`
keeps its existing API and PTT1 inputs. Mainland dry grassland and
pasture share the regional fallback inside the Alentejo, the Tagus south
bank and southern Beira Baixa. Mapped cork oak and the Alentejo's existing
oak defaults for mixed and broadleaf woodland use the same scatter at a
stand density. The rule uses terrain height and slope, retains farmland,
plantation and developed classes, and keeps L0 proposals clear of local
roads, buildings and mapped trees. The envelope is an ecological
approximation. Grass alone cannot establish that a real pasture has oaks.

World-aligned 15 m proposals use independent east and north jitter and a
continuous 90 m density field. Stem positions are deterministic at tile
edges. The client reserves clearance around the landscape pass's
existing oak proposals in classified stands. Site and class bias the
cork/holm mix. A seeded subset of cork oaks uses the red-brown harvested
base. Existing landscape ground shading supplies the summer grass
palette. The ecology and visual targets follow the documented montado
mosaic and its 20–80 mature trees per hectare.
[FAO Serpa system](https://www.fao.org/giahs/giahs-around-the-world/portugal-montado-serpa/en) ·
[Montado density study](https://www.sciencedirect.com/science/article/abs/pii/S0304380016305531)

`createPropModels({ THREE, uniforms }) → { [model]: { geometry, material } }`
registers `montado-cork`, `montado-cork-stripped` and `montado-holm`.
Each L0 `@far` variant shares an 18-triangle proxy with a trunk. L1
and L2 contain one `montado-canopy@far` batch per active tile with a
12-triangle crown. Each L1 candidate comes from a 4 × 4 group of L0
proposals. Each L2 candidate samples one of 64 such groups with a second
thinning step. Representative crowns are wider at those levels and
retain tree-scale height. Coarse tile classes and elevations can differ
from L0. A shared proxy works with the existing instanced renderer and
terrain depth, avoids alpha overdraw, and adds no materials or texture
transfers. L3 uses the existing terrain colours.

### Validation and budgets

Node v24.19.0. All 28 props tests passed. The two 26.2144 ha
Alentejo fixtures gave 752 and 811 stems (28.69 and 30.94 trees/ha)
for grass and cork oak. The edge-guarded Clark–Evans ratios were
1.272 and 1.281. The real centre tile yields 747 props (28.50/ha),
including 346 holm oaks, 264 unstripped cork oaks and 137 stripped cork
oaks. It yields the same count on v5, v6, v7 and v8. The near
Montemor control tile `0/0/-20/-228` changes from 1,572 props plus
419 landscape oaks to 751 props plus those same 419 landscape oaks.
The L0 real Évora tile took 1.22 ms median and 1.45 ms p90 over
31 warm builds.

The v8 High replay uses the engine's selected tiles, prop detail and the
landscape prop filter. These are tree prop submissions before frustum
culling and shadow passes, excluding landscape meshes and non-tree props.
The baseline builder is from `a346537`.

| Scope | Tiles | Tree instances before → after | Draws before → after | Triangles before → after |
|---|---:|---:|---:|---:|
| Évora centre L0 | 1 | 0 → 747 | 0 → 3 | 0 → 149,760 |
| Évora selected L0–L2 | 154 | 40,717 → 73,265 | 410 → 489 | 2,405,260 → 1,341,802 |
| Rossio centre L0 | 1 | 328 → 328 | 11 → 11 | 65,790 → 65,790 |
| Rossio selected L0–L2 | 138 | 14,738 → 14,887 | 523 → 523 | 1,022,688 → 1,022,652 |

Évora saves 44.2% of tree triangles while increasing tree matrix bytes
for submitted groups from 2,762,752 to 4,835,072. Rossio stays within its
523-draw and 1,022,688-triangle ceilings. The dense synthetic L0 budget
test measured 2.07 ms median and 2.44 ms p90 in the isolated placement
file, 1.55 / 2.07 ms in the final sequential props run, and 1.41 /
1.75 ms in the full suite, against a 10 ms median limit. It retained
7,425 props in 25 batches and 484,800 bytes.

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node --test test/props/build.test.js
node --test --test-concurrency=1 'test/engine/*.test.js' test/workers/index.js test/qa/national-tour.test.js
node client/props/montado-probe.mjs data/tiles-v8
```

The engine, worker and tour checks passed 29 tests. The repository test
run covered the explicit test tree and the two regional landmark entries.
It finished in 244.96 s with 1,891 passes, 12 failures and two unavailable
Copernicus skips. All props tests passed. The full-suite camera run
reported 218 draws / 1,096,362 triangles in Évora and 467 / 990,644 in
Rossio under concurrent Wave 18 work. The isolated run reproduced the
figures in the comparison above. The full-suite failures were in building
provenance and landmark assertions, landmark allocation, the engine
profiling script and landscape processes. The log includes allocation and
process startup errors. The isolated `node test/engine/measure.mjs` rerun
completed with exit code 0.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Camera replay

All six records passed the QA camera schema. Use the same High preset and
67° vertical FOV. The far Évora pose matches the defect camera's
21 June 2026 pose. The other five use 12 July 2026 to check the dry
season. All use 12:30 civil time and clear nortada weather.
[Camera file](../../tools/qa/cameras/wave18-W127.json)

| Camera | Height above v8 ground | Canopy centres in the camera cone, 0–1 / 1–8 / 8–16 km |
|---|---:|---:|
| Évora near | 6.39 m | 2,509 / 6,861 / 250 |
| Évora far | 110.39 m | 2,585 / 6,537 / 195 |
| Montemor near | 7.76 m | 2,447 / 13,434 / 1,158 |
| Montemor far | 243.98 m | 2,324 / 8,117 / 1,140 |
| Mértola near | 6.71 m | 1,901 / 6,288 / 523 |
| Mértola far | 242.50 m | 1,797 / 11,097 / 7,338 |

Those counts are point-centre projections before terrain and building
occlusion. WebGL captures and GPU frame times remain pending the host replay.

### Integration requests

- For the next bake, keep COS agroforestry tree cover when a generic OSM
  grass or pasture surface overlaps it. Preserve roads, developed
  surfaces and water at their current precedence. Reproduce with the
  64 cork oak source cells under tile `0/0/21/-240` and OSM relation
  7725827. Include an explicit COS crosswalk for the holm oak and mixed
  oak SAF codes in the edition used. With the current wire format use
  `CORK_OAK` for the open oak class.
- Replay the six camera records and Rossio on the host with the Wave 5
  browser launcher. Check the near bark and rounded crowns, and the
  spread of small canopies in the aerial views.

### Enum requests

None.

## Wave 19 (W134)

Defect 66. The existing prop worker now draws Azorean field boundaries,
Pico currais and Madeira poios from the decoded tile. The same renderer
handles all four island zones through regional rules. The mainland uses
its existing prop path.

- Azorean grass and farmland get staggered parcels aligned to the local
  road and mapped barrier bearings, parcel bearings and slope. Where the
  bake has only `DEFAULT` (including much of the Flores camera's
  surroundings), the fallback requires a nearby surface access line,
  moderate relief and elevation below 450 m. Mapped walls retain their
  Landscape instances and guide and exclude procedural placement.
  Roads, rail, waterways, building footprints and built or wet landcover
  remove candidate spans. The two vegetation treatments are blue and white
  hydrangeas with a live June–August flowering window and taller evergreen
  pittosporum. Selected upland boundaries carry rows of cryptomeria.
- Pico's low coastal `VINEYARD` cells get two families of shared basalt
  walls. Baked parcel bearings orient the lattice where available. The
  Criação Velha landmark has priority inside its existing model radius
  plus a 12 m margin at L0. The remaining vineyard extends the lattice
  into the surrounding mapped parcels. L1 uses three times the nominal
  cell spacing in each direction.
- Madeira clips low dark retaining strips to cultivated south-facing
  slopes. Contours use an odd-metre vertical phase to fit between the
  landscape's existing even-metre poios. The worker joins connected
  terrain contour pieces before packing them. L1 retains more widely
  spaced contour bands.
- One shared strip model draws all walls and both hedge types in one
  tile batch. Its physical section width and height choose the surface
  in the material. The separate cryptomeria batch is restricted to L0.
  The engine swaps the 16-triangle strip for a 10-triangle proxy. L1 uses
  that proxy and longer spans. L2 and L3 use their existing terrain
  treatment. Intra-tile and camera bounds still use the standard worker
  instance buffers. The field layer has no external data at runtime.

The Azores regional inventory documents flowering hydrangea hedges,
pittosporum enclosures and upland cryptomeria. The Pico implementation
follows UNESCO's description of contiguous rectangular plots of local
black basalt. Madeira's tourism authority describes stone-supported
`poios`. [SIARAM hydrangeas](https://siaram.azores.gov.pt/flora/infestantes/hortensia/7.html) ·
[Azores landscape inventory](https://ot.azores.gov.pt/Unidades-Paisagem-Ficha.aspx?id=78) ·
[Pico UNESCO property](https://whc.unesco.org/en/list/1117) ·
[Visit Madeira wine landscape](https://www.visitmadeira.com/en/what-to-do/food-and-wine-enthusiasts/madeira-wine/)

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
createPropModels({ THREE, uniforms, settings }) // { [model]: { geometry, material } }
addIslandFields(tile, { size, level, originX, originY, quality }, add) // void
hydrangeasInBloom(date) // boolean, using the Atlantic/Azores civil date
measureFieldCamera(camera, tilesDir, baseline?) // { centre, levels, inFrame, byModel, medianProjectedWidthBeyond600m }
```

`createPropModels` adds `island-field-strip` and `island-cryptomeria` and
the corresponding `@far` models. The flowering material reads the optional
game settings date during rendering. The `Float32Array` matrix still
uses the original column-major layout. The strip's first column carries
its longitudinal terrain grade, and the second stays vertical. The game
applies the existing prop distance, shadow and floating-origin code.

### Limits

The fallback reconstructs representative parcel dimensions from the data
available in each tile. Adjacent tiles can choose different bearings,
and a short edge setback leaves clearance for neighbouring features.
PTT1 v5–v8 retain generic walls but omit dedicated hedge lines. Coarser
tiles carry fewer roads and simplified buildings, so their clearance can
only use the geometry and raster available at that level. The walls and
hedges are render props. Terrain deformation and walking collision
continue to use the baked surfaces and colliders.

### Measurements

The v8 High CPU replay uses engine tile selection, the normal prop LOD
and distance rules, and the landscape tree filter. The draw and triangle
figures cover all props selected for submission before camera frustum
culling and exclude shadow and landscape passes. The baseline uses
`buildProps` from `2380aea`. CPU times are for the centre L0 tile and
give the median and p90 of 31 warm builds in ms. The replay ran during
other Wave 19 work.

| Camera | Draws before → after | Triangles before → after | Added matrix bytes | L0 median/p90 before → after |
|---|---:|---:|---:|---:|
| Sete Cidades (national) | 93 → 177 | 158,452 → 320,692 | 969,472 | 0.71/0.89 → 1.86/2.26 |
| Pico (national, looking up at the mountain) | 42 → 76 | 19,696 → 106,736 | 556,672 | 0.23/0.32 → 1.45/1.92 |
| Pico (Criação Velha near) | 65 → 111 | 49,314 → 233,998 | 1,150,336 | 0.24/0.25 → 2.96/3.66 |
| Rossio at eye height | 752 → 752 | 1,850,000 → 1,850,000 | 0 | 0.63/0.79 → 0.59/1.31 |

The original Sete Cidades camera's centre tile adds 196 instances,
2 draws and 6,846 triangles. Criação Velha's near tile adds 824
instances, 1 draw and 13,184 triangles. The fixtures produced 3,910
whole pasture parcels of 0.307–1.336 ha and 4,091 corral sides measuring
4.10–8.06 m. Real v5, v6, v7 and v8 emitted the same field instance
counts across five L0 controls at Rossio, Sete Cidades, Criação Velha,
Flores and Calheta, respectively 0, 196, 824, 152 and 77.

| Synthetic fixture | Draws | Triangles | Matrix bytes | Props suite median/p90 (ms) | Full suite median/p90 (ms) |
|---|---:|---:|---:|---:|---:|
| Azores pasture L0 | 2 | 11,312 | 25,088 | 2.26/2.61 | 2.24/2.77 |
| Azores pasture L1 | 1 | 3,200 | 20,480 | 3.49/4.35 | 3.73/4.74 |
| Pico vineyard L0 | 1 | 13,120 | 52,480 | 2.24/3.33 | 2.66/3.94 |

### Camera replay

The [Wave 19 camera file](../../tools/qa/cameras/wave19-W134.json) has 14
validated poses. It includes summer near/far pairs and a winter repeat
at Sete Cidades. Use High, 67° vertical FOV and 1280 × 720. These CPU
measurements count instance centres projected into the camera cone at
L0/L1. They exclude terrain occlusion, antialiasing and rasterisation.
The estimated pixel widths use the nominal strip width and perspective
depth beyond 600 m and exclude strip foreshortening.

| Camera pair | Near/far ground clearance (m) | Near L0/L1 centres | Far L0/L1 centres | Far median width (px) |
|---|---:|---:|---:|---:|
| Flores | 51.82 / 741.82 | 147 / 2,735 | 1,111 / 13 | 0.99 |
| Sete Cidades | 61.17 / 684.77 | 741 / 3,034 | 875 / 0 | 0.67 |
| Pico (Criação Velha) | 50.23 / 705.23 | 4,104 / 2,963 | 6,782 / 80 | 0.43 |
| Horta | 66.32 / 708.32 | 273 / 1,273 | 1,287 / 187 | 0.86 |
| Madeira (Calheta) | 62.11 / 754.11 | 196 / 460 | 209 / 188 | 0.46 |

Lajido has 1,086 field centres in its camera cone, including 602
basalt strips. The Corvo camera has 1,030 centres including 148
cryptomerias. The Lagoa do Fogo control has 22 L0 centres and 2,474
coarse centres, with zero field instances in the lake camera's centre
tile. Sete Cidades has identical instance positions in both seasons.

### Run and verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node client/props/shader-smoke.mjs
node client/props/field-probe.mjs data/tiles-v8
```

The probe accepts a baseline builder path after the tiles directory to
time the old and new builds. A copy of the baseline builder can run
from the props directory, where its relative imports resolve normally.
Node 24.19.0 passed all 34 props tests. ANGLE D3D11 on the RTX 5080 compiled
and linked all four material-hook fixtures. The result covers the field
strip with the sky hook. The game browser and hardware frame-rate
verification remain host checks under the Wave 5 browser rule.

The full suite ran once with serial test concurrency and explicit test
discovery. It took 483.00 s, with 1,996 passes, 2 raw Copernicus skips and
3 reported failures. The failures were the Ribeira (33.83 ms p95) and
Ribeira das Naus (31.33 ms p95) cases against the 30 ms limit in
`test/ground/waterfront.test.js`, plus their parent test. All props tests
passed. The existing dense L0 prop benchmark measured 1.61/2.04 ms in
the props suite and 1.75/2.57 ms in the full suite. The 43.01 s isolated
waterfront rerun put Ribeira at 28.67 ms and Ribeira das Naus at 31.33 ms.
Ribeira das Naus and its parent still failed in that rerun.

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain, roads and areas meet' test/ground/waterfront.test.js
```

### Integration requests

Replay the 14 cameras on the game host with the Wave 5 isolated launcher.
Inspect the far basalt strips at Criação Velha and the poios at Calheta
for subpixel stability. Compare the summer and winter Sete Cidades
poses for the flowering colour and record actual frame timings.

### Enum requests

None.

## Wave 20 (W138)

Defect 69. The pasture planner admits whole paddocks before placing their
boundaries. It subdivides partial pasture candidates near roads, mapped walls,
buildings, tile edges and changes in cover. Collinear sides merge into shared
runs, including staggered T junctions. The strip fitter checks every crossing
of a DTM triangle edge and splits where interpolation would miss the grade.
Quality caps drop whole cells and rebuild the runs when necessary.
The procedural enclosures have no gates. Flores favours hydrangeas, Corvo
favours basalt walls, and both can include evergreen hedges and windbreaks.

Pico uses the same whole-cell approach on low coastal vineyard cover. The
near grid carries contiguous small cells and roughly 1.2 m basalt walls.
A packed occupancy grid merges shared walls in one scan per axis. The
cover check tests the enclosing raster rectangle to keep oblique cells
clear of roads and other land use. The existing
Criação Velha landmark retains priority inside its clearance at L0. L1
uses the coarser grid. The reconstruction follows the locally documented
black basalt construction and contiguous rectangular plots. [UNESCO](https://whc.unesco.org/en/list/1117)

The near hedge uses a smooth-lit cross section with shoulders and a varied
ridge, at about 1.6–2.5 m. The existing one-draw strip batch stays at 16
triangles near and 10 triangles far. The game date drives buds and first
blue in June, full flowering in July and August, fading in September, and
green foliage in winter. Flower heads mix blue, lilac and white. The
fragment shader filters the pattern when heads become subpixel. The
Azores regional inventory documents the flowering hedges and their blue
and white palette. [SIARAM](https://siaram.azores.gov.pt/flora/infestantes/hortensia/7.html)

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
createPropModels({ THREE, uniforms, settings }) // { [model]: { geometry, material } }
addIslandFields(tile, { size, level, originX, originY, quality }, add) // void
hydrangeaBloom(date) // 0..1, Atlantic/Azores civil date
hydrangeasInBloom(date) // boolean, including the September fade
visitPastureCells(bounds, seed, visitCell) // visitCell(west, south, east, north)
corralGrid(bounds, seed, coarse) // { west, south, width, depth, cols, rows }
visitCorralEdges(grid, cells, retained, visitEdge) // packed occupancy, one-based admission ranks
visitEnclosureEdges(cells, visitEdge) // visitEdge(at, start, end, alongX)
measureFieldCamera(camera, tilesDir, baseline?, builder = buildProps)
  // { centre, levels, inFrame, byModel, medianProjectedWidthBeyond600m }
```

`bounds` is `{ minX, minY, maxX, maxY }` in the parcel's metric frame.
`visitEnclosureEdges` takes `[west, south, east, north]` rectangles in that
same frame. `visitCorralEdges` takes a row-major `Uint16Array`. Zero marks
empty cells. The edge scan omits ranks above `retained`.
The tile payload, prop model keys, prop transforms and Madeira contour
placement keep their existing contracts.

### Verification

- The plan test reconstructed 40 bounded fields from the actual packed
  matrices for 20 full-size candidates plus edge subdivisions. The full,
  obstructed and low-quality fixture graphs had zero free endpoints.
- The Pico fixture produced 4,140 bounded cells with zero free endpoints.
  It checked both rendered cell dimensions against 3–10 m and every wall
  height against 1.2 m ± 0.05 m. Across 12 grid seeds, sampled dimensions
  ranged from 4.10 to 8.06 m.
- The oblique Pico fixture with an abrupt terrain ridge retained 3,176
  closed cells with zero free endpoints. The largest sampled difference
  between wall bases and the baked terrain was 0.167 m.
- Real L0 centres at Flores, Corvo, Criação Velha and Sete Cidades produced
  103, 233, 749 and 114 field instances respectively on each of v5–v8.
- ANGLE D3D11 on an RTX 5080 compiled and linked five shader fixtures,
  including the field strip with the sky hook. A separate fixture drew the
  actual near strip at 50 m with the 67°/720 px projection and measured its
  linear palette before scene lighting. Across eight material phases at
  0°, 25° and 50° view elevation, the strict blue pixel fractions were
  36.9%, 38.0% and 49.5% on 12 July. The same poses gave 20.9–33.4% on
  21 June, 10.9–13.6% on 15 September and 0% on 4 December. July also
  measured 7.9–11.9% lilac pixels and 0.3–1.2% white pixels.

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node client/props/shader-smoke.mjs
node client/props/field-probe.mjs data/tiles-v8
```

The focused Node 24.19.0 suite passed all 38 tests in 6.43 s. The synthetic timing
tests use 31 warmed builds and report p50/p90 in milliseconds.

| Fixture | Draws | Triangles | Packed bytes | Focused p50 / p90 (ms) | Full suite p50 / p90 (ms) |
|---|---:|---:|---:|---:|---:|
| Azores pasture L0 | 2 | 5,782 | 20,608 | 3.12 / 3.52 | 3.82 / 4.80 |
| Azores pasture L1 | 1 | 2,030 | 12,992 | 4.42 / 4.98 | 4.98 / 6.02 |
| Pico vineyard L0 | 1 | 11,664 | 46,656 | 4.32 / 4.94 | 4.91 / 5.89 |

The full serial run finished in 554.02 s with 2,032 passes, 2 skips and
2 failures. Both failure entries are from the existing Ribeira das Naus
waterfront timing case and its parent. The ground benchmark recorded
31.17 ms CPU batch p95 against 30 ms. All props tests passed. The dense
L0 prop benchmark measured 1.76 / 2.17 ms p50 / p90 in the focused run
and 2.09 / 2.60 ms in the full run.

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The following v8 High replay counts prop submissions before frustum
culling and shadows. The baseline uses the Wave 19 files from `880206c`
with the same regional imports and model triangle counts. All 421 tile
visits across the four controls yielded identical non-field prop matrices.
CPU times are centre L0 build p50/p90 over 31 warmed builds. The Pico near
replay spends more worker time selecting and joining whole cells and submits
less geometry.

| Camera | Draws before → after | Triangles before → after | Centre p50 / p90 before → after (ms) |
|---|---:|---:|---:|
| Sete Cidades (national) | 177 → 166 | 320,692 → 234,901 | 2.06 / 3.31 → 1.89 / 2.39 |
| Pico (national) | 76 → 73 | 106,736 → 48,566 | 2.02 / 2.24 → 2.13 / 2.44 |
| Pico (Criação Velha near) | 111 → 109 | 233,998 → 170,138 | 3.22 / 3.55 → 6.40 / 7.29 |
| Rossio at eye height | 752 → 752 | 1,850,000 → 1,850,000 | 0.56 / 0.62 → 0.52 / 0.64 |

### Camera replay

All five [Wave 20 camera records](../../tools/qa/cameras/wave20-W138.json)
pass the complete QA schema. The centre of each camera is 50.00 m above the
v8 ground. The High CPU replay counted visible L0/L1 instance centres before
occlusion. Those counts include 102/930 at Flores, 693/0 at Corvo, 3,513/1,263
at Criação Velha and 622/1,018 at Sete Cidades. The winter camera uses the same
pose, weather, local time and instance placements as the Sete Cidades July shot.

### Limits

- Procedural parcels close inside each tile district. Adjacent districts can
  choose different headings, with a setback between their outer enclosures.
  Baked cover, roads and the existing landmark determine the available space.
  This is representative parcel geometry, with no surveyed boundary or gate
  positions inferred from the raster.
- The new props are render geometry. Integrated appearance, scene lighting
  and game GPU timings remain to be checked with the Wave 5 launcher on the host.

### Integration requests

Replay the five camera records at High quality, especially the matched Sete
Cidades dates and the close Corvo and Pico junctions. The native palette
measurement isolates the material and does not include the renderer's exposure.

### Enum requests

None.

## Wave 21 (W144)

Defect 75. Each hydrangea strip encloses a deterministic row of overlapping
ellipsoidal shrub crowns at about 1.75 m centres. The material intersects the
camera ray with the crowns to shape the silhouette and gaps beneath the foliage.
Crown size, green tone and bloom palette vary per shrub. Flower heads cluster
around the crown and south-facing shoulder. The civil date drives the same
June-to-September season, with full bloom in July and August. The distant
representation preserves a largely green line as the crowns become subpixel.
Near and far keep the shared 16- and 10-triangle field models and instance batch.

The v8 Lajedo audit tile `2/0/-17/-34` contains 15,757 `DEFAULT` cells out of
16,384 and no mapped pasture polygons. Wave 20 admitted 1,201 eligible cells
with the immediate 125 m access test and local slope limit. Extending access
from eligible rural roads admitted 1,429 cells with the same relief limits.
The western islands now also admit moderately inclined terrain based on a
24 m grade, up to 520 m elevation, with a tighter local limit at banks and
hard landcover and feature exclusions. The combined eligibility reaches
8,917 cells on this tile. The planner uses the existing staggered field grid,
trims obstructed sides and corners and prioritizes larger complete fields
when the strip cap is reached. The measured Lajedo row count went from 8 to
112 field spans, plus 24 roadside spans. Within the lower, gentler pasture
control, the largest open patch went from 3.39 to 1.93 ha in the 4 m audit
grid. The emitted spans form 10 closed paddocks of 0.2–2 ha with no free ends.

Roadside hydrangeas follow eligible Azorean L0 primary, secondary, tertiary
and unclassified roads. Offset joins follow the baked centreline, with a
7.5 m setback beyond its estimated half width. Clearance checks reject
carriageways, mapped barriers, unsuitable cover, steep verges, built-up
land and nearby buildings. Runs shorter than 8 m are omitted. The roadside
and field spans share the per-tile pasture budget. Pico's vineyard district
gives priority to the basalt currais.

The colour balance uses the documented Azorean blue-and-white hedge palette
and the influence of soil acidity on blue-flowering hydrangeas. The tile
inputs supply no soil chemistry. The Faial road camera lies on the northeast
slope of the caldera, near the protected forestry reserve whose surrounding
pastures are documented as hydrangea enclosures.
[SIARAM hydrangeas](https://siaram.azores.gov.pt/flora/infestantes/hortensia/7.html)
· [Soil acidity study](https://www.jstage.jst.go.jp/article/jjshs1925/36/1/36_1_122/_article/-char/en)
· [Faial forestry reserves](https://drrf.azores.gov.pt/reservas-florestais-de-recreio-do-faial/)

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
addIslandFields(tile, { size, level, originX, originY, quality }, add) // void
createPropModels({ THREE, uniforms, settings }) // { [model]: { geometry, material } }
hydrangeaBloom(date) // 0..1, Atlantic/Azores civil date
fieldObstacles(tile, size, n, sampleStep, accessRadius, roadside)
  // { blocked: Uint8Array, bearings, nearAccess(x, y), clearVerge(x, y) }
visitRoadVerges(roads, visit) // invokes visit([x0, y0, x1, y1]) in tile-local metres
```

### Verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node client/props/shader-smoke.mjs
```

Node 24.19.0 passed all 41 props tests in 7.24 s on the final focused run. The checks
reconstruct the real Lajedo enclosures, check both sides of a rural road at
a junction and village, and verify dated season changes and the camera schema.
ANGLE D3D11 on an RTX 5080 compiled and linked five shader fixtures, including
the field material chained with the sky hook. At 50 m the rendered silhouette
varied by 7 px across the sampled crown tops, with 27.8% gaps across 1,120
columns at the base probe. On 12 July, the head palette occupied 27.4%, 36.6%
and 44.6% of visible pixels at 0°, 25° and 50° view elevation. Blue occupied
19.7–31.2%, lilac 7.0–12.2% and white 0.7–1.2%. The same views measured
18.9–30.2% total on 21 June, 14.4–22.9% on 15 September and 0% on 4 December.
The actual 10-triangle proxy at 600 m produced 132 foreground pixels, all green.
The harness measures the material palette and silhouette before scene lighting.

The v8 High CPU replay counts prop submissions before the frustum and
shadow passes. It uses the same budgets as Wave 20. The Pico and Rossio
draw counts agree with the Wave 20 replay. The extra verge-only batch in
Sete Cidades adds a draw and the aggregate triangle count is lower.

| Camera | W138 draws / triangles | W144 draws / triangles | Draw / triangle cap |
|---|---:|---:|---:|
| Sete Cidades | 166 / 234,901 | 167 / 233,147 | 177 / 320,692 |
| Pico | 73 / 48,566 | 73 / 48,496 | 76 / 106,736 |
| Criação Velha near | 109 / 170,138 | 109 / 167,698 | 111 / 233,998 |
| Rossio at eye height | 752 / 1,850,000 | 752 / 1,850,000 | 752 / 1,850,000 |

The synthetic CPU figures use 31 warmed builds and report p50 / p90 in
milliseconds.

| Fixture | W138 baseline in this workspace | Final focused run | Full serial suite |
|---|---:|---:|---:|
| Dense L0 props | 2.10 / 2.63 | 2.23 / 2.94 | 2.11 / 3.10 |
| Azores pasture L0 | 3.84 / 4.39 | 3.46 / 5.86 | 3.53 / 4.43 |
| Azores pasture L1 | 5.36 / 6.92 | 5.11 / 6.14 | 4.72 / 5.61 |
| Pico vineyard L0 | 4.77 / 5.96 | 4.90 / 5.99 | 4.25 / 5.04 |

The full serial run took 628.05 s with 2,037 passes, two Copernicus TIFF
skips, and ten failures outside props. Two Wave 8 building assertions
(profiles and chimneys) ran twice and the Wave 15 Évora ANGLE check failed.
The waterfront L0 parent test and four of its sites failed the 30 ms p95
budget. Full-suite p95 in ms/build was 39.00 at Ribeira, 36.33 at Ribeira
das Naus, 33.83 at Cais do Sodré and 34.00 at Aveiro.
The isolated waterfront run took 51.71 s. Ribeira (34.00 ms) and Ribeira
das Naus (36.33 ms) still exceeded 30 ms, and Cais do Sodré and Aveiro
both passed at 28.67 ms.

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Limits

The field and verge locations are inferred from the baked cover, terrain and
line geometry within each tile. Adjacent tile data, measured hedgerows, gate
positions and soil chemistry are outside the input. The shader shapes the
visible surface and uses the strip hull for depth and shadow casting. The
game's integrated lighting, silhouettes and GPU frame rate require a browser
run on the game host.

### Integration requests

The [five Wave 21 cameras](wave21-W144.json) are under `client/props/`
because the Wave 21 ownership table limits W144's writes to props and its
tests. The capture tool accepts this path directly on the browser-capable host.

```powershell
node tools/qa/tour.mjs http://localhost:8080 client/props/wave21-W144.json logs/qa/wave21-W144
```

Replay the July views of Corvo, Lajedo, Faial and Sete Cidades at High quality
and compare Sete Cidades with the December pose. The Faial camera sits 7 m
above the baked ground and targets an approximately 31 m roadside run.
Centre L0 tiles replayed on v5, v6, v7 and v8 emit 228 spans at Corvo,
197 at Lajedo, 259 at Faial and 106 at Sete Cidades across all four bakes.
The centre tile in the Faial view contains 24 roadside spans, six with
centres in the camera frustum before occlusion.

### Enum requests

None.

## Wave 22 (W148)

Defect 78. Within 52 m, each hydrangea crown carries irregular leaf
clusters around a broad, low core. The visible rays intersect both the
leaf clusters and independent round flower heads. Heads measure 15–25 cm
in July and favour the upper and south-facing foliage. The material uses
the first intersection for its visible silhouette, palette and lighting
normal. Individual shrubs keep seeded tints, and the Atlantic/Azores civil
date drives budding, full bloom and the autumn fade. Crown relief and colour
blend into the Wave 21 distant shrubs over 52–72 m. Basalt strips and the
upland Cryptomeria model keep their existing materials and geometry.

Green hedges use overlapping dark Pittosporum crowns with a glossier
finish, variable width and seeded individual height within ±25% of the
nominal crown height. The local form references the documented Azorean
use of incenso for hedges and the rounded flower heads of mophead
hydrangeas. [SIARAM incenso](https://siaram.azores.gov.pt/flora/infestantes/incenso/2.html)
· [SIARAM hortênsia](https://siaram.azores.gov.pt/flora/infestantes/hortensia/7.html)
· [RHS mophead profile](https://www.rhs.org.uk/plants/40792/hydrangea-macrophylla-h/details)

Roadside hydrangeas aim for a 1.23 m setback from the carriageway edge,
measured to the row centre. The planner uses the renderer's width and
conservatively accounts for its mitered bends. Each simplified chord gets
a clearance sample at most every 25 cm against nearby road and barrier
segments. A hedge footprint clears the carriageway at junctions. Existing
sidewalk, settlement, cover, slope and tile-edge exclusions apply. Where
the 4 m road raster covers the verge, the next cell on the landward side
must carry eligible rural cover.

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
addIslandFields(tile, { size, level, originX, originY, quality }, add) // void
createPropModels({ THREE, uniforms, settings }) // { [model]: { geometry, material } }
hydrangeaBloom(date) // 0..1, Atlantic/Azores civil date
fieldObstacles(tile, size, n, sampleStep, accessRadius, roadside)
  // { blocked: Uint8Array, bearings, nearAccess(x, y), clearVerge(x, y) }
visitRoadVerges(roads, visit) // invokes visit([x0, y0, x1, y1]) in tile-local metres
```

The shared field-strip batches continue to use 16 near and 10 far
triangles per span. The two geometries share one material and have
conservative bounds for the shader silhouette. The payload retains the
existing model keys, matrices and PTT1 contract.

### Measurements

The native ANGLE/D3D11 test on the RTX 5080 compiled and linked five GLSL ES
3 fixtures, including the field strip with the sky hook. Its 67°/720 px
projection measured the following before scene lighting.

| Check | Result |
|---|---:|
| Winter crown contour RMS residual from a fitted ellipse, 8 m | 0.79% core, 3.60% leafy crown |
| Median ray-depth relief of July heads above winter foliage, 8 m | 0.084 m, 7,469 pixels |
| July floral pixel share at eye height, 8 m / 30 m | 29.0% / 27.5% |
| July floral pixel share at 50 m, 0° / 25° / 50° view elevation | 27.5% / 31.8% / 37.6% |
| December floral pixels, 50 m | 0% |
| Uncovered columns near the July base, 50 m | 7.3% |
| Pixels changing silhouette or more than 48 blue levels across 59.9–60.1 m, matched magnification | 1.28% |
| Green crown height p10 / p90, nominal 2.25 m, 32 m | 1.65 / 2.59 m across 1,648 columns |
| July green pixels at 600 m | 132 / 132 |

The curved-road fixture measures a 1.230–1.240 m setback. The v8 Faial
camera tile `3/0/-116/-12` contains 24 verge spans covering 487.61 m.
Sampling their centres every 20 cm gives 1.147–1.314 m outside the
nearest eligible carriageway. The Faial, Sete Cidades and Lajedo audit
tiles produce byte-identical field matrix buffers across v5–v8.
Lajedo's enclosure audit retains ten closed paddocks and reduces the
largest open patch in the lower pasture from 3.39 to 1.93 ha.

The v8 High CPU replay counts all prop submissions before view culling
and shadows. The baseline uses the Wave 21 props builder at `d2b860c`.
The Lajedo limit is a dedicated regression test for the Wave 22 pose.

| Camera | Draws / triangles before | Draws / triangles after | Budget |
|---|---:|---:|---:|
| Sete Cidades | 167 / 233,147 | 167 / 233,517 | 177 / 320,692 |
| Pico | 73 / 48,496 | 73 / 48,496 | 76 / 106,736 |
| Criação Velha near | 109 / 167,698 | 109 / 167,698 | 111 / 233,998 |
| Rossio at eye height | 752 / 1,850,000 | 752 / 1,850,000 | 752 / 1,850,000 |
| Lajedo low aerial | 111 / 128,394 | 111 / 128,470 | 111 / 129,000 |

### Validation

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node client/props/shader-smoke.mjs
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

Node 24.19.0 passed all 43 props tests in 8.65 s. The synthetic timing
fixtures use 31 warmed builds and report p50 / p90 in milliseconds.

| Fixture | Wave 21 baseline | Focused Wave 22 | Full serial suite |
|---|---:|---:|---:|
| Dense L0 props | 1.80 / 2.27 | 1.92 / 2.78 | 1.86 / 2.54 |
| Azores pasture L0 | 3.79 / 4.51 | 3.89 / 5.08 | 3.12 / 4.20 |
| Azores pasture L1 | 4.69 / 5.57 | 4.84 / 6.86 | 4.85 / 6.61 |
| Pico vineyard L0 | 4.26 / 5.19 | 4.08 / 4.72 | 5.03 / 7.65 |

The standard field shader fixture compiled and linked in 313 ms in the
final focused run, against 84 ms in the baseline run. This measures a
standalone ANGLE fixture on a shared machine. Integrated link and frame
times remain unmeasured.

The full serial run took 500.20 s with 2,056 passes, two Copernicus skips
and four failures outside props. The inland shore assertion for drawdown
shader ordering failed. Ribeira and Ribeira das Naus each measured
31.33 ms CPU batch p95 against a 30 ms limit, failing both waterfront
subtests and their parent. All props tests passed in this run.
The targeted ground rerun took 41.14 s. The drawdown assertion failed
again. Ribeira passed at 28.67 ms p95 and Ribeira das Naus still measured
31.33 ms p95, which also failed its parent.

### Camera replay and limits

[The five Wave 22 cameras](../../tools/qa/cameras/wave22-W148.json) use High
quality in clear nortada weather. The Faial eye and aerial views stand
1.70 and 30.00 m above the local terrain. Their nearest forward verge
centres are 10.49 and 34.65 horizontal metres away. Lajedo is 32.00 m above
the pasture with the nearest forward hedge centre 26.72 m away. The São
Miguel view is at eye height with a green hedge centre 19.00 m away.
The December control repeats the Faial eye pose.

The renderer still uses the strip hull for scene depth and shadow casting.
The ray tests supply the visible contour and normal. The verge planner
uses the local tile's road data and does not infer a surveyed hedge, ditch
or gate from the landcover raster.

### Integration requests

Replay the July and December poses with the Wave 5 browser launcher.
Inspect the silhouettes, shadows and the change in near-shader GPU cost
under integrated lighting.

### Enum requests

None.

## Wave 27 (W160)

Defect 100. Parked and moving cars use one procedural library. Its five unbranded
bodies differ in silhouette, wheelbase, cabin profile and height. The near hulls
have curved fender openings, recessed tyres, wheel wells, chamfered body shoulders,
dark glazing split by pillars, shaped lenses and bumper seams. The van has a solid
cargo body, a rear-door seam, vertical rear lenses and mostly white paint. The
ivory and sea-green/black taxis use the saloon form and carry unmarked roof lamps.
Buses, motorbikes, tuk-tuks, trams, funiculars and boats retain their transport
geometries.

The shared weighted mix is 43% hatchback, 22% small crossover, 14% estate,
12% compact van and 9% saloon. These are authored weights for the game. The ACAP
2025 registrations inform the prevalence of hatchbacks and compact crossovers.
BASF's regional paint report informs the neutral palette, with dark blue and
a few muted colours. The Portuguese taxi regulation supplies the existing livery
references. [ACAP registrations, table 40](https://portugalglobal.pt/media/o1hffzok/relat%C3%B3rio-estat%C3%ADsticas-do-sector-autom%C3%B3vel-edi%C3%A7%C3%A3o-2026.pdf#page=65)
· [BASF EMEA paint report](https://www.basf.com/dam/jcr%3A44cf0790-52d7-4ae7-a754-5d3ddfeb927e/basf/coatings/global/Press-Releases/2026/01/BASF-Color-Report-2025/BASF_Color_Report_2025_EN.pdf#page=5)
· [Portuguese taxi livery and roof lights](https://diariodarepublica.pt/dr/detalhe/portaria/451-2023-812826260)

The worker keeps the same curb stations, elevations and orientations. Life takes
ownership of the corresponding instance submissions while each L0 tile is visible.
Parked and moving cars can share the same body/LOD batch. Instances are chosen
against the camera, with complementary opaque dither coverage across 25–35 m and
76–94 m. There are up to 15 private-car batches and six taxi batches across the
visible tiles. Cast shadows use the near and middle hulls. When Life is unavailable,
the tile renderer can still use the standard near/far prop catalogue. The old
stationary renderer applied its distance limit to the tile. The new parked pass
applies the quality limit and frustum to individual vehicles.

Defect 101. Life walkers keep to the right of their route when space allows and
adjust their path and speed when another walker is ahead. In the 64 m view radius,
Life and W155 shopping walkers share a same-frame spacing grid with a 0.50 m
body-centre target. They can step up to 0.56 m laterally when the previous placement
would be too close. The test allows fewer than 2% of same-floor neighbouring pair
samples (pairs within 1 m) below 0.50 m. The offset decays as the gap opens, and
in the game an offset that enters a footprint is rejected. Encounters run on
their separate character scheduler.

### Interfaces

```js
carBody(seed) // one of the five CAR_BODIES keys
carPaint(seed, model) // sRGB 0xRRGGBB for instance paint
createVehicleGeometry(THREE, model, lod = 0) // BufferGeometry, lod 0/1/2 = near/mid/far
createVehicleMaterial(THREE, uniforms, fade = false) // MeshStandardMaterial
visitVehicleLods(distanceSquared, visit) // invokes visit(lod, signedFade) for each visible LOD
// LifeModels receives the existing parked matrix and paint buffers.
models.putParked(model, distanceSquared, matrices, offset, colors, shiftX, shiftZ)
// LifeRuntime receives the existing visible tile group and payload.
life.onTileAdded(key, payload, group)
```

### Validation

```powershell
node --test --test-concurrency=1 test/life/ test/life/crowd.test.js test/life/wave27.test.js 'test/props/*.test.js' test/characters/ test/characters/shopping.test.js
node client/life/measure-wave27.mjs b0ae6e5
node client/props/shader-smoke.mjs
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}' client/landmarks/lisboa/wave7-registry.test.mjs client/landmarks/sul/wave7.test.mjs
```

Node 24.19.0 passed 100 targeted tests. The 200-seed sample produced 89
hatchbacks, 37 crossovers, 29 estates, 27 vans and 18 saloons. The near private
cars use 406–430 triangles. Tests verify the fender openings and recessed
tyres from actual geometry, a combined 300 parked and 100 moving car workload,
rebase and tile retirement, and silhouette continuity. Across five yaw angles,
two pitches, seven bodies and both transitions, the minimum adjacent silhouette
area ratio was 0.963 and the minimum intersection-over-union was 0.952.
The vehicle and sky-patched fleet shaders compiled and linked on ANGLE D3D11
with the RTX 5080 in 19 and 52 ms respectively in the standard-material harness.

The 60-second v8 Baixa replay recorded 16 overlaps in 9,610 neighbouring
same-floor pair samples (0.1665%, with 1,140,905 same-floor pair samples in all).
The shopping population reached its High cap of 84 at both W157 views and
the graph population reached 1,244. The existing W155 shopping and W46
encounter tests passed.

The full serial run took 548.73 s and reported 2,118 passes, two skips for
missing Copernicus TIFFs and two failure entries. Both entries came from the
Ground waterfront budget. Ribeira measured 33.83 ms CPU batch p95 against
30 ms and its parent test also failed. All Props and Life checks passed.
The dense Props fixture took 2.04 ms median and 2.85 ms p90 in the focused
suite, and 2.03 ms median and 2.51 ms p90 in the full suite. It emitted
7,425 props in 25 batches and 484,800 bytes of packed placement data.

### Paired timings under load

The paired Node replay alternates builds in one process against `b0ae6e5`.
Each uses nine v8 L0 tiles, High, 22 June 2026 at 16:00 local time, 60 simulated
seconds at 60 Hz and 1,200 measurements after warm-up. The road vehicle run
measures traffic simulation, parked selection, frustum tests and instance writes
with a Three.js test double. It excludes scheduled transit, pedestrians, shadow
passes and GPU work. The old static parked counts include a whole batch when
any member intersects the camera, while the new renderer submits the visible
members. Counts are from the final frame and include overlapping LODs.

| Road vehicles | Draws | Triangles | Submitted instances | Update p50 / p95 (ms) | p50 / p95 ratio |
|---|---:|---:|---:|---:|---:|
| Rua Augusta, Lisbon | 26 → 13 | 178,186 → 35,890 | 630 → 241 | .071 / .313 → .167 / .397 | 2.35 / 1.27 |
| Cais da Ribeira, Porto | 30 → 9 | 97,292 → 19,428 | 515 → 134 | .080 / .314 → .149 / .399 | 1.86 / 1.27 |

Both versions simulate 253 moving vehicles at each view. The Windows
thread CPU timer quantizes batches of 40 frames in coarse steps, including zero
readings in the baseline vehicle medians. The paired wall-clock quantiles above
resolve update duration within the frames.

| W157 crowd view | Draws | Triangles | Update p50 / p95 (ms) | p50 / p95 ratio |
|---|---:|---:|---:|---:|
| Rua Augusta towards the arch | 4 → 4 | 84,552 → 84,552 | .484 / 1.549 → .492 / 1.530 | 1.02 / .99 |
| Rua de Santa Catarina | 5 → 5 | 101,194 → 101,574 | .581 / 1.714 → .626 / 1.701 | 1.08 / .99 |

The crowd replay includes Life and Shopping, with vehicle and timetable simulation
disabled as in W157. Both p95 results are within 2 ms. The Node timing harness
uses the view wedge and the engine's floating origin. The production occupancy
check against buildings uses the live collision service when available.

### Cameras and limitations

The [eight QA cameras](../../tools/qa/cameras/wave27-W160.json) pass the complete
camera schema. The Évora close view is 3.00 m horizontally from a parked van in
tile `0/0/38/-239` and 1.68 m above the sampled terrain. It frames the rear
quarter with the wheels and glazing in view. Test the original Évora, Guimarães,
Sintra and Angra eye-height views, and use the Cascais 16:00 pose for passing
walkers. The camera capture and browser GPU timings remain unmeasured in
the worker environment.

The near spacing pass makes bounded lateral adjustments. Tight junctions and
densely occupied paths can still produce closer pairs, and the adjustment can
move a planted shoe sideways. The fleet uses opaque shaded glazing. The parked
placements still infer usable curb space from baked roads.

### Integration requests

Replay the eight cameras on the isolated browser host. At the two 16:00
performance views, measure GPU frame time with the same v8 bake, High preset and
camera in both runs. Inspect the Évora close pose and Cascais crossing in motion.

### Enum requests

None.

## Wave 27 (W164)

Yard fruit trees and ramadas use the existing instanced crown models and
near/far selection. See [Ground's W164 notes](../ground/NOTES.md#wave-27-w164)
for the placement API, W162 plan handoff, v8 placement tests, draw and
timing measurements, and camera replay.

### Integration requests

The L0 worker handoff is documented in Ground's W164 notes.

### Enum requests

None.

## Wave 28 (W169)

### Yard detail

Citrus fruit sit in clusters on the actual mesh surface, with offsets of
−2.1 to +0.3 cm relative to the hit point. Lemons and laden oranges carry
24 fruit each and city orange meshes carry eight. Each piece has a
hexagonal section and stays within 12 cm at the largest ordinary tree
scale. The existing tree batch carries the fruit, and far geometries
carry zero fruit. Regional styles select a single orange geometry for
an entire L0 tile, so a staged extension can reuse the base's batch.
[Universidade de Lisboa, sweet orange diameter](https://repositorio.ulisboa.pt/bitstreams/c68e2c3f-4c42-4b57-acc5-69660a5f9dda/download#page=28)
· [University of Florida IFAS, lemon shape and length](https://ask.ifas.ufl.edu/publication/HS402)

Olive yards have bent grey trunks and seeded crown-top heights of
4.20–6.27 m. Figs have modelled lobed leaves, spreading crowns in both
LODs and near heights of about 2.27–3.33 m. Ramada crossbars stand at
1.90–2.06 m, with granite posts and a vine canopy. Sizes vary
deterministically by building source and keep the horizontal clearance
of the original yard plants.
[RHS, olive height and form](https://www.rhs.org.uk/plants/olives)
· [RHS, fig stature and leaf shape](https://www.rhs.org.uk/plants/503989/ficus-carica-olasz-barna/details)
· [CVRVV, elevated vine training](https://viticultura.vinhoverde.pt/pt/os-vinhos/vinha/)

High-detail L0 adds three raised vegetable rows on each selected plot, a
row of stalked couve galega, low greens or onions, and a short wire
boundary. Some plots have a 1.72 m cane frame with climbing beans in the
northern model or fruiting vines in the centre and south. Northerly models
have taller kale, and central plots draw cane frames more often. Existing
yard species weights supply citrus in Algarve settlements and vine ramadas
in the Minho. Crop mixes and their frequencies are procedural.
[INIAV, Portuguese leafy brassica varieties and stature](https://www.iniav.pt/images/publicacoes/2024/Colecao_de_couves_portuguesas_Vida_Rural_1898_junho24.pdf#page=4)
· [INIAV, Portuguese crop landrace inventory](https://www.iniav.pt/images/Recursos-Geneticos/Portuguese_Inventory_of_Food_and_other_Agricultural_crop_Landraces_A3size.pdf#page=158)
· [DGADR, Algarve citrus PGI](https://tradicional.dgadr.gov.pt/en/categories/fresh-fruit/690-citrinos-do-algarve-pgi)

Recorded W162 yards have priority. Some mapped homes can use a clear
rear edge on settled land. Plot bounds clear road and sidewalk
envelopes, mapped areas, reserved footprints, buildings and mapped and
planned yard trees in the available halo. Crops follow a fitted ground
plane, with placements rejected above 25% grade or 12 cm deviation at
the nine sampled positions. Plots are visual props, use the existing
terrain colour under the rows, and are omitted for a direct detail-0
build. Street-level view quality and GPU cost still need host replay.

### Interfaces

```js
planYardProps(tile, { infillPlan?, neighbours?, landmarkFootprints?, detail? } = {})
  // -> { model, x, y, z, yaw, scale, source, rise?, depthRise? }[]
planYardVegetation(tile, options = {}) // vegetation placements only
buildYardProps(tile, opts = {}) // -> { instances }, includes yard trees and hortas
buildProps(tile, opts = {}) // -> { instances }, yards: false omits the entire yard pass
```

`rise` and `depthRise` are plot elevation increments per model-local
metre along X and Z in the instance matrix. Options carry the owner
plan, the decoded neighbours and any landmark footprints. W167's full
and base Props calls already supply these options. The extension still
uses `yards: false`. There is one crop family per tile with at most two
instance batches, one per geometry variant. Existing W165 planner and
worker messages carry the same building plan and instance layout.

### Measurements

The v8 High/detail-1 benchmark uses Node 24.19.0 and alternates
`98b2b5d` and workspace Props code and catalogues in one process. It
warms up each variant for 32 builds, then alternates 24 pairs of
64-build batches. Both variants receive the same decoded tiles and
infill plans and share the dependencies outside Props. Draws and
triangles are unculled near-LOD instance
submissions. Timings cover Props only and exclude building planning,
mesh transfer, texture painting and GPU work. Absolute times were
measured under shared desktop load.

| v8 L0 control | Plots | Draws before → after (ratio) | Triangles before → after (ratio) | Wall p50/p95 before → after (ms) | Thread CPU p50/p95 before → after (ms) | Median paired wall / CPU |
|---|---:|---|---|---|---|---|
| Glória do Ribatejo `0/0/-86/-136`, 57.4% host CPU | 9 | 15 → 17 (1.133×) | 184,146 → 201,764 (1.096×) | 1.954/2.266 → 1.968/2.380 | 1.953/2.203 → 1.953/2.438 | 1.016× / 1.000× |
| Ervedosa do Douro `0/0/108/325`, 55.1% host CPU | 9 | 11 → 13 (1.182×) | 107,406 → 118,954 (1.108×) | 1.268/1.618 → 1.369/1.808 | 1.219/1.703 → 1.469/1.703 | 1.075× / 1.013× |
| Santarém `0/0/-94/-94`, 45.8% host CPU | 0 | 18 → 18 (1.000×) | 147,362 → 147,362 (1.000×) | 1.552/1.832 → 1.566/1.793 | 1.469/1.719 → 1.469/1.719 | 0.968× / 0.991× |

The workspace/baseline wall p95 ratios are 1.050×, 1.118× and 0.979×.
Thread CPU p95 ratios are 1.106×, 1.000× and 1.000×. The Rossio near
centre stays at 65,790 submitted tree triangles over 11 draws.

### Verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/workers/index.js 'test/workers/*.test.js'
node client/props/benchmark-yards.mjs 98b2b5d
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The isolated Props and Workers suite passed 77 checks in 57.13 s. On v8
the production sender transferred 48 trees and nine plots at Glória,
26 trees and nine plots at Ervedosa, and one tree at Santarém. The full
and combined staged instance buffers match. The owner planner runs
once per independent full or base request and zero times for the
extension. The W165 pooled requests retain one leader run. The same
streaming tests passed on v5, v6 and v7. Model checks bound fig and
fruit silhouettes and plot footprints, and the Glória clearance test
checks the complete plot rectangles, including a supplied reservation.

The full serial source suite ran 149 files in 523.79 s. It reported
2,041 passes, two skips for unavailable raw DEM inputs and three Ground
failure entries. The dense L0 budget test failed. The v7 waterfront
budget failed at Ribeira (31.33 ms CPU batch p95 against 30 ms), with a
failure entry for the enclosing test. Props and Workers passed in the
full run. The synthetic dense Props benchmark measured 1.91 ms median
and 2.73 ms p90 in the focused recheck, and 2.19 ms median and 3.05 ms
p90 in the full suite.

### Integration requests

Replay [the four poses](../../tools/qa/cameras/wave28-W169.json) on v8
at High and compare with `98b2b5d`. Glória faces a lemon at 4.85 m.
Ervedosa is the existing street control. Soajo and Salir face their
regional cane-frame plots from 5.50 m and 1.65 m above decoded terrain.
The numerical pose check places a ramada 2.96 m from the Soajo plot and
a lemon 7.01 m from the Salir plot. Both sight lines clear the mapped and
inferred house footprints. Check the image and GPU frame cost on the
host with the isolated browser runner.

### Enum requests

None.

## Wave 30 (W191)

Defect 122. Mainland deciduous trees use the sky's live `uSeason` uniform.
Foliage turns amber, lobes retract towards their branches, and bare trees
retain their trunks and main forks. The near and far models reuse existing
crown triangles for secondary winter branches. Colour, depth and point-light
shadow shaders use the same deformation. Date changes reuse the existing
model keys, instance buffers, LODs and submissions.

### Classification and timing

| Habit in the model | Props |
|---|---|
| Deciduous on the mainland | `broadleaf` (generic ash, lime, birch and other deciduous street trees), `plane`, `chestnut`, `oak` (deciduous oaks including Pyrenean oak), `poplar`, `jacaranda` (temperate-climate habit), `fig`, `ramada` (grapevine) |
| Evergreen | `conifer`, `stone-pine`, `maritime-pine`, `eucalyptus`, `cork-oak`, `holm-oak`, `olive`, `palm`, `orange`, `orange-laden`, `lemon`, `cypress`, `laurel`, all montado aliases and proxies, field cryptomeria and Pittosporum |
| Existing island shrub treatment | The field strip also represents deciduous hydrangea. It retains its existing foliage and bloom treatment in the Azores. |

The baked generic enum covers both habits. The renderer approximates generic
mainland broadleaf trees as deciduous and retains island foliage, including
exotic street trees. Dedicated evergreen keys retain their original
materials. The authored timing uses the Landscape leaf and autumn windows
with species and instance offsets. Elevation and a north-east mainland
gradient delay spring leaf-out and advance autumn. The shader recovers the
tree's location in zone metres from its instance transform and floating origin.

[Lisbon street-tree inventory](https://repositorio.ulisboa.pt/bitstream/10400.5/469/15/quadro_arvores.pdf)
· [Palmela municipal tree catalogue](https://diariodarepublica.pt/dr/detalhe/regulamento/1111-2025-937071252)
· [Elvas municipal tree catalogue](https://files.diariodarepublica.pt/2s/2025/12/232000000/0020200228.pdf#page=19)
· [Tapada da Ajuda jacaranda](https://www.isa.ulisboa.pt/pbta/colecao-botanica/jacaranda-mimosifolia)
· [ICNF deciduous oak habitat 9230](https://www.icnf.pt/api/file/doc/169514073edafb0e#page=24)
· [European Atlas of Forest Tree Species](https://forest.jrc.ec.europa.eu/en/european-atlas/atlas-download-page/)
· [Chestnut phenology in Portugal](https://run.unl.pt/server/api/core/bitstreams/b525e37a-cae3-4392-bcce-4f1943b2a906/content#page=7)
· [Pyrenean oak altitudinal phenology](https://www.sciencedirect.com/science/article/abs/pii/S0168192319304496)
· [Madeira laurisilva](https://whc.unesco.org/en/list/0934/)
· [Azores forest and hedgerow species](https://ot.azores.gov.pt/Unidades-Paisagem-Ficha.aspx?id=77)
· [RHS hydrangea](https://www.rhs.org.uk/plants/286079/hydrangea-macrophylla-endless-summer/details)

### Interfaces

```js
createPropModels({ THREE, uniforms?, settings?, player?, origin?, scene? })
// { [model]: { geometry, material } }
treeSeason(season, { leafOut?, e?, n?, h?, variation?, zone? } = {})
// { leaves: number, autumn: number }, both in [0, 1]
```

Season uses a fractional calendar year. `TREE_LEAF_OUT[model]` supplies the
species offset or zero for an evergreen. The game scene installs shared
depth and distance materials when each visible tile group attaches,
including staged extensions. Disposing the catalogue removes the scene
listener and disposes both shadow materials. Standalone callers can supply
`uniforms.uSeason` to exercise the colour pass. The default is summer.

### Verification

```powershell
node --test --test-concurrency=1 test/props/index.js 'test/props/*.test.js' test/landscape/index.js 'test/landscape/*.test.js'
node client/props/measure-tree-season.mjs 4147fd7 data/tiles-v10
node client/props/shader-smoke.mjs
node client/landscape/shader-smoke.mjs
```

The focused suite passed 166 tests with zero skips. The isolated v8 Rossio
check retained 11 centre tree draws and 65,790 submitted centre triangles,
and 520 selected tree draws and 1,020,408 submitted triangles before
frustum culling. All 42 near/far prop tree models have equal summer
position, normal, colour and canopy-light arrays against `4147fd7`. Two
seasonal vertex attributes add 32 bytes per vertex to the deciduous model
geometries shared by the tile instances. ANGLE D3D11 on an RTX 5080 compiled
and linked the seasonal colour, jacaranda bloom and seasonal depth
fixtures. Compile/link took 172, 172 and 31 ms respectively.
The final aerial scatter shader compiled and linked in 366 ms. The six
season-specific classification, curve, scatter and shadow checks also passed
after the aerial branch path was added.

The full serial source suite ran 170 entry points in 661.53 s. It passed
2,161 checks with zero failures and two skips. The explicit test list
avoids traversing the national bake directories during discovery.

High v10 Node replay under desktop load. Counts are before camera-frustum
culling and show tree props and landscape separately. Tree counts exclude
furniture and vehicles. Shadow batches are eligible before individual
shadow frustum tests. The winter triangle column counts the tree triangles
that keep a geometric surface after the December deformation. Worker time
is per centre-tile Props plus Landscape build in 24 alternating pairs of
five builds per date.

| Control | Tree draws / shadow-eligible batches, both dates | Tree triangles submitted / noncollapsed in December | Scatter draws / submitted triangles | December p50 / p95, July p50 / p95 (ms) | Paired p50 ratio |
|---|---:|---:|---:|---:|---:|
| Bragança | 454 / 5 | 7,482,374 / 6,428,911 | 6 / 117,296 | 7.665 / 8.876, 7.685 / 8.665 | 1.009 |
| Évora montado | 273 / 0 | 249,184 / 249,184 | 1 / 149,985 | 3.362 / 3.984, 3.294 / 3.712 | 1.053 |
| Montemor montado | 264 / 0 | 1,919,268 / 1,919,268 | 3 / 149,961 | 3.923 / 4.227, 3.965 / 4.385 | 0.980 |

Bragança's centre has 552 chestnut and 403 generic broadleaf instances.
Both montado controls have zero classified deciduous tree props in the
selection. Changing the date itself only updates the existing uniform.
The paired CPU figures measure the worker builds used by these views.

### Integration requests

Run the before/after [ten camera replays](wave30-W191.json) on the v10
browser host at High. Use the same render backend and the same weather
code in both runs. The Bragança camera keeps the original terrain-relative
height used by the winter survey. The Braga rain pose keeps its framing
and weather but uses 21 June for the summer comparison. Compare the four
summer controls at mean absolute RGB difference ≤ 0.1. Inspect autumn
colour, twig silhouettes, shadow thinning and the evergreen winter controls.
The Wave 5 browser self-check stopped at `Win32_Process: Access denied`.
Paired PNGs, RGB differences and scene GPU timings remain unmeasured.

```powershell
node tools/qa/tour.mjs http://localhost:8081 client/props/wave30-W191.json logs/qa/w191-baseline
node tools/qa/tour.mjs http://localhost:8080 client/props/wave30-W191.json logs/qa/w191-candidate
node tools/qa/compare.mjs logs/qa/w191-baseline logs/qa/w191-candidate logs/qa/w191-compare
```

### Enum requests

None.

## Wave 30 (W200)

`planStreetLamps` checks each fixture before indexing its base, head and
light pool. The shared plan drives both Props instances and Ground pools.
An inferred waterfront pole can move inward from the verge to its deck.
A fixture within a raised deck footprint can use its corrected height.
Open-water bases without support are rejected.

In Pinhão v10, Cais 4 still has no planned lamp. Cais 5 and Cais 6
keep their existing inferred lamps. Their bases moved approximately 0.86 m
inward and rose from 73.01 m and 73.32 m to 73.70 m. Road mesh triangle
probes match the final bases to within 0.001 m. The test fixture exercises
the plan, emitted instances and pool lookup for a flooded pole, a raised
pier and a bridge with sidewalks.

See the [national sample](../life/NOTES.md#wave-30-w200).

The planner checks compatibility with the nearest deck height at crossing
bridges. It keeps fixtures supported by existing decks where a suspect
inland datum would otherwise flood them. It counts a retained pole once
when the base moves in plan, elevation or both. Water bounds and ribbon
bins gate the placement query, and the placement loop stops searching as
soon as an existing light is within its spacing radius.
Road samples use reusable vertex and station arrays. Landcover can
establish eligibility before a geographic style lookup, and a candidate
reuses its style for the frontage and freestanding checks.

## Wave 30 (W204)

Detailed Pico currais follow tile-local vineyard cover and the prevailing
bearings of mapped parcels, barriers and terrain. The vector outlines trim
the baked raster where mapped parcels are available. A seeded displacement
changes both grid spacing and junction positions, with shared edges and
staggered access openings. An independently seeded patch field clusters
the approximately 25% of plots left to scrub. The planner reuses the
existing exclusions for roads, buildings, mapped walls and unsuitable cover.
The island landmark worker renders L0. Props retain the existing L1 strips.
Madeira poios and the Azorean pasture path keep their existing builders.

```js
planCurrais(bounds, angle, seed, fits, { ox = 0, oy = 0 } = {})
  // { plots: [{ ring: [{x, y}], id, abandoned }], edges: [{ a, b, id, gate, outer }] }
planPicoFields(tile)
  // Above plan plus { n, ground: Uint8Array, sample(x, y) }, or undefined off Pico L0.
```

`bounds` is a local metre rectangle. `angle` is measured from easting
towards northing. The optional origin keeps seeded junctions in absolute
zone metres. `fits(west, south, east, north)` receives a buffered plot
envelope. The two interleaved ground bytes hold eligibility and overgrowth.
The sampler returns height from the decoded terrain grid in metres.

At `pico-criacao-velha-40`, v10 tile `3/0/-92/-29` has 1,491 plots,
372 abandoned (25.0%) and 356 edges with access openings. Edge lengths
range from 4.38 to 13.88 m, with p10, median and p90 of 6.12, 8.31 and
10.80 m. The whole-coverage fixture has 3,590 plots and 26.0% abandonment.
Mapped bounds, terrain, obstacles, wall heights and season checks are in
`test/props/island-fields.test.js`.

The Pico and Furnas measurements, native shader check and camera recipes
are in the [island landmark notes](../landmarks/ilhas/NOTES.md#wave-30-w204).
The vineyard raster and survey constrain a representative layout. The
build uses mapped wall lines as obstacles where the bake carries them.
Walking collision continues to use the baked world.

Sources for the coast-aligned basalt enclosures, the lava substrate and
the traditional vine planting are the [UNESCO listing](https://whc.unesco.org/en/list/1117/),
[Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/parques/5/areasprotegidas/45)
and [Visit Portugal](https://www.visitportugal.com/en/destinos/acores/73825).

### Integration requests

Use the island landmark plugin to stream the L0 currais. Replay the listed
Pico cameras at High and record main-pass GPU cost in the game client.

### Enum requests

None.

## Wave 30 (W225)

Defect 166. Near street and park broadleaf crowns have another ring around
the underside, denser shoulder sampling on the coarser species, and two
uneven downward lobes shaped into the shell. Analytic smooth normals and
the existing filtered leaf gaps give the shell its edge. Latitude-based
occlusion attenuates the deepest downward surfaces by up to 67% in
linear light. Camera-space distance fades the extra occlusion from 16 to
38 m before the low-preset geometry swap. The upper hemisphere receives
none of this extra occlusion.

The existing lobe centres, trunk shapes and species palettes remain the
source of the plane, jacaranda, generic deciduous broadleaf (including
lime), olive and stone-pine profiles. Tapered needle crowns and palm
fronds use their current separate shapes. Low-cost montado aliases use
their original meshes. The worker emits its existing instances and
keeps its 6,000-tree cap. Far tree geometry retains its original rings,
palettes and season data. Landscape forest crowns are outside this module.

The v10 audit finds 71 procedural chestnuts and four generic broadleaves
within 50 m of the Bragança pose. The Vinhais pose sees generic broadleaves
on the hillside, with the nearest crown root 55.69 m away. All nine trees
within 50 m of the Moura pose are mapped holm oaks. The Jardim da Estrela
control has 44 plane models and eight generic broadleaves within 50 m
horizontally.

### Interfaces

```js
createPropModels(ctx) // { [name]: { geometry, material } }
addCrowns(mesh, parts, colors, far, tapered = false, rounded = false, seasonal = false,
  streetTree = false) // seasonal lobe start offsets (number[]) or undefined
Mesh.prototype.toGeometry(THREE, maskAttribute, leafOut = 0, jacaranda = false)
  // THREE.BufferGeometry, indexed for refined crowns
MONTADO_TREES // [unstripped cork builder, stripped cork builder, holm-oak builder]
```

`parts` contains tuples `[x, y, z, radiusX, height, radiusZ?]` in model
metres. `colors` contains sRGB hex values. Refined crowns share the same
vertex inputs across adjacent triangles. Winter branch corners retain
their own indices so the seasonal colour and shadow passes can still
deform them independently. The near and far model pair shares its
material. `aTreeSurface` encodes foliage at 1 plus its extra occlusion
amount, zero for plain surfaces, and the original negative bark tags.

### Verification

```powershell
node --test --test-concurrency=1 "test/props/*.test.js"
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
node client/props/crown-angle.mjs 74e1542 data/tiles-v10
node client/props/shader-smoke.mjs
```

The Node geometry tests confirm maximum model-space underside/top linear
luminance ratios of 0.276 for chestnut, 0.270 for generic broadleaf and
0.251 for holm oak. Their respective budgets are 170 to 254 triangles
per near tree. Across changed species the largest ratio is 1.505×
(stone pine and olive, 222 to 334). Plane and jacaranda use 430 triangles
instead of 366. Unique vertex inputs fall from 510 to 278 for chestnut
and broadleaf, from 510 to 152 for holm oak, and from 1,098 to 410 for
plane and jacaranda.

For the near/far transition, the Node probe bounds the change in the near
outline relative to the old far radius to 13.01% across six lobe shapes
and 180 directions per shape. It compares both far arrays byte for byte
at the lobe level. Rossio's v8 centre retains 328 trees and 11 draws, with
87,574 triangles against 65,790 at HEAD. The whole selection retains
14,700 trees and 520 draws, with 1,125,712 triangles against 1,020,408.

The final Props run passed all 65 tests in 7.172 s. The existing native
smoke check linked all 10 programs and passed the hedge readback controls.
The paired ANGLE probe also confirms that every far tree mesh equals
HEAD. It measured 60 GPU timer queries per revision at each camera, in
alternating order at 2560 × 1440 on RTX 5080 D3D11. It submits complete
visible near-tree batches with v10 placement matrices. Luma is in 8-bit
units and measured on pixels classified as the underside in both frames.

| Camera | Batches / trees | GPU p95 HEAD → W225 (ms) | Underside luma HEAD → W225 | W225 top luma | Tree-pixel luma MAD / coverage change |
|---|---:|---:|---:|---:|---:|
| Bragança | 3 / 1,095 | 0.1420 → 0.1248 | 55.0 → 38.4 | 131.4 | 11.82 / 1.57% |
| Vinhais | 1 / 728 | 0.0755 → 0.0596 | 58.8 → 58.5 | 123.7 | 3.99 / 1.21% |
| Moura | 4 / 384 | 0.0279 → 0.0207 | 41.8 → 35.6 | 89.6 | 5.76 / 3.40% |
| Jardim da Estrela aerial | 3 / 555 | 0.0880 → 0.0541 | 63.9 → 64.1 | 122.6 | 1.20 / 0.93% |

Bragança has 413,046 matched underside pixels. Its mean underside luma
falls by 30.2%, and the +0.05 ms GPU budget for the isolated pass is met.
In Vinhais the trees start beyond the extra occlusion range, so the
comparison mostly exercises the silhouette. The aerial comparison is
within two luma levels on average over tree pixels.

Full serial suite on the shared tree with Node v24.19.0: 2,448 tests in
659.987 s, with 2,439 passed, seven failures and two raw Copernicus TIFF
skips. Props passed within that run. The seven failures are outside the
owned files.

| Test | Failure |
|---|---|
| `test/buildings/benchmark.mjs` | `test failed`, with the JSON diagnostic `failures: ["timing"]`. Paired wall ratio 1.1555 vs limit 1.055, CPU ratio 1.133 vs floor 1.02. |
| `test/buildings/wave3.test.js:146` | `Expected values to be strictly equal`. Far roofs returned `attrs.aRoofFinish` where the assertion expects `undefined`. Reported twice through direct and index execution. |
| `test/buildings/index.js:410` | `TypeError: Cannot read properties of undefined (reading 'aRoofFinish')`. |
| `test/ground/waterfront.test.js:403` | `Ribeira: paired wall p50 ratio 1.063 exceeds 1.055 with CPU ratio 1.040 above 1.02`. The failing child and its parent account for two failures. |
| `test/workers/urban-pool.test.js:62` | `RangeError: Array buffer allocation failed` in the Santarém 24-order pooled replay. |

### Integration requests

Replay the shots below at High on v10 against HEAD `74e1542`. Heights
are metres above sea level. The street poses use their existing camera
directions and sit 1.7 m above the sampled v10 ground. Check the game
lighting, shadow pass and the 3–15 m silhouettes. The ANGLE comparison
uses the captured camera parameters, actual tile matrices and the crown
material patch with a fixed hemisphere and direct sun. It profiles the
near-tree colour pass in isolation. Whole-scene browser captures and
GPU timing remain for the integration pass.

```json
[
  {"name":"braganca-cidadela-eye","lat":41.802797,"lon":-6.755524,"h":701.256,"yaw":1.5,"pitch":-0.04,"time":11,"wait":70,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"vinhais-eye","lat":41.83503,"lon":-7.002516,"h":681.611,"yaw":0.074,"pitch":-0.04,"time":11,"wait":70,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"moura-eye","lat":38.140397,"lon":-7.450468,"h":183.622,"yaw":3.138,"pitch":-0.04,"time":11,"wait":70,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"jardim-da-estrela-aerial","lat":38.71458,"lon":-9.16014,"h":163,"yaw":0.6,"pitch":-1.22,"time":11,"wait":70,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Enum requests

None.

## Wave 30 (W243)

Cruzeiros have a two- or three-step plinth, a tapered shaft, a capital
and a stone cross. The near models stand 5.00–5.22 m before seeded scale.
Granite is used in northern and central styles, with limestone and
seeded whitewash farther south. An alminha has a recessed painted panel
with souls and red and ochre flames under a clay gable. Its placement
requires a mapped shrine point.

The chafariz planner checks building walls within 2 m of the mapped
fountain. Where the full footprint clears the street and wall, it aligns
the backplate to the wall's outward normal. The long trough has two
spouts and a triangular pediment. Northern and rural sites can also use
this form freestanding. Open mapped squares retain the tiered basin.
Placement uses the decoded terrain triangles, checks the entire
footprint against buildings and road segments, and skips steep,
obstructed or tile-edge footprints.

White stork nests use a bowl of irregular brown twigs about 1.5 m
across. The planner uses actual small bell-tower footprints or tall
chimney records and fits the perch to the pitched roof or flat cap.
It can also consume an explicit point with the height of a rendered
support. Placement is limited to mainland Alentejo, Ribatejo, the Sado
estuary including Comporta, and western Algarve. A deterministic
50% selection applies to suitable supports. In the 100-support fixture,
45 were selected per eligible region. Co-located candidates are
deduplicated and retain one nest and one bird. The standing stork is
submitted only from February through August in mainland civil time.
The year-round nest and the seasonal bird use the standard prop shader
settings. Separate material visibility for the bird also controls
its shadow submission. [Three.js r170 colour pass](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/WebGLRenderer.js)
and [shadow pass](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/webgl/WebGLShadowMap.js).

Typology sources include the three-step granite cruzeiro of Pedrosa in
Ponte de Lima, the painted alminha at Pereiro, the Fonte Nova wall
fountain at Campo Maior and the ICNF survey of white stork nesting
supports. The geometry is procedural. [Cruzeiro de Pedrosa](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=73000) ·
[Casa das Alminhas](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=26059654) ·
[Fonte Nova](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=20024567) ·
[ICNF nesting survey](https://www.icnf.pt/api/file/doc/4242c43f0f71e0a5#page=24).

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
createPropModels(ctx) // { [model]: { geometry, material } }
heritagePlacement(tile, size, originX, originY, styleAt)
  // { point(point): placement | undefined, nestPerches(): perch[] }
// placement = { model, x, y, z, yaw, scale }; perch omits model.
// x and y are tile-local metres; z is absolute metres above sea level.
```

The worker sends both nest and bird transforms because the calendar
changes without requiring tile rebuilds. Existing versions of PTT1
continue to supply crosses and fountains. The current bake has no
explicit utility or power perches. Tall chimneys require an identifiable
building or an explicit rendered support point. Roofs supplied by bespoke
landmark models need a support at their own rendered elevation.

### Verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The isolated prop run passed 72 checks in 25.62 s. The dense synthetic
placement check measured 3.40 ms median and 5.60 ms p90 over 31 builds,
with 7,425 instances in 25 batches and 484,800 bytes of packed placement
data. The final targeted heritage retest passed seven checks in 0.99 s.
It covers fixture and live PTT1 placement, road and footprint clearance,
determinism, seasonal transitions, coverage and LOD budgets.
The seven W243 checks also passed in the resumed serial suite. Its dense
Props benchmark measured 3.52 ms median and 7.17 ms p90 from 31 builds,
with the same instance and buffer counts.

The resumed serial suite on the shared `0b62b72` checkout ran 2,587
tests in 2,169.87 s with 2,583 passes, two failures and two skips.
Both skips required unavailable raw Copernicus TIFFs. The failures
were in the Landmarks audit.

- `test/landmarks/placement-audit.test.js` found 647 surveyed origins
  for 649 registry entries.
- `test/landmarks/survey-generation.test.js` reported missing controls
  for `forte-de-santo-alberto-do-pessegueiro` and
  `forte-de-nossa-senhora-da-queimada`.

The two isolated shared Ground runs used 396 first builds per variant
and site, with a paired wall limit of 1.055 or thread CPU ratio at most
1.020. The first run failed at Ribeira. The second passed all cases.
These tests build terrain, roads and areas from the shared checkout.
Their timed function does not build Props.

| Site | Run 1 wall / CPU ratio | Run 1 candidate wall p50 (ms) | Run 2 wall / CPU ratio | Run 2 candidate wall p50 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.144 / 1.031 | 50.96 | 1.010 / 1.045 | 46.76 |
| Ribeira das Naus | 1.011 / 0.951 | 40.35 | 0.935 / 1.043 | 38.57 |
| Cais do Sodré | 1.051 / 1.044 | 44.04 | 1.015 / 1.027 | 44.25 |
| Gaia | 0.984 / 0.992 | 17.75 | 0.884 / 0.990 | 16.82 |
| Aveiro | 1.004 / 0.992 | 42.18 | 1.016 / 1.030 | 44.52 |

The resumed full suite passed all five Ground budget cases. Its
wall/CPU ratios were 0.997/1.044 at Ribeira, 0.977/0.984 at Ribeira das
Naus, 1.013/0.987 at Cais do Sodré, 0.947/0.915 at Gaia and 0.995/0.968
at Aveiro. Candidate wall p50 in that order was 58.41, 42.57, 49.35,
20.30 and 44.78 ms per build.

A separate Node measurement of heritage placement alone on v10 decoded
tiles gave wall p50/p95 of 0.273/0.727 ms at Ribeira, 0.004/0.010 ms at
Ribeira das Naus, 0.003/0.005 ms at Cais do Sodré and 0.101/0.527 ms at
Alcácer. Each case used ten warm-ups and 100 measured plans under load.

A supplemental v10 replay compared Ground plus Props with the Props
entry point from `ae94f48`, using the same current Ground code for both
variants. The first 72 builds per variant gave thread CPU ratios of 1.011 at
Ribeira, 0.820 at Ribeira das Naus and 1.143 at Cais do Sodré. The
144-build Cais rerun gave 1.131, with wall p50 going from 88.712 to
87.113 ms. The supplemental CPU replay therefore did not establish the
5% margin at Cais. The isolated Ground gate above passed there.

On the resumed checkout, a Props-only Cais replay confirmed identical
payloads with 27 batches and no heritage instances. Across 360 fresh
builds per variant, mean thread CPU went from 2.956 to 3.169 ms and
wall p50 went from 3.705 to 3.487 ms.

After the resumed suite finished, the combined Cais replay was repeated
with an interleaved baseline/baseline control. Across 72 builds per arm,
the comparison's mean thread CPU went from 32.347 to 32.528 ms
(1.006×) and wall p50 from 36.437 to 36.816 ms. The same-code control
gave 35.375 and 33.222 ms mean thread CPU (0.939×). The final comparison
met the 5% CPU margin, with measurable run-to-run variation in the
same-code control.

| Model | Near triangles | Far triangles |
|---|---:|---:|
| Three-step cruzeiro | 228 | 132 |
| Two-step cruzeiro, limestone or whitewash | 216 | 120 |
| Alminha, granite or whitewash | 156 | 106 |
| Wall chafariz, granite or limestone | 200 | 104 |
| Stork nest | 238 | 110 |
| Standing stork | 296 | 140 |

### Camera replay

The Node replay uses v10 High L0 selection and the engine's prop geometry
distance against baseline `ae94f48`. Counts are heritage prop colour
draws and submitted triangles before frustum and shadow passes, across
the selected L0 tiles. The ground values were sampled at each exact camera
coordinate. All poses are 1.7 m above the local ground and clear of
baked building footprints. A sampled sight line towards each target
cleared the baked terrain and buildings.

| Pose | Ground (m ASL) | Target range | L0 tiles | Draws / triangles, before → after |
|---|---:|---:|---:|---:|
| Ponte de Lima, Largo de Camões | 9.437 | 16 m | 32 | 1 / 340 → 1 / 340 |
| Soajo, Miradouro dos Cruzeiros survey | 300.936 | 15 m | 32 | 1 / 48 → 1 / 132 |
| Soajo, mapped cross east of the village | 330.138 | 12 m | 32 | 1 / 60 → 1 / 228 |
| Alcácer do Sal, Santa Maria do Castelo | 54.126 | 24 m | 48 | 1 / 156 → 3 / 638 |
| Castelo de Vide, Fonte do Montorinho | 573.388 | 10 m | 16 | 4 / 1,148 → 4 / 512 |

Ponte de Lima retains the 340-triangle square basin. The Alcácer nest
uses the baked bell-tower ridge at 63.71 m ASL, OSM way `1541349484`.
A vertical ray at the nest anchor hit the emitted tile roof within
0.002 mm of the instance elevation at Low, High and Ultra.
Montorinho uses a 200-triangle limestone wall fountain. The v10 control
east of Soajo renders existing `man_made=cross` point `7797610865`.
The separate Miradouro pose documents the intended mapped wayside cross
`13689270519`, which is missing from v10. Its current pedestrian corridor
also overlaps the proposed footprint. That pose has zero target draws
and includes only the distant east-of-village cross in its replay counts.
The v10 bake also lacks Ponte de Lima's mapped wayside shrine
`2756734289`, so its appearance is covered by fixtures.

```json
[
  {"name":"ponte-de-lima-camoes-fountain","lat":41.7684946,"lon":-8.5844722,"h":11.137,"yaw":-1.4414,"pitch":0.0477,"time":11,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"soajo-cruzeiros-survey","lat":41.876124,"lon":-8.2613257,"h":302.636,"yaw":1.9816,"pitch":0.1717,"time":11,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"soajo-east-cross","lat":41.8708849,"lon":-8.2355622,"h":331.838,"yaw":2.6181,"pitch":-0.0198,"time":11,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"alcacer-santa-maria-stork","lat":38.3722732,"lon":-8.5131377,"h":55.826,"yaw":-0.9799,"pitch":0.3505,"time":11,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"},
  {"name":"castelo-de-vide-montorinho-fountain","lat":39.4147535,"lon":-7.4538743,"h":575.088,"yaw":3.1412,"pitch":-0.2458,"time":11,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear"}
]
```

### Integration requests

Apply the historic point mapping and enum together, then rebake the
affected L0 tiles from the local extract. Check the Soajo pedestrian
corridor and the cruzeiro footprint against their surveyed positions.
The proposed changes preserve `man_made=cross` and use the
existing signed 32-bit attr and 8-bit kind fields.

```diff
--- a/shared/enums.js
+++ b/shared/enums.js
@@ -112,3 +112,4 @@
   RECYCLING: 21, PHARMACY: 22, FUEL: 23, VIEWPOINT: 24, LIGHTHOUSE: 25,
   WINDMILL: 26, CROSS: 27, PARKING_ENTRANCE: 28, ATM: 29,
+  WAYSIDE_SHRINE: 30, STORK_SUPPORT: 31,
 });
--- a/pipeline/bake/mappings.js
+++ b/pipeline/bake/mappings.js
@@ -265,3 +265,4 @@
 const RAILWAY_POINTS = table({ tram_stop: PT.TRAM_STOP, subway_entrance: PT.SUBWAY_ENTRANCE });
 const MAN_MADE_POINTS = table({ lighthouse: PT.LIGHTHOUSE, windmill: PT.WINDMILL, cross: PT.CROSS });
+const HISTORIC_POINTS = table({ wayside_cross: PT.CROSS, wayside_shrine: PT.WAYSIDE_SHRINE });
 const CARDINALS = table({ N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 });
@@ -289,4 +290,4 @@
   } else {
     kind = RAILWAY_POINTS[tags.railway] ?? HIGHWAY_POINTS[tags.highway] ??
-      AMENITY_POINTS[tags.amenity] ?? MAN_MADE_POINTS[tags.man_made];
+      AMENITY_POINTS[tags.amenity] ?? HISTORIC_POINTS[tags.historic] ?? MAN_MADE_POINTS[tags.man_made];
     if (!kind && tags.public_transport === 'platform') kind = active(tags.tram) ? PT.TRAM_STOP : PT.BUS_STOP;
--- a/shared/tilecodec.js
+++ b/shared/tilecodec.js
@@ -1267,4 +1267,6 @@
         } else if (feature.kind === PT.PEAK) {
           prop('attr', integerIn(feature.attr, I32_MIN, I32_MAX), 'expected an i32 elevation');
+        } else if (feature.kind === PT.STORK_SUPPORT) {
+          prop('attr', integerIn(feature.attr, 700, 10000), 'expected a support height in centimetres');
         } else {
           prop('attr', feature.attr === 0, 'expected 0 for this point kind');
```

When a utility or power support is rendered, its owner can publish
`{kind: PT.STORK_SUPPORT, attr: heightCm, x, y, z, id, dir, name}`, where
`z + heightCm / 100` must be the rendered attachment elevation. Mapping
raw power tags alone would provide no visible structure. Replay the
camera list in the browser host and repeat the Alcácer pose in December
to check that the nest remains and the bird disappears.

### Enum requests

`PT.WAYSIDE_SHRINE = 30`, with attr zero, and reserved
`PT.STORK_SUPPORT = 31`, with the explicit support height in centimetres.

## Wave 30 (W260)

Street-tree crowns now use four asymmetric, overlapping clusters for plane,
jacaranda, generic broadleaf, orange, chestnut, holm oak and laurel. Lime
and Celtis share the baked `TREE.BROADLEAF` model. Holm oak, chestnut and
laurel cover the Moura, Bragança and Gorreana reference crops. The clusters
have smoothly shaded, perturbed surfaces with visible gaps between their
outer lobes. The existing screen-filtered, alpha-tested leaf fringe breaks
up the perimeter. The underside retains the near-crown occlusion. Palettes,
the jacaranda bloom mask, plane autumn tint and dormant branches retain
their existing seasonal paths. Both orange variants retain their fruit counts.

The new silhouette is fully active within 20 m of a tree root. The shader
interpolates to the previous silhouette over 20–38 m, using the same
indexed mesh. It collapses extra clusters and branches inside that outline.
Shadow passes measure the transition from the viewing camera, so their geometry
follows the colour pass. The model catalogue still serves the same tile-level
`@far` meshes, placement matrices, materials and model keys.

### Interfaces

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
createPropModels(ctx) // { [name]: { geometry, material } }
addCrowns(mesh, parts, colors, far, tapered = false, rounded = false,
  seasonal = false, streetTree = false, clustered = false) // seasonal start offsets or undefined
```

`aCrownPositionDelta` and `aCrownNormalDelta` store the difference from the
refined pose to the previous pose. Their `xyz` components change position and
normal, respectively. Their `w` components blend the baked light and surface
mask. `aJacarandaFoliage`, `aTreeSeasonPart` and `aTreeWinterPart` keep their
existing interpretation.

### Silhouette and submission budgets

The native ANGLE/D3D11 test on the RTX 5080 draws the actual indexed crown
buffers and foliage cutouts in 512 × 512 orthographic views. Each model is
viewed from eight equally spaced bearings, 13.2° below the crown. The median
outline count uses the largest outer contour simplified at 1.5 px. The area
ratio is its convex hull divided by its filled outer contour, so pinholes
cannot improve the result. The comparison uses `8c2cacb` as the base.

| Model | Median outline vertices, base → W260 | Median hull/area, base → W260 | Near triangles, base → W260 |
|---|---:|---:|---:|
| Plane | 43.5 → 44.5 | 1.038 → 1.097 | 430 → 430 |
| Jacaranda | 46 → 48 | 1.077 → 1.112 | 430 → 430 |
| Broadleaf (including lime and Celtis) | 30.5 → 43.5 | 1.031 → 1.109 | 254 → 334 |
| Orange | 28.5 → 47.5 | 1.021 → 1.113 | 214 → 318 |
| Orange, laden | 36.5 → 48.5 | 1.022 → 1.113 | 694 → 798 |
| Chestnut | 30.5 → 39.5 | 1.033 → 1.113 | 254 → 334 |
| Holm oak | 30 → 42.5 | 1.023 → 1.129 | 254 → 334 |
| Laurel | 27.5 → 39 | 1.013 → 1.101 | 254 → 334 |

All median silhouettes clear 24 vertices and a 1.08 ratio. Some individual
views have a shallower notch where lobes overlap in projection. The largest
triangle multiplier is 1.49×. Every `@far` mesh matches the original positions,
normals, colours and triangle topology. Rossio's v8 centre retains 328
trees in 11 draws, with 87,574 → 107,310 triangles. The selected 138-tile
set retains 14,700 trees in 520 draws, with 1,125,712 → 1,194,848 triangles.
The v8 count ceilings for Rossio now include the measured added close geometry.

### Validation commands

```powershell
node --test --test-concurrency=1 'test/props/*.test.js'
node client/props/crown-angle.mjs 8c2cacb data/tiles-v10
node client/props/shader-smoke.mjs
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Props passed 72 of 72 checks on Node 24.19.0 in 10.62 s. The synthetic
worker fixture measured 2.50 ms median and 3.17 ms p90 from 31 builds,
with 7,425 props in 25 batches and 484,800 bytes of packed placement data.
The shader smoke check linked all 10 programs, including seasonal shadow,
bloom and sky composition.

The engine's headless Box3 fixture exposed a bounds API mismatch during
the serial suite. The crown bounds now use the same Box3 union operation
as the tile adapter. A focused rerun of `test/engine/tile-instances.test.js`
passed both direct and staged mounting in 0.49 s.

The v10 High camera replay submitted the same near-tree batches for both
variants on the same RTX 5080 ANGLE context, at 2560 × 1440 under shared
desktop load. Each reported result is the median of five p95s, with 32
eight-render timer batches per variant in each round. The batch timings
are divided by eight. The readbacks isolate tree colour and silhouette with
fixed sky and sun lighting. The underside is the set of matched foliage
pixels whose world-space normal has Y below −0.55.

| Pose | GPU p95, base → W260 (ms) | Frame luma MAD, 8-bit levels | Silhouette coverage change |
|---|---:|---:|---:|
| Rossio eye | 0.6476 → 0.7201 (+0.0725) | 0.411165 | 0.74320% |
| Alfama golden | 0.2428 → 0.2931 (+0.0503) | 0.000018 | 0.00000% |
| Baixa noon | 0.1982 → 0.2116 (+0.0134) | 0.000082 | 0.00000% |
| Belém blue | 0.3359 → 0.3767 (+0.0408) | 0.000018 | 0.00000% |
| Bragança eye | 0.6636 → 0.7628 (+0.0992) | 6.244363 | 4.30846% |
| Moura eye | 0.0203 → 0.4253 (+0.4050) | 1.005585 | 26.88647% |
| Gorreana eye | 0.4827 → 0.5672 (+0.0845) | 4.185153 | 7.62882% |

Both timing gates pass the +0.15 ms limit on this replay. Moura's separate
timing fluctuated markedly across trials under shared load. In the final
readback, the underside and top averages were 45.3 and 133.3 at Bragança,
38.1 and 92.4 at Moura, and 40.2 and 99.6 at Gorreana. The Baixa and Belém
controls have identical foliage coverage and RGB differences at raster
precision.

The two isolated `v7 waterfront terrain` runs each passed 7 of 7 tests,
in 128.91 s and 123.98 s. Each run paired 396 first builds per variant and
site against `a7d71b8`. Times reflect desktop load.

| Tile | Run 1 wall/CPU ratios | Run 1 CPU batch p95 (ms) | Run 2 wall/CPU ratios | Run 2 CPU batch p95 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 0.990 / 0.983 | 41.67 | 1.016 / 1.001 | 39.17 |
| Ribeira das Naus | 0.982 / 0.982 | 33.83 | 1.003 / 1.009 | 33.83 |
| Cais do Sodré | 1.011 / 1.017 | 36.50 | 1.018 / 1.021 | 36.50 |
| Gaia | 0.952 / 0.932 | 18.17 | 0.940 / 0.980 | 18.17 |
| Aveiro | 0.979 / 1.005 | 36.50 | 0.982 / 1.002 | 36.50 |

The requested serial suite ran 2,673 checks on the shared tree in
1,322.31 s. It passed 2,667, failed four and skipped two. Two failures
were the direct and staged mounting fixtures that exposed the Box3
mismatch before the fix. The Ribeira timing case and its parent test
recorded the other two failures. Ribeira's full-suite wall ratio was
1.058 against 1.055, with CPU ratio 1.095 and candidate CPU batch p95
47.00 ms. The two isolated paired runs above passed both limits. The
full-suite synthetic Props fixture measured 2.42 ms median and 3.39 ms p90.

On the final tree, a combined run of the Props suites and the two
engine mounting tests passed 74 of 74 in 17.41 s.

### Integration requests

Compare the v10 High game captures at `braganca-cidadela-eye` and `moura-eye`
in `tools/qa/cameras/wave30-street.json`. Use 21 June 2026 at 11:00, Clear
Nortada, with the respective fly heights of 701.256 and 183.622 m ASL. For
Gorreana use this eye pose from the island landmark survey:

```json
{"name":"gorreana-eye","lat":37.818122,"lon":-25.40258947,"h":208.36,"yaw":1.31824,"pitch":-0.09865,"time":15,"wait":32,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
```

Repeat `baixa-noon` and `belem-blue` from `tools/qa/cameras/tour-national.json`
as controls. Integrated captures and whole-frame GPU timings are pending.

### Enum requests

None.

## Wave 30 (W267)

The W264 fountain at Viana do Castelo claims the generic fountain placements
whose mapped points fall within 7 m of its surveyed anchor. The L0 worker
places these instances in a separate batch. The alias uses the same geometry
and material as the base model for free-standing, wall-mounted and limestone
fountains at both detail levels. The Heritage plugin masks that batch by
setting its instance count to zero while the landmark is visible and restores
the count when the landmark leaves the scene. The tile point remains available
to other consumers.

```js
buildProps(tile, opts = {}) // { instances: [{ model, matrices, colors? }] }
createPropModels(ctx) // { [name]: { geometry, material } }
```

In the national v10 bake the claim intersects only L0 tile `0/0/-114/439`.
The decoded worker payload has one claimed instance, OSM node `1354205976`.
The mount test confirms zero instances submitted with the bespoke model and
one with it disabled. The fixture also exercises a separate fountain in the
same tile outside the radius, an unrelated bench and the far model alias.
The [Heritage notes](../heritage/NOTES.md#wave-30-w267) cover the total count,
streaming tests and verification cameras.

### Integration requests

The existing v10 L0 tile supplies the complete fountain record.

### Enum requests

None.

## Wave 30 (W279)

The spikes in both `logs/land-w40/*-eye.png` references are instanced
Landscape wheat. The nearby Props batches contain olive trees at Ourique
and oaks at São Jacinto. The Landscape grass batch has zero instances in
either sampled sector.

- [`biomes.js`](../landscape/biomes.js#L160) resolves unlabelled farmland
  to `COVER.WHEAT` at both sites. The label is a renderer inference.
- [`build.js`](../landscape/build.js#L68) maps wheat to `MODEL.CROP`.
  The row planner places clusters every 7 m along rows spaced 2.8 m apart.
  At São Jacinto the planner uses its raster fallback because the baked
  farmland has no matching OSM area.
- [`models.js`](../landscape/models.js#L231) builds six stems per cluster
  from three flat triangles per stem. Two triangles per stem run from
  ground level to the same tip. The wheat instance scales them by 5.3 m
  along the row and 1.35 m across it. The double-sided scatter material
  displays the full triangular faces from either side. The
  [distance planner](../landscape/plugin.js#L72) submits this geometry
  at eye level.

### Decoded-tile validation

The Node 24.19.0 probe checked `buildTilePayload(request, tile, modules)`,
`payload.plugins.landscape`, and the High `planScatter` result for each v10
L0 tile. It used the positions shown in the captures and their corresponding
poses in `tools/qa/cameras/land-w40.json` on 21 June 2026 at 11:00, fly mode,
yaw 4.0 and pitch −0.03. Instance counts cover the 90° forward sector within
40 m in plan view. Triangle heights use the nearest cluster with instance
scale and terrain shear applied, before shader deformation.

| Camera (lat, lon, m ASL) | v10 tile | Farmland source | Wheat clusters | Tallest triangle, nearest cluster |
|---|---|---|---:|---:|
| `alentejo-ourique-eye` (37.65000, −8.21993, 196) | `0/0/-15/-438` | OSM way `1125005683`, tagged only `landuse=farmland` in features-v4 bucket `0/-1_-28` | 45 | 0.765 m |
| `ria-aveiro-sao-jacinto-eye` (40.66973, −8.72968, 4) | `0/0/-99/217` | COS `LC.FARMLAND` in `data/enrich-v2/landcover-cos/0/-7_13.bin`, with no covering OSM area at the tested raster centres | 37 | 0.816 m |

Both replay assertions passed. The nearest clusters each have 12 of 18
triangles taller than 0.30 m. Props passed 73 of 73 tests in 7.98 s with
`node --test --test-concurrency=1 'test/props/*.test.js'`. The dense L0
fixture measured 2.02 ms median and 2.63 ms p90 over 31 builds.

The W279 Landscape handoff ends at diagnosis. The visual defect is still
present. Verification used the existing captures and CPU geometry. The
isolated waterfront benchmarks and full suite were omitted at the handoff.

### Integration requests

The Landscape owner can use both v10 tiles to cover polygon-backed and
raster-backed wheat in the same fix. Represent close wheat through the
existing field surface while retaining the distant view. Scope the change
to the wheat variant since maize and rice also use `MODEL.CROP`. Use the
Douro vineyards, Madeira poios and Pico currais as controls. The COS
classification at São Jacinto would need independent land-use evidence
before a data correction. The geometry diagnosis requires no rebake.

### Enum requests

None.

## Wave 30 (W319)

Street and park broadleaves now have a cutout leaf finish on the existing
lobes. A rotated, jittered model-space field opens small recesses inside
each lobe and wider gaps near the silhouette. Other lobes can show behind
the openings. The leaf-cluster edge tint and filtered leaf-scale albedo
and normal variation combine with the existing underside and inter-lobe
occlusion. Wind flexes the upper foliage with the shared simulation
`uTime`. Depth and distance shadows use the same deformation and the
interior aperture field, filtered at shadow-map resolution.

The finish is fully enabled up to 32 m from the tree root and fades to
zero by 60 m. It applies to the generic broadleaf (including lime and
Celtis), plane, jacaranda, deciduous oak, holm oak, cork oak and chestnut.
It preserves the W260 near-lobe morph and the W191 seasonal and bloom paths.
The same near and `@far` meshes, draw batches and placement matrices are
used at each tile detail level. No extra cards, vertex attributes or
textures are allocated. The model tags use an offset in `aTreeSurface`.
The near geometry bounds account for up to 7.5 cm of sway padding on
each horizontal axis. Palms, conifers, cypresses, montado aliases and
Landscape scatter keep their existing foliage paths.

### Interfaces

```js
createPropModels(ctx) // unchanged, optional ctx.uniforms.uTime is used by crowns
createCrownMaterial(THREE, seasonPatch?, time?) // THREE.MeshStandardMaterial
patchCrownGeometry(shader, withNormals, eye?, time?) // updates shader sources and uniforms
```

The optional clock and shadow eye are the engine's shared `{ value }`
uniform objects. No tile or payload format changes.

### Verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/engine/tile-instances.test.js
node client/props/shader-smoke.mjs
node test/props/crown-foliage-angle.mjs 37dea2f data/tiles-v10
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The final Props and engine instance-mounting run passed 76/76 in 11.07 s
on Node 24.19.0. It covers near and far marking, zero additional cards
or attributes, existing crown envelopes, direct and staged Box3 mounting,
and shared seasonal and wind deformation in colour and both shadow paths.
The native shader smoke linked all ten programs, including the sky and
jacaranda-bloom combinations. The standalone waterfront runs passed
7/7 twice, in 106.10 s and 102.73 s. Candidate CPU batch p95 at Ribeira
was 36.50 / 33.83 ms and paired wall p50 ratio was 1.021 / 1.029.
The serial full suite passed 3,083 of 3,085 in 1,077.74 s, with zero
failures and two skips for missing raw Copernicus TIFFs. In that run the
waterfront Ribeira CPU batch p95 was 33.83 ms and its paired wall p50
ratio was 1.021.

The replay uses ANGLE D3D11 on RTX 5080, 2560 × 1440, the cleared v10
camera heights, High tile/prop selection and actual forest-filtered
placement matrices. It isolates the foliage colour pass with fixed
hemisphere fill and the camera's sun. Its depth program is linked
separately. The timing gate uses 64 four-render timer queries per revision
in interleaved order. Native readbacks count an interior opening where a
baseline foliage pixel and its four neighbours 4 px away become an opening
at the centre in the candidate frame.

| v10 camera | Height (m ASL) | Draws / matrix bytes, both versions | New openings / interior pixels | Changed RGB pixels |
|---|---:|---:|---:|---:|
| `s-braga-se` | 191.459 | 6 / 89,152 | 19,306 / 389,148 | 8.940% |
| `s-viseu-se` | 484.796 | 6 / 202,304 | 12,044 / 457,547 | 8.384% |
| `s-vila-real` | 427.309 | 7 / 26,816 | 13,729 / 387,851 | 9.327% |
| `s-tomar-praca` | 59.263 | 7 / 234,624 | 0 / 55,655 | 0.000% |
| `tomar-jardim-eye` | 58.823 | 5 / 177,152 | 15,793 / 310,886 | 8.529% |
| `lm-coimbra-univ` | 111.835 | 11 / 198,400 | 0 / 408,518 | 0.000% |
| `lm-guimaraes-castelo` | 272.922 | 5 / 69,696 | 0 / 592,698 | 0.057% |

Braga's GPU p50 was 0.1044 → 0.0972 ms and p95 was
0.1425 → 0.1410 ms in the isolated colour pass. The difference is within
run-to-run noise and below the +0.30 ms budget. There are zero additional
draws per tile and zero additional bytes per 64-byte tree instance.
The three isolated ANGLE compile/link checks totalled 223 → 268 ms
(evergreen 102 → 108 ms, seasonal 99 → 136 ms, seasonal depth
22 → 24 ms). Whole-game cold loading was not timed. In Guimarães the
end of the foliage fade makes a small RGB difference without visible
silhouette change. All aerial pixel differences are within the 2% gate.

The archived `s-tomar-praca` frame looks over paving and façades and
contains no near crown. Keep it as a negative control. The supplementary
`tomar-jardim-eye` pose samples mapped garden trees nearby. The native
fixture tests both.

### Integration requests

No rebake or cross-module changes. Replay the named cameras from
`tools/qa/cameras/eye-cities-w56.json` and
`tools/qa/cameras/landmarks-w53.json` in the integrated game at High,
21 June 2026, `clear_nortada`, using their recorded civil times. Compare
the leaf silhouettes and sky openings on the street and the unchanged
mid and far foliage in the aerial views. Test Tomar's additional pose
at 10:30 in fly mode, lat 39.60160, lon −8.41478, h 58.823 m ASL, yaw 0,
pitch 0.12. End-to-end cold startup and full-scene colour and shadow
readback require the architect's captures. The worker did not launch a
browser.

### Enum requests

None.

## Wave 30 (W319), round 2

Batch 56 rejected the round 1 perforated shells. The street crop showed
round openings on largely unchanged lobes and horizontal bands. Round 2
replaces that effect with actual quad geometry. Near broadleaves have
253–320 two-triangle cards, each 0.48–1.00 model metres across. The outer
cards cross the old lobe envelope and overlap smaller cards under the
surface. The old lobes now form darker cores, scaled to 48% around each
lobe centre at full detail. The stems and seasonal branch geometry are
preserved.

A single procedural atlas carries overlapping leaf shapes, alpha, tint
and shallow leaf relief. Dither is confined to the filtered alpha edge.
The inner cards receive less light and the outer cards have subtle
warm/cool variation. The shell perforation and banding code from round 1
is removed. Foliage and dark cores move with the shared clock, and the
billboards retain their lobe's seasonal anchor. Shadow maps use the same
alpha atlas and distance fade, with cards facing the shadow camera.

Cards, cores and wood share the existing per-species draw and tree
transforms. The cards fade and collapse and the lobe geometry returns to
the base form over 32–60 m from the tree root. The `@far` geometry and
selection are preserved. Collapsed cards still incur vertex submission
on the near tile batches. No rebake or external resources.

### Braga evidence and budgets

Open [the paired native crop](../../test/props/evidence/w319-round2/braga-comparison.png).
The left panel is `37dea2f` and the right is round 2. Both panels use
the `s-braga-se` v10 camera at 191.459 m ASL, 10:30 on 21 June 2026,
cropped to the foreground trees. Compare the contour with the top-left
baseline in `logs/w56-evidence/t19-zoom.png`. The native harness renders
trees against a simple sky background. It omits the buildings, ground,
connected shadows and the final post-processing.

The outlines now have protruding leaves and irregular tips, including
between the two foreground crowns. The centres still read as fairly
dense masses. Their small gaps come from the separation of overlapping
clusters, and the enlarged view shows some flat sprays when individual
cards face the eye. The round shell holes and horizontal bands from
round 1 are absent in the native crop.

| v10 replay, High at 2560 × 1440 | GPU p50 before → after | GPU p95 before → after | Draws / instance bytes |
|---|---:|---:|---:|
| Braga Sé | 0.1157 → 0.2129 ms | 0.1556 → 0.2505 ms | 6 / 89,152 |
| Rossio | 0.1863 → 0.3428 ms | 0.2350 → 0.3860 ms | 27 / 138,048 |

Paired measurements use 64 four-render timer queries per revision in
ANGLE D3D11 on RTX 5080. Braga gains 53,902 pixels outside the baseline
silhouette and loses 11,896, with 9,863 uncovered pixels in the old
interior. Coimbra changes 0.000% of RGB pixels and Guimarães 0.087%
(0.014% above 12 RGB levels, at the end of the fade). The original
Tomar plaza stays unchanged. Viseu, Vila Real and Tomar garden all gain
coverage beyond the old silhouette with new interior gaps.

The atlas occupies 262,144 bytes before mipmaps and 349,524 bytes with
the full mip chain. The seven near tree geometries, including their
indices and seasonal attributes, grow from 236,152 to 1,272,444 bytes
across the catalogue. The broadleaf used in Braga grows by 133,708 bytes
once per catalogue. The same 64-byte matrix per tree is reused and
there are zero added draws per tile. The v8 Rossio diagnostic counts
1,850,906 tree triangles over the selection and 229,190 in the centre
tile, including collapsed triangles. Its absolute submission caps
account for the new cards. The separate native Rossio time gate passed.
The three isolated ANGLE compile/link checks totalled 257 → 372 ms.
One Node atlas build took 26.75 ms.

### Verification

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/engine/tile-instances.test.js
node test/props/crown-foliage-angle.mjs 37dea2f data/tiles-v10 '--png=test/props/evidence/w319-round2/braga-comparison.png'
node client/props/shader-smoke.mjs
```

The directed suite passed 77/77 in 10.15 s. It includes the existing
tree bounds, tile mounting, bloom, season, field and montado cases,
and new guards for the card count, attribute budget and atlas alpha.
Native ANGLE linked all ten smoke programs. The paired timed replay
passed both GPU gates and both aerial comparisons.

The two isolated `v7 waterfront terrain` runs recorded 5/7 in 101.05 s
and 7/7 in 117.38 s. In the first run the Cais do Sodré benchmark and
its parent failed (paired wall and CPU ratios 1.084 and 1.065 against
1.055 and 1.02). The repeat measured 1.001 and 1.034 and passed.
This benchmark runs the Ground build and does not create Props models.
The complete serial suite passed 3,087 of 3,089 tests in 1,079.89 s.
There were zero failures and two skips for missing raw Copernicus TIFFs.
All five waterfront controls passed in that run.

### Integration requests

Replay the same High v10 Braga and aerial cameras used for batch 56
to check the cards with integrated scene lighting, shadows and the
full cold-load path. The native proof does not cover those timings.

### Enum requests

None.

## Wave 30 (W321)

The Props montado aliases use W319's leaf cards and darker cores with a
104–116 card cap. The pine family uses needle sprays. Maritime pine
places the sprays around nine high branch ends with gaps between the
clusters. Stone pine retains its wide umbrella. Eucalyptus has narrow
blue-green sprays hanging around seven branch tips. The new pine and
eucalyptus upper branches retract with the cards between 32 and 60 m.
The near trunks have ten sides, tapered radii and smooth normals. Pine
bark has reddish plates, eucalyptus has pale shedding strips, and
harvested cork keeps its red-orange lower trunk.

The four new stamps occupy a shared 128 × 128 RGBA image, 65,536 bytes
before mipmaps and 87,380 bytes with the full chain. Each draw binds only
its own atlas. The two evergreen materials share the colour program
and their shadow program keys, and near and far geometries for a species
share the material used by the engine's LOD swap. Each Props instance
still uses a 64-byte matrix. The seasonal and street foliage banks are
reused. The tile format, placement and draw batching are unchanged.

```js
createPropModels(ctx) // unchanged: { [name]: { geometry, material } }
createWoodlandCrownMaterial(THREE, time?, atlas?) // MeshStandardMaterial
markCrownFoliage(model, far, mesh) // boolean, appends the capped near card layer
padCrownFoliageBounds(geometry, model?) // void
buildCrownLeafAtlas(woodland = false) // Uint8Array
createCrownLeafTexture(THREE, woodland = false) // DataTexture or null
```

Species references include [maritime pine, Scion](https://nzfri.scionresearch.com/Content/Projects/nzfri/keys/cultivated-pines/key/cultivated_pines/Media/Html/Pinus_pinaster.htm),
[eucalyptus, Flora of Australia](https://profiles.ala.org.au/opus/foa/profile/Eucalyptus%20globulus),
and [cork oak, European Atlas of Forest Tree Species](https://ies-ows.jrc.ec.europa.eu/efdac/download/Atlas/pdf/Quercus_suber.pdf).

### Measurements

`node test/props/crown-foliage-angle.mjs --woodland` compares with
`fa4c178` on native ANGLE/D3D11, RTX 5080, at 2560 × 1440. It uses
one colour pass with fixed illumination and homogeneous matrix layout.
The three isolated program links took 1.309 → 1.806 s in total
(evergreen 591 → 953 ms, seasonal 592 → 719 ms, depth 126 → 134 ms).
These timings include translation and exclude whole-game cold loading.
The fixture compares the far geometry buffers byte for byte.

| Model | Cards | Triangles | Shared near geometry bytes |
|---|---:|---:|---:|
| Maritime pine | 65 | 462 | 57,052 |
| Conifer | 63 | 230 | 35,236 |
| Stone pine | 93 | 526 | 56,148 |
| Eucalyptus | 48 | 496 | 48,056 |
| Montado cork | 114 | 456 | 58,304 |
| Montado cork, stripped | 114 | 476 | 60,264 |
| Montado holm | 103 | 382 | 50,868 |

| Stand replay | Instances / matrix bytes / draws | GPU p50 before → after | GPU p95 before → after |
|---|---:|---:|---:|
| Pinhal de Leiria | 524 / 33,536 / 1 | 0.1191 → 0.1532 ms | 0.1289 → 1.1599 ms |
| Corrected eucalyptus plot | 530 / 33,920 / 1 | 0.1603 → 0.1652 ms | 1.2061 → 1.1277 ms |

The medians are below +0.4 ms. The Pinhal p95 exceeded that increment
in this shared-load run. The two stand fixtures show 411,718 and
234,602 new interior openings in the corresponding old crown pixels.
The real Props montado replay adds 24,661 openings out of 446,205
interior pixels, with 14 draws and 152,064 matrix bytes on both sides.
Braga street foliage matches exactly. Props RGB differences are
0.014% at Batalha and 0% at Guimarães castle. Furnas supplies terrain
coverage in the Landscape fixture, and has no Props batches in the
tree replay. The full-frame visual and GPU budgets remain open.

The repeat after the serial suite measured +0.0245/+0.2919 ms p50/p95
at Pinhal de Leiria and +0.0040/+0.1058 ms at the corrected eucalyptus
plot. The three Props program links totalled 475 → 561 ms in the repeat.
Across the seven near models in the table, shared geometry buffers
grew from 222,560 to 365,928 bytes. The two mapped oak models gain
another 1,764 bytes for their rounder trunks. The tested far buffers,
instance matrices and draw counts matched.

The final targeted run passed seven of seven tests in 3.163 s,
including the two module timing checks that missed earlier under load.
See the Landscape notes for full suite and waterfront totals.

### Integration requests

The W321 brief limits Landscape edits to the floor. The Landscape plugin's
`forestPropFilter` removes procedural Props trees on closed canopy, and
`planScatter` selects independent Landscape models there. On v10 at High
within 60 m, the Leiria pose has 154 Landscape pines. The supplied
eucalyptus pose also has pine, 136 stems, and zero eucalypts. Both poses
submit zero trees from Props. Buçaco has 13 pines, 4 eucalypts and 54
mixed forest trees in that range, in addition to the Props chestnut
batches. The montado pose has Props oaks and two Landscape montado
oaks in that range.

The closed-forest appearance still requires Landscape scatter integration.
Use the existing stem matrices and shared forest triangle budget in
`client/landscape/plugin.js`. Select the Props models for a bounded set
of close stems per species, maintain the existing Landscape geometry
outside the overlap, and time the integrated scene before accepting
the dense-stand budget. The native `-stand` replays exercise the Props
geometry at Landscape stem placements without changing the game path.

Replay the four poses in `tools/qa/cameras/forest-w59.json`, with the
corrected eucalyptus control at lat 40.03023988923536, lon
−8.20619032917339, eye 1.7 m, yaw 0.3, pitch 0.03 and 11:00.
Use High, v10, 21 June 2026 and `clear_nortada`. A controlled cover
probe found 81 of 81 eucalyptus samples around that corrected pose.
No rebake is required.

### Enum requests

None.

## Wave 30 (W321), round 2

Landscape scatter now reuses the maritime pine, eucalyptus, mixed oak,
cork oak, stripped cork oak and holm oak Props meshes. It sizes the
meshes to the existing Landscape stem matrices. Mixed forest passes an
optional woodland argument to the existing oak builder to use the
10-sided trunk and branches. The ordinary Props oak call retains its
previous geometry. Existing Props suppression under closed Landscape
canopy still prevents duplicate trees.

The Landscape notes contain the v10 counts, integrated ANGLE results
and test totals. The architect can use the four eye-level and three
aerial controls above. No tile data changes are required.

## Wave 40 (W323)

### Azorean hydrangeas

The strip material now intersects two-sided pointed leaf cards in the
row frame. Each card has a folded normal and a pale midrib. The four
closest chart cells supply the leaf and flower candidates for a ray.
Pittosporum keeps its nine-cell search. Irregular patches on the sunny
side and crown carry 15–25 cm blue, lilac, pink and white mopheads at
full bloom. A filtered four-sepal pattern breaks up their shading at
short range. The distant chart jitters both axes and varies head size.

The existing signatures remain `hydrangeaBloom(date)` (number),
`hydrangeasInBloom(date)` (boolean) and
`registerIslandFieldModels(THREE, settings, register, defaultMaterial)`.
The June ramp and July/August peak follow Atlantic/Azores civil time.
September now has no bloom. The shared material reads the live date
without rebuilding instances. See the Ilhas W323 entry for the shared
`planPicoFields(tile)` and `addIslandFields(tile, frame, add)` change.

### Measurements

Run `node client/props/shader-smoke.mjs` with installed ANGLE libraries.
The final smoke test passed. July flower coverage at eye level was
27.8% at 8 m and 25.7% at 30 m. Median relief was 0.085 m at 8 m.
September and December had zero classified flower pixels at 50 m.
The palette counter recognises blue, lilac and white. The Node test
also checks the pink palette entry. At the 60 m transition 1.57% of
hedge pixels changed.

Run `node test/props/field-angle.mjs` on Windows with Node 24, the
local Git baseline 6cfcb2c and v10 data. The optional argument is an
ANGLE DLL directory. No browser is started. The harness alternates
baseline and current draws, with 15 warmup and 100 timed pairs per
camera at 2560 × 1440 High, full summer bloom, D3D11 RTX 5080 under
load. The table counts production batches and triangles for the
affected layers of the camera L0 tile, including the borrowed terrain
overlay in Pico. Times are milliseconds before / after.

| tour-w61 camera | Draws | Triangles | p50 | p95 | p95 change |
| --- | ---: | ---: | ---: | ---: | ---: |
| is-furnas-village | 1 / 1 | 1,360 / 1,360 | 0.420 / 0.370 | 16.525 / 15.050 | −1.475 |
| is-pico-vineyards | 4 / 4 | 71,406 / 73,404 | 4.587 / 5.562 | 16.134 / 16.573 | +0.439 |

The paired p95 changes met the +0.5 ms cap in this run. Pico has only
0.061 ms of headroom and its median rose by 0.975 ms. The replay uses
the material patches, a uniform per strip, expanded indexed meshes
and a synchronous finish. It omits the rest of the scene, depth
occlusion, Three lighting and postprocessing. GPU load varied heavily.
Separate strip-only runs were noisy and are unsuitable for comparing
small deltas. Integrated appearance and frame times require the
architect's camera captures.

### Integration requests

Replay the two named poses in summer and winter. No rebake, new
dependencies or enum requests.

### W323 validation totals

- `node --test --test-concurrency=1 "test/props/*.js" "test/landmarks-ilhas/*.js"` passed 302/302 with no skips in 68.025 s.
- Two serial runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` gave 7/7 in 166.179 s, then 4/7 counting the failed parent. Ribeira and Ribeira das Naus wall ratios were 1.065 and 1.069 against 1.055. CPU ratios were 1.072 and 1.043 against 1.02. These tests exercise Ground.
- With `NODE_OPTIONS=--max-old-space-size=4096`, ran `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` once. Exit 1, one reported failure at `test/buildings/marine-support.test.js:142` comparing dock geometry. The output filter retained failures and the tail of the diff but lost the aggregate count. The isolated rerun with `--test-name-pattern="Cascais marina centre"` passed 1/1 in 0.540 s. Buildings was changing concurrently. The cause was not established.

## Wave 30 (W321), round 3

Landscape selects WOODLAND_OPAQUE_LOD only for the near woodland card
material. It tests the filtered leaf atlas alpha directly against the
existing distance threshold. Street and park materials retain their
coverage ramp. No atlas, model, tree scale or instance cap changes.
The paired native ANGLE replay against ee4b05a shows clean pine bark
and eucalyptus card edges. See Landscape for per-pose timings and tests.

### Integration requests

Check the eye-level overlap in motion during the architect's WebGL replay.
No rebake required.

### Enum requests

None.


## Wave 40 (W330)

### Tea rows

`addIslandFields(tile, frame, add)` uses the existing L0 field obstacle
mask, terrain grid and instance collector. `TEA_MODEL` from
`field-canopies.js` identifies `island-camellia` and its standard
`@far` variant. `registerIslandFieldModels(THREE, settings, register,
defaultMaterial)` registers a smooth, dark, clipped crown with roughness
0.43 and a cheaper distant strip. Each segment has 22 or 10 triangles.
The existing cryptomeria batch supplies western windbreaks. The L0 cap
is 467/680/850 tea segments per tile at Low/Medium/High, plus at most
12 shelter trees within the existing windbreak budget. L1 is unchanged.

**Extent and evidence.** The crop list in `client/landscape/tea.js`
identifies mapped orchards, including Porto Formoso 228066817 and
229199886. Props inserts intermediate rows at half the Landscape contour
interval only where spacing permits. It excludes the three surveyed
landmark parcels. Both Gorreana camera positions are west of the mapped
tea envelope. On this approach, the crop is an inference. The polygon
list is the v10 FARMLAND rings of OSM ways 228056645, 228056647,
228056649 and 228123803 clipped to the rectangle (-620,29355),
(-305,29355), (-305,29630), (-620,29630) in zone 4 metres. These ways
are farmland without crop tags in features-v4. The mask uses cell
centres, so this is not a survey of individual rows. The synthetic rows
use a 0.32 m vertical interval, variable width and a centre gradient
test. Runs are joined within 0.18 m of the contour. A dense tile may
exhaust its budget before all contours are populated.

Run `node --test test/props/tea.test.js`. Maximum angular deviations use
the actual instance long axis and the local DEM gradient at its centre.

| v10 tile in 4/0 | High segments | Near triangles | Maximum deviation |
| --- | ---: | ---: | ---: |
| -2/57 | 111 | 2,442 | 1.856 degrees |
| -1/57 | 850 | 18,700 | 2.222 degrees |
| -1/56 | 590 | 12,980 | 16.479 degrees |
| -5/57 | 302 | 6,644 | 11.211 degrees |
| -4/56 | 428 | 9,416 | 19.228 degrees |

### Integration requests

Review `k-gorreana-rows` and `i-gorreana-tea` with Landscape and the
factory landmark enabled. Check the transition across the approach,
the inferred crop and shelter tree placement. No rebake or enum changes.


### Native ANGLE and test results

Run `node test/props/island-angle.mjs` from the repository root on
Windows with local revision 6a357f7, v10 tiles and the ANGLE libraries.
The optional first argument specifies the directory containing the DLLs.
This uses EGL directly. No browser is started. The headless D3D11
replay on an RTX 5080 under shared load used 2560 x 1440 High, 20
warmup and 120 alternating timed pairs with glFinish. The Santana
adapter expands instance transforms and groups them by original draw.
Gorreana uses the field batches on 4/0/{-2/57,-1/57,-1/56,-1/58},
including their near/far geometry and instance matrices. The shader
uses geometric normals. These are geometry pass timings, excluding
Three.js materials, scene occlusion, shadow passes and postprocessing.
The initial calibration expanded the old house instances into 177
draws. The replay below corrects that to the original 25.

| Camera | Draws | Triangles | p50 ms | p95 ms | Delta p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| k-santana-eye | 25/20 | 2144/1352 | 0.0724/0.0596 | 0.2121/0.2066 | -0.0055 |
| k-santana-air | 25/20 | 2144/1352 | 0.0766/0.0600 | 0.2723/0.2041 | -0.0682 |
| k-gorreana-rows | 7/10 | 14550/40476 | 0.0655/0.0824 | 0.2491/0.3891 | +0.1400 |
| i-gorreana-tea | 7/10 | 14550/40476 | 0.0535/0.0746 | 0.2794/0.2470 | -0.0324 |

- Node 24.19.0, `node --test --test-concurrency=1 "test/landmarks-ilhas/**/*.js" "test/props/**/*.js"` passed 309/309 in 57.580 s.
- Two serial runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` each passed 5/7 (153.278 and 152.567 s). Ribeira and its enclosing test failed both times. Paired wall ratios 1.056 and 1.065 exceeded 1.055 with CPU ratios 1.042 and 1.075 above 1.020. This benchmark measures Ground terrain, roads and areas.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`: 3,132 tests, 3,130 passed, 0 failed, 2 skipped in 2,560.573 s (exit 0). The isolated Ribeira failures did not recur in this run.

## Wave 40 (W355)

### Street furniture audit and scope

Ranked by missing identifying features at walking distance in d885414, with frequency as a tie-break:

1. Waste basket - plain tapered pot. Added a supported hood, rolled rim, flutes and green enamel body.
2. Bollard - uniformly dark. Added a stepped shoe, pale reflective band and rounded cast cap.
3. Tram stop - blank plates. Added a yellow stop flag with a dark tram front, split windscreen, lights and timetable.
4. Bus shelter - opaque full-height wall and block seat. Opened the upper bays, retained a side screen, added a blue frame, yellow fascia, route tabs, timetable and supported seat. Carris/STCP-inspired shared design, no invented stop names.
5. Bench - slab seat. Four separated seat boards, three raked back boards, arm rests and stone feet. Seat height 0.462 m.
6. Modern street lamp - two boxes. Tapered pole, dark shoe, elliptical LED head and luminous diffuser.
7. Wall lamp - short thin arm. Triangular iron bracket with a brass socket and framed lantern.
8. Historic lamp - plain shaft and small lantern. Moulded foot and collars, brass bands, flared glazing, folded cap and finial. Lisbon and Porto share this cast-iron family.
9. Traffic signals - three similarly bright lenses. Contrast backboard, hoods with cheeks and one dominant red aspect. Static as before.
10. Post box - plain pillar. Red flared cap, raised slot hood, collection plate and lock.

The viewpoint already has a post-and-bar railing. There is no separate pedestrian railing, road sign, street-name sign, parking meter or bicycle rack in the point catalogue. Parking generates parked cars. A parking entrance does not identify a meter. PT.TELEPHONE and PT.RECYCLING have no point model. The Rossio v10 centre tile alone has three recycling records, so adding green/yellow/blue banks there would change instance counts and require checking pavement clearance. These remain unplaced. No inferred street assets, new point kinds or changes to decor.

Public APIs unchanged. `FURNITURE[name](mesh, far)` appends opaque triangles to Mesh. `buildProps(tile, opts = {})` and `createPropModels(ctx)` retain the existing transforms, batches, keys and materials. No extra textures or shader variants. Lamp glass retains its night channel. Only the two existing mesh tiers are used. The small details target the first ~80 m. The engine selects by tile bounds (High 170 m with hysteresis), so the runtime switch is not an 80 m per-instance cutoff.

### Evidence

Run `node test/props/furniture-replay.mjs` from the repository root with d885414 available. Independent CPU raster of each mesh before/after, 67 deg vertical FOV at 1440p, eye 1.65 m, yaw offset 0.42 rad, four quarter-pixel offsets. Changed RGB or coverage divided by union of covered pixels across the four views. Near at 10/50 m and far at 200 m. These measure change, not preference. At 200 m a bollard covers only 16 union pixels in total.

| Model | Triangles near/far | 10 m | 50 m | 200 m |
|---|---:|---:|---:|---:|
| lamp-ornate | 242/40 | 97.8% | 97.8% | 40.4% |
| lamp-modern | 118/30 | 85.4% | 86.5% | 20.4% |
| lamp-wall | 160/44 | 82.6% | 80.3% | 52.5% |
| bench | 188/80 | 100.0% | 99.9% | 43.8% |
| bus-shelter | 348/156 | 75.5% | 81.6% | 95.4% |
| tram-stop | 196/52 | 77.1% | 78.4% | 93.2% |
| traffic-signals | 276/40 | 64.3% | 65.1% | 24.8% |
| bollard | 112/32 | 87.0% | 86.4% | 50.0% |
| post-box | 240/108 | 94.2% | 94.7% | 96.2% |
| waste-basket | 232/46 | 99.4% | 99.0% | 100.0% |

`node test/props/furniture-replay.mjs --angle` also replays v10 L0 High furniture using native ANGLE DLLs and the existing GPU query helper on Windows. The same matrices are used for both versions. Camera-centred 5x5 tile window, distance to tile bounds <=1200 m, High visibility rules, no frustum rejection. The table covers the ten models only.

| Camera | Batches | Instances | Triangles before | After |
|---|---:|---:|---:|---:|
| Lisbon Rossio | 113 | 5412 | 411516 | 412398 |
| Lisbon Baixa | 80 | 2879 | 246260 | 227072 |
| Porto | 106 | 4327 | 364234 | 305398 |
| Coimbra | 84 | 4049 | 351369 | 304442 |
| Faro | 51 | 3168 | 171279 | 165940 |
| Serpa | 29 | 1266 | 66682 | 68268 |
| Amadora | 63 | 4807 | 256192 | 222328 |
| Funchal | 64 | 3951 | 238982 | 280848 |

Rossio was busiest by instances and triangles. RTX 5080, D3D11 ANGLE, 2560x1440, 64 samples per version with four draws of the scene per query. GPU p50 0.1494 -> 0.1460 ms, p95 0.4823 -> 0.3204 ms (-0.1619 ms within +0.2 ms). An earlier wall-clock glFinish probe gave 39.3494 -> 40.3818 ms p95 under heavy contention. The GPU query isolates rendering from host waits. Simplified instanced geometry replay only, without the full game's materials, shadows, depth or other scene passes. No browser launched.

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w355.json --fix --out test/props/w355-fixed.json` passed 8/8 at 1.65 m with zero corrections. The identical temporary output was removed. Pose validity does not guarantee visibility through other props.

Node 24.19.0, `node --test "test/props/*.js"` passed 84/84 in 42.938 s. New checks cover deterministic geometry, glass, per-model triangle limits and 91 fixed point placements in seven batches at both tiers. The first design exceeded the v8 Rossio limit at 3,044,230 triangles. Simplifying distant silhouettes brought the existing test to 2,657,894 triangles and 744 draws (caps 2,690,000 and 752). No budget changes.

### Integration test results

An initial validation attempt ran out of memory during waterfront testing. After memory recovered, both isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` passed 7/7 in 230.489 and 296.099 s. Ribeira wall/CPU ratios were 1.054/1.086 and 1.053/1.030.

With NODE_OPTIONS=--max-old-space-size=4096, one completed run of `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` took 5113.239 s. 3533 tests, 3526 passed, 5 failed, 2 skipped. Both new tests passed. Ribeira failed with wall/CPU 1.108/1.051 (limits 1.055/1.020), also failing the parent benchmark. Three fake-browser tests in test/qa/index.js (374, 400, 460) could not verify the Windows UserDataDir policy. Neither the ground benchmark nor the QA policy check was modified. The full suite remains red.

### Integration requests

No rebake, enum changes or extra dependencies. Check full-scene timing and street-level visibility during integration.

### Round 2

**Ownership and data.** The facade plaques and kiosk closeups already belong to Decor. No change to those, the mapped kiosk body, parked cars, vegetation or the lamp planner. In build.js only street-model selection and the additional street batches changed. The new meshes reuse the two existing materials, instancing and tile-level LOD. Public signatures remain unchanged.

- The historic Lisbon-family post has a square green iron lantern, a splayed bracket and a brass collar. Porto historic uses a six-sided lantern and blue-black casting. Both have a 3.505 m glass centre (far 3.51 m) against the shared 3.50 m light profile. Tip height is 4.10 m. These are regional interpretations, not surveyed replicas. Existing lamps retain their coordinates, scale and light pools.
- The viewpoint railing gains crossed braces, pickets and brass bosses. Granite district bollards replace iron bollards one for one, with tile-centre styling to avoid splitting rows into multiple batches. The new stone key does not inherit the engine's small-furniture distance cull, so more far batches can remain visible. No engine edits.
- Freestanding enamel plates use actual named road ends, a 22 m facade exclusion and a single non-overlapping two-colour face. The three supported inscriptions are AV. DOS ALIADOS, RUA PIO XII and RUA DOS FERREIROS. Other names stay with Decor. Near lettering is intentionally simple, far faces are unlettered. C1 red discs with white bars face out of named one-way service exits joining another street. This placement is inferred from mapped direction and junction geometry, not an inventory of signs.
- The bake reduces bike parking and vending machines to PT.POI_OTHER. We joined point IDs in the eight original camera tiles against local data/features-v4, retaining 29 bicycle_parking IDs and 42 vending_machine IDs with operator EMEL, Eporto, Ambifaro or Frente MarFunchal. Meter use is inferred from the operator. This small, local allowlist is not nationwide coverage. No anonymous POI is classified by proximity alone. Meter heads carry a blue square with a white P. Racks are three inverted-U hoops. In the surveyed Porto centre, five meters survived clearance checks. In Faro, 17 did.
- Green, yellow and blue banks share a single instance anchored only at a mapped PT.RECYCLING point with no name or an ecoponto name. A point does not encode the number of containers or their contents. The triple represents a standard collection bank. Rejected sites include unsupported land cover, absent nearby street, shop collection points with other names, wet, steep and obstructed footprints. No displaced props. Procedural objects in other plugins can still intersect these models.
- Internal worker helper: `streetSites(tile, lamps = []) -> Array<{model,x,y,z,yaw,r}>`. The helper checks grade on the footing and horizontal clearance against the full footprint. All new locations are L0 only. No new enum, package, download, tile rebake or browser launch.

**Offscreen evidence.** `node test/props/furniture-replay.mjs --round2 --angle` uses the approved R1 fixture (not the older Git baseline). Same four offsets and projection as above. Changed pixels / union, including silhouette and colour. A new model compared with an empty frame changes 100% of its covered pixels by definition. This is coverage evidence, not proof of legibility at 200 m. The inspected near contact sheet is `test/props/evidence/w355-round2.png` (lamps scaled to fit).

| Model | Near/far triangles | 10 m | 50 m | 200 m |
|---|---:|---:|---:|---:|
| Granite vs iron bollard | 140/70 | 9874/9874 | 398/398 | 18/18 |
| Meter and parking sign | 268/136 | 51189/51189 | 1989/1989 | 128/128 |
| Bike rack | 390/120 | 23896/23896 | 932/932 | 66/66 |
| Ecoponto | 440/150 | 254368/254368 | 9754/9754 | 579/579 |
| Aliados, Pio XII, Ferreiros (each) | 406, 314, 474 / 40 | 35050/35050 | 1428/1428 | 64/64 |
| C1 | 256/108 | 21479/21479 | 912/912 | 32/32 |
| Lisbon historic | 241/36 | 44446/45894 | 1763/1811 | 116/116 |
| Porto historic | 281/44 | 46616/46738 | 1846/1847 | 116/116 |
| Railing | 480/84 | 81892/153664 | 3191/5716 | 119/263 |

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w355-r2.json --fix --out test/props/w355-r2-check.json` passed 12/12 with explicit targets, zero corrections, none over water. The duplicate output was removed. Across all twelve High windows, porto-bollard-stone submitted the most furniture triangles. Replaying the W355 families on RTX 5080 D3D11 ANGLE at 2560x1440 gave 121 -> 139 batches, 313826 -> 339130 triangles, GPU p50 0.0257 -> 0.0277 ms and p95 0.5569 -> 0.5765 ms (+0.0196 ms within +0.2 ms). This is an isolated instanced geometry replay. No full-scene timing. The v8 Rossio High control measured 749/752 draws and 2658011/2690000 triangles.

**Validation.** `node --test --test-concurrency=1 "test/props/*.js"` passed 89/89 in 25.867 s, including determinism, unchanged unrelated batches, obstacle rejection, sign direction, facade exclusion, triangle budgets and glass heights. The two isolated v7 waterfront terrain runs were 5/7 in 177.881 s (Ribeira das Naus wall/CPU ratios 1.086/1.055 exceeded 1.055/1.020, also failing the parent test) and 7/7 in 180.754 s.

Real-data cross-check against the unmodified build.js at 388fd29: the ten distinct v10 target tiles retained 6923 prior instance transforms and per-instance colours after matching the two regional replacement keys. Added 34 placements: 5 bike racks, 22 meters, 2 recycling banks, 4 street plates (two Aliados) and one no-entry sign.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`: 3617 tests, 3611 passed, 4 failed, 2 skipped, 3161.762 s. Ribeira exceeded both wall and CPU limits (1.118/1.096), also failing its parent. The fake browser exit-zero test could not verify Windows UserDataDir policy. The dense tile decoder measured 28.217 ms p95 against 15 ms. No props failures. These three subsystems are outside W355 ownership. Integration should check the twelve views in the full renderer, particularly proximity to dynamic objects and legibility of the three name plates.

### Round 3

**Scope and placement.** Public entry points are unchanged. The internal helper is now `streetSites(tile, lamps = [], treeLimit = 6000)`. All additions use existing L0 data, the existing opaque material and instancing. No browser, rebake, new dependencies or enum changes.

- Address plates require an exact building.address.street, a matching named road within 16 m in front of a roughly parallel wall, a clear exterior and room below the eaves. Mount centre is 1.08 m along the corner, 3.08 m above local ground. Backing penetrates the facade by 2 cm. Raised buildings, landmarks and the 22 m street-end zone used by Decor are excluded. The renderer does not expose a per-window occupancy mask. Check for overlap with facade details in the final scene. Eleven address inscriptions are supported (four Lisbon white/blue, seven Porto/Coimbra stone). Eight additional freestanding inscriptions use existing named road ends without a nearby mounting wall. The two-colour face uses contiguous, non-overlapping glyph rectangles. Far LOD drops lettering.
- Lisbon garden benches and municipal posts replace existing points one for one. The garden version requires AREA.PARK or AREA.GARDEN containment. The post device is a simplified brass ship and two ravens, not a copied crest. Garden seats use a separate key so Decor's bench-specific clearance handling may need extending. No changes to Decor, tree meshes, parking placement or heritage geometry.
- Paved verges get grates and wider plaza margins get terracotta planters, only around existing mapped PT.TREE anchors, up to eight per tile within the tree cap. Checks include grade, root height, buildings, water, other points, lamps and route clearance. The rings have open centres and do not move trees. A road and a mapped tree are required. No inferred forest, garden scatter or new trees.
- The PTT1 POI_OTHER fallback loses the amenity subtype. `node test/props/street-survey.mjs` checked 1564 additional OSM IDs against local features-v4 and surveyed 171 v10 L0 tiles around 20 town/urban centres. The ID sets contain 553 bicycle_parking, 836 vending_machine points operated by parking providers and 175 drinking_water points without historic/man_made tags and without names other than bebedouro names. The parking function and modern fountain form are inferred. Historic form cannot be determined from anonymous amenity tags alone. PT.FOUNTAIN is never routed to these models and a mapped fountain within 6 m suppresses the new drinking point. Coverage is local and data-dependent.
- Surveyed placements: 444 meters (422 from new IDs), 154 bike racks (148 from new IDs), 115 modern drinking fountains, 18 wall plates, six additional freestanding signs, 558 grates, 168 planters, 293 garden bench replacements and 283 city post replacements. Counts cover the survey only and are not national estimates. Each tile uses one tree treatment. Where planters predominate only those are retained. Otherwise candidates must fit a grate and pass its stricter grade test.
- Small painted hardware uses a seeded, subtle sun-faded instance tint. The engine classifies coloured instances under its existing 430 m High cutoff, including tram signs, traffic signals and the street-site batches. This reduces distant submissions. The near/far switch remains per tile (170 m High) and small detailing targets the first 80 m. The replay measures geometry and culling, not full-scene frustum, lighting, colour shader or shadow costs.

**Offscreen evidence.** `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w355-r3.json --fix --out test/props/w355-r3-fixed.json` passed all fourteen targeted cameras with no correction, no occluded targets and no water under the camera. Duplicate output removed. See `test/props/evidence/w355-round3.png` for the inspected close-range model sheet. The sheet shows the tree furniture without the tree for inspection.

`node test/props/furniture-replay.mjs --round3` compares the new garden bench and pilarete to their R2 counterparts. The other models compare against empty space. The table gives changed RGB or coverage / union across four pixel offsets at 1440p. Every covered sample changed in this comparison. Added objects necessarily yield 100%, which says nothing about readability. Far plate silhouettes contain no glyphs. Racks and meters retain R2 geometry, with coverage changes checked by the survey.

| Model | 10 m | 50 m | 200 m |
|---|---:|---:|---:|
| Garden bench | 50143/50143 | 1836/1836 | 105/105 |
| Lisbon post | 7000/7000 | 274/274 | 18/18 |
| Wall plate (each) | 32418/32418 | 1268/1268 | 80/80 |
| Freestanding plate (each) | 40466/40466 | 1602/1602 | 88/88 |
| Drinking fountain | 16162/16162 | 646/646 | 35/35 |
| Grate | 15315/15315 | 320/320 | 20/20 |
| Planter | 43397/43397 | 1406/1406 | 72/72 |

**Timing and validation.** The busiest geometry replay was lisbon-wall-augusta. The R2 estimate merges replacement keys, removes new mapped IDs and additions, and restores prior distance cutoffs. The first R3 pass had 404103 triangles and +0.2226 ms p95. Lowering repeated mesh detail and limiting distant signal submissions brought this to 393125 (vs 375947), 144 batches (vs 118). Intermediate 64-sample deltas were +0.0388, +1.3898 and +0.6520 ms. Two exceeded +0.2 ms. Extended mode collects eight sets of 64 samples per version without removing outliers. All three intermediate extended runs exceeded budget (+1.2648, +0.7121, +3.0220 ms).

After grouping tree treatments and extending the seeded finish to exposed hardware, including shelters, viewpoints and stone bollards, the final replay submitted 121 batches and 375061 triangles. `node test/props/furniture-replay.mjs --round3 --angle --repeat --extended` on RTX 5080 D3D11 returned p95 R2/R3 of 0.9839/0.7933, 0.3004/0.3387 and 0.3027/0.2888 ms (512 samples each, reported deltas −0.1907, +0.0383, −0.0139 ms). All three met the +0.2 ms target for this replay. Timing varied under shared load. This is not a full scene measurement.

The two isolated v7 waterfront terrain runs each passed 4/7. In 326.624 s Ribeira and Cais do Sodre failed, in 368.958 s Cais do Sodre and Aveiro failed. The enclosing benchmark also failed both times. These measure ground construction. The initial serial props run passed 92/94 under load (dense synthetic L0 median 18.39 ms and Pico L1 timing failed). All five new placement tests passed.

The single serial full suite (4096 MB heap) took 7215.432 s. Of 3690 tests, 3681 passed, 7 failed and 2 were skipped. Props passed, including all five new tests. Failures were three PowerShell timeouts in buildings/wave15, Ribeira and its waterfront parent, Cabo Girao cliff preparation and shared dense tile decode. The final separate module run passed 93/94 in 91.935 s. Pico L1 exceeded the warm fields time limit but passed on isolated retest (8.60 ms median against 10 ms). No thresholds changed. Dense synthetic L0 took 5.76 ms median for 7425 instances in 25 batches. Rossio High measured 683 draws and 2609271 triangles in both runs, below 752 and 2690000. The fourteen pose targets were rechecked after grouping. Final scene visibility and facade intersections remain for the architect's captures.

### Round 4

**Orientation fix.** The R2 and R3 lettering is opaque geometry. A camera at local -Z sees decreasing local X to its right. The original software crop displayed increasing X to the right, hiding the error. Both font paths now emit outward-facing ink in viewer coordinates, reverse the second face correctly and end the post inside the lower frame. Facade tablets carry only the outdoor inscription. The far tier omits glyphs. The nearest-surface test in `test/props/street-services.test.js` samples the asymmetric top rows of R and D through the actual vertex colours on both sides, including the Amadora and Porto regressions, plus two facade finishes. The inspection sheet uses the corrected viewer basis. The legacy pixel-count pass uses the same horizontal reflection on both compared buffers, which preserves counts.

**Local data and coverage.** `node test/props/service-survey.mjs` independently checks the ID sets and pillar positions against the local PBF, features-v4 and v10 L0 across 174 tiles. The extra PBF tag filter is process-local to that standalone audit. No dependency, bake, codec or public API changes. Counts are for the survey, not national totals.

- The existing one-model-per-stop placement retains the original transform. Explicit shelter=no nodes use a timetable pole (385). Remaining mapped stops use Carris-inspired yellow fascia (285), Porto blue fascia and inset destination panel (141), or regional timber bracing (480). Styles use the tile district. Local operator and actual shelter presence are not verified for untagged stops.
- Red pillar boxes with a white CTT monogram use the existing 123 mapped postal points. Within the Avenida dos Aliados corridor 26 mapped benches use light granite slabs. In Lisbon's Praca do Comercio, 45 ornate lamp placements use three lanterns with cast arms, keeping the existing lighting plan. These local variants require both the relevant street and geographic bounds.
- Hydrants require emergency=fire_hydrant and fire_hydrant:type=pillar. Their points are absent from v10, so the small local overlay stores OSM IDs and tile-local coordinates. Existing ground, road, building, water, lamp and point checks admit 304 of 1020 entries, up to six per tile. The public WC model uses existing POI_OTHER IDs with toilets tags and excludes private, historic, indoor and non-ground-level records where specified. Ten of 139 candidates fit the clearance tests, up to two per tile. Actual building form is inferred.
- Outdoor seating requires a mapped cafe or restaurant with outdoor_seating=yes. Of 674 candidates, 44 tables with two chairs and a striped parasol fit, up to three per tile. These are additional side seats on long frontages, set back 3.18 m and displaced 5.25 m along the facade to leave space for Decor's central and adjacent tables. This is a geometric precaution. The two modules have no shared live occupancy map. Check overlaps, including parked vehicles and adjacent shopfronts, in the integrated scene. Decor already handles kiosk terraces and news stands. The existing mapped kiosk body is unchanged.

**Evidence.** `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w355-r4.json --fix --out test/props/r4-check.json` returned 17 unchanged targeted poses, including the two original street views and their reverse angles. Camera and target h are absolute metres. The duplicate output was removed. `node test/props/furniture-replay.mjs --round4 --sheet` writes [the model sheet](../../test/props/evidence/w355-round4.png). The table records changed/union pixels across four subpixel offsets in the 1440p software comparison. The new standalone services compare to empty space. A nonzero difference does not establish text legibility.

| Item | 10 m | 50 m | 200 m |
|---|---:|---:|---:|
| Rua Pio XII | 7301/35447 | 247/1428 | 7/64 |
| Av. dos Aliados | 8622/35447 | 297/1428 | 7/64 |
| Alfredo Keil | 11006/41354 | 426/1642 | 15/88 |
| Rua Augusta facade | 4123/32418 | 166/1268 | 0/80 |
| Lisbon shelter | 112337/343260 | 4542/12036 | 273/636 |
| Porto shelter | 189118/345275 | 7402/12266 | 483/636 |
| Regional shelter | 226743/343571 | 8626/12038 | 483/636 |
| Unsheltered stop | 349918/349918 | 12459/12459 | 636/636 |
| Colonnade lamp | 70705/72687 | 2800/2875 | 176/176 |
| Aliados seat | 65349/65349 | 2380/2380 | 122/122 |
| Post box | 577/40588 | 24/1576 | 0/98 |
| Hydrant | 12779/12779 | 492/492 | 28/28 |
| WC | 288803/288803 | 10845/10845 | 676/676 |
| Terrace | 64391/64391 | 2490/2490 | 134/134 |

**Budgets.** `node test/props/furniture-replay.mjs --round4 --angle --repeat --extended` compares the frozen R3 meshes and prior grouping against R4 on the busiest of the 17 High views, terrace-set-north. The instanced geometry replay went from 91 batches and 410730 triangles to 103 and 408990. ANGLE p95 R3/R4 values in ms were 0.2914/0.3485, 0.3188/0.2863 and 0.2694/0.2576 (512 samples per version). Deltas +0.0571, -0.0325 and -0.0118 met the +0.2 ms limit. This excludes full-scene lighting, shader and shadow costs. Rossio used 693 draws and 2618599 triangles against 752 and 2690000.

**Tests.** Initial serial props run passed 97/98. Pasture L1 exceeded 10 ms (12.14 ms median), then passed in isolation at 7.90 ms. After adding the pillar coordinate regression, the five R4 tests passed together.

R4 isolated v7 waterfront terrain runs each passed 4/7 (374.688 and 306.663 s). Ribeira, Ribeira das Naus and the parent benchmark failed both times. The single full suite (serial, 4096 MB heap, 4892.455 s) reported 3759 tests, 3745 passed, 12 failed, 2 skipped. All props tests passed. Failures were three PowerShell timeouts in buildings/wave15, four waterfront comparisons (Ribeira, Ribeira das Naus, Cais do Sodre, Gaia) plus the parent benchmark, Cabo Girao cliff preparation, two QA fake-browser startup checks and shared dense tile decode. No browser session, rebake or commit.

**Integration requests.** Decor's furniture-clearance registry has no lamp-colonnade obstacle radius and bench-aliados is a separate model key. Verify clearance with Decor enabled, particularly around the triple lantern posts and the stone seats. No changes were made to Decor. No rebake is required.

### Round 5

**Scope and data.** The offline audit `node test/props/wayfinding-survey.mjs` verifies local PBF nodes and reruns the placement survey on 170 v10 L0 tiles selected for these features. Its optional --generate switch refreshes only the local lookup module. No runtime network, rebake, codec, dependency, public API or ownership changes. The counts below are local survey results.

- 2755 highway=traffic_signals nodes have explicit pedestrian crossing evidence. At 140 surveyed locations with sufficient clearance, a roadside mast with a hooded three-aspect head, perpendicular walk signal and yellow button replaces the original signal one for one. The side follows the nearest street segment and traffic_signals:direction where available. Existing signals remain when the approach does not fit. The display is static.
- 28 blue motorway, 2 white urban and 5 brown tourist signs. All names come from a local motorway_junction exit_to component or a guidepost destination/name. A limited set of inscriptions shares instanced meshes. The straight arrow indicates the approach to the mapped node. Neither downstream route guidance nor sign orientation has been field verified. The lettering is opaque, viewer-oriented and omitted in the far tier. A scene review caught the arrow covering initial letters. An explicit separation test now covers every inscription.
- 160 mapped viewpoint rail substitutions around Lisbon, Porto and Sintra, with 13 additional slatted benches where ground and space permit. One for one replacement keeps the old viewpoint anchor when a road-edge relocation cannot be fitted. Existing benches within 6 m prevent another seat. Decor's independent extended railing pieces remain in place. The Porto review exposed a legacy railing on a road. A regression now checks the successful parallel verge relocation and seat clearance.
- One fixed rescue tower and one rescue base from explicit lifeguard tags on mapped beaches. The coastal raster marked the original tower as sea. The placement moved 27 m inland on the same polygon to dry sand with checked footing, within the 32 m search cap. The tower uses extended supports. A beach concession hut replaces one PT.KIOSK body on a mapped beach. Its commercial use is inferred. Life owns parasol rows and seasonal flags. Landscape owns dune boardwalks, including their geometry. Neither was duplicated here.
- 15 striped produce stalls on outdoor fair nodes with amenity=marketplace and fair names, excluding building interiors and constrained ground. These are static street props. Days and hours of market operation are unknown. No storefront, merchant or event logic was added.

**Offscreen evidence.** `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w355-r5.json --fix --out test/props/r5-final-check.json` returned 11 identical poses. Camera and target heights are absolute. `node --max-old-space-size=4096 test/props/wayfinding-scene.mjs` writes an individual 1280 by 720 scene for every camera and [a contact sheet](../../test/props/evidence/w355-round5.png). The software pass uses L0 worker terrain, water, roads and buildings, instanced Props, simplified Decor primitives and Life submissions, with one shared depth buffer. This is a local full-scene geometry capture with a 150 m depth limit, flat colours, simplified sky and no production shader, texture, shadow, label or postprocessing pass. It does not cover every engine plugin. The camera targets are 10.1 to 18 m away. The counts measure target pixels surviving occlusion against isolated target pixels. Inspecting all frames identified blocked views and a sign overlap before the final run.

| Scene | Visible / isolated |
|---|---:|
| Porto crossing | 3393/3650 |
| Sintra exit | 6281/6321 |
| Alcantara | 6714/6780 |
| Pena / Mouros | 6907/6977 |
| Lisbon seat | 3054/3659 |
| Porto seat | 3263/3423 |
| Sintra seat | 3346/3625 |
| Beach kiosk | 13289/15767 |
| Rescue tower | 10684/11466 |
| Rescue base | 15668/15959 |
| Fair | 12831/12956 |

**Distance comparison.** `node test/props/furniture-replay.mjs --round5` reports changed RGB or coverage / union across four offsets at 1440p. Rails, signals and beach kiosks compare against their earlier counterparts. Added items compare against an empty frame, so 100% change indicates coverage only.

| Item | 10 m | 50 m | 200 m |
|---|---:|---:|---:|
| Crossing | 16469/60311 | 680/2396 | 35/141 |
| Motorway sign | 316034/316034 | 12194/12194 | 763/763 |
| Urban or tourist sign | 110612/110612 | 4324/4324 | 274/274 |
| Railing | 201323/201323 | 7426/7426 | 335/335 |
| Seat | 59668/59668 | 2219/2219 | 123/123 |
| Kiosk | 430053/430053 | 16451/16451 | 1021/1021 |
| Tower | 353818/353818 | 11833/11833 | 634/634 |
| Base | 283877/283877 | 10632/10632 | 646/646 |
| Market | 220757/220757 | 8401/8401 | 365/365 |

**Timing.** The extended High ANGLE replay uses the busiest camera (Porto crossing), 512 samples per geometry version on RTX 5080 D3D11. It reconstructs older batches at the current transforms and does not measure production shading or the entire scene. Before simplifying the signal (480/100 near/far triangles), p95 deltas were +0.9612, -1.1116, +1.6123 ms. The revised 432/54 signal yielded 150 batches and 247390 triangles against 143 and 245442. With concurrent load, p95 was 2.0195/2.4010, 2.2121/2.3820 and 4.7973/3.8831 ms. One of these three exceeded +0.2 ms (+0.3815, +0.1699, -0.9142). Rossio reported 695 draws and 2622967 triangles, within 752 and 2690000.

The post-suite 512-sample repeats gave +0.3738, +0.5073 and +0.1800 ms. Two exceeded budget. To reduce tail uncertainty, `node test/props/furniture-replay.mjs --round5 --angle --long-run` collected 4096 samples per version using the same ABBA query sequence, workload, percentile and +0.2 ms threshold, with no samples removed. GPU p50 was 0.1770/0.1941 ms and p95 was 1.2112/1.2412 ms (+0.0300 ms). The longer run met the target. Short-run variability on this shared machine remains a risk.

**Validation.** The initial props run passed 104/105. Pasture L0 timing failed, including its initial isolated retry. The final module run passed 105/106, including all seven new deterministic tests. Pasture L1 measured 10.31 ms against 10 ms and passed on isolated retest at 6.57 ms. The two isolated v7 waterfront terrain runs each passed 3/7 in 486.200 and 503.311 s. Ribeira, Ribeira das Naus, Cais do Sodre and their parent failed both times.

The single serial full suite with a 4096 MB heap took 5841.213 s. Of 3845 tests, 3829 passed, 14 failed and two were skipped. All props tests passed. Failures were four building shader PowerShell timeouts, dense ground timing, four waterfront comparisons plus their parent, the Ponta Delgada promenade test and three QA fake-browser setup checks. Final Rossio High measured 695 draws and 2621911 triangles. No browser session, rebake or commit.

### Round 6

**Street plates.** Both tiers use 0.84 or 0.88 × 0.30 m tablets. Addressed corners take priority, with the centre 3.01 m above the local ground and 1.08 m along the wall. The wall must face the corresponding named road. Props still reserves the 22 m street-end area for Decor's separate facade signs. The fallback is a double-sided sign centred at 1.65 m on a short post. Even after offsetting from the junction it must clear all walls by 3 m. The selected Pio XII and Aliados signs are on walls. Both Keil views target the same freestanding sign. Matching uses the existing finite inscription catalogue and local tile geometry. Decor's independent signage was not changed.

**Street placement.** The local audit covers 166 v10 L0 tiles selected around paid parking and town centres. Counts are for this sample, not national totals. It contains 33 wall signs and four freestanding signs.

- 101 three-colour ecopontos. An eligible recycling node is required. Group nearby nodes within 85 m. Where the original site fails clearance, try a paved roadside location within 5 m of the node. Material separation is inferred.
- 1133 mapped and 1189 inferred baskets. In towns with at least six buildings, sample named streets every 62 m near walls. Reserve 48 m from other baskets and add at most eight per tile.
- 40 additional Lisbon and 242 additional Porto posts. Historic pedestrian streets use a 3.2 m interval, minimum spacing 2.45 m and a combined limit of 20 new posts per tile. Avoid crossings and the narrower Lisbon streets already dressed by Decor. Spacing checks are tile-local, so objects on opposite sides of a tile boundary may be closer.
- 24 mapped Lisbon kiosks use green octagonal ironwork, brass trim and a projecting canopy (482/140 triangles near/far). This is a regional interpretation of the mapped kiosk type. Beach kiosks retain precedence.
- `node test/props/paid-parking.mjs` verifies the node-to-way table against the local OSM PBF. Its optional --generate switch updates only paid-parking.js. Of 3933 parking ticket machines, 234 match one of 1867 eligible ways. Require a closed parking polygon with fee=yes or a perpendicular projection within 10 m of the paid kerb on the matching side (parking:<side>:fee=yes or parking:condition:<side>=ticket). The existing tile POI and placement filters admit 138 meters. Operator alone does not qualify. Untagged or relation-only zones can be missed.

**Pixel checks.** `node test/props/furniture-replay.mjs --round6` reports changed/union pixels over four subpixel offsets. The baseline uses Round 5 tablets and the generic kiosk. Newly supported walls and infill placements compare with empty space. Meter geometry is unchanged.

| Subject | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Augusta wall | 26033/32418 | 982/1268 | 56/80 |
| Keil post | 48676/50989 | 1968/2083 | 109/109 |
| Aliados or Pio XII post | 40337/44845 | 1649/1832 | 96/96 |
| Aliados or Pio XII wall | 12085/12085 | 468/468 | 27/27 |
| Lisbon kiosk | 441577/453543 | 16615/17121 | 1058/1058 |
| Meter | 0/51189 | 0/1989 | 0/128 |
| Ecoponto | 254368/254368 | 9754/9754 | 579/579 |
| Basket | 15620/15620 | 592/592 | 30/30 |
| Lisbon post | 7000/7000 | 274/274 | 18/18 |
| Porto stone post | 9075/9075 | 364/364 | 16/16 |

**Scene evidence.** `node --max-old-space-size=4096 test/props/wayfinding-scene.mjs --round6` produces one complete 1280 × 720 frame per camera under test/props/evidence/w355-r6-*.png and the w355-round6.png sheet. Software depth replay uses the local scene within 150 m, including terrain, roads, buildings, props and Life. Decor proxies, simplified sky and flat colours limit visual equivalence to production. These checks measure projected coverage, not text readability at 200 m. All 11 absolute-altitude poses in tools/qa/cameras/polish-w355-r6.json passed pose-check unchanged. After moving three cameras, visible subject percentages in file order were 94.7, 98.8, 98.4, 98.4, 94.7, 82.4, 94.0, 89.9, 86.6, 85.0 and 95.4.

**Validation.** The final module run passed 108/108 selected tests, including six new deterministic tests. The parking fixture needed a vehicle street and the Lisbon routing test needed the regional kiosk expectation. Porto still checks the generic model. Command used was `node --test --test-concurrency=1 --test-skip-pattern="dense synthetic L0 props|island fields bound per-tile draws|v8 High camera replay|v8 Sete Cidades, Pico, Rossio" "test/props/*.js"`. Counting the Rossio High v8 submissions with field-probe's timing sections omitted gave 694 draws and 2634951 triangles against 752 and 2690000. The architect reserved performance and full-suite testing. No dense or waterfront benchmark, GPU timing, browser, rebake or commit.

### Round 7

**Chouto and market rows.** Removed the old named-fair placement branch. The Chouto camera repeats the Round 5 pose and now shows the field without a stall. A source must have amenity=marketplace. Placement also requires a plaza or a named street with a nearby facade, hard urban land cover and clear ground under the whole row. Grass, garden and farmland polygons veto placement. Each row reserves three positions at 3.36 m intervals or rolls back all three. The model stays instanced. The plaza and street classifications are proxies for pavement. Market schedules are not represented.

**Coverage and assumptions.** The offline audit `node test/props/amenity-survey.mjs` reads the local PBF. The optional --generate switch refreshes only client/props/amenity-data.js. This records positive OSM node IDs or negative closed-way IDs and tile-local coordinates. Area anchors use a vertex mean checked against the polygon. Relation-only sites and unsupported centroids are omitted. The table contains 476 marketplace, 660 bicycle rental, 5234 charging, 1489 fitness and 810 playground anchors before scene filters. Baked playground polygons and telephone points are handled separately. Amenity nodes also require matching POI IDs and locations. Leisure nodes and area centres need a populated vector tile. No network, tile format or bake changes.

`node test/props/equipment-survey.mjs` checks Chouto and samples 506 v10 L0 tiles covering market sites and selected towns, including street lamp reservations. These are sample counts, not national totals. The choice of equipment, number of bays, colours and orientation are illustrative, not surveyed inventories.

| Model | Instances | Near / far triangles | Source and assumptions |
| --- | ---: | ---: | --- |
| Market stalls | 222 | Existing mesh | 74 complete rows |
| Slide and climbing tower | 70 | 308 / 164 | leisure=playground nodes or AREA.PLAYGROUND |
| Double swing | 37 | 348 / 148 | Only inside a playground polygon with extra room |
| Outdoor gym | 17 | 348 / 180 | leisure=fitness_station, high and parallel bars |
| Cycle rental station | 24 | 492 / 192 | amenity=bicycle_rental, unbranded terminal and four locking racks |
| Public phone | 56 | 284 / 96 | PT.TELEPHONE, red hood, handset and keypad |
| Charging post | 236 | 218 / 164 | amenity=charging_station, two cable loops and contrasting sockets |

The rental-only requirement retires the earlier bicycle_parking placement lists. The old rack mesh remains available for baseline comparison. No brand marks or inferred rental locations. The source checks exclude explicitly private, customer-only, indoor and underground sites where those tags are available to the PBF audit. Baked telephones and playground polygons lack that full tag context.

**Headless pixel evidence.** `node test/props/furniture-replay.mjs --round7` measures changed/union pixels over four subpixel offsets. New instances compare against empty space. The row compares a central stall with three, using the same head-on camera for both. The removal rows show the loss of the former freestanding meshes.

| Comparison | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| One stall to three | 456884/673892 | 16290/23966 | 632/906 |
| Removed lone stall | 217008/217008 | 7676/7676 | 274/274 |
| Removed parking rack | 15516/15516 | 393/393 | 20/20 |
| Slide | 196979/196979 | 7591/7591 | 453/453 |
| Swings | 127404/127404 | 5004/5004 | 285/285 |
| Gym | 104612/104612 | 4027/4027 | 209/209 |
| Dock | 145713/145713 | 5580/5580 | 344/344 |
| Phone | 60935/60935 | 2450/2450 | 151/151 |
| Charger | 57468/57468 | 2266/2266 | 140/140 |

**Full scene.** All eight absolute-altitude cameras in tools/qa/cameras/polish-w355-r7.json passed pose-check --fix unchanged. `node --max-old-space-size=4096 test/props/wayfinding-scene.mjs --round7` writes eight complete 1280 × 720 scenes and w355-round7.png under test/props/r7/ only. Chouto checks for absence. Subject visibility in the other frames was 98.4% for the target stall, 97.8% slide, 93.5% gym, 84.7% dock, 93.4% phone and 91.3% charger, followed by 95.8% swings. The first phone view was obstructed and was replaced. Software depth replay uses the local scene within 150 m, including terrain, roads, buildings, props and Life with simplified sky, flat shading and Decor proxies. It cannot verify final production shading.

**Validation.** The initial filtered module run caught real-data anchors leaking into sparse synthetic Lisbon fixtures. Requiring vector evidence fixed both failures. The final run passed 113/113, including five new deterministic tests. Command used was `node --test --test-concurrency=1 --test-skip-pattern="dense synthetic L0 props|island fields bound per-tile draws|v8 High camera replay|v8 Sete Cidades, Pico, Rossio" "test/props/*.js"`. Rossio High v8 static submissions using field-probe without timing code were 694 draws and 2625611 triangles against limits of 752 and 2690000. The architect reserved GPU timing and broader validation. No full suite, waterfront or dense benchmark, browser, rebake or commit.

### Round 8

**Lighting context.** The L0 plan uses the existing historic styles for Lisbon, Porto, Evora and Coimbra plus the two Guimaraes centre masks from shared/style-data.js, including Toural. A narrow street can use a facade bracket. A mapped wall light without an actual nearby wall becomes a post. Historic pedestrian and local streets up to 10 m wide get cast iron with a gilded socket and paired ornaments. Porto keeps its six-sided lantern. Ordinary suburban streets and squares use galvanised steel with a service door and a recessed lens. Porto and colonnade meshes now resolve to the historic profile in the ground light grid.

A tall mast requires a ramp endpoint touching a motorway segment in the same tile, within 38 m of the fixture station. An inferred tall mast needs both the baked lit bit and an exact highway=motorway, lit=yes way ID. A mapped street lamp can qualify individually at the interchange verge with matching elevation. It does not authorise an inferred row. The former unlit motorway fallback based only on nearby ramps is disabled. A twin-head mast uses profile 4 at 12.12 m with a 6.4 m pool offset. Neighbouring-tile ramps, tunnels and elevated junctions without a ground connection are intentionally missed. Other modules' fixed lists for rain streaks and dedicated fixture culling were not edited. These secondary effects may omit new lamp keys.

**Water and clocks.** Existing PT.FOUNTAIN placement and landmark ownership take precedence. The round basin now has a brass finial, clearer water and four short streams. Regional wall chafarizes retain their heritage models. Verified drinking_water nodes can use a matching modern drinking fountain or a small stone spout where the name or historic tap suggests it. A nearby mapped fountain suppresses either. The two-sided clock has raised hands fixed at about 10:10. Its location requires an amenity=clock ID. The audit excludes known wall, tower, digital, sundial, private and indoor cases. Form, orientation and materials are plausible interpretations, not a survey of the exact equipment.

**Evidence and scope.** `node test/props/lighting-survey.mjs --candidates` checks the local PBF and writes temporary stone-site keys for `node test/props/lighting-sites.mjs --stone`. Only --generate refreshes the runtime ID sets. The audit found 1908 explicitly lit motorway ways, 147 clock IDs, 5193 modern and 611 stone water candidates. The 393 sampled v10 tiles included selected centres, interchanges and 100 stone candidate cells. Counts below are local to the sample. No new tile fields, runtime network or rebake.

- 51130 galvanised poles, 2153 brackets, 2692 ornate posts, 846 Porto lanterns, 42 colonnade posts and 51 tall masts.
- 21 round basins, 29 granite and 4 limestone wall fountains, 181 modern drinking fountains, 12 smaller stone spouts and 2 public clocks. Of 16 clock source points in these tiles, only two passed placement checks.

**Headless geometry comparison.** `node test/props/furniture-replay.mjs --round8` reports changed pixels over the foreground union at four subpixel offsets. The frozen Round 7 meshes are the baseline. The mast replaces a standard pole in a taller crop with the same focal length. New clock and stone-spout instances compare against empty space. At 200 m the small historic and drinking fountain changes are absent from the simplified proxies.

| Model | Near / far triangles | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: | ---: |
| Wall | 232 / 44 | 1714/20080 | 65/757 | 0/39 |
| Galvanised | 154 / 30 | 40117/45830 | 1549/1675 | 121/126 |
| Historic | 289 / 36 | 1937/45743 | 72/1801 | 0/116 |
| Porto | 329 / 44 | 1878/46590 | 69/1837 | 0/116 |
| Mast | 282 / 108 | 260263/260263 | 7639/7639 | 426/426 |
| Basin | 411 / 176 | 18516/242806 | 384/7086 | 8/354 |
| Drinking fountain | 344 / 140 | 1013/16315 | 37/650 | 0/35 |
| Stone spout | 253 / 112 | 134106/134106 | 5107/5107 | 284/284 |
| Clock | 469 / 236 | 89347/89347 | 3543/3543 | 210/210 |

**Full scene and night.** All 16 absolute poses in tools/qa/cameras/polish-w355-r8.json passed pose-check --fix unchanged after raising the clock camera to clear a sloping street. `node --max-old-space-size=4096 test/props/wayfinding-scene.mjs --round8` writes 16 frames at 1280 × 720 plus w355-round8.png under test/props/r8/. Daytime visible fractions in camera order were 97.7%, 99.7%, 94.3%, 97.9%, 100%, 89.6%, 97.8%, 85.6%, 86.6%, 87.9%, 90.1% and 90.8%.

The four 23:00 captures reuse the daylight poses. Software depth replay uses the visible aLampGlass mask plus the production CPU light grid and streetPavingRadiance on reconstructed ground positions. Visible target glass / ground pixels with nonzero grid weight were Lisbon 422 / 239901, Porto 351 / 308061, Amadora 140 / 319387 and motorway 491 / 338412. These counts measure coverage. The replay uses real nearby ground, buildings, props and Life with a 150 m range, simplified Decor, flat colours, approximate ambient and highlight response. It does not simulate final renderer bloom, shadows or rain.

**Validation.** Rossio High v8 static counts using field-probe without timing code were 693 draws and 2666446 triangles against limits of 752 and 2690000. The filtered props run with test/ground/street-irradiance.test.js and test/render/night-lighting.test.js passed 139/139, including six new deterministic tests and the native ANGLE daytime shader check. It used the Round 7 timing exclusions. A separate ground integration run caught a regression on the lit viaduct fixture. Ordinary motorway poles now retain RF.LIT support while the exact way lookup is required for tall inferred masts. All 17 focused checks passed after the fix. None of the captured tiles contained an affected motorway segment. The final serial run passed 149/149 selected tests across test/props/*.js, test/ground/street-irradiance.test.js, test/render/night-lighting.test.js, test/ground/w354-r6.test.js and test/ground/wet-surface.test.js. It excluded the same four timing checks and the two native ANGLE checks that already passed separately. The architect reserved full-suite and performance checks. No browser, dense or waterfront benchmark, GPU timing, rebake or commit.

### Round 9

**Railway furniture.** Infrastructure already submits contact-line masts and spans. It keeps all catenary ownership. The offline fitter reserves its equipment positions and excludes 174 crossing candidates within 12 m of an Infrastructure crossing, 95 shelter candidates near existing platform structures and 91 seat candidates near existing seating or mapped benches. No changes to Infrastructure, Ground, tile data or codecs.

The local OSM survey found 1458 railway=level_crossing nodes, 603 station/halt anchors and 1208 platform shapes. In test/props, rail-survey.mjs produces temporary r9-source.json from the local extract. From the repository root run node test/props/rail-catalogue.mjs --generate to refresh client/props/rail-data.js, then repeat without --generate to check equality. Refresh after changes to Ground platform geometry or Infrastructure reservations. The second pass matched after updating for new platform elevations during this round. Delete the temporary survey after comparison. The catalogue contains local coordinates, feature and station IDs, yaw, track ID and reference elevation. Runtime checks require non-mock mainland L0 tiles, matching surface track, nearby ground elevation and available space.

* Road approaches require a railway crossing node, intersecting road and rail within 0.7 m vertically and sufficient clearance. St Andrew's crosses face drivers on the right. Positive barrier tags allow a raised arm with a warning head unless lights are explicitly excluded. Without a barrier, only explicit lights get a warning head. Unspecified equipment defaults to a cross. Arms, red lenses and clock hands are static.
* Platforms require a station or halt within 190 m and aligned track 2.75 to 10 m away. Furniture uses six footprint samples on Ground's paved deck within 84 mm of centre height. Canopy posts reserve space. These checks fixed a partly buried bench and an obscured board in the first replay. The visible fractions increased from 9.7% to 96.9% and 75.9% to 98.9% respectively. Blue and amber shelters, seats, boards, station clocks and lamps are plausible infill on mapped platforms. Explicit negative shelter, coverage, bench and lighting tags restrict additions. Boards read HORÁRIOS and PARTIDAS with graphic rows and no invented services or times. Clocks and lamps reuse existing models.
* node test/props/rail-sites.mjs replayed 766 catalogue tiles on v10. Accepted additions covered 474 crossing IDs (656 passive crosses, 13 barrier assemblies and 9 warning heads, counted per approach) and 340 station/halt IDs (43 shelters, 312 seats, 482 boards, 181 clocks and 616 lamps). These figures describe Props coverage only. Short platforms, steep slopes, tile edges, bridges, tunnels and clutter can exclude sites or individual approaches.

**Headless evidence.** node test/props/furniture-replay.mjs --round9 compares isolated opaque geometry against an empty frame. Changed pixels at 10 / 50 / 200 m and near / far triangles follow.

| Model | 10 m | 50 m | 200 m | Triangles |
|---|---:|---:|---:|---:|
| rail-cross | 73923 | 2920 | 167 | 104 / 60 |
| rail-warning | 119052 | 4666 | 273 | 280 / 132 |
| rail-barrier | 202190 | 7956 | 469 | 448 / 216 |
| rail-gate (no lights, fixture only) | 161898 | 6375 | 371 | 272 / 144 |
| rail-seat | 67223 | 2491 | 160 | 216 / 84 |
| rail-shelter | 488696 | 19263 | 1040 | 284 / 132 |
| rail-times | 129422 | 5089 | 325 | 444 / 60 |
| public-clock | 89347 | 3543 | 210 | 469 / 236 |
| lamp-modern | 45830 | 1675 | 126 | 154 / 30 |

node --max-old-space-size=4096 test/props/wayfinding-scene.mjs --round9 rendered ten full scenes and a contact sheet in test/props/r9/ (11 PNGs). All ten absolute-altitude cameras in tools/qa/cameras/polish-w355-r9.json passed pose-check unchanged. Visible target percentages in file order were 96.2, 98.5, 91.4, 99.0, 96.9, 98.9, 96.8, 100, 99.0 and 92.0. The final view checks an existing Infrastructure crossing. The software replay includes actual corridor instance transforms, Ground, buildings, Props and Life. Its 150 m range, simplified Decor and flat shading limit comparisons with the production renderer.

**Checks.** All 122 selected Props tests passed serially with the four Round 7 timing exclusions. The new tests cover provenance, level and track filtering, spacing, repeatability, rendered deck height, canopy clearances and Infrastructure ownership. All four test/ground/w354-r9.test.js integration checks passed. Rossio High v8 static submission count without timing was 693 draws and 2666506 triangles against caps of 752 and 2690000. No full suite, dense or waterfront benchmark, browser, rebake or commit.

### Round 10

**Crossing review.** Round 9 counted individual Props approaches and excluded Infrastructure. Its 13 barriers did not include the existing 136 distinct Infrastructure crossing centres found within 12 m of 174 survey nodes. Infrastructure supplies two raised arms per centre. Its paired assemblies, including the original signage, are unchanged. Do not equate survey nodes, physical crossings and individual arms.

The local survey now reads usage=main on rail ways and railway:crossing in addition to crossing:barrier and crossing:light on level crossings. The extract had 4969 main rail ways and no railway:crossing values on the 1458 eligible nodes. Explicit protection takes precedence. Missing protection on a main railway with a road of class tertiary or higher selects a raised half barrier with twin warning lights unless lights are explicitly excluded. Remaining unsigned sites are treated as passive. Only passive Props approaches carry a St Andrew's cross. Grade checks use the actual cabinet side and post footprint. Existing rail and road clearance, same-level checks and Infrastructure exclusions remain in force.

| Props treatment | Round 9 approaches | Round 10 approaches | Round 10 distinct node IDs |
|---|---:|---:|---:|
| Half-barrier model with lights | 13 | 72 | 49 |
| Warning lights only | 9 | 9 | 7 |
| Passive cross | 656 | 597 | 418 |
| Total | 678 | 678 | 474 |

Of the 72 arms, 15 are based on explicit protection at 9 nodes and 57 on the new mainline rule at 40 nodes. The offline fitter identified 46 candidate nodes for inference before final clearance. Some approaches have no available site. The 136 separate Infrastructure assemblies account for another 272 modelled arms, giving 344 arms across the two layers in this audit. This is coverage of the v10 replay, not an inventory of operating equipment. Signal lenses and arms remain static.

**Beach and harbour.** Five seasonal models share one opaque material for both LODs. Live settings use Lisbon civil months May through September, matching Life's beach demand window. The season uniform is a fallback. This general calendar is a visual approximation across regions. The red and yellow pennant marks rescue service, with no live swimming advisory. Permanent marine equipment and Ground's existing paths stay visible year-round.

The offline fitter pairs natural=beach ways with actual baked beach polygons and dry sand triangles. Mapped rescue and amenity points plus served paths supply access anchors. Showers, foot washers and bins include inferred equipment at those accesses. Flags require nearby rescue evidence. The short timber ramp is fitted only to mapped wooden pedestrian routes with adequate width, low grade and sampled sand heights. Bridges retain Ground's existing structures. Pier hardware uses the actual raised deck triangles. Linear quays require water on one side and dry backing on the other. The double-sided COMBUSTÍVEL sign requires marine fuel evidence. Generic roadside pumps are excluded. Fittings are visual infill, not surveyed mooring coordinates.

On 551 v10 catalogue tiles the replay accepted 18 flags, 98 ramps, 42 showers, 56 foot washers and 135 bins on 93 beach IDs. Harbour additions were 1487 bollards, 953 cleats, 460 life-ring posts and 2 fuel signs. The busiest accepted tile had 38 additions. At most five extra model batches occurred per tile. The replay included 470 pier IDs and 53 fittings on linear quays.

**Reproduction.** Run the rail and coastal variants of node --max-old-space-size=4096 test/props/rail-survey.mjs, node test/props/rail-catalogue.mjs and node test/props/rail-sites.mjs. Use --generate only on the catalogue step to refresh the derived tables. Both catalogues matched on a second pass without generation. Survey JSON and optional --candidates files are temporary. Runtime uses local table lookups with feature, footprint and clearance checks. No change to source tiles or other modules.

**Headless evidence.** node test/props/furniture-replay.mjs --round10 measured the following changed pixels at 10 / 50 / 200 m. The mainline replacement compares a passive cross against a protected approach. The other rows compare against an empty frame, with 100% of union pixels changed.

| Model | 10 m | 50 m | 200 m | Near / far triangles |
|---|---:|---:|---:|---:|
| Mainline replacement | 164201/182037 | 6444/7156 | 372/422 | 380 / 192 |
| Warning head | 63682 | 2482 | 156 | 212 / 108 |
| Passive cross | 73923 | 2920 | 167 | 104 / 60 |
| Beach flag | 79964 | 2979 | 214 | 204 / 96 |
| Access ramp | 179036 | 5396 | 254 | 384 / 168 |
| Bin | 36165 | 1363 | 76 | 198 / 114 |
| Shower | 54631 | 1837 | 118 | 412 / 204 |
| Foot washer | 37909 | 1134 | 67 | 412 / 204 |
| Bollard | 15305 | 553 | 40 | 194 / 78 |
| Cleat | 11781 | 419 | 26 | 184 / 80 |
| Life ring | 35960 | 1413 | 85 | 304 / 100 |
| Fuel sign | 85669 | 3407 | 216 | 228 / 36 |

node --max-old-space-size=4096 test/props/wayfinding-scene.mjs --round10 produced ten full scenes and [one contact sheet](../../test/props/r10/w355-round10.png). All ten July cameras in tools/qa/cameras/polish-w355-r10.json passed pose-check --fix unchanged with absolute h. Visible target percentages in camera order were 94.9, 97.7, 82.9, 85.3, 89.8, 95.7, 90.2, 87.4, 97.2 and 98.9. The 150 m software replay includes worker surfaces, Infrastructure, buildings, Props and Life. Flat shading, simplified Decor and missing ocean shading can produce visible water bands. Final native appearance remains for architect review.

**Validation.** 128/128 serial Props tests passed with the four timing exclusions from Round 7. Coverage includes explicit and inferred crossing priority, seasonal material sharing and live date boundaries, deterministic near/far geometry, missing deck and bridge rejection, repeatable real camera targets and existing railway regressions. Rossio High v8 static count without timing was 693 draws and 2666506 triangles against limits of 752 and 2690000. Full suite and timing remain with the architect. No browser, dense or waterfront benchmark, rebake or commit.

### Lisbon jacaranda correction

Lisbon Avenidas and Belem use hashed plane, Celtis, linden, holm oak, stone pine and palm for unspecified urban trees. Generated park infill uses one hashed species per tile to bound batches. The renderer corrects the ambiguous jacaranda attribute in existing Lisbon tiles using a local OSM evidence table. It accepts genus, species, taxon and tree name evidence, including IDs sampled along tagged tree rows. The extract yielded 68 tagged nodes and no tagged rows. Regenerate the table with `node --max-old-space-size=4096 test/props/jacaranda-survey.mjs` after updating the local extract. Add `--check` to verify reproducibility.

The Lisbon exceptions are the mapped corridors of Avenida D. Carlos I, Largo do Carmo, Avenida Pedro Alvares Cabral and Praca do Imperio. They require a matching road or square and exclude any point under park landcover or inside a park or garden polygon. Explicit jacarandas can still occur in parks.

The existing shaded green crown and finer leaf cards are used outside bloom. The new material fades in muted lilac-blue from mid-May, peaks in early June and fades out by early July. The same calendar and foliage mask work across both LODs, even when Events swaps in its historical material. Events still owns ground petal scatter.

Nine Props files ran serially with 51 passes and zero failures. The new regression exercises full Props builds at both greenery cameras in v10 and v11. Within 150 m, Eduardo VII had 9 ambiguous baked jacaranda codes and zero rendered jacaranda instances. Estrela had 26 codes and zero instances. The June 5 and November 15 dates were checked through the live shader uniform. Rossio High static count was 735 draws and 2652058 triangles, within 752 draws and 2690000 triangles. Final GPU appearance and performance timing are outside this validation.

### Estate courtyards

Estate courtyards are the communal lawns inside Portuguese housing estates, furnished from the tree, bench and car families the tile already emits. `client/props/estate-courts.js` finds them from four sources, in this order: holes in apartment blocks, U-shaped notches between the arms of one block, mapped grass or garden polygons enclosed by buildings, and finally pairs of facing apartment slabs with no mapped lawn. Each courtyard keeps a facade belt of 4 m, mapped paths and their width, entrances, hard ground from Ground, other mapped areas such as playgrounds, and existing tree or furniture positions free. A bench sits beside a path, a low shrub bed flanks one entrance and a parked car may fill a nearby parking polygon.

Planting is a deterministic hash of the zone, the source ID and the tile position. Low and Medium draw a fraction of the same admissions (0.36 and 0.62) and are therefore exact prefixes of High, which draws everything. High and Ultra are identical. A second additive pass in High and Ultra adds clusters, a tree line beside a mapped footpath and the entrance bed to courts of 650 m2 or more. It may draw on a further 64-item allowance for mapped courtyards, because the per-tile tree budget is far above the Round 2 cap and every item reuses an existing family.

**Round 3: the large Bela Vista lawns.** OSM often splits one lawn into adjacent grass and garden polygons, and the blocks around the large Setubal courtyards are tagged GENERIC rather than apartment or tower. The mapped source previously required a MODERN_APARTMENT or TOWER within 50 m, so those lawns were never courts. Adjacent garden polygons now merge by shared vertices into one group, judged against every building of at least 4 m and 80 m2, and the mapped area floor is 300 m2 instead of 390. A group is still rejected without two facing facades (dot product below -0.20 of the unit directions). `tools/qa/tmp-W357/court-audit.mjs` lists every garden group in tile -126/-248 with its area, short side, facing counts under the old and new building sets and the rejection reason.

Measured with `tools/qa/tmp-W357/courts-count.mjs` on Bela Vista v10 tile -126/-248:

| Metric | Before Round 3 | After Round 3 |
| --- | ---: | ---: |
| Courts | 8 | 11 |
| Low items (trees) | 19 (19) | 23 (23) |
| Medium items (trees) | 27 (27) | 31 (31) |
| High items (trees / shrubs) | 81 (67 / 14) | 92 (78 / 14) |

The eight Round 2 hole and notch courts keep their exact High items (67 trees and 14 shrubs, so the approved street-level groups are unchanged). The three new mapped courtyards add four trees at Low and Medium and eleven at High. On mapped courtyards of 650 m2 or more the middle 35% of the lawn area stays clear for informal football, the pieces of one OSM lawn are treated as one courtyard, and trees form clusters of four to eight. Only holm-oak exists as a tree family in this tile, so all new courtyard trees reuse it and no draw call is added. The landcover is RESIDENTIAL at every court centre, with Ground surfaces and facades checked per placement.

The lawn surface itself is not changed. Ground owns lawn wear (its foot tracks and turf shaders) and offers no props-to-ground hook for a worn-grass variant, so nothing in Props can request one without editing Ground.

**Validation.** `node --test`, one file at a time: test/props/estate-courts.test.js 8/8, test/props/estate-courts-social.test.js 1/1 (new), test/props/models.test.js 19/19, test/props/crown-outline.test.js 4/4, test/landscape/greenery.test.js 9/9 and test/props/build.test.js 7/7. The new test builds a lawn from two adjacent polygons enclosed by generic blocks and checks the merged court, the pitch reserve, determinism and the tier prefix. No fresh client render was made this round; the architect review image predates the fix. GPU timing, the full suite and a rebake were not run.

**Round 4: wide hearts without a mapped lawn.** The big Bela Vista courtyards in the architect's image had no trees because they are mostly not grass polygons: OSM maps the block interiors of these estates sparsely, and the blocks themselves are GENERIC. A fifth source, `enclosed`, finds them geometrically: a 1 m raster of the tile's own building footprints, a chamfer clearance transform, and the connected open hearts at least 12 m from every footprint. Streets are narrow strips and gates narrow passages, so each big courtyard is one heart regardless of gates; components touching the tile edge are discarded. Hearts enter last, after the four existing sources, are de-duplicated against them, keep the same 390..7100 m2 and 14 m short-side limits, and are stored with their heart-cell mask so trees stay inside the heart. They plant only in the additive High/Ultra pass (clusters of 4-8, tree line along mapped paths, entrance bed, 35% middle reserve, 4 m facade belt through the existing checks); Low and Medium skip them entirely and the 8+3 approved courts keep their exact per-court plans.

`tools/qa/tmp-W357/courts-at.mjs` audits the window lat 38.5195..38.5250 lon -8.8720..-8.8620 across the four tiles -126/-249, -126/-248, -125/-249 and -125/-248 (16-tile raster with a one-tile margin), lists every wide heart over 600 m2 with its owner tile, lawn polygons, surrounding archetypes and court status, and prints per-tile court and plan counts at every quality. Measured on Bela Vista v10 tile -126/-248: before this round 11 courts and High 92 items (78 trees / 14 shrubs); after, 15 courts and High 117 items (103 / 14), adding 25 High trees on four new enclosed hearts of 1060, 1989, 2265 and 2345 m2. Low (23) and Medium (31) are unchanged, and each existing court keeps its per-court count (55, 7, 5, 1, 1, 9). Tile -125/-248 gains two enclosed courts (516 and 822 m2) that get no trees because its per-tile tree room is already spent by the two existing courts.

**Validation.** `node --test`, one file at a time: test/props/estate-courts.test.js 8/8, test/props/estate-courts-enclosed.test.js 2/2 (new), test/props/estate-courts-social.test.js 1/1, test/props/models.test.js 19/19, test/props/crown-outline.test.js 4/4, test/landscape/greenery.test.js 9/9 and test/props/build.test.js 7/7. The new test builds a closed estate ring with no lawn polygon and checks the enclosed court, that it plants at High and Ultra only, determinism, the middle reserve, the 11 m facade clearance and that a mapped court's plans are identical with and without the ring. No fresh client render was made this round. GPU timing, the full suite and a rebake were not run.

### Round 5

**Round 5: the empty Bela Vista foreground courts.** The three review pixels of `setubal-bela-vista-estate-150m` (640,560), (420,640), (1100,520), projected with the client camera (`YXZ` rotation, pitch/yaw, 67 deg vertical fov, 1280x720; `tools/qa/tmp-W357/project-pixels.mjs`), land in two holes of GENERIC perimeter block `-5718709` (owned by tile -126/-249, ring 230..375 / 395..568, so it also reaches 56 m into tile -126/-248): the bottom-centre lawn is hole A (centre 332/524 in -249, i.e. 332/12 in -248, straddling the tile edge), the bottom-left lawn is hole B (centre 303/482 in -249); hole C (273/439) is a third one just north. They were rejected for two independent reasons: (1) the `hole` source only takes housing archetypes or GENERIC blocks with a MODERN_APARTMENT/TOWER of 7 m or more within 45 m, and there are none; (2) the Round 4 `enclosed` hearts are the 12 m erosion core of the courtyard, only 300-500 m2 for a 1600 m2 hole (below the 390 m2 / 14 m limits), and the heart of hole A was additionally cut by the tile edge. The third pixel is an existing notch court (already treed).

**Fix.** Everything new is additive after the four old sources, so Low and Medium plans of existing courts are untouched.
- `enclosed` courts now also come from building holes: GENERIC or housing blocks of 4 m or more with a hole of 900 m2 or more and 24 m short side. The tile holding the hole's centre takes it, whichever tile owns the building.
- `estateCourts(tile, neighbours)` and `planEstateCourts(tile, { neighbours })` (default `tile.neighbours`) take the adjacent decoded tiles. Their footprints are shifted into the tile frame, used for holes, for the 16 m padded heart raster and for the facade belt of the planner, so cross-edge courtyards are visible and planted once. A heart that still touches the raster border (no neighbours, or a missing one) is discarded, as in Round 4: planting there could land trees on a footprint nobody can see.
- High/Ultra enclosed courts plant from their own allowance: goal = plantable ring (3 m grid of points that pass `soft()` outside the open middle) / 70 m2, at least 4 and at most 30 per court, at most 150 per tile, large courts first, independent of `treeRoom` and of the allowance of the older courts.

**Engine wiring.** `client/props/build.js` calls `planEstateCourts` without neighbours. For urban tiles the worker already has `opts.neighbours` (`prepareUrbanBuildingInput`); passing `neighbours: opts.neighbours` there is the one-line change that enables hole A (the straddling court) in the game. Without it holes B and C and every court whose block belongs to the same tile are fixed, hole A is not.

Audit: `tools/qa/tmp-W357/r5-counts.mjs` (before/after per tile and per court, with/without neighbours, `ROOM=n` for a tight tree budget). Test: `test/props/estate-courts-r5.test.js`. Limit: a 1600 m2 courtyard with the 35% open middle and 4 m belt has only ~200-300 m2 of plantable ring, so it gets 3-4 trees; a smaller middle reserve is the lever for more.

### Round 6

**Round 6: hole A without neighbours, and denser hole courts.** The real client only supplies `opts.neighbours` for the curated urban-centre neighbourhoods; Setubal is not one, so tile -126/-248 never saw building `-5718709` (buildings live in the tile holding their bbox centre) and hole A, centred 12 m across the edge, stayed empty. Four trees in a ~1600 m2 courtyard also read as empty from 150 m.

- **Ownership.** Hole courts (`origin: 'hole'`, GENERIC or housing block of 4 m or more, hole of 900 m2 and 24 m short side) are taken by the tile that OWNS THE BUILDING, in both modes, whichever tile holds the hole centre. A hole whose centre is more than 40 m (`HOLE_REACH`) outside the owner's square is not taken. Neighbour-owned holes are no longer built from `near`; they only suppress open hearts whose centroid lies in them, so exactly one tile plants each hole with or without neighbours. This supersedes the Round 5 rule "the tile holding the hole centre".
- **Out-of-tile placements.** Hole courts may plant up to 40 m outside [0, size] (`soft` uses reach -40 for them; other courts keep the 4 m inset). Landcover lookups clamp to the edge cell. The facade belt sees own buildings plus neighbour footprints within 48 m when neighbours exist. Props instances are plain tile-local matrices; `client/engine/render.js` derives each instanced mesh's bounding box and sphere from the instance matrices, so out-of-range positions are culled and drawn correctly. Not checked outside the tile: roads, mapped areas and tile props of the adjacent tile (nobody sees them without neighbours).
- **Ground.** The terrain sampler clamps at the tile edge. Measured for the 9 hole-A trees that lie outside tile -126/-249 against the real terrain of tile -126/-248 (`tools/qa/tmp-W357/r6-ground-error.mjs`): max error 0.79 m, others within 0.4 m; the court relief is 46.2-50.8 m, so the error is small against the crowns but visible against the trunk base on the worst tree.
- **Density (hole courts only, High/Ultra).** Open middle 25% instead of 35%, one tree per 40 m2 of plantable ring instead of 70, 4 m belt, clusters of 4-8, cap 30 per court. Mapped lawns and Round 4 hearts keep 35% and 70 m2. Low and Medium plans are byte-identical to Round 5 in every tile checked.

Counts (High, trees; `tools/qa/tmp-W357/r6-counts.mjs`, compared with `before/estate-courts-r5.js`). Hole A / B / C of `-5718709`: no neighbours r5 -/4/4, r6 10/11/5; neighbours r5 4 (in -248)/4/4, r6 10/11/5 (all planted by -249). Hole C is limited by footways and a mapped footway area (7 trees even without them).
Per tile Low/Medium/High: -126/-249 0/0/8 -> 0/0/26; -126/-248 no nb 23/31/112 -> 23/31/124, nb 23/31/117 -> 23/31/125; -125/-249 0/0/8 -> 0/0/21; -125/-248 5/9/16 -> 5/9/16 (no nb), 5/9/31 -> 5/9/31 (nb).

Test: `test/props/estate-courts-r6.test.js`. `test/props/estate-courts-r5.test.js` cases 1 (35% reserve) and 2 (centre-tile ownership) encode the superseded Round 5 rules and now fail; they were not edited.

**Courtyard integration fixes (full-suite triage).** `buildProps` now plants estate courtyards only for `quality` high or ultra, so Low and Medium output is identical to the pre-courtyard build (Santarem yard control tile: 747 instances at every tier before; Low and Medium drew two extra courtyard trees until this fix). The planner itself is unchanged and still plans fractions for Low and Medium, which its own tests assert, but `build.js` does not draw them. The courtyard block also runs before `addYards`, so the full tile equals the streamed extension (courts) followed by the base yards instance for instance; before, the worker `full` and `extension + base` batches differed in order. Courts do not see yard trees (the extension never has them); the nearest new court item to the Santarem yard tree is 11.45 m. Known open items for the owner: `test/props/yards.test.js` Santarem asserts `buildProps(tile, {...opts, yards:false})` equals `buildProps(tile)` while the fixture opts carry `quality: 'high'`, which now adds 13 courtyard trees (broadleaf 296 to 309); and the `rossio-eye` cap in `island-fields.test.js` (2,690,000 triangles) is exceeded at High by 38,782 (2,728,782 vs 2,645,100 at HEAD, +83,682 triangles, +883 instances, draws unchanged at 673).
