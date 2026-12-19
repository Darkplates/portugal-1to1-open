# W02 terrain pipeline

## Implementation

- `geotiff.js` opens the base image of a Classic TIFF or BigTIFF. It reads tiled and stripped data in either byte order, with uncompressed, DEFLATE (tags 8 and 32946), or TIFF LZW blocks. Predictors 1, 2 and 3 support integer and IEEE floating-point data as appropriate. Pixel coordinates refer to sample centres.
- `copernicus.js` pairs WGS84 DSM and WBM images, indexes their coverage, and caches decoded blocks. DSM interpolation can use pixels in neighbouring files. Water uses the nearest pixel. The planner uses non-ocean mask chunks to reject cells that cannot produce non-ocean samples.
- `cell-builder.js` samples the absolute 16 m lattice. A six-sample halo supplies both passes of the discrete 48 m opening. The radius-three disc contains 29 samples. Adjacent cells compute the same shared samples and retain both edges.
- `build.mjs` distributes candidate cells in batches to Node worker threads and publishes each cell with a temporary file and an atomic rename. It reports counts, bytes, wall time and DSM/open elevation extrema for each requested zone.
- `terrain-store.js` reads cells synchronously through a 32-entry LRU. Its height sampler uses Catmull–Rom bicubic interpolation over neighbouring cells. Missing lattice samples give zero elevation or ocean mask code 1. An existing duplicate of a missing cell's boundary supplies the shared sample.

## Public API

```js
openGeoTiff(path) → { tags, keys, geo, width, height, samples, bits, format,
                     compression, predictor, tiled, blockWidth, blockHeight,
                     blocksX, blocksY, littleEndian, big, readBlock, close, ... }
image.readBlock(blockX, blockY, channel = 0) → TypedArray
image.close() → void
image.geo.pixelToModel(col, row) → [x, y]
image.geo.modelToPixel(x, y) → [col, row]

openTerrainStore(dir) → store
store.getCell(zone, bx, by) → { dsm, open, water, n, step, originX, originY } | null
store.sample(zone, x, y, field = 'dsm') → number
store.sampleGrid(zone, x0, y0, step, n, field) → Float32Array
store.sampleWater(zone, x, y) → number
writeTerrainCell(dir, zone, bx, by, { dsm, open, water }) → number
```

`field` accepts `dsm` and `open`. Returned cell arrays are shared across callers of one store and should be treated as read-only. Internally, `openCopernicus(dir)` exposes `{pairs, sample(lon, lat, target), close()}`. Sampling writes `target.dsm` and `target.water`. `planCells(mosaic, zones)` returns `{zone, bx, by}[]`. `buildCell(mosaic, zone, bx, by)` returns the three grids and their height extrema, or `null` for ocean. `openHeights(input, width, height)` returns a new Float32 grid.

The little-endian `PTR1` header occupies 24 bytes. Magic starts at byte 0, zone is a u8 at byte 4, reserved bytes 5–7 are zero, bx and by are i32 at bytes 8 and 12, and n and step are u32 at bytes 16 and 20. The header is followed by `dsm` Float32, `open` Float32 and `water` Uint8 arrays in south-to-north row order. Each file is 2,368,545 bytes.

## Run

```sh
node --test test/dem/
node pipeline/dem/build.mjs --dem data/raw/dem --out data/terrain
node --test test/dem/
```

The optional flags are `--zone 0..4` and `--threads K`. The default worker count is the available CPU count minus one, bounded to 1–8. The first test run can skip the built-terrain check when the five-zone store is absent.

## Observed source data

Read the real `Copernicus_DSM_COG_10_N38_00_W010_00_DEM.tif` (8,966,215 bytes) and its WBM (91,318 bytes) before implementing the reader.

| Tag | DSM | WBM |
| --- | --- | --- |
| TIFF type and byte order | Classic, II | Classic, II |
| 256/257 dimensions | 3600 × 3600 | 3600 × 3600 |
| 258 bits, 339 SampleFormat | 32, IEEE floating point (3) | 8, unsigned (1) |
| 259 compression, 317 predictor | 8, 3 | 8, 2 |
| 262 photometric, 277 samples, 284 planar | 1, 1, 1 | 1, 1, 1 |
| 322/323 tile dimensions | 1024 × 1024 | 1024 × 1024 |
| 324/325 block offsets/counts | 16 entries each | 16 entries each |
| 33550 ModelPixelScale | (1/3600°, 1/3600°, 0) | Same |
| 33922 ModelTiepoint | (0, 0, 0) → (−10°, 39°, 0) | Same |
| 1024 model, 1025 raster, 2048 CRS, 2054 unit | geographic (2), PixelIsPoint (2), WGS84 (4326), degree (9102) | Same |

All 35 pairs (814,588,816 input bytes) share these format, resolution and GeoKey values. The mask scan independently decoded all 453,600,000 in-image pixels in 4.07 s. It found 229,404,866 land, 221,428,722 ocean, 1,645,758 lake and 1,120,654 river pixels.

## Validation and run status

The native Node commands, including `node --version`, exited at Windows DLL initialization with `0xC0000142` before running JavaScript. The workspace has no `data/terrain` output. There are no measured output counts, byte totals, build wall time or zone-wide elevation extrema for zones 0–4. Native Node tests and real worker-thread execution remain unverified.

An isolated V8 test harness ran 21 synthetic cases successfully. It used in-memory filesystem and pass-through zlib adapters, so its scope covers production parsing, predictor and LZW logic, georeferencing, mosaic sampling, coverage filtering, morphological opening, shared L2 edges and store interpolation. The native CLI and two data-dependent tests were outside that harness.

An independent check decompressed the real COG blocks with Python standard-library zlib. It measured bilinear DSM peaks in 128 m neighbourhoods using a 16 m probe spacing. The Praça do Comércio result used those source samples, the 48 m opening and bicubic interpolation around the requested point. These are point and neighbourhood diagnostics.

| Location | Observed value | Reference or interpretation |
| --- | ---: | --- |
| Torre | 1992.63 m | 1,993 m |
| Pico | 2333.74 m | 2,351 m |
| Pico Ruivo | 1848.79 m | 1,862 m |
| Praça do Comércio | 2.96 m open | 2–8 m |
| (38.70, −9.20) | WBM 0, 20.92 m DSM | The supplied point is land in the input mask |
| (38.685, −9.20) | WBM 1, 0 m DSM | Nearby point in the Tagus estuary |

The peak tests allow 15 m at Torre, 35 m at Pico and 30 m at Pico Ruivo. Summit coordinates are rounded and spatial sampling smooths sharp peaks. The tests keep both Tagus points and preserve the observed input classes.

## Limitations and decisions

- Source interpolation renormalises the weights of valid neighbours when an adjacent sample is void or unavailable. An empty stencil searches outward up to 16 source pixels and uses inverse squared distance weights on the first ring with usable samples. A region with no usable neighbour within that radius gets zero.
- The raster reader supports IEEE binary16 and binary32 floats and 8-, 16- and 32-bit signed/unsigned integers. TIFF IEEE floating-point samples have no standard 8-bit encoding. The mosaic expects co-registered single-band Copernicus pairs with axis-aligned tiepoint and pixel-scale georeferencing.
- The source folder defines the coverage. Any foreign land in its rasters is processed inside the assigned projection zone. Country border clipping is outside the terrain store contract.
- Repeating a build replaces generated cells atomically. Use a fresh output directory when changing the input coverage, since the builder does not prune previously generated files. Open a new store after a build if one was used while data was still being written.
- The source heights are the supplied DSM. The morphological opening is a supporting approximation for the baker's DTM.
- No enum changes requested.

## Wave 5

W43 refines the existing 16 m Copernicus store with mapped relief. The feature
reader prefers projected breaklines from `data/features-v2`; its local PBF
fallback recovers breaklines omitted by the current extract. Cliff and
coastline way order supplies the normal direction. An accepted crest must
be supported by two dry landward height samples and evidence of a drop.
Coastline-only inference additionally requires offshore water, an abrupt
landward rise and no nearby mapped beach. At tagged cliffs the lower shoulder
blends to the original slope at a supported toe elevation. The correction
is bounded and decays away from both the line and its endpoints.

The Sete Cidades and Fogo traces use radial cross-sections over geologically
documented radii. They follow observed crests and leave gaps across saddles or
jumps between inconsistent crests. Mapped ridges and arêtes are sharpened
where both flanks support a crest. Pico and the three Madeira high summits
use compact, capped corrections centred on locally supported lattice peaks.
Both authoritative water classifications and the existing elevations on wet
lattice samples stay byte-identical. Mapped beach sample heights are protected.

[SOURCES.md](SOURCES.md) records the source research, access restrictions,
sizes and publication references. The only build inputs are Copernicus GLO-30
(through the existing PTR1 store), the existing feature buckets and the local
OpenStreetMap PBF. Use the existing Copernicus and OpenStreetMap credits.

### Interfaces and running

```js
readReliefBuckets(dir) // Promise<Map<string, ReliefFeature>>
readPbfRelief(path, threads = 4) // Promise<{ features: ReliefFeature[], unresolvedWays: number }>
collectReliefLines({ features, pbf, threads, log = console.log })
// Promise<{ features: ReliefFeature[], bucketRecords, pbfRecords, unresolvedWays }>

traceCalderaRim(store, { zone, lon, lat, inner, outer }) // Array<Array<[x, y]>>
planRelief(store, features, { calderas = [], summits = [] } = {}) // ReliefPlan
reconstructCell(plan, zone, bx, by, source) // { dsm, open, water, changed } | null
refineTerrain({ base, out, lines, features, pbf, threads, log = console.log })
// Promise<RefinementStats>
```

`ReliefFeature` has `{zone, id, kind, pts?, rings?}`, with absolute zone
coordinates and unmodified line direction. `pts` holds a line and `rings`
holds beach boundaries. The plan reads `store.sample` and `store.sampleWater`
against the original terrain and stores per-zone spatial bins. `source` is a
decoded PTR1 cell. A null result keeps the original cell file. A corrected cell
reuses the source water array and returns independent height arrays.

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain --features data/features-v2 --pbf data/raw/portugal-latest.osm.pbf --out data/terrain-v2
node --test 'test/dem/*.test.js'
```

Use a fresh destination for each build. The builder stages beside the output
and publishes the complete directory in one rename. The original store
continues to serve as read-only input. The output has its usual
`<zone>/<bx>_<by>.bin` layout and a `refinement.json` receipt. The file format
is PTR1, with the original 513 × 513 grids, 16 m steps and inclusive edges.
The receipt identifies terrain dataset edition 2 without a wire-format change.
`--threads 1..8` sets the local PBF decoder worker count.
`--pbf none` uses feature buckets alone when they contain the required lines.
For iteration, `node pipeline/dem/relief-lines.mjs FEATURES PBF OUTPUT.json`
creates a reusable geometry cache. Supply that cache using `--lines OUTPUT.json`.

### Measurements

The national run on Node v24.19.0 for 4 December 2026 took **56.967 s**,
including bucket and PBF extraction, planning and publishing during concurrent
workspace jobs. `data/terrain-v2` contains 2,793 PTR1 cells and
6,615,346,185 cell bytes. The run added 7,439 local PBF ways to the 1,397
matching bucket records with zero unresolved ways. It accepted 88,319 cliff
profiles, 27,530 coastline profiles, 6,610 ridge profiles, 150 arête profiles
and four summit corrections. The caldera tracer produced 11 sections and
1,074 accepted profiles at Sete Cidades, and 22 sections and 382 accepted
profiles at Fogo. Both caldera profile counts are included in the ridge total.

| Zone | Cells | Modified cells | Modified lattice positions |
| --- | ---: | ---: | ---: |
| Mainland | 2,671 | 309 | 173,701 |
| Madeira | 30 | 29 | 65,009 |
| Western Azores | 10 | 10 | 15,742 |
| Central Azores | 54 | 53 | 52,995 |
| Eastern Azores | 28 | 26 | 26,172 |
| Total | 2,793 | 427 | 333,619 |

A separate full-store audit took 16.893 s. Every cell opened with the existing
reader. The source and output inventories matched across all zones, the water
grids matched byte for byte, and changes occurred only on dry samples. The
audit matched all three grids along **5,346 shared edges**.

The table gives DSM metres at the fixed coordinates in
[`relief-real.test.js`](../../test/dem/relief-real.test.js). The summit rows
give the highest dry lattice sample within each documented search radius.
Scene time and graphics preset do not affect these elevations.

| Control | Published (m) | Before (m) | After (m) |
| --- | ---: | ---: | ---: |
| Cabo Girão geosite | 580 | 516.22 | 573.77 |
| Cabo da Roca geodetic mark | ~140 | 139.71 | 139.34 |
| Ponta da Piedade coastal platform | ~40 | 35.97 | 40.51 |
| Sagres fortress field-survey area | 31–37 | 36.13 | 36.13 |
| Sagres–São Vicente cliff sector | ~60 | 22.95 | 61.06 |
| Nazaré, Miradouro do Suberco | 110 | 109.96 | 112.26 |
| Arrábida, Serra do Risco | ~380 | 375.57 | 376.95 |
| Sete Cidades, Pico da Cruz rim | 856 | 837.36 | 837.28 |
| Fogo, Pico da Barrosa rim | 947 | 937.12 | 937.11 |
| Pico, Piquinho summit | 2,351 | 2,333.81 | 2,351.00 |
| Madeira, Pico Ruivo | 1,862 | 1,849.08 | 1,862.00 |
| Madeira, Pico das Torres | 1,851 | 1,789.68 | 1,851.00 |
| Madeira, Pico do Areeiro | 1,818 | 1,806.70 | 1,818.00 |

Across the Cabo Girão cliff normal on OSM way 137685395, the 16 m interval
from −8 m to +8 m changed from a 31.98 m rise to a 120.72 m rise. The upper
face still has about a 7 m local dip in the interpolated slope below the crest.
The existing baker rebuilt L2 cell `1/-3_-3` from each store. Decoded L0 tile
`1/0/-38/-42` at 32.6565° N, 17.0044167° W measured 516.25 m before and
572.41 m after, a 1.31% difference from the 580 m reference. Both bakes wrote
184 tiles. The original-store run took 3.740 s and wrote 4,391,920 compressed
bytes. The refined-store run took 5.678 s and wrote 4,443,667 compressed bytes.
Concurrent job loads varied between runs.

`node --test 'test/dem/*.test.js' test/shared/ test/bake/` passed **78** tests
in **19.009 s**, with one existing test skipped because the raw DSM TIFFs
were absent. Real output validation used the stored source and output cells.
The baker compatibility check was scoped to Cabo Girão. National rebaking,
interactive browser appearance and rendering performance remain unverified.

### Limits

- The unchanged heightfield can model steep slopes across its lattice, with
  the existing cubic resampling in the store and baker. Overhangs, narrow sea
  stacks, truly vertical faces and cliffs inside a single lattice interval
  require higher-resolution geometry. Interpolated heights can ring near
  a steep step. The water mask and existing ocean elevations carry over.
- The source surface and way mapping bound the reconstruction. A dry beach
  absent from OSM can still be susceptible where the Copernicus heights place
  it above the coastline-inference threshold. A reversed or poorly resolved
  tagged cliff may be skipped. Caldera tracings remain discontinuous where the
  topography or mapping cannot support a correction.
- Peak controls in the ridge-correction input confirm delivery of the
  calibrated heights. They do not independently establish survey accuracy.
  The coastal and caldera control values are validation references only.
  A local crest maximum can differ from a viewpoint, geodetic mark or regional
  approximation. At Ponta da Piedade the check is the coastal platform.
- The raster-source review checked public catalogue evidence. Actual transfer,
  raster compatibility and vertical datum offsets for those candidates
  require a separate acquisition and comparison.

### Integration requests

Point the baker at the new store with `--terrain data/terrain-v2` and use a
fresh tile output, preserving the existing national tiles for comparison.
For example:

```powershell
node pipeline/bake/run.mjs --features data/features-v2 --terrain data/terrain-v2 --enrich data/enrich --out data/tiles-terrain-v2
```

The PTR1 reader and tile data contract require no changes. Future OSM
extractions can emit `natural=coastline|cliff|ridge|arete` as linear features
with original way direction to let W43 skip the PBF fallback.

### Enum requests

None.

## Wave 6

The terrain refinement cuts waterfront platforms against mapped riverbanks
and coastlines. It recognises tagged quays and piers, paved area-highways
and squares, pedestrian polygons, harbour and marina edges, and surface
roads within 25 m. A road normally needs to run approximately parallel to
the shore. Bridge decks, tunnels, stairs, beaches and mapped cliff faces
are excluded from the waterfront treatment. Piers need land-side support.

Each short shoreline section estimates the local water level from nearby
wet Copernicus samples and the platform from the lower quartile of open
terrain at its landward edge. The freeboard is bounded to 1.5–4 m. The
platform blends back into the existing terrain over 24 m. Mapped water
immediately off the quay stays at its own level. The dry samples of both
height grids carry the rasterised correction, with identical values on
shared cell edges. The water mask and both height values on every wet
lattice sample carry over byte for byte.

The PTR1 layout is unchanged. The optional `waterfront.json` sidecar
retains the signed shore normals, platform heights and matching water
feature IDs. Its sampler evaluates each side of the breakline independently.
Legacy interpolation rounds a 16 m raster step. The optional geometry
sampler resolves the discontinuity before baking the 4 m L0 grid, whose
regular triangles still approximate a vertical wall.

Wave 5 corrections carry over when the input receipt identifies dataset
edition 2. A raw input reconstructs cliffs using the v3 lines, with way
direction and closing edges intact. Replicas share a zone and way ID.
Where the DEM supports the tagged values, `ele` guides the crest elevation
and `height` constrains the crest-to-toe drop. An optional local PBF fills
breakline kinds absent from the bucket collection, such as ridge and arête.
Waterfront heights are estimates in the existing DEM datum. Narrow banks,
incomplete mapping and strong tidal or river level variation can require
surveyed input.

References for the mapping conventions are [OSM coastline](https://wiki.openstreetmap.org/wiki/Tag:natural=coastline),
[OSM cliff](https://wiki.openstreetmap.org/wiki/Tag:natural=cliff) and
[OSM quay](https://wiki.openstreetmap.org/wiki/Tag:man_made=quay).
The profiles use the local feature buckets and Copernicus terrain store.

### Interfaces and commands

```js
collectWaterfront(dir, include = () => true) // Promise<{ relief: Map, shore: Array, surfaces: Array }>
planWaterfront(store, { shore, surfaces, relief }) // { profiles, index }
flattenWaterfront(plan, zone, bx, by, source, cell = null) // { dsm, open, water, changed } | null
refineTerrain({ base, out, lines, features, pbf, threads, cell, log = console.log }) // Promise<RefinementStats>
store.sampleWaterfront?.(zone, x, y, interpolatedHeight) // number | undefined
store.waterfrontLevel?.(zone, waterId, ring) // number | undefined
```

`include(zone, bx, by)` receives L2 bucket indices. `cell` is an optional
array of `Z/BX/BY` selections. The level sampler takes the signed OSM
water area ID and the outer ring of a clipped polygon in absolute zone
metres, as `Array<[x, y]>`. It returns undefined when no nearby profile for
that water feature is available. The height sampler takes the DTM height
after interpolation and sea clamping. Both methods are optional and only
exposed by stores with a waterfront sidecar.

```powershell
node --test 'test/dem/*.test.js'
node pipeline/dem/refine-terrain.mjs --base data/terrain-v2 --features data/features-v3 --out data/terrain-v3
```

The second command is the national run for integration. It requires a fresh
destination. Expect **6,615,346,185 bytes** of PTR1 data across 2,793 cells,
plus the small JSON profile and receipt files. Reserve about 7 GB of disk
space. Allow roughly **1–3 minutes** on the development machine as a planning
estimate from the previous W43 run and the regional probes. National Wave 6
wall time and profile size have yet to be measured. To reproduce the Wave 5
relief pass and apply Wave 6 in one run from the Copernicus base, use a fresh
destination and pass the local PBF for missing ridge and arête records.

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain --features data/features-v3 --pbf data/raw/portugal-latest.osm.pbf --out data/terrain-v3
```

Use these commands for regional validation with fresh pilot destinations.

```powershell
New-Item -ItemType Directory -Force pipeline/dem/.wave6-check | Out-Null
node pipeline/dem/refine-terrain.mjs --base data/terrain-v2 --features data/features-v3 --cell '0/-5/19' --out pipeline/dem/.wave6-check/porto
node pipeline/dem/refine-terrain.mjs --base data/terrain-v2 --features data/features-v3 --cell '0/-11/-13' --out pipeline/dem/.wave6-check/lisbon
node pipeline/bake/run.mjs --features data/features-v3 --terrain pipeline/dem/.wave6-check/porto --enrich data/enrich --out pipeline/dem/.wave6-check/porto-tiles --zone 0 --bbox '-8.6126,41.1404,-8.6124,41.1406' --threads 1
node pipeline/bake/run.mjs --features data/features-v3 --terrain pipeline/dem/.wave6-check/lisbon --enrich data/enrich --out pipeline/dem/.wave6-check/lisbon-tiles --zone 0 --bbox '-9.1413,38.7057,-9.1411,38.7059' --threads 1
```

### Measurements

Windows, Node v24.19.0, 4 December 2026, approximately 19:20–19:30 Lisbon
time, with concurrent workspace jobs. Terrain processing has no graphics preset.

| Pilot | Cell | Refine time (s) | Changed dry samples | Wet samples verified | Profile bytes, including the planning halo |
| --- | --- | ---: | ---: | ---: | ---: |
| Porto | `0/-5_19` | 2.164 | 1,366 | 14,682 | 360,584 |
| Lisbon | `0/-11_-13` | 4.953 | 1,207 | 78,559 | 602,639 |

Each pilot wrote one 2,368,545-byte cell. The current baker produced 274 tiles
per window, including ancestors, with 9,019,025 compressed bytes in Porto
and 13,588,424 in Lisbon. The runs took 45.213 s and 64.085 s respectively
under load. All 548 files passed the committed PTT1 decoder and validator.
The concurrently edited codec raised a site-hints bounds error on one
intermediate pilot output. The committed reader isolated the terrain
comparison from the extension work. Adding water feature IDs to the
sidecar afterwards left both pilot PTR1 files byte-identical.

At Cais da Ribeira, sample due grid north through `41.1405, -8.6125`,
holding easting at −40248.0002 m. Negative offsets are toward the Douro.
L0 columns use bilinear interpolation over decoded terrain heights. The
breakline column evaluates the new optional sampler on the refined open
surface. Coordinates, offsets and elevations are in metres.

| North offset | Existing v3 L0 | Pilot L0 | Refined open with breakline |
| ---: | ---: | ---: | ---: |
| −64 | −0.04 | 0.01 | 0.00 |
| −32 | 0.76 | −0.41 | 0.00 |
| −24 | 1.33 | −0.18 | 0.00 |
| −20 | 2.06 | 0.69 | 4.00 |
| −16 | 3.03 | 1.95 | 4.00 |
| −8 | 5.08 | 4.11 | 4.00 |
| 0 | 6.99 | 4.15 | 4.00 |
| +4 | 7.91 | 4.04 | 4.00 |
| +16 | 10.04 | 7.51 | 7.41 |
| +32 | 13.66 | 13.72 | 13.72 |
| +64 | 21.99 | 21.99 | 21.99 |

The mapped edge crosses this profile at −20.2465 m. The breakline sampler
returned 0.00 m at 1 cm on the water side and 4.00 m at 1 cm on the quay.

At Ribeira das Naus, hold easting at −87688.8350 m through
`38.7058, -9.1412`. From −32 to −16 m north of this point, the existing
L0 rose from 1.34 to 2.07 m. The pilot returned 1.62 and 1.73 m, while
the breakline sampler returned 1.62 m at both ends. At +64 m, both L0
surfaces were 4.28 m.

The current baker estimates water polygon height from clipped terrain
vertices. Its Douro fragment `-3688750` on the Ribeira tile moved from
2.85 m to 2.01 m with the raster change. The matching wet samples and new
`waterfrontLevel` API measured 0.00 m for that fragment. The freeboard uses
this DEM-derived water level.

The real cliff controls were unchanged in the regional refinement from
edition 2. Cabo Girão measured 573.77 m, Cabo da Roca 139.34 m and Ponta
da Piedade 40.51 m. A separate raw-base regional run recovered 573.77 m at
Cabo Girão using feature buckets and zero PBF records.

The DEM suite passed **35**, with **one skip** for unavailable raw
Copernicus TIFFs, in **3.531 s**. It covers the mapped quay, an inferred
river road, shore water levels, wet-sample preservation, seams, tagged cliff
metadata, W43 coastal controls, and a cliff beside a mapped waterfront.
The full suite was run using explicit globs because this Windows Node
invocation treats `test/` as an entry module. Standalone benchmark, capture
and browser scripts are outside those globs. The final run used
`--test-concurrency=2` and recorded **1,250 passed, 1 failed, 1 skipped**
in **272.340 s**. The ground module's dense L0 benchmark measured
**32.77 ms p95** against its 30 ms budget. An earlier concurrent run measured
51.32 ms p95 in the same benchmark. The failure is outside the DEM module.

```powershell
node --test --test-concurrency=2 'test/**/index.js' 'test/**/*.test.js' 'test/bake/wave3.js' 'test/bake/wave4.js' 'test/engine/wave2.js'
```

### Integration requests

- In `pipeline/bake/terrain.js`, apply
  `store.sampleWaterfront?.(zone, e, north, height) ?? height` to the final
  DTM result after sea clamping, including the fallback sample outside the
  prepared grid. This makes the vector edge available to terrain, roads,
  buildings and collision elevations through the shared sampler.
- In `pipeline/bake/features.js`, supply the terrain store to `bakeArea`.
  For `AREA.WATER` clips, prefer
  `terrain?.waterfrontLevel?.(zone, area.id, rings[0])` where available.
  Keep the existing Sete Cidades level and regular fallback for unmatched
  water polygons. This prevents a flattened landward edge contaminating
  the modelled river surface.
- Preserve `man_made=quay` standalone ways and polygons in future
  `pipeline/osm` extracts. The current extractor omits bare ways with
  that tag, while the DEM accepts the feature when a bucket supplies it.
- After the baker changes, use a fresh rebake destination with
  `--features data/features-v3 --terrain data/terrain-v3 --enrich data/enrich`.
  In a browser using `?manual=1`, set the date to 4 December 2026,
  `__game.setTime(15)`, and quality to High. Teleport to
  `__game.teleport(41.1405, -8.6125)` then step until L0 arrives. Switch
  to fly, position the camera at `41.1401849, -8.6124977`, and look north from 12 m above
  sea level with a slight downward pitch. Compare the level stone platform,
  the edge above the Douro, and the rising street behind it. Repeat at
  `__game.teleport(38.7058, -9.1412)` for Ribeira das Naus, viewing north
  from 60 m south and 10 m above sea level. The regional data checks used
  no browser. The national build and visual check are pending integration.

### Enum requests

None.

## Wave 7

The Cubo transect crosses the Douro polygon (OSM relation 3688750) at
northing approximately 163566 m. The Praça da Ribeira paving (relation
19127155) starts roughly 18 m landward of this point. The edition 3 profile
comes from the road frontage and holds only the first 21 m level. The
sidecar then blends into the old slope before the Cubo. On the other side,
the wet-mask guard let interpolated ground remain above the river, even
where an edition 3 profile was present. A separate set of short shoreline
segments around inset landings had no profile at their midpoints.

Waterfront transects now connect a setback square or pedestrian polygon
to mapped frontage up to 24 m from the shore, with a maximum 6 m gap from
the frontage. Paved polygons, quays, wharf piers and slipways can qualify.
Narrow pier roots and slipways use shorter transects. Slipways retain an
incline to the water. Explicitly unpaved surfaces, floating piers, bridges,
steps, beaches and mapped cliffs are excluded from the respective
correction. The land estimate falls back to the narrower frontage when a
wide platform would reach a protected feature or an unsupported elevation.
Long wharf approaches stop at the same 48 m plateau limit as paved polygons.
The land side uses a plausible mapped `ele` where supplied, with the
existing open-surface estimate as the fallback. Bare banks with no eligible
frontage keep their terrain. [OSM square](https://wiki.openstreetmap.org/wiki/Tag%3Aplace%3Dsquare) ·
[OSM quay](https://wiki.openstreetmap.org/wiki/Tag%3Aman_made%3Dquay) ·
[OSM slipway](https://wiki.openstreetmap.org/wiki/Tag%3Aleisure%3Dslipway) ·
[OSM pier](https://wiki.openstreetmap.org/wiki/Pier) ·
[OSM elevation](https://wiki.openstreetmap.org/wiki/Key%3Aele)

The mapped water footprint bounds short canal profiles and resolves the
land and water sides near corners. Where an enclosed canal or dock lacks
usable wet-mask observations, the planner uses a mapped water elevation
or estimates a shared level from the lowest portion of terrain samples
inside that water body. An identified marina on a mapped coastline supports
a marine level of 0 m when its mask misses the sheltered basin. The sampler
caps wet-mask ground above the profiled water level in the bake. The
original water mask and both height values on wet 16 m lattice samples
remain byte-identical.

### Interfaces and reproduction

`refineTerrain({ base, out, lines, features, pbf, threads, cell, log = console.log })`
publishes dataset edition 4 when feature buckets are supplied. PTR1 is
unchanged. The version 1 `waterfront.json` sidecar adds optional
`profiles[].wetWidth`, `profiles[].edgeHeight` and
`waters: Array<{ zone, id, rings }>`. The baker's
`store.sampleWaterfront(zone, x, y, interpolatedHeight)` and
`store.waterfrontLevel(zone, waterId, ring)` signatures are unchanged.
Existing version 1 sidecars load with their original wet-mask behaviour.

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v2 --features data/features-v3 --out data/terrain-v4
```

The national command requires a fresh destination. The regional output
is `pipeline/dem/.wave7-check/terrain`. To reproduce it with a fresh
destination next to the existing one:

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v2 --features data/features-v3 --cell '0/-5/19' --cell '0/-6/13' --cell '0/-11/-13' --cell '1/-2/-3' --out pipeline/dem/.wave7-check/terrain-rebuild
node pipeline/dem/diagnose-waterfront.mjs --out pipeline/dem/.wave7-check/profiles.json --after-tiles pipeline/dem/.wave7-check/tiles/porto --after-tiles pipeline/dem/.wave7-check/tiles/lisbon --after-tiles pipeline/dem/.wave7-check/tiles/funchal --after-tiles pipeline/dem/.wave7-check/tiles/aveiro
```

The diagnostic JSON contains the grid-north Cubo transect, 72 mapped
shoreline sections ordered from Ponte Luís I towards Rua da Fonte
Taurina, and six cross-shore controls. Each control includes the closest
sidecar profile in both editions, its distance to the mapped shore,
raw and raster-refined heights, profiled open heights, and bilinear
samples of the existing and pilot L0 terrain. The `--after` flag can
point to another PTR1 output. The tile flags are repeatable. The raw
columns use `terrain-v2`, the unrefined waterfront input to this pass.

### Measurements

On 4 December 2026 using Node 24.19.0, the four-cell refinement ran in
17.622 s under concurrent load. It wrote 9,474,180 PTR1 bytes and a
3,167,848-byte sidecar with 12,342 profiles including the planning halo.
Of 1,052,676 lattice positions checked, 5,411 dry heights changed.
All masks and all 249,775
wet samples matched the input. Four single-worker pilot bakes with COS
and enrichment produced 1,069 tiles and all decoded successfully.
Porto wrote 274 tiles in 37.500 s, Lisbon 274 in 65.369 s, Funchal 247
in 23.862 s, and Aveiro 274 in 18.219 s. The bakes ran concurrently.
The final 48 m wharf cap changed only planning-halo profiles outside
the baked windows. All four PTR1 files and all 3,559 profiles in the
bake influence windows matched the inputs used for the pilot bakes.
Date, time and graphics preset do not affect these elevations.

The national planning pass ran in memory against all five zones. It
collected 779,138 shoreline sections and 84,180 candidate surfaces in
172.752 s. Planning took 19.124 s and produced 34,726 validated profiles
with 390 associated water polygons, equivalent to 8,955,218 sidecar bytes.
The older edition contained 45,051 profiles. The new planner also removes
explicitly unpaved frontage and anchors that fall inside mapped water,
so national profile counts decrease while qualifying urban gaps are filled.
No national PTR1 cells were published during this check.

At the Cubo (`41.1407, -8.6130`), the following offsets are grid north
from the reference point. Negative offsets head into the river.

| North offset (m) | Raw open (m) | Previous profiled (m) | Wave 7 profiled (m) | Previous L0 (m) | Pilot L0 (m) |
|---:|---:|---:|---:|---:|---:|
| 0 | 11.78 | 11.63 | 4.00 | 11.58 | 4.00 |
| -16 | 8.72 | 4.97 | 4.00 | 5.04 | 4.00 |
| -40 | 3.85 | 4.00 | 4.00 | 4.00 | 4.00 |
| -48 | 2.50 | 4.00 | 4.00 | 2.50 | 2.50 |
| -56 | 1.78 | 2.47 | 0.00 | 0.73 | 0.00 |
| -64 | 1.18 | 1.13 | 0.00 | 1.12 | 0.00 |
| -72 | 0.44 | 0.37 | 0.00 | 0.37 | 0.00 |

On the longitudinal Porto trace, direct profile coverage within 1 cm
of each mapped section midpoint increased from 57/72 to 61/72. At 4 m
waterward, sampled L0 elevations above 0.50 m fell from 19 to 5, and
the maximum fell from 2.08 m to 1.52 m. Exact-profile gaps remain at
short inset edges including `41.1402490, -8.6133735`,
`41.1403803, -8.6123711` and the landing near
`41.1405113, -8.6098249`. The dump shows where adjacent sections still
contribute and where the coarse L0 grid smooths the edge.

Below, each arrow compares the homologous edition 3/tiles-v4 sample to
the pilot. Cross-shore distances are measured normal to the mapped edge
with positive values pointing inland.

| Station | Lat, lon at the edge | Profile 1 cm wet (m) | Profile 1 cm landward (m) | L0 4 m wet (m) | L0 4 m landward (m) |
|---|---|---:|---:|---:|---:|
| Cubo waterfront | 41.1402699, -8.6129668 | 0.00 → 0.00 | 4.00 → 4.00 | 0.00 → 0.00 | 4.00 → 4.00 |
| Cais de Gaia | 41.1376716, -8.6150306 | 1.05 → 0.00 | 1.12 → 1.50 | 0.79 → 0.00 | 1.40 → 1.50 |
| Ribeira das Naus | 38.7053923, -9.1412033 | 0.23 → 0.00 | 1.76 → 1.76 | -0.06 → -0.06 | 1.76 → 1.75 |
| Cais do Sodré | 38.7052320, -9.1424978 | 0.15 → 0.00 | 1.50 → 1.50 | 0.57 → -0.06 | 0.60 → 0.65 |
| Funchal marina | 32.6460837, -16.9100481 | 0.07 → 0.00 | 0.07 → 1.50 | -0.07 → 0.00 | 0.40 → 1.50 |
| Rossio, Aveiro | 40.6413029, -8.6559367 | 1.48 → 1.62 | 1.48 → 2.12 | 1.51 → 1.62 | 1.50 → 2.12 |

Paved levels without `ele`, including at the Cubo, depend on the input
DEM. The Aveiro result uses a common inferred canal level, which needs
a survey or tide datum for absolute verification. The bake interpolates
regular 4 m triangles across even an exact vector step. Narrow jetties and
slipways can occupy only one or two terrain vertices and still require
separate deck geometry for their fine details.

### Validation

```powershell
node --test 'test/dem/*.test.js' test/bake/waterfront-hook.js
```

41 passed, one skipped because the raw Copernicus TIFFs were unavailable,
in 3.176 s. The tests cover the setback square, mapped elevation, wet
interpolation cap, natural bank, narrow canal, slipway, long wharf,
seams, cliff protection and both bake hooks. The Windows Node executable
cannot resolve a test directory as an entry module. The repository test run uses explicit test
files and excludes standalone browser, capture and benchmark scripts.
It recorded 1,371 passes, 20 failures and one skip in 336.099 s on the
concurrently edited workspace. All failures were outside the DEM and
its bake hooks, in the ground and regional landmark suites. See
`pipeline/dem/.wave7-check/full-tests.log` for test names and errors.

### Integration requests

- Publish the national edition with the command above and aim the existing
  baker at `--terrain data/terrain-v4`, retaining a separate tiles output
  for the comparison. The existing hooks already consume the new sidecar.
- Existing feature buckets can omit bare quay and slipway ways. Use a
  refreshed extraction with W65's waterfront tagging for coverage of newly
  retained ways. The regional measurements above use the supplied v3
  features and v4 tiles.
- Compare the pilot or the national rebake against tiles-v4 in the browser.
  Use the High preset and set 4 December 2026 at 15:00 local in the game
  settings. Use `?manual=1`; after each call, enter fly mode at the stated
  altitude and heading and step until local L0 tiles are visible. Keep the
  camera just above the quay sightline and pitch down 10°.

  | View | Teleport call | Camera |
  |---|---|---|
  | Cubo | `await __game.teleport(41.139943, -8.612986, { exact: true })` | 12 m above sea level, grid north, towards the lower square |
  | Cais de Gaia | `await __game.teleport(41.13804, -8.615024, { exact: true })` | 10 m above sea level, grid south, towards the paved north-facing quay |
  | Ribeira das Naus | `await __game.teleport(38.70485, -9.14120, { exact: true })` | 10 m above sea level, grid north, towards the promenade |

  The regional checks used the actual bake and decoded terrain. The live
  browser view and the full national bake remain integration checks.

### Enum requests

None.

## Wave 8

W77 adds a vector shore-cut sidecar over the edition 4 terrain store. PTR1
and the existing `waterfront.json` are copied byte for byte. A 16 m raster
edit followed by cubic interpolation would smear the same breakline over the
shore again. The baker applies the cut after that interpolation and after the
Wave 7 platform treatment, at both terrain vertices and landcover centres.

### Diagnosis and implementation

- **Douro, OSM relation 3688750.** At the receding Ribeira inlet, 4 m
  riverward of the mapped edge, the raw DSM is 2.526 m and edition 4 open
  ground is 2.811 m. The existing profile reduces that open-ground probe to
  1.434 m. The decoded v6 triangle still stands at 0.436 m, above the mapped
  water surface at 0 m. The old wet profile mixes towards the water surface
  and loses coverage near some short corners. The new cut uses the polygon
  to resolve the side, including at the ends of quay segments. It caps the
  ground 2 m below the existing profile level. The mapped water footprint
  protects the opposite bank and islands. The nearest slipway profile keeps
  its grade and the landward platform still uses the existing estimate.
- **Ponta da Piedade.** At 4 m on the sea side of the arches transect, the
  raw DSM is 2.687 m and edition 4 open ground is 2.623 m. WBM still reports
  land. Decoded v6 terrain is 3.919 m and DEFAULT. The W71 fallback used
  positive height as evidence of emerging land, so the DEM shelf survived
  into the raster. The directed OSM coast now supplies the cliff foot.
  Protected beach and sand polygons and their nearest shore segments keep
  their grades. Cliff estimates need two supporting landward open-height
  samples, with a mapped cliff or a steep inner profile. The sea side is
  capped at −2 m, up to 64 m from the nearest qualifying foot. On the land
  side the reconstructed shoulder joins the first measured height close to
  the inferred crest, with a 12 m taper. Exact coastline side checks protect
  neighbouring land and block the landward lift across a water gap.

The Lagos municipal geological study documents near-vertical, irregular
carbonate cliffs. The Nazaré shore study distinguishes beaches from hardened
and cliffed segments. These sources informed the protection rules. The
actual boundaries and height estimates use the local feature extract and
Copernicus-derived store. [Lagos geological study](https://www.cm-lagos.pt/images/site/2_Anexo_2.pdf#page=49) ·
[Nave et al., LNEG](https://repositorio.lneg.pt/bitstream/10400.9/3963/1/rgci-n507_Nave.pdf#page=2)

### Interfaces and reproduction

```js
planCliffFeet(store, features, coastlines, include = () => true) // { feet, beachEdges }
indexShoreCuts({ feet, beaches, beachEdges }, profiles, mappedWater) // shoreCutsFor
store.shoreCutsFor?.(zone, { minX, minY, maxX, maxY }, coast)
// undefined or (easting, northing, coastSide?) => { water, floor?, ceiling? } | undefined
```

`water` uses the existing Copernicus codes, `floor` and `ceiling` are
absolute elevations in metres, and each cut is confined to the query box's
spatial bins. The baker passes the zone-wide coastline index and can supply
the already rasterised coast side. `refineTerrain({ base, out, lines,
features, pbf, threads, cell, log = console.log })` selects the new pass when
the source receipt is edition 4 and publishes edition 5. The version 1
`shore-cuts.json` holds `feet`, `beachEdges` and `beaches`. Stores without
this sidecar keep the existing sampling API and bake behaviour.

The regional refinement published nine PTR1 cells and the new sidecar in
8.502 s on Node 24.19.0. All nine cells (21,316,905 bytes) and the existing
waterfront sidecar matched the source files byte for byte. The new sidecar
contains 5,179 cliff-foot sections, 6,877 protected beach-edge sections and
429 beach or sand polygons (1,888,239 bytes). Section counts include the
planning halo. Reproduce in a fresh destination:

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v4 --features data/features-v4 --cell '0/-6/19' --cell '0/-5/19' --cell '0/-6/20' --cell '0/-5/20' --cell '0/-6/-36' --cell '0/-6/-35' --cell '0/-15/-12' --cell '0/-10/-1' --cell '0/-9/-37' --out pipeline/dem/.wave8-terrain
node pipeline/dem/diagnose-shore-cuts.mjs --after pipeline/dem/.wave8-terrain --after-tiles pipeline/bake/.wave8-final/ribeira --after-tiles pipeline/bake/.wave8-final/piedade --after-tiles pipeline/bake/.wave8-final/roca --after-tiles pipeline/bake/.wave8-final/nazare --after-tiles pipeline/bake/.wave8-final/sagres --out pipeline/dem/.wave8-terrain/profiles.json
```

The profile JSON includes raw DSM and open heights, edition 4 heights, WBM,
the old profiled open height, cut bounds, decoded terrain, landcover and
vector area IDs and surface elevations. The profile summary and validation
are in [Bake Wave 8](../bake/NOTES.md#wave-8).

### Integration requests

The architect's national refinement command, with a fresh output directory:

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v4 --features data/features-v4 --out data/terrain-v5
```

The raster can only represent a steep face across the interval between
adjacent vertices. It cannot represent vertical walls, overhangs or narrow
stack geometry. The L0 material also samples raster cells by their centres.
See the browser cameras and remaining limitations in the bake notes.

### Enum requests

None.

## Wave 13 (W101)

### Diagnosis and coastal audit

The lighthouse anchor at 37.02297332° N, 8.99653455° W is on the land
side of the OSM coastline. WBM also marks it dry. The depression is
already present in the first stored DSM and extends more than 100 m
towards the inland control, across multiple 16 m intervals. The opening
lowers the original lighthouse sample by a further 2.32 m. Later
waterfront profiling leaves that sample unchanged. The inherited shore
cut supplies a 17.03 m floor, based on the already depressed terrain.

| Stage or field | Lighthouse (m) | Inland control (m) |
|---|---:|---:|
| Raw GLO-30 TIFF, bilinear | Unavailable | Unavailable |
| First PTR1 DSM | 15.79 | 60.94 |
| First PTR1 open | 13.47 | 58.45 |
| v2 relief DSM / open | 15.30 / 14.31 | 60.99 / 59.39 |
| v3 waterfront DSM / open | 15.31 / 14.31 | 60.99 / 59.39 |
| v4 waterfront DSM / open | 15.30 / 14.31 | 60.99 / 59.39 |
| v5 DSM | 15.30 | 60.99 |
| v5 open, before and after the waterfront sampler | 14.31 | 59.39 |
| v7 baked L0 ground | 17.03 | 60.98 |
| W101 PTR1 DSM | 58.00 | 61.00 |
| W101 baked L0 ground | 58.00 | 60.99 |

The raw DSM and WBM TIFFs are absent from this checkout. `buildCell`
writes the reprojected mosaic heights to DSM before opening. It uses
WBM to store the mask and omit entirely ocean cells, with no dry-height
clamp or OSM coastline pass. The evidence locates the defect at or
before the first 16 m DSM. It cannot separate low source heights, void
filling and reprojection without the TIFFs. Copernicus documents coastal
editing in the source DSM. The AMN lists an 86 m focal altitude and a
28 m tower at São Vicente, which implies about 58 m of ground and agrees
with the inland open-terrain control. That is a reconstruction reference,
with some uncertainty from the tower and focal-plane definitions.
[Copernicus product documentation](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) ·
[AMN, Cabo de São Vicente](https://www.amn.pt/DF/Paginas/FaroldoCabodeSVicente.aspx)

`diagnose-coastal-plateaus.mjs` screened 234,201 landward normals over
3,512.45 km of directed OSM coast in all five zones in 12.221 s. The input
contains 1,635 chains, with 1,634 closed chains. It checks land-side DSM
at 24 and 48 m against a stable terrace from 144 to 240 m and verifies
that the transect does not cross water. The 14,231 flagged transects
include real cliffs, inclines and low shore platforms. Narrow islets
without 240 m of uninterrupted land can appear in the coverage totals
without qualifying as transect candidates. The audit accepts raw inputs
when available and records the difference between the source and first
store. It also reports the separate surveyed or mapped controls below.

| Control (latitude, longitude) | First DSM (m) | v5 DSM (m) | Ground reference (m) | v5 low by (m) | Largest screened gap within 350 m (m) |
|---|---:|---:|---:|---:|---:|
| Cape St Vincent lighthouse (37.02297332, −8.99653455) | 15.79 | 15.30 | ~58 | 42.70 | 50.53 |
| Cabo da Roca lighthouse (38.7818917, −9.4973161) | 139.59 | 139.25 | ~143 | 3.75 | 126.39 |
| Cabo Espichel lighthouse (38.41556, −9.21639) | 137.52 | 137.52 | ~136 | −1.52 | 107.12 |
| Cabo Carvoeiro lighthouse (39.36057173, −9.40785387) | 29.59 | 29.05 | ~30 | 0.95 | — |
| Ponta de Sagres lighthouse (36.99456612, −8.94923801) | 38.19 | 38.19 | ~40 | 1.81 | — |
| Ponta da Piedade lighthouse (37.08071, −8.66949) | 44.31 | 44.26 | ~46 | 1.74 | 44.40 |
| Cabo Girão viewpoint (32.6565, −17.0044167) | 516.22 | 573.77 | 580 | 6.23 | — |
| Ponta de São Lourenço peninsula (32.7448853, −16.6833348) | 92.19 | 92.19 | — | — | 123.54 |
| Ilhéu de Fora lighthouse (32.73033797, −16.65674919) | 8.20 | 8.20 | ~93 | 84.80 | 43.96 |

The Roca, Espichel and Piedade gaps are at the shore, away from their
control points. Their near-land heights do not establish another error
at those points. Cabo Girão's original 63.78 m deficit was already reduced
by the previous relief pass. The Ilhéu de Fora station is a second large
confirmed discrepancy at a dry, land-side lighthouse point. OSM node
321991598 identifies the tower and survey point 6253643967 carries
`ele=103.139`, consistent with the focal altitude. The nearby DSM crest
is offset southward and reaches about 72 m in the sampled window. The
published reference confirms the station elevation. The island's steep
terrain and incomplete elevation controls leave its crest and shoreline
profile insufficiently constrained for the São Vicente plateau treatment.
[AMN, Roca](https://www.amn.pt/DF/Paginas/FaroldoCabodaRoca.aspx) ·
[AMN, Espichel](https://www.amn.pt/DF/Paginas/FaroldoCaboEspichel.aspx) ·
[AMN, Carvoeiro](https://www.amn.pt/DF/Paginas/FarolCaboCarvoeiro.aspx) ·
[DGRM, Sagres](https://dgrm.pt/documents/20143/821879/Anexo%2B6%2B-%2BSinalizacao.pdf/bd15be6a-714c-aeef-d061-d4bf122ee472#page=4) ·
[AMN, Piedade](https://www.amn.pt/DF/Paginas/FaroldaPontadaPiedade.aspx) ·
[Madeira geosite inventory, Cabo Girão](https://geodiversidade.madeira.gov.pt/index.php/en/geosites/madeira/camara-de-lobos/cl02-miradouro-do-cabo-girao) ·
[AMN, São Lourenço](https://www.amn.pt/DF/Paginas/FaroldeSLourenco.aspx)

### Implementation and interfaces

The v5-to-v6 refinement raises dry DSM and open samples on continuous land
around the validated Cape St Vincent control. It applies a 58 m floor
within 128 m of the anchor and tapers over the next 56 m. Higher values
remain intact. The optional `coastal-plateaus.json` sidecar applies the
same land-side floor after resampling to the bake grid. Water-side cuts
retain their precedence. The waterfront and shore-cut sidecars are
copied byte for byte. The original PTR1 water codes and wet-sample
heights carry over, and the W86 render-side cliff mesh is untouched.

```js
refineTerrain({ base, out, lines, features, pbf, threads, cell, log = console.log })
// Promise<RefinementStats>, with version 6 and coastalPlateaus: string[] for a v5 base
planCoastalPlateaus(store, coastlines, controls) // Array<{ id, zone, x, y, height, core, radius }>
repairPlateauCell(source, coast, plateaus) // { dsm, open, water, changed } | null
store.shoreCutsFor?.(zone, { minX, minY, maxX, maxY }, coast)
// undefined or (easting, northing, coastSide?) => { water, floor?, ceiling? } | undefined
```

`control.inland` is a corroborating `[easting, northing]` point in the
same zone. All other coordinates and radii are zone metres. The sidecar
has `version: 1` and the planned `plateaus` array. Existing terrain
stores and v5 CLI defaults load without the sidecar. A regional v6
selection must contain all existing cells touched by a selected repair.

### Regional reproduction and measurements

```powershell
New-Item -ItemType Directory -Force pipeline/dem/.wave13-w101 | Out-Null
node pipeline/dem/refine-terrain.mjs --base data/terrain-v5 --features data/features-v4 --cell '0/-10/-36' --out pipeline/dem/.wave13-w101/terrain-final
node pipeline/dem/diagnose-coastal-plateaus.mjs --after pipeline/dem/.wave13-w101/terrain-final --out pipeline/dem/.wave13-w101/coastal-audit-final.json
node pipeline/bake/run.mjs --features data/features-v4 --terrain pipeline/dem/.wave13-w101/terrain-final --enrich data/enrich --out pipeline/dem/.wave13-w101/tiles-final --zone 0 --bbox '-8.9985,37.0210,-8.9930,37.0250' --threads 1
node --test 'test/dem/*.test.js'
```

Use fresh output names on repeat runs. When the source TIFFs are in
place, pass `--dem` to the audit and reproduce the first PTR1 stage in
the same cell without scanning national raster coverage.

```powershell
node pipeline/dem/build.mjs --dem data/raw/dem --cell '0/-10/-36' --threads 1 --out pipeline/dem/.wave13-w101/raw-cape
node pipeline/dem/diagnose-coastal-plateaus.mjs --dem data/raw/dem --after pipeline/dem/.wave13-w101/terrain-final --out pipeline/dem/.wave13-w101/coastal-audit-with-raw.json
```

The final regional refinement on Node 24.19.0 took 8.248 s and rewrote
one 2,368,545-byte PTR1 cell at 90 lattice positions. The 230,644 wet
samples, full WBM array and all shared edges matched v5 exactly in
that cell. The 61-tile pilot bake took 9.228 s and wrote 493,638 gzip
bytes. All 61 tiles decoded with finite heights (53 L0, six L1, one L2
and one L3). At 48 m towards the sea along the lighthouse-to-inland transect,
both bakes measured −2.00 m and SEA. At 32 m towards the sea, on
mapped land, the decoded L0 ground rose from 17.03 to 58.00 m. The
128 m inland sample rose from 50.51 to 57.90 m. The remaining grid
interval at the cliff is limited by the 4 m terrain mesh.

The focused DEM suite passed 46 tests with two raw-TIFF skips in 16.631 s.
It covers a narrow synthetic promontory, cross-cell identity, wet-sample
and detached-stack protection, exact shore and quay precedence, selective
raw builds, and a real Cape St Vincent rebuild from v5 through the baker.
The direct raw-Cape test checks for at least 50 m after reconstruction.

Unrestricted `node --test` was interrupted after several minutes of
repository-wide discovery with no test output. The completed run used
the repository test directory and both test files under `client/` to
avoid searching the national data directories.

```powershell
node --test 'test/**/*.{js,mjs,cjs}' 'client/landmarks/sul/wave7.test.js' 'client/landmarks/lisboa/wave7-registry.test.mjs'
node --test test/ground/index.js
node --test test/ground/waterfront.test.js
```

The full run recorded 1,791 passes, two raw-TIFF skips and six failures
in 92.177 s. The failures were five timing checks and the waterfront
parent test, all outside W101. Both files passed in isolation (36 and
18 tests). All values in this table are milliseconds, measured against
a 30 ms limit. The waterfront test uses the median CPU batch p95 and
the dense test uses build wall p95.

| Ground performance control | Full run | Isolated |
|---|---:|---:|
| Dense L0 | 44.71 | 12.09 |
| Ribeira | 47.00 | 26.17 |
| Ribeira das Naus | 52.17 | 28.83 |
| Cais do Sodré | 33.83 | 23.50 |
| Gaia | 13.00 | 7.83 |
| Aveiro | 36.50 | 23.50 |

### Integration requests

Publish a full v6 store in a fresh destination with the following
command. It rebuilds only the affected cell and copies all other v5
PTR1 files through the existing staging flow. This preserves a complete
national inventory and receipt. The submitted pilot is a regional store.

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v5 --features data/features-v4 --out data/terrain-v6
```

Rebake the Cape St Vincent cell with the same bbox shown above and the
complete v6 store. For the regional browser check, serve the pilot over
v7 on a separate port. A partial L3 aggregates a subset of the national
children, so inspect after the local L0 tiles become visible.

```powershell
node server/server.mjs --port 8091 --tiles pipeline/dem/.wave13-w101/tiles-final --tiles data/tiles-v7
```

Use High quality on 21 June 2026 at 13:00, `/?manual=1`, and
`await __game.teleport(37.0232864, -8.9956054, { exact: true })`.
Set `__game.player` to `{ mode: 'fly', h: 80, yaw: 2.0348, pitch: -0.2461 }`
with `Object.assign`. Advance `__game.step(1, 1 / 30)` while tiles
stream. The original reproduction at h 57 intersects the corrected
ground at this camera, which is about 58.31 m. Check the service ranges
against the plateau and the cliff down to the sea. Browser pixels and a
full national v6 publication were outside the validation runs.

Compare raw GLO-30 and a surveyed height profile at Ilhéu de Fora
before selecting a local repair for the island.

### Enum requests

None.

## Wave 29 (W184)

### Defect 119

The v2 relief pass introduced the Coimbra hump. At easting −26144 m and
northing 60112 m, the edition 1 DSM was 47.26 m, v2 raised it to 62.31 m,
and editions 4–6 retained that value. On the midpoint transect of OSM way
938096634, the DSM at +16, +64 and +80 m was 49.03, 62.31 and 65.61 m.
The second-highest sample put the target near the +64 m terrain. At
+16 m the interpolated v6 height reached 63.40 m. Way 938096635 runs
alongside it, about 11 m downslope at the centre, and the previous
nearest-face rule switched between the two profiles.

Inland shoulders now use dry support at two successive 16 m intervals
farther up the normal through each grid sample. The reconstruction caps
added height at the extrapolated local DSM trend plus 1 m. An accepted
OSM `ele` can support a higher crest. The lower side steepens through a
bounded downslope shift of the source transect. For similarly directed
traces 2–48 m apart, the upper trace owns the face where their normal
transects overlap. On the Coimbra midpoint transect, +16 m now measures
52.40 m and −8 to +8 m rises 17.73 m, compared with 10.27 m in the DSM.

Coastline profiles and mapped cliffs directly facing the sea retain their
published geometry. The marine test checks the existing offshore mask
and whether the downslope normal exits mapped land within 384 m. This
extends the wet-mask check for high coastal bluffs. For example, the
Cabo Girão control is about 289 m from the mapped shore and the initial
wet-mask-only pilot reduced it from 573.77 to 535.05 m. The final pilot
retains 573.77 m. Marine classification can include a separate inland
face whose normal reaches the shore within this distance.

The table gives heights above sea level at northing 60112 m in decoded
L0 tile `0/0/-52/117`.

| Easting | DSM | v8 tile | Repaired tile |
| ---: | ---: | ---: | ---: |
| −26160 | 53.16 | 60.08 | 54.37 |
| −26144 | 47.26 | 62.31 | 50.55 |
| −26128 | 38.83 | 33.53 | 32.80 |
| −26112 | 30.98 | 23.81 | 27.94 |

### National audit

The audit tests inland cliff shoulder samples on the 16 m lattice. A
sample qualifies when the DSM excess and the upslope trend excess both
exceed 3 m. Eight-connected samples form a component, including across
cell boundaries. Each sample represents 256 m² for ranking. OSM ids
identify the selected profiles at the component's samples. Coordinates
in the table are the peak excess, in latitude and longitude order.

| Zone | v6 components | Candidate components | v6 samples | Candidate samples |
| --- | ---: | ---: | ---: | ---: |
| 0 Mainland | 1,863 | 2 | 22,426 | 2 |
| 1 Madeira | 449 | 1 | 8,948 | 1 |
| 2 Western Azores | 124 | 0 | 1,487 | 0 |
| 3 Central Azores | 153 | 0 | 1,334 | 0 |
| 4 Eastern Azores | 58 | 0 | 696 | 0 |
| Total | 2,647 | 3 | 34,891 | 3 |

The in-memory national audit took **18.456 s** with cached edition 2
lines on Node 24.19.0, under workspace load. It examined 340 cells and
would rewrite 331 cells at 112,218 lattice positions, counting inclusive
edge copies. The three remaining single samples are compatible with
preserved corrections. At (40.184602, −8.903576) and (38.874171,
−9.443437), removing the inland lift exposes a marine-facing section of
the same OSM way (366310200 and 440158814). The excesses against the old
inland normals are 10.31 and 3.08 m. At (32.735814, −16.928197) the
3.12 m excess comes from the existing Pico do Areeiro summit correction.

#### The 25 largest v6 components by area

| Zone | Peak (lat, lon) | Area (m²) | Peak excess (m) | OSM ways |
| ---: | --- | ---: | ---: | --- |
| 1 | 32.73502, -17.06766 | 84,736 | 79.52 | 531465061, 531465065, 531465067, 1086511888 |
| 0 | 41.54082, -6.21857 | 57,088 | 59.75 | 400564265 |
| 1 | 32.73516, -16.99170 | 51,200 | 94.19 | 1011534645 |
| 1 | 32.71529, -16.96230 | 50,432 | 110.00 | 1266582258, 1266582259 |
| 0 | 41.44454, -6.30373 | 48,384 | 69.93 | 1506906260, 1506906261 |
| 0 | 41.81024, -8.25210 | 45,824 | 44.47 | 670806576 |
| 3 | 39.02559, -27.96360 | 42,496 | 28.45 | 1381205832 |
| 1 | 32.69640, -17.04178 | 41,984 | 62.08 | 286838960 |
| 1 | 32.74257, -16.94733 | 40,192 | 110.00 | 1498247429, 1498247430, 1498247434 |
| 1 | 32.84216, -17.14779 | 39,168 | 41.41 | 177746941 |
| 1 | 32.72372, -17.01505 | 38,912 | 94.27 | 223806923, 1498241401 |
| 0 | 41.04549, -6.82024 | 38,656 | 35.75 | 714515373, 714515374 |
| 4 | 37.84555, -25.80483 | 38,400 | 71.62 | 336532818 |
| 0 | 38.58438, -9.19816 | 38,144 | 17.49 | 186700789 |
| 0 | 39.91188, -8.55845 | 36,608 | 46.90 | 1243680830, 1243680831, 1382720008 |
| 1 | 32.72540, -16.95327 | 36,352 | 66.64 | 1308923052, 1308923054, 1308923055, 1308923057, 1308923060, 1308923061 |
| 1 | 32.71573, -16.95599 | 34,816 | 35.29 | 1257146187 |
| 0 | 39.53687, -8.88148 | 34,560 | 41.83 | 416196223 |
| 1 | 32.70161, -17.03394 | 33,792 | 87.80 | 1443769932, 1443769943 |
| 1 | 32.72334, -16.98058 | 33,536 | 80.90 | 1239520009 |
| 0 | 39.60341, -8.54295 | 33,536 | 26.50 | 1167865888 |
| 0 | 38.49028, -8.96405 | 33,280 | 37.62 | 989702265, 989702266 |
| 0 | 42.02566, -8.15378 | 32,512 | 43.96 | 304778056, 304778061, 304778062 |
| 0 | 38.48750, -8.97099 | 32,512 | 27.68 | 1532999792 |
| 1 | 32.72154, -17.02290 | 32,000 | 110.00 | 223806922, 1498241393, 1498241394 |

### Edition 7 preservation and reproduction

The migration replays the original W43 profiles on edition 1 and checks
the edition 2 receipt and the actual v2 DSM/open values at edited
samples. It applies the difference between the two relief outputs
through the saved waterfront blend. This retains the later target and
weight, including complete replacement at weight 1. Its per-field
comparison against actual v5 preserves any explicit v6 edit. It also
protects the full v6 plateau and its bicubic sampling halo. The v5
shore cuts and the v6 plateau remain in their original vector sidecars.

Across all samples in the 25 components above, v5 had zero raster
differences from v2, and v6 had zero raster differences from v5. The
three pilot sidecars match v6 byte for byte. Their sizes are 9,238,360
bytes for `waterfront.json`, 18,416,427 bytes for `shore-cuts.json` and
143 bytes for `coastal-plateaus.json`. The edition 5 shore-cut SHA-256 also
matches v6. The migration test separately exercises a fully weighted
quay, a partial blend, an explicit v6 height, a wet sample and a
byte-identical copied cell.

All ten Wave 13 coastal controls match v6 on both grids in the national
audit. These are Cape St Vincent lighthouse and the inland control,
Cabo da Roca, Cabo Espichel, Cabo Carvoeiro, Ponta de Sagres, Ponta da
Piedade, Cabo Girão, Ponta de São Lourenço and Ilhéu de Fora. The Cape
lighthouse stays at 58.00 m on both grids, up from 15.30 m DSM and
14.31 m open in v5. The inland control stays at 61.00 m DSM and 59.40 m
open.

```js
planRelief(store, features, { calderas = [], summits = [], mode = 'current' } = {}) // ReliefPlan
inlandTrend(store, piece, x, y, cross, field = 'dsm') // number | undefined
refineTerrain({ base, out, lines, features, pbf, threads, cell, log = console.log,
  first = 'data/terrain', reliefBase = 'data/terrain-v2', previous = 'data/terrain-v5' }) // Promise<RefinementStats>
auditReliefHumps({ first, reliefBase, previous, before, after, lines, features, pbf, threads, log }) // Promise<AuditReport>
```

`mode: 'published'` replays v2 and `mode: 'repair'` keeps the historical
profiles outside the inland correction. `cross` is signed distance in
metres along the left normal. The audit projects the national candidate
in memory by default. `--after` compares an already published national
store. The inputs for the historical replay are `features-v2` and the
original local PBF, or a cache generated from them. The original source
supplied 1,397 bucket records and 7,439 PBF records, with none unresolved.

```powershell
New-Item -ItemType Directory -Force logs/w184 | Out-Null
node pipeline/dem/relief-lines.mjs data/features-v2 data/raw/portugal-latest.osm.pbf logs/w184/edition-2-lines.json
node pipeline/dem/audit-relief-humps.mjs --lines logs/w184/edition-2-lines.json --out logs/w184/national-audit.json
node pipeline/dem/refine-terrain.mjs --base data/terrain-v6 --lines logs/w184/edition-2-lines.json --cell '0/-4/7' --cell '1/-4/-2' --cell '0/19/25' --out logs/w184/terrain-v7-pilot
node pipeline/bake/run.mjs --terrain logs/w184/terrain-v7-pilot --features data/features-v4 --enrich data/enrich --out logs/w184/coimbra-tiles --zone 0 --bbox '-8.4404,40.2090,-8.4397,40.2096' --threads 1
```

The three-cell pilot rewrote 4,485 lattice positions in **17.260 s**
and published 7,105,635 PTR1 bytes. It covers Coimbra and the two
largest components in the table. Their peak samples moved from
1,357.98 to 1,279.26 m and from 612.69 to 552.95 m respectively. All
three masks and the DSM/open values at all 10,601 wet samples are
byte-identical to v6. The Coimbra pilot bake took **14.717 s** and
produced 274 tiles and 6,242,191 compressed bytes. All 274 decoded with
finite heights (256 L0, 16 L1, one L2 and one L3). The camera file
`tools/qa/cameras/wave30-W184.json` covers Coimbra at 10:00 and 15:00
and the two other pilot sites. The eye poses are 1.70 m above the
candidate DSM, on dry ground upslope of the peak excess. Browser
appearance awaits capture.

### Validation

```powershell
node --test --test-concurrency=1 'test/dem/*.test.js' test/bake/index.js
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The focused DEM and bake run took 42.736 s and reported 87 passes and
two skips for unavailable raw Copernicus TIFFs. The unrestricted test
command was interrupted during repository-wide discovery before it
started any tests. The full source suite uses the explicit entry-point
list to avoid scanning the national data directories. It covered 161
entry points in 512.758 s, with 2,124 passes, two raw-TIFF skips and three
reported failures. The failures were the Ribeira waterfront CPU batch
p95 (31.33 ms/build), Cais do Sodré (31.17 ms/build) and their parent
test. Both controls have an existing 30 ms limit and use unchanged
terrain tiles and client code. The isolated waterfront run took 47.226 s
and reproduced both failures at 33.67 and 31.33 ms/build respectively.

A paired offline benchmark alternated warmed `reconstructCell` calls
from commit `047595d` and the candidate in one Node process. It used the
same edition 1 cells and prepared national plans for both versions, with
24 batches of 20 calls per variant and cell under workspace load. Figures
exclude planning and file writes. Values are p50/p95 milliseconds per
cell reconstruction, and ratios are candidate divided by baseline.

| Cell | CPU baseline → candidate | CPU ratio | Wall baseline → candidate | Wall ratio |
| --- | ---: | ---: | ---: | ---: |
| `0/-4/7` Coimbra | 1.55/1.60 → 1.55/2.35 | 1.00/1.47 | 1.38/1.49 → 1.56/1.78 | 1.13/1.19 |
| `1/-4/-2` Madeira | 10.15/10.95 → 16.40/18.00 | 1.62/1.64 | 10.49/11.25 → 16.63/17.89 | 1.59/1.59 |
| `0/19/25` Douro | 4.70/5.50 → 8.60/9.40 | 1.83/1.71 | 4.75/5.29 → 8.96/9.42 | 1.89/1.78 |

The extra dry-ground samples increase offline reconstruction cost. The
browser and tile format use the existing paths.

### Integration requests

A full publication uses a fresh destination. Reserve at least 7 GB for
the 2,793 PTR1 files and sidecars (6,643,001,115 bytes before the new
receipt). Allow an estimated 1–3 minutes under workspace load, based on
the cached audit, pilot and previous national full-store copies. The
national copy and rebake were outside this run.

```powershell
node pipeline/dem/refine-terrain.mjs --base data/terrain-v6 --features data/features-v2 --pbf data/raw/portugal-latest.osm.pbf --out logs/w184/terrain-v7
```

Use the resulting directory as the baker's `--terrain` input. Recheck
the four poses at High quality, on 21 June 2026 in clear weather, with
the standard isolated capture tool. The Coimbra pilot's L3 covers only
its selected bake area. Compare once the L0 terrain is visible.

### Enum requests

None.
