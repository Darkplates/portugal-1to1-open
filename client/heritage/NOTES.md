# W35 heritage kit — Wave 4

The worker adds church and chapel fronts, monastery belfries, castle parapets,
city walls, mill towers and sails, and stone pillories to the existing tiles.
It preserves the W05 building mesh and skips `BF.LANDMARK`, underground buildings
and outlines represented by building parts. Churches use the footprint axis,
nearest usable street, nearby plaza cells and paired mapped tower footprints
when available. A southern parish church typically has one corner tower.
Larger churches can have two, including the Matriz of Monsaraz. Small unnamed
church footprints under 15 m² supply corner hints and retain their base mesh.
Explicit non-Christian OSM tags preserve a building's base mesh and suppress
Christian adornments when the shared classifier groups it under `ARCH.CHURCH`
or a related archetype.

The kit shares two standard-lit materials across all tiles. Both accept the
engine sky patch. Stone, paint, timber and canvas colours are linear vertex
RGB. The main thread receives one merged static batch and, where needed, one
rotor batch per tile. The rotor shader rotates positions and normals about
each mill's shaft at 0.12 rad/s from the engine's time uniform. The low preset
and L1 render a fixed rotor. The above-ground static batch casts the same type
of standard shadow as a building at L0. A matched W08 windmill prop instance
batch is suppressed while the W35 tile is visible. The plugin restores its
original count when the tile leaves view.

L1 retains simplified towers, crosses and parapets for the source records
present in the tile. The high preset uses a 2.5 m merlon pitch. If a detailed
tile would exceed its triangle cap, the worker retries its curtains with 4 m
spacing, simpler towers and reduced arch subdivision. Each completed element
is admitted as a unit. Near limits are 9,000, 17,000, 30,000 and 45,000 added
triangles for low through ultra. The L1 cap is 10,000 added triangles.

## Public API

```js
// client/heritage/build.js, worker-safe
build(tile, opts = {}) // {} | { meshes: MeshBuffers[], data: HeritageData }
// opts = { level?, quality?, mock?, landmarkWallIds?: Iterable<number> }
// HeritageData = {
//   counts: Record<string, number>, triangles: Record<string, number>,
//   gates: number, omitted: number, coarseWalls: boolean, replacesWindmillProps: boolean
// }
findFacade(ring, roads?, plaza?, towerFootprints?) // -> façade frame | null
// roads = roadIndex(decodedLines) from site.js
// plaza = (tileLocalX, tileLocalY) => boolean
// towerFootprints = [{ x, y, area }] in tile-local metres
// frame = { x, y, tx, ty, nx, ny, depth, naveWidth, shape, towers }
// tx/ty is the unit edge direction; nx/ny is the outward unit normal.
stations(length, pitch, phase, margin = 0) // -> number[] in metres
MATERIAL // { solid: 'heritage.solid', rotor: 'heritage.rotor' }
PRESETS // frozen worker quality settings

// client/heritage/plugin.js, main thread
export default { id: 'heritage', order: 43, init, onTileAdded, onTileRemoved, update, selftest, dispose }
createHeritagePlugin() // -> independent lifecycle instance
patchRotor(material, time) // time is a shared { value: seconds } object
```

Coordinates follow the existing mesh frame `[localE, absoluteHeight, -localN]`.
The rotor attributes are `aHeritagePivot` (Float32 XYZ plus seed phase in radians)
and `aHeritageAxis` (Float32 unit XZ shaft direction). The plugin expands the
rotor culling bounds once per geometry. Existing PTT1 tiles remain compatible.

## Local sources and preview

`node client/heritage/scan-features.mjs` read 1,877 compressed W01 buckets from
`data/features-v2`. It generated an OSM-attributed index with 496 distinct
`historic=pillory` nodes in 481 L0 tiles, 169 signed `wall=castle_wall` way IDs
and 71 buildings carrying explicit non-Christian tags.
Points retain centimetre precision and use the owning tile's terrain. The wall
index recovers explicit castle curtains currently encoded as `ROAD.WALL` and
preserves tagged heights. The Guimarães castle curtain is OSM 346365692 with
an 18 m source height. The Casa da Inquisição in Monsaraz is OSM 135069843 with
`religion=jewish`. W35 preserves its OSM footprint without adding a church
front. Raw historic tags already survive extraction. [Architectural sources](RESEARCH.md)

```powershell
node --test test/heritage/
node test/heritage/benchmark.mjs
node server/server.mjs --port 8081 --tiles data/tiles-v2
```

Open [the national preview](http://localhost:8081/heritage/preview.html?tiles=1)
for Monsaraz, Óbidos, Guimarães, the São Vicente windmill ridge in the Oeste, and
Igreja Nova in Prado, Minho. The toggle compares the same basemap with heritage
on and off. The selector includes a synthetic village for a server with no
tile data. Append `&selftest=1` to validate all five real views, or use
`?selftest=1` for the synthetic village. The test renders both states, checks
the GPU error flag and shader logs, and reports triangle and draw counts.
Preview lighting uses **14 June 2026 at 14:30 mainland civil time**.

When only part of the L0 bake is mounted, run
`node client/heritage/prepare-preview.mjs`. It rebuilds missing L0 preview
tiles from `data/features-v2`, terrain and enrichment into the ignored
`client/heritage/.wave4-preview-tiles` directory. Serve them as a second
`--tiles` layer after `data/tiles-v2`. A partial-data run rebuilt three
tiles in 6.89 s. The final validation found all nine requested L0 tiles in
`data/tiles-v2` and read those files directly.

## Verification

Ten heritage tests passed on Node 24.19.0. They cover façade orientation and
the two mapped Monsaraz belfry footprints, open gate geometry, excluded
grade-separated traffic, merlon continuity across a negative tile seam,
landmark suppression, mill deduplication, malformed input, all four quality
presets, the triangle cap and transferables. The heritage, shared, engine,
building and ground suites passed together, for 210 checks. The local server
returned HTTP 200 for the preview, entry module, source index and real tile.
Native WebGL validation remains pending. Chrome and Edge both failed during
headless GPU process startup, before the preview self-test ran. GPU timing
and the 1440p frame-rate target were unverified.

The CPU benchmark used the existing worker payload path on the same nine
predecoded national L0 tiles before and after the kit. Each high-quality case
used four warm-ups and 13 alternating timed passes in a workspace with other
Wave 4 jobs. Times cover packing on Node and exclude texture painting, transfer,
WebGL submission and rendering. Mesh batches exclude W08 instance batches.
The preview uses the same tile selection and the civil-time setting above.

| Site | L0 tiles | Worker median ms before → after | Heritage-only median ms | Mesh triangles before → after | Mesh batches before → after | Added transfer bytes |
|---|---:|---:|---:|---:|---:|---:|
| Monsaraz | 4 | 11.61 → 23.17 | 10.76 | 160,397 → 198,865 | 34 → 38 | 2,554,818 |
| Óbidos | 1 | 8.05 → 24.93 | 15.86 | 59,104 → 85,948 | 12 → 13 | 1,789,686 |
| Guimarães | 2 | 12.25 → 15.49 | 3.39 | 109,137 → 121,613 | 22 → 24 | 834,108 |
| São Vicente | 1 | 0.91 → 1.31 | 0.34 | 36,422 → 37,418 | 5 → 7 | 102,060 |
| Prado | 1 | 2.81 → 3.53 | 0.52 | 46,767 → 48,309 | 10 → 11 | 104,148 |

Óbidos used the reduced curtain detail and retained all 12 decoded wall
pieces. No measured high-quality tile dropped a feature for budget. The
measured triangle totals below include differences in perimeter, façade
shape and belfry count. The wall counts include lines split at tile boundaries.

| Element | National sample count | Total triangles | Mean triangles per element |
|---|---:|---:|---:|
| Church | 11 | 9,638 | 876.2 |
| Chapel | 10 | 3,124 | 312.4 |
| Fortification footprint | 4 | 852 | 213 |
| City wall piece | 53 | 65,148 | 1,229.2 |
| Windmill point | 2 | 996 | 498 |
| Pillory | 3 | 568 | 189.3 |

An additional synthetic fixture exercised monastery and footprint-based mill
records along with the other types and verified per-type limits at each
preset. Worker-only static geometry and rotor transfer tests passed.

## Limitations

- The facades, weathered masonry colours, buttress selection, tower locations
  and gate heights use geometric and regional priors. OSM classifications
  can include former churches and other adapted buildings. Road intersections
  near a clipped fragment endpoint can leave a whole curtain in place.
- L1 production tiles retain some eligible buildings. The road-class cutoff
  omits city walls from L1, and narrow chapels can fall below the L1 footprint
  threshold. Terrain, traversal, navigation and source footprints remain
  under engine and bake ownership.
- Source features are a snapshot of the local OSM extraction. The extractor
  index covers pillory nodes, castle wall lines and non-Christian tags.
  Building and point deduplication uses footprints in the same L0 tile. The W08 prop batch is
  suppressed if every point in that batch is covered by this plugin or a
  matched landmark footprint.

## Integration requests

1. Add `heritage: './heritage'` to `client/plugins.js`. The current registry,
   staged tile extension and transfer paths already accept the worker and
   main-thread plugin. W35 did not modify the global manifest.
2. The generic city-wall line record has no landmark ownership bit. Pass
   verified line IDs as `opts.landmarkWallIds` while the matching manual
   models are active. For example, the Monsaraz model includes the castle and
   bastions, and the same walls reach W35 through line 135069846 and the city
   wall fragments around it. Audit exact overlapping IDs against each model
   before masking additional lines. Engine model placement can check the
   Guimarães anchor against the real curtain near 41.44776, −8.29030.
3. Keep simplified `ROAD.CITY_WALL` lines in L1 if the architectural contract
   is extended to require continuous curtain silhouettes between L0 and L1.
   Persist `historic=pillory` and `wall=castle_wall` classifications in the
   baked output when replacing the generated OSM index with live tile data.
   The W01 extractor already preserves both tags.

## Enum requests

No enum change is required for the module. A future rebake may reserve
`PT.PILLORY` with `attr = 0` for a native baked pillory point. The worker
already accepts it when present alongside legacy index-based tiles.

## Wave 6

The heritage builder draws `ROAD.CITY_WALL`. The W06 road builder renders
carriageways and skips wall classes. Reviewed L0 curtains now have a separate
batch per owning landmark and tile, sharing the existing stone material. The
plugin checks visible tile groups for landmark roots with
`userData.landmark`. A successful mount hides that landmark's curtain batches
across tile boundaries, including during staged extension. Hiding or removing
the anchor tile restores them on neighbouring tiles. L1 renders the existing
simplified silhouette whenever it receives a corresponding wall line.

### Interfaces

```js
// client/heritage/wall-masks.js (worker-safe)
landmarkForWall(zone, id) // string | undefined, full ways only
maskedLineIds(zone, activeLandmarks, level = 0) // Set<number>, independent snapshot
wallFragments(tile, line) // { line, owner?: string }[], L0 partition

// Main thread, while the plugin is installed
ctx.services.heritage.maskedLineIds(zone, level = 0) // Set<number>, active full ways
ctx.services.heritage.revision // increments when the active wall selection is refreshed
```

`build(tile, opts)` retains the optional `opts.landmarkWallIds` filter at L0
for callers that already know which full ways to omit. With the normal
streaming path, the worker retains the fallback and assigns it a
`heritage.wall.<landmarkId>` material key for runtime visibility. The builder
accepts decoded `point.tags.historic === 'pillory'` and
`line.tags.wall === 'castle_wall'` from the optional PTT1 source-tags
section. A valid baked pillory owns its ID and uses the baked elevation.
The source index fills missing or invalid baked pillories and still supplies
castle wall height for older tiles. A tagged castle wall can render without
an index entry. Legacy v3 tiles use the same generated index as before.

### Overlap audit

The complete allowlist is in [wall-masks.js](wall-masks.js). The audit read
the local `data/features-v3` OSM polylines and compared them to the surveyed
paths used by the models, using the same projected anchor and yaw as the
engine. It sampled the source segments at intervals of at most 2 m and
verified all **214 whole ways** across **48 models** to within 5 cm in plan.
The list includes the surveyed regional curtains in Lisboa, Norte, Centro,
Sul and the Monte Brasil rampart in the Azores. Near matches and short
intersecting ways require evidence of the corresponding curtain before being
added. [OpenStreetMap data licence](https://www.openstreetmap.org/copyright)

| Site | Result |
|---|---|
| Monsaraz | Six complete ways match the model. The keep arc of way 135069846 is also covered. The four v3 L0 tiles contain 254.85 m of covered arc and 535.14 m of the retained village circuit on that way. The model's castle filter selects vertices 36–70. The projected chord through those ends separates the arc in baked, clipped geometry. |
| Óbidos | The four full ways are 64880896, 475653576, 1276266197 and 1276263174. Nearby spurs retain their generic geometry. |
| Marvão | Way 35801345 is the modelled outer curtain. The other nearby linear records do not follow the model's surveyed enclosure closely enough for a full-way mask. |
| Guimarães | The current national landmark anchor is 312.44 m from the nearest point of curtain 346365692. The requested check point (41.44776, −8.29030) is 9.46 m from that trace. The real generic curtain stays visible. |
| Évora | The city circuit has no corresponding wall landmark in the registry. The Évoramonte landmark owns three surveyed ways at its separate site. |
| Elvas | The city circuit has no matching manual model. The nearby Forte de Santa Luzia model owns earthwork 1157657257. The authored Forte da Graça traces differ from the surrounding castle-wall ways. |
| Valença and Almeida | 18 and 21 surveyed lines respectively match the modelled bastioned walls. Unmatched neighbouring lines stay in the generic path. |
| Other castles | Surveyed curtains listed in the catalogue can be hidden. The hand-shaped national Castelo dos Mouros model and the mapped ridge ways lack a verified full-way registration in the survey. |

```powershell
node client/heritage/audit-walls.mjs data/features-v3 --check
node client/heritage/audit-walls.mjs data/features-v3 monsaraz
node --test test/heritage/ 'test/props/*.test.js' test/events/
node test/heritage/benchmark.mjs data/tiles-v3 high
```

### Verification

On Node 24.19.0, the heritage, props and events run passed 32 tests in 0.660 s
with zero skips. The tests exercise staged worker transport, cross-tile
visibility, restoration after the landmark leaves, L1 silhouettes, the
partial Monsaraz line, PTT1 tag round-trips and legacy fallback.

The full set of 51 `node:test` files completed in 163.364 s with 1,185
passes, two failures and one skip. Both failures were timing checks outside
W56 during concurrent jobs. Ground L0 p95 was 55.30 ms against 30 ms, and
dense tile decode p95 was 18.275 ms against 15 ms. The two checks passed
when run together with test concurrency one, at 24.44 ms and 4.239 ms p95
respectively. The default `node --test` discovery also included standalone
capture and benchmark programs. Its redundant runs were stopped after the
named test files had completed. The full retry at test concurrency two
finished in 205.203 s with 1,186 passes, one skip for missing raw Copernicus
TIFFs, and one failure. The ground benchmark reached 37.76 ms p95 on that
retry. The shared codec benchmark passed.

The following high-quality CPU measurements use the same predecoded v3
tiles and 13 timed passes after four warm-ups. Wall times were measured
while other workers were active. The before/after timing is observational.
Triangles count heritage worker geometry. Hidden triangles and batches are
the subset suppressed when the named model is mounted. Payload totals
include fallback geometry so the generic shape can return immediately.

| Site | L0 tiles | Heritage ms before → after | Heritage triangles before → after | Hidden triangles / batches |
|---|---:|---:|---:|---:|
| Monsaraz | 4 | 13.31 → 13.07 | 38,468 → 38,592 | 10,906 / 2 |
| Óbidos | 1 | 17.72 → 17.61 | 26,844 → 26,844 | 19,502 / 1 |
| Guimarães | 2 | 3.28 → 4.09 | 12,476 → 12,476 | 0 / 0 |

The isolated Edge run through `tools/qa/browser.mjs` reached the WebGL2
probe on `about:blank` and the GPU process failed with `0xC0000022`. The
browser exited and its temporary profile was removed. Game screenshots and
GPU timings remain unverified.

### Integrated camera

Use the v3 server with `/?manual=1`, High quality, a paused clock, and
14 June 2026 at 14:30 mainland time. Teleport via
`__game.teleport(38.44120505, -7.38056296)` and repeat `__game.step()` until
the neighbourhood L0 tiles and their extensions settle. Set the player
to fly mode at the exact projected pose and step again.

```js
Object.assign(__game.player, {
  mode: 'fly', e: 65700.38, n: -135954.95, h: 355, yaw: 0.6435, pitch: -0.216,
});
__game.step();
```

The camera is 150 m southeast of the keep arc, looking at the castle and
southern curtains. Check for one crest on the keep arc and the return of
ordinary masonry along the uncovered village circuit. The verified adjacent
wall sections should stay suppressed while the castle anchor tile is visible.

### Integration requests

- **Bake.** Carry `ROAD.CITY_WALL` into L1 in the level filter in
  `pipeline/bake/cell.js`. Include legacy `wall=castle_wall` records after
  classification, clip them with the existing logic and preserve the source
  corners. v3 tiles retain their original contents and omit city
  walls at L1. The heritage builder renders simplified L1 shapes from tiles
  that contain the lines, independent of the L0 visibility mask.
- **Landscape.** The independent `client/landscape/build.js` L0 path renders
  legacy `ROAD.WALL` lines as dry-stone instances. In `scatter`, attach the
  signed way ID to groups bearing an audited owner returned by
  `landmarkForWall(tile.zone, line.id)` and retain them as separate groups
  during packing. Keep the existing mapped-wall occupancy stamps before that
  split to avoid synthesising replacement field edges. In
  `client/landscape/plugin.js`, invalidate the scatter plan when
  `ctx.services.heritage?.revision` changes. At the start of
  `planScatter`, obtain `ctx.services.heritage?.maskedLineIds(observer.zone)`
  from the caller and skip a group only when its signed way ID is in that
  snapshot. This keeps the fallbacks present before the model mounts and
  restores them after it leaves. The heritage-owned city walls are already
  handled in the plugin.
- **Guimarães placement.** Update `client/landmarks/registry.js` with the
  surveyed centre near (41.4479073, −8.2904034) documented by Norte. Align
  the national model's authored curtain against way 346365692 before adding
  a mask. A centre correction alone leaves the hand-shaped court outline to
  be checked.

### Enum requests

None. The W57 optional source-tags section can carry both native classifications
without changing the existing point and road enum values.

## Wave 7

The worker consumes PTT1's optional pillory, castle wall and windmill markers. Pillories
use baked elevation when valid, castle curtains can render without a height index entry,
and the native windmill marker can recover a generic building classification. Older
tiles still use the existing pillory and castle wall source index and ARCH values.
Landscape reserves mapped curtain cells and leaves the curtain geometry to one renderer,
including the three legacy ROAD.WALL pieces at Silves on v3.

Óbidos and Monsaraz each contain two exactly duplicated source edges. The renderer
keeps one generic segment when the audited counterpart in the same tile shares its
landmark owner and layer. The unmatched portions remain in their normal batches.
In Elvas, the existing High budget dropped curtains from two tiles after the coarse
retry. A final lightweight pass now retains the curtain body, grade and arch openings
in those tiles. It skips decorative masonry, towers and merlons when needed to fit.

### Layered Ribeira wall

Source way 239020089 is a building polygon tagged `historic=citywalls` and `layer=-2`.
It shares façade and footprint geometry with mapped buildings including measured
two-storey way 1079535133. For that one source ID, `resolveLayeredWalls(tile)` returns
render copies of the exposed rings. It cuts crossing and coincident edges against the
other buildings, preserves holes and disconnected pieces, and emits granite masonry
with a flat top at the original wall eave. The preparation uses the full outline in
owner-tile coordinates and 30 audited zone-coordinate frontages to cover omitted or
neighbouring owners. The underlying decoded tile still supplies the original data to
collision, other plugins and the engine. L1 also accounts for the simplified frontages
that the baker supplies. The wall height remains derived from the baked estimate.

```js
resolveLayeredWalls(tile) // decoded tile or shallow copy with prepared render buildings
castleHeight(line, zone, useSourceTags = true) // metres, 0 for an unmeasured castle wall, otherwise undefined
deduplicateWallSegments(zone, walls) // { walls, removed }, same { line, owner?, height? } records
// HeritageData may include duplicateWallSegments when any are removed.
```

### Fortified town survey

Read `data/features-v3` and the existing v4/v3 L0 tiles. The radius is measured in zone
metres from the survey centre in `audit-towns.mjs`. Each sampled source crossing lies
in the interior of a source segment and matches a baked endpoint from both sides within
1.5 cm in plan. The recorded maximum vertical difference was 9 mm in both bakes.
The survey checks centre-lines, exact duplicate source edges, landmark ownership and
the High worker budget. Junctions between different OSM ways, close parallel walls
and gaps in the source data require separate visual checks.

| Town | Source ways present | Whole-way masks | Crossings paired | Result |
| --- | ---: | ---: | ---: | --- |
| Óbidos | 8 | 4 | 8 | Two duplicate generic segments removed. Unmodelled spurs remain. |
| Marvão | 16 | 1 | 2 | Outer castle way masked. Remaining town cuts use the generic curtains. |
| Valença | 18 | 18 | 29 | Bastioned circuit has audited landmark coverage. |
| Elvas | 147 | 0 | 36 | City curtains are generic. All 24 previously omitted pieces fit after the lightweight retry. |
| Almeida | 21 | 21 | 14 | Bastioned circuit has audited landmark coverage. |
| Monsaraz | 27 | 6 | 8 | The keep arc has a partial mask and two duplicate segments removed. The uncovered village arc stays. |
| Évora | 30 | 0 | 13 | City circuit is generic. The separate Évoramonte site is outside this survey. |
| Lagos | 6 | 5 | 5 | Five modelled curtains are masked. The unreviewed spur stays. |
| Silves | 1 | 1 | 2 | The outer castle way has one curtain renderer on both bakes. |

The two dense Elvas tiles also kept every curtain at Low, Medium and Ultra on v4.
W65's Porto pilot produced eight city wall lines in L1 tile `-20/79`. The heritage
builder emitted all eight silhouettes at High.
The original projected-path audit verified 214/214 whole-way masks across 48
models and the partial Monsaraz keep arc. Coordinates and signed OSM identity come
from the local extract. [OpenStreetMap data licence](https://www.openstreetmap.org/copyright)

```powershell
node --test test/landscape/ test/heritage/
node client/heritage/audit-walls.mjs data/features-v3 --check
node client/heritage/audit-towns.mjs data/features-v3 data/tiles-v4
node client/heritage/audit-towns.mjs data/features-v3 data/tiles-v3
```

Node v24.19.0 passed 34 focused checks in 1.007 s with no skips. Tests include the
negative seam with a hole and an elevated house, the staged base-building path, and
triangle interior checks against the measured Ribeira house on v3 and v4. The two
Ribeira L0 exposed polygons retain 717.47 of 772.32 m² in both bakes. On v4 the wall
itself went from 644 to 616 triangles at L0 and from 52 to 178 at L1.

Node v24.19.0 could not resolve the aggregate `node --test test/` path. Running the
54 test entry points explicitly at test concurrency two completed in 325.491 s with
1,266 passes, 18 failures and one skip. All failures were outside W64. Ground's L0
p95 was 34.50 ms against 30 ms and 38.39 ms in a focused retry under concurrent load.
Centro, Lisboa and Sul had landmark registry-count failures. Lisboa also exceeded
the Estufa Fria height tolerance. Ilhas failed a registry-count assertion and 12 new
model cases tried to read a missing `model` field. The redundant auto-discovery run
was stopped after the explicit suite returned.

The CPU benchmark alternated 21 timed passes after six warm-ups with predecoded v4
tiles on 4 December 2026. Other tests were active. The timings cover worker geometry,
exclude rendering and use High for the Elvas worker. Ribeira counts all building
triangles in the specified tile. Lighting has no effect on these CPU cases.

| Tile | Triangles before → after | Pieces before → after | Median and p95 ms before → after |
| --- | ---: | ---: | --- |
| Elvas L0 `164/-171` | 29,826 → 9,402 | 33 → 36 | 32.448 / 39.973 → 35.347 / 41.324 |
| Elvas L0 `165/-170` | 30,000 → 6,560 | 31 → 52 | 41.540 / 49.220 → 45.519 / 52.939 |
| Ribeira L0 `-79/319` | 23,882 → 23,854 | — | 23.962 / 36.714 → 25.277 / 43.091 |
| Ribeira L1 `-20/79` | 66,220 → 66,346 | — | 24.993 / 29.544 → 27.233 / 35.619 |

### Integrated camera replay

Use the v4 server, `/?manual=1`, High quality and a paused clock. Await the teleport,
then put the player in fly mode at the supplied eye and aim along the eye-to-target
vector. Triples list latitude, longitude and absolute elevation in metres. Convert
both positions with `project(0, lon, lat)` and set `player.yaw = Math.atan2(-de, dn)`
and `player.pitch = Math.atan2(dh, Math.hypot(de, dn))`, where `de`, `dn`, `dh` are
target minus eye. Call `__game.step(1, 0)` between asynchronously arriving tiles.

| Site and civil time | `__game.teleport(lat, lon)` | Camera eye | Aim | Inspect |
| --- | --- | --- | --- | --- |
| Óbidos, 14 June 2026, 14:30 | `39.36341118, -9.15697574` | `39.36165, -9.1590, 152` | `39.3638, -9.1568, 84` | Run of walls from the south approach to the keep, including the junctions where the keep and circuit share segments. |
| Marvão, 14 June 2026, 14:30 | `39.39616, -7.37939` | `39.39455, -7.3820, 905` | `39.39695, -7.3800, 855` | The west curtain on the rock ridge and the unmasked town walls beyond it. |
| Muro da Ribeira, 4 December 2026, 17:30 | `41.1405, -8.6125` | `41.1405, -8.6125, 8.7932325` | `41.1405882, -8.6124828, 11.59` | The measured two-storey frontage and the adjacent exposed granite. Repeat at 15:00 to distinguish topology from dusk shading. |

The isolated browser self-check stopped before launch with `Win32_Process: Access denied`.
Integrated screenshots and GPU timings remain unverified.

### Integration requests

- The Ribeira fix uses local source geometry with the existing v3 and v4 bakes.
  For a future general solution, persist the signed layered-wall classification and
  bake wall cutouts with the same cross-tile building index used to classify houses.
  This would also support new extracts whose neighbouring frontages have changed.
- Legacy v3/v4 L1 tiles lack city curtains. The Wave 7 baker now carries CITY_WALL
  into L1. Publish a new bake to make those silhouettes available across Portugal.

### Enum requests

None.

## Wave 27 (W159)

The static heritage material shades the existing curtain, tower, parapet
and fortification meshes in metre coordinates. The shared shader uses
staggered 0.50 m bays, 0.25 m courses and 1–2 cm mortar transitions.
Granite has straighter courses, schist splits beds more often, and the
Alentejo palette mixes lighter and darker stone. Limestone receives a
grey-ochre wash with lichen. Pixel derivatives soften the mortar and
fade detail to its mean with distance. Generic masonry phase stays
stable across tile shifts and floating-origin rebases.

At Rua Direita the two nearest `CITY_WALL` ways, 475653576 and
1276266197, are covered by the surveyed Óbidos model. Its existing
sandstone and lioz materials now use the same masonry code through the
Heritage plugin, including the instanced stone. Its roof and other nonstone
materials retain their existing render paths. Geometry and visibility
rules are unchanged.
[Património Cultural inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70427)
· [Municipal archaeological study of the castle and defensive system](https://www.cm-obidos.pt/cmobidos/uploads/document/file/480/castelo_de_obidos_e_o_seu_sistema_defensivo__edicao_comemorativa_do_feriado_municipal_1148_2008_.pdf#page=13)

`build(tile, opts)` retains its existing interface. The static meshes
have an additional `aHeritageStone` Float32 attribute containing
`[lithology, horizontalPhaseX, horizontalPhaseZ]` per vertex. Zero
lithology leaves church, mill and pillory surfaces on their previous
shading path. The rotor layout remains separate.

`node test/heritage/wave27-audit.mjs` extends the signature census in
`client/render/program-audit.mjs` to cover Heritage and the Óbidos stone
materials. Generic Heritage uses two signatures before and after (solid
and rotor), with 50 registered keys. Óbidos stone uses two before and
after (instanced and merged). The audited set therefore stays at four
signatures. These counts describe the selected material paths in Node,
including the Sky and shadow hooks. Browser-wide compilation was not
profiled.

The regional palette probe selected limestone at Óbidos, granite at
Guimarães, Valença and Almeida, and mixed stone at Marvão and Monsaraz.
At 720 px and a 67° vertical field of view, a front-facing metre
coordinate changes by about 0.0037 m per pixel at 2 m and 0.55 m per
pixel at 300 m. The shader begins fading at 0.045 m per pixel and has
fully averaged the pattern by 0.20 m per pixel.

`node test/heritage/wave27-shader.mjs` linked both the generic and
instanced Óbidos GLSL variants in ANGLE/D3D11 on an RTX 5080. The v8
Óbidos worker mesh positions, indices, normals and colours match
`11662b2` byte for byte, and the active-model harness exercises both
stone mesh paths. Visual stability from 2 to 300 m still needs the
integrated replay. Timing and coverage results are in the
[building notes](../buildings/NOTES.md#wave-27-w159).

### Integration requests

Replay `obidos-rua-direita`, `obidos-aerial` and `obidos-masonry-3m`
from the [Wave 27 camera file](../../tools/qa/cameras/wave27-W159.json)
using the isolated host runner. The close camera is 4.1 m from the
surveyed wall centreline, about 3 m from its face.

### Enum requests

None.

## Wave 30 (W267)

The surveyed claim table covers a 7 m fountain radius at Viana do Castelo
and a 15 m pillory radius at Beja. Claims require matching point type and
projection zone. The table stores two point records in a 1.2 kB worker-safe
module. A building or plaza registry radius does not claim surrounding
furniture.

Heritage resolves the tagged and legacy pillory sources by OSM ID first.
The resulting pillory enters a separate batch if its point falls within
the Beja claim. That batch reuses the stone material. The Heritage plugin
masks it while the L0 replacement root is visible. It also masks the
claimed Props instances. The worker keeps both fallbacks available if a
landmark fails to mount, is hidden or leaves the scene. Tile addition,
extension, removal and plugin disposal each restore or update the mask
through the existing notification path.

```js
pointLandmarkOwner(kind, zone, e, n) // landmark ID | undefined
pointPropModel(owner, model) // internal model key for an independent fallback batch
build(tile, opts = {}) // { meshes?, data? }
createHeritagePlugin() // plugin using the normal init and tile lifecycle
```

`kind` is `'fountain'` or `'pillory'`. The `e, n` pair uses zone metres.
The covered v10 tiles exhaust the national claim area. Each test builds
the real decoded L0 tile through the extension path and uses the matching
Norte or Sul landmark constructor.

| Landmark | L0 tile | Generic submission with landmark disabled | With landmark visible |
|---|---|---:|---:|
| Chafariz da Praça da Rainha, Viana | `0/0/-114/439` | 1 instance | 0 |
| Pelourinho de Beja | `0/0/46/-359` | 1 mesh, 160 triangles | 0 |

Two point representations are suppressed nationally when both models
are mounted. OSM node `3995961452` renders once with either the PTT1
optional tag or the legacy index, including when both sources are
present. The test also checks fallback to the legacy row for an invalid
native elevation and retains another pillory outside the radius.

### Validation

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/heritage/index.js 'test/heritage/*.test.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The module run passed 97 tests in 12.32 s on Node v24.19.0. Validation
used the headless geometry adapter. Browser rendering is unverified.
The same two directories in each national bake from v5 through v10
decoded to one claimed fountain instance and one claimed 160-triangle
pillory mesh.

Both isolated waterfront runs passed all seven tests in 106.95 s
and 114.24 s. The paired reference is `a7d71b8`. Figures below are
from the shared desktop.

| Site | Wall p50 ratio, run 1 / 2 | CPU ratio, run 1 / 2 | Candidate wall p50 in ms, run 1 / 2 | Candidate CPU batch p95 in ms, run 1 / 2 |
|---|---:|---:|---:|---:|
| Ribeira | 1.031 / 1.023 | 1.023 / 1.020 | 26.92 / 28.67 | 33.83 / 33.83 |
| Ribeira das Naus | 0.992 / 0.995 | 1.012 / 1.016 | 24.33 / 25.74 | 31.17 / 31.33 |
| Cais do Sodré | 1.012 / 1.012 | 1.005 / 0.982 | 25.98 / 23.20 | 33.83 / 31.17 |
| Gaia | 0.978 / 0.904 | 0.944 / 0.942 | 11.57 / 10.21 | 15.67 / 15.67 |
| Aveiro | 0.980 / 0.930 | 0.988 / 0.992 | 25.78 / 27.83 | 31.33 / 34.00 |

The full serial run finished in 1,041.80 s with 2,751 passed, 2 failed
and 2 skipped. The waterfront test passed at all five sites. Its paired
wall ratios ranged from 0.948 to 1.045, and candidate thread CPU batch
p95 ranged from 18.17 to 39.17 ms per tile. The two failures were in the
national landmark placement audit and its survey fixture generator. Both
failed again in isolation. The checked-in fixture has 655 controls for
669 active registry entries, and the generator emits the 14 new survey
rows from W263 through W265.

### Verification cameras

The W264 and W263 Node probes rechecked these poses on the current
High v10 ground, roads and areas. Viana's eye is 1.700 m above the
surface and 17.80 m from the fountain, with 10.07 m of clearance from
mapped buildings and the plinth. Beja's eye is 1.744 m above the
surface and 14.30 m from the pillory, with 14.26 m of clearance from
mapped buildings. Compare each shot with the landmark root visible and
with it disabled.

```json
[
  {"name":"viana-chafariz-eye","lat":41.69347185,"lon":-8.82837943,"h":14.671,"yaw":-0.666,"pitch":0.0402,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"beja-pelourinho-w263-eye","lat":38.0153013,"lon":-7.86482078,"h":289.89,"yaw":-2.4558,"pitch":0.112,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

Both point records are already present in v10. This change uses the
existing bake and the W263 and W264 landmark roots.

### Enum requests

None.

## Wave 40 (W349)

### Scope and API

The worker still exports `build(tile, opts = {})` from `build.js`, returning
`{}` or `{ meshes, data }`. The plugin, two existing material keys, rotor
attributes, source filters, landmark masks and tile format are unchanged.
`paletteAt(tile, x, y, seed, fallbackStyle)` now exposes two additional
booleans, `schist` and `azores`. No new dependencies or shader variants.

- Minho and Beira use coursed fronts, corner pilasters with capitals, spiral
  reliefs, dressed portals and an oculus where there is headroom. The existing
  masonry shader supplies regional stone, mortar, row variation and lichen.
  The schist belt keeps its darker local wall stone. The portal targets
  2.2–3 m, constrained by available width and spring height. The tower crown
  targets 1.48 times the nave ridge above ground. A second open arch replaces
  the blind rear panel at L0. Hidden radial faces between arch stones are gone.
- Southern fronts retain the painted dado and corner bands. Conical pinnacles,
  tapered buttresses, stepped belfry caps and a projecting arched galilé on
  large churches distinguish the whitewashed variant. The Azores use a
  central bell gable. Madeira retains corner towers with basalt dressings.
  High and Ultra fit side portals on long nave edges and a lean-to sacristy
  only where a recessed side has sufficient room in the projected envelope.
- City and castle lines use the engine terrain sampler along the centreline
  at intervals of at most 4 m and at the sides of each section. The foundation
  extends at least 0.42 m below the lowest of the three station samples.
  The original baked line elevations remain the fallback without a grid.
  A sloping foot, inner walk and raised outer parapet follow the profile.
  Merlons retain their world-space pitch with variable height and tint.
  Selected faces have dark slit insets. At road arches, sufficiently long
  straight approaches get flanking round or square towers with projecting
  galleries on corbels. Building fortifications keep their existing roof base.
- Mapped windmill shells flare at the foot to clear the original building.
  Stone or limewashed tapers carry a dark eave and a thatch- or tile-coloured cap.
  Oeste and Alentejo High/Ultra rigging carries open-necked clay whistles.
  Pots rotate with the spars and creased triangular canvas. L1 retains the
  fixed rotor, taper and regional cap. Point-only mills still require L0.
- References include the [existing regional research](RESEARCH.md),
  [Património Cultural church inventory](https://www.patrimoniocultural.gov.pt/patrimonio-cultural-material/igrejas-pt/),
  [Alentejo mill examples](https://turismodoalentejo.com.br/blog/2023/07/05/explore-os-moinhos-de-vento-do-alentejo/)
  and [CCDR Algarve on clay whistles](https://www.ccdr-alg.pt/site/sites/default/files/publicacoes/gtaa_livro_materiais_web.pdf#page=154).
  The details are procedural interpretations. The tiles do not inventory
  individual bells, whistles, sacristies or gate towers.

### Regional audit

Run `node test/heritage/regional-audit.mjs --terrain` from the repository root.
Use `--targets` for potential camera subjects. Each sample covers nine L0
tiles centred on the named location, v10, High. Counts are admitted elements
before main-thread landmark masking. Wall fragments count separately. The
mill columns separate points and buildings. No monasteries were present.

| Sample | Churches | Chapels | Wall fragments | Fort buildings | Mill P/B | Pillories | Gates | Triangles before / after |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Prado | 2 | 2 | 0 | 0 | 0/0 | 1 | 0 | 2342 / 3702 |
| Bragança | 7 | 4 | 25 | 1 | 0/0 | 1 | 6 | 41616 / 50926 |
| Piódão | 1 | 0 | 0 | 0 | 0/0 | 0 | 0 | 762 / 980 |
| Serra de São Vicente | 0 | 0 | 0 | 0 | 3/0 | 0 | 0 | 1494 / 1818 |
| Monsaraz | 1 | 3 | 40 | 0 | 0/0 | 1 | 10 | 38550 / 56000 |
| Lagos | 4 | 1 | 11 | 0 | 0/2 | 1 | 3 | 27678 / 38072 |
| Machico | 1 | 1 | 0 | 0 | 0/0 | 0 | 0 | 1478 / 1706 |
| Ribeira Grande | 3 | 2 | 0 | 0 | 0/0 | 0 | 0 | 3766 / 3008 |
| Serpa | 6 | 5 | 12 | 0 | 0/1 | 0 | 15 | 40632 / 46642 |
| Silves | 2 | 0 | 3 | 1 | 0/0 | 1 | 1 | 12060 / 15286 |
| Total | 27 | 18 | 91 | 2 | 3/3 | 5 | 35 | 170378 / 218140 |

Priority by count times estimated visibility (3 skyline, 2 street, 1 close)
was curtains 273, churches 81, chapels 36, mills 18, fort buildings 6 and
pillories 5. This intentionally samples historic centres and is not a national
frequency estimate. Pillories already have stepped bases and carved caps and
were left intact. No omissions. Serpa used one coarse wall retry. The largest
tile was 29,940 triangles in Monsaraz. Caps remain 9k/17k/30k/45k and 10k at L1.
The terrain probe sampled eleven points on each of 6,020 raw full-detail
talus faces before masking or budget retries. Of 66,220 checks, zero were
above the terrain. The highest signed difference was −0.286 m. This checks
foot contact, not every tower corner, adjacent tile or possible road overlap.

### Validation

Node v24.19.0, shared machine under load. Commands from the repository root:

```powershell
node --test --test-concurrency=1 test/heritage/index.js "test/heritage/*.test.js"
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
node --test '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

Heritage passed 28/28 in 2.004 s. Both isolated waterfront runs passed
7/7 in 134.454 s and 144.693 s against a7d71b8.

| Control | Paired wall p50 ratio 1 / 2 | CPU ratio 1 / 2 | Wall p50 ms 1 / 2 | CPU batch p95 ms 1 / 2 |
|---|---:|---:|---:|---:|
| Ribeira | 1.019 / 0.992 | 1.046 / 1.008 | 31.70 / 33.98 | 39.00 / 41.67 |
| Ribeira das Naus | 0.989 / 0.916 | 1.020 / 1.015 | 27.81 / 31.43 | 33.83 / 36.50 |
| Cais do Sodré | 1.000 / 0.978 | 1.012 / 0.992 | 28.72 / 30.79 | 36.33 / 39.00 |
| Gaia | 0.920 / 0.978 | 0.902 / 1.021 | 11.57 / 13.57 | 15.67 / 18.33 |
| Aveiro | 0.995 / 0.964 | 1.004 / 1.023 | 31.85 / 32.73 | 39.17 / 39.00 |

### Graphics and cameras

`node test/heritage/polish-angle.mjs` replays the nine Monsaraz High tiles
against b148f2b on native ANGLE/D3D11, RTX 5080, 1920×1080. The W344 EGL
harness alternates 100 paired batches of 16 draws of the scene per variant
after warm-up. Six draw calls per scene before and after. Baseline p50/p95
0.02833/0.12636 ms, candidate 0.03244/0.07145 ms. Paired delta p50/p95
+0.00461/+0.03717 ms, below the +0.2 ms p95 budget. This isolates heritage
geometry with the actual masonry fragment function, dominant-axis normals
and a flat base colour. It excludes the full lighting, shadow and post stack.

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w349.json --fix --out "$env:TEMP/polish-w349-fixed.json"`
requires a fresh output path. All ten poses passed with zero displacement and
byte-identical output. Replay High, 21 June 2026 at 15:00, clear_nortada.
Five eyes are 1.7 m above ground. Check Prado's pilasters, the São Vicente
rotor, Monsaraz's paired towers, Lagos's painted chapel and Machico's basalt
trim. Five elevated views at 61–142 m above terrain cover Bragança's city
wall, Piódão, Ribeira Grande, Guimarães castle and the Monsaraz circuit.
No browser was launched. The pose check cannot verify appearance or detect
all intersections of procedural extras with other plugins.

### Full serial result

The one complete run took 2,088.812 s. Of 3,254 tests, 3,249 passed, three
failed and two were skipped. The three failures represent two timing checks:

- The Ribeira subtest and its waterfront parent failed together. The paired
  wall p50 ratio was 1.077 (limit 1.055), CPU 1.111 (floor 1.02). The same
  check passed in both preceding isolated runs above. The benchmark calls
  the ground builders directly and does not run the heritage plugin.
- The Props island-field Pasture L1 median reached 10.18 ms (limit <10).
  An isolated rerun with `node --test '--test-name-pattern=island fields bound' test/props/island-fields.test.js`
  passed 1/1 in 1.363 s, with a 7.23 ms median and 12.14 ms p90 at Pasture L1.

Timing varied under shared load. No cause was established. No thresholds
or files in Ground or Props were changed.

### Integration requests

Replay the ten poses on the host for visual review. Check porch clearance,
gate approaches and ridge silhouettes across LOD transitions. No rebake.

### Enum requests

None.

### Round 2

The supplied integrated pairs in `logs/w349-r1/` are the visual baseline.
No new browser session, camera edit or tile bake. The public API and
triangle limits remain unchanged.

**Lagos.** Projecting the two v10 High meshes into the Ossos camera placed
the offending cone at approximately (198, 168) in the 960×540 right half.
It belonged to the long side of São Sebastião (92690498), not the chapel
(1564511525). The 7.5 m eave height of that neighbouring church produced
a 5.55 m projecting buttress, including its buried foot. Its ochre finial
was small. The old rule accepted a long edge of a stepped footprint as a
nave side and put the finial centre 12 cm outside it.

Side buttresses now require a near-rectangular nave occupying at least 88%
of its oriented envelope and a flank aligned with its front corner. The
new shallow supports meet the eave. Finial centres sit one radius plus
25 mm inside the wall. The complete base disk must clear the outer ring
and every hole. Heights are 22% of the owner's height, capped at 1.5 m
(1.09 m for Ossos). The real Lagos regression and synthetic courtyard
tests inspect the emitted five-sided bases and tips. São Sebastião now
has only its two front finials. No cone projects at the old location.

**Monsaraz.** Round 1 started the 0.58–0.756 m blocks at the walk level
and covered their first 0.32 m with the parapet. Now 0.8 m blocks rise
1.12–1.52 m above the parapet, with 0.6 m openings and the same absolute
phase at every quality. The first budget retry simplifies towers and trim.
The second drops towers and uses the full curtain top as the block base.
Only a further overflow can fall back to bare curtains. The regression
exercises 1, 115 and 135 parallel curtains and checks spacing, height,
variation, admission and budget. The seam test checks actual top faces.
The High tile 0/0/128/-266 retried with 22,628 city-wall triangles.
Within 40 m of the target the unmasked solid batch alone had 103 vertical
face triangles with a full 0.8 m edge and the new height range. This
excludes the separate landmark fallback and is not a visible-pixel count.

**Regional and mill changes.** Stronger blue and ochre bands cover the
base, cornice and tower edges. Island fronts have wider, darker basalt
surrounds. Northern pilaster widths now scale with the front. The canvas
triangle spans 0.88 of each spar and 0.48 of its length across, with a
shallower crease and stronger spars. Open-necked clay pots hang outside
the sheet on twin stays. The point-mill cone rises 1.94 m. The existing
rig, rotation and fixed L1 silhouette remain in the same batches.

**Validation.** The module command above passed 31/31 in 12.467 s.
The High regional audit again admitted all elements in 90 tiles, with
one coarse retry each in Bragança, Monsaraz and Serpa. Peak 29,782
triangles in Bragança. Zero of 66,220 footing samples above terrain.
The complete run passed all five waterfront timing controls. Paired
wall ratios were 1.052, 1.033, 1.028, 0.960 and 1.033 in table order.

The one complete serial run passed 3,263 of 3,265 tests, with two skips
and no failures in 1,838.672 s. Pasture L1 measured 5.91 ms median.

**ANGLE uncertainty.** The same native High Monsaraz replay used 38,550
baseline and 54,904 candidate triangles in six draws each. Initial paired
p50/p95 deltas were +0.00256/+0.01584 ms before the suite, +0.00291/+0.24486
ms during it and +0.00362/+0.46513 ms after it. To measure variability,
`node test/heritage/polish-angle.mjs --control` supplies identical baseline
buffers to both arms. Three alternating control and normal replays followed.
The benchmark and threshold are unchanged.

| Pair | A/A delta p95 ms | Baseline p95 ms | Candidate p95 ms | A/B delta p50 ms | A/B delta p95 ms |
|---|---:|---:|---:|---:|---:|
| 1 | 0.01311 | 0.03453 | 0.03219 | 0.00308 | 0.00984 |
| 2 | 0.25904 | 0.07446 | 0.07504 | 0.00286 | 0.04694 |
| 3 | 0.91316 | 0.72377 | 0.67064 | 0.00261 | 0.33968 |

Three of six candidate comparisons and two of three identical controls
exceeded +0.2 ms p95. The timing budget is unconfirmed under this load.
The low median deltas cannot establish tail latency.

#### Integration requests

Repeat the native A/A and A/B pair on an idle GPU. Replay the existing
Lagos, Monsaraz and São Vicente cameras to verify the new silhouette and
clearance visually. No rebake or registry changes.

#### Enum requests

None.

### Round 8 (W356)

Generic fronts use the baked OSM archetype, detected facade and existing regional style. No name matching for fortification, label generation, rescaling of footprints or change to landmark, part, religion or underground masks. The kit has no alminhas archetype. The available vectors do not identify individual church chimneys, so none were inferred. Existing ID-based variation remains for tower handedness and southern paint. These are regional defaults, not reconstructions of specific named buildings.

- Granite pilasters frame limewashed panels in the north and granite Beira. Schist fronts have dark masonry and lighter carved trim. The islands share basalt on white, with alternating quoins in Madeira. The south has coloured surrounds, broad tapered buttresses and painted feet. Very wide naves have two side lights and projecting pilasters where the tower bays are clear.
- Portal leaves and jamb returns, a six-spoke choir wheel, hanging bronze bells and a lower chapel lintel improve close views. Ground retains ownership of plaza paving and stair treads. High and Ultra add either two end stones on an aligned mapped surface stair or a bordered landing inside a mapped plaza. Reject holes, boundary intrusions and abrupt grade changes. Removing the plaza polygons in the local survey removed ten triangles each in the Paços, Guarda, Lisbon and Lagos samples. A mapped stair in Lisbon accounted for 48 triangles.
- Lighter merlons and a darker coping keep the existing pitch, seam ownership, talus and budget retries. Each of four sail panels has a wider, deeper fold and a contrasting edge. Rotor pivot, speed and swept radius are unchanged.

#### Checks and handoff

The 20 checked absolute-height poses are in `tools/qa/cameras/polish-w356-r8.json`. Run `node test/heritage/scene-r8.mjs` from the root with v10 tiles and Git revision `1f6cb34` available. Optional arguments select camera suffixes. The 85 paired PNGs under `test/heritage/r8/` show baseline on the left and current on the right. Each half is 640 by 360. The fixed ranges use a slant distance from the facade, wall or rotor target. The pose image uses the listed camera. The CPU pass combines terrain, areas, roads, water, buildings, nearby props and heritage with a common depth buffer and fixed lighting. It freezes the rotor at shader time zero and does not simulate final GPU materials, shadows, vegetation streaming or landmark activation.

Changed pixels across the whole frame include neighbouring heritage. They are visibility checks, not a measure of visual quality. At 10 m the centre of the Monsaraz wall is unchanged because the coping is above the centre crop.

| Target | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Lordelo church | 211484 | 19930 | 1139 |
| Lordelo chapel | 54255 | 1845 | 100 |
| Piódão | 44366 | 1768 | 98 |
| Serpa church | 127135 | 4153 | 581 |
| Lagos church | 60304 | 3960 | 992 |
| Machico | 15084 | 501 | 37 |
| Ribeira Grande | 136627 | 4831 | 276 |

At 300 m Monsaraz and Silves changed 1761 and 393 pixels respectively. The wall line reads more clearly than individual narrow gaps at that range. At 100 m the Oeste, Serpa and Lagos mills changed 215, 293 and 307 pixels.

All 36 module tests passed with `node --test --test-concurrency=1 "test/heritage/*.js"`. The 90-tile High audit (`node test/heritage/regional-audit.mjs --terrain`) peaked at 29,876 of 30,000 triangles, with no omission and one wall retry each in Bragança, Monsaraz and Serpa. No footing sample above terrain out of 66,220. The Ultra demo chapel uses 620 of 650 triangles. No full suite, performance benchmarks, browser, rebake or commit.

### Round 9 (W356)

**Church silhouettes.** The two geometry levels share a tower summit 1.59 times the mapped building height above its ground, within the previous 1.6 envelope. Wider, darker openings on four faces, golden bronze bells, bulbous northern crowns, pyramidal caps elsewhere, stronger gable crosses and pale limewash increase contrast. The schist body and the Azorean central bell-gable remain distinct. The dark lateral openings are opaque recess faces. Only the front has a modelled bell. The kit still honours the landmark skip, paired tower footprints, original building rings and preset budgets.

**Adro.** Short capped wall returns flank a clear entrance on a mapped plaza. Both sides must fit inside the polygon, avoid holes, buildings and mapped paths, and pass the terrain grade check. In Paços de Ferreira and Lagos removing the plaza removes 58 triangles, ten for the landing and 48 for the paired walls. Guarda and Lisbon retain the landing without walls in the corresponding sample. Landscape owns mapped perimeter walls. No speculative village enclosure.

**Wayside objects.** Props already implements regional cruzeiros and alminhas in `client/props/heritage-models.js` and places them through `heritage-placement.js`. Heritage does not submit duplicates. The shared point enum has CROSS and Props reserves 30 for a future WAYSIDE_SHRINE. The v10 input does not guarantee delivery of historic=wayside_cross or historic=wayside_shrine. Props documents missing wayside nodes 13689270519 and 2756734289. The architect can coordinate upstream mapping with the tile and Props owners. No location inferred from names, roads or nearby churches.

**Camera correction.** `tools/qa/cameras/polish-w356-r9.json` contains 21 absolute-altitude poses with explicit targets. Replaced the three mill views with São Quintino, São Sebastião in Lagos and São Sebastião in Serpa. Replaced the wall and gate with Nossa Senhora da Lagoa in Monsaraz and Misericórdia in Silves. Brought Prado in from 200 to 28 m. The paired footprint hints for Monsaraz reverse the initial facade normal. The first São Quintino pose passed the pose check but a foreground building left only 268 target pixels in the central crop. The raised pose shows 6,695. Lordelo has an overview, a separate chapel and a street camera 15 m horizontally from the parish portal, 1.75 m above terrain. The street frame favours the entrance and clips the outer edges of the twin towers.

**Proof.** Run `node test/heritage/scene-r9.mjs` with local v10 tiles. The 96 paired PNGs under `test/heritage/r9/` contain 640 by 360 halves. Fixed distances use the saved round 8 reference on the left and round 9 on the right. For the named poses, the left omits just the selected OSM building from Heritage while retaining its normal building shell. The right shows the complete kit. The script prints whole-frame changes, central 129 by 129 changes, and target-removal changes in the central 259 by 259 crop. A pose with fewer than 1,800 target pixels fails. The CPU pass includes terrain, water, areas, roads, buildings, nearby props and heritage under fixed lighting. It does not reproduce the live GPU materials, streaming, shadows or every plugin.

| Target | 10 m | 50 m | 100 m | 200 m | 300 m |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lordelo | 170248 | 16628 | 3867 | 919 | 411 |
| Paços de Ferreira | 171481 | 7504 | 1779 | 412 | 183 |
| Prado | 60355 | 2788 | 641 | 155 | 76 |
| Piódão | 6581 | 407 | 92 | 25 | 15 |
| Santo António, Serpa | 135577 | 5056 | 1692 | 664 | 300 |
| Ribeira Grande | 113927 | 5910 | 1420 | 368 | 365 |

The table measures whole-frame changes including other heritage. At 300 m small buildings such as the Piódão example still span very few pixels. The dark crown, belfry and pale nave are the main distance cues.

**Validation.** 39 module tests passed with `node --test --test-concurrency=1 "test/heritage/*.js"`. The 90-tile High regional geometry audit peaked at 29,856 triangles in Bragança. Bragança, Monsaraz and Serpa each retained one wall retry. No footing samples above terrain. All 21 poses passed pose-check and the CPU visibility check. No browser, rebake, full suite, performance benchmark or commit.

### Round 10 (W356)

**Scope.** Generic walls, fortification parapets, windmills and pillories only. No church edits. The region palette change affects only the wall field. BF.LANDMARK, tower spacing, wall masks, ownership transfer, gate clearances and all preset limits remain in place.

**Walls.** Cooler grey granite, warm dark schist and southern ochre grades separate the curtains. A darker walk line, light tower crowns, flared round caps, projecting square cornices and higher merlon contrast use the existing triangle allocation. The crenellation pitch is still 1.4 m, with 0.8 m blocks and 0.6 m gaps. Gate soffits are in shade with pale stone surrounds. The passage remains open, so a lit street can still be visible through it. At 400 m the continuous parapet and tower rhythm survive better than the individual gaps.

**Ownership.** The v10 survey checked a five-by-five L0 neighbourhood around each town. Óbidos, Monsaraz, Marvão, Évora, Elvas and Bragança have unclaimed segments for testing. All 47 Valença fragments, 35 Almeida fragments and three Silves fragments in the survey were claimed. Those three wall poses exercise the generic fallback in the CPU renderer. The native client should show the hand-made landmark when active. The fallback captures cannot establish how the hand-made versions look. No claims were removed.

**Mills.** Bright limewash, a fitted coloured skirt band, a deeper eave, dark-framed opening, taller conical cap and thicker spars improve the silhouette at 50–200 m. The Azores have a red cap and band. The rotor clears the widest part of the drum. Four two-sided triangular cloth panels retain their original radius. Only Oeste and Alentejo have clay whistles. No claim that small pots remain individually distinguishable at 200 m.

**Pillories.** Three contrasting step courses, shaft mouldings, projecting ironwork and regional crowns distinguish the northern stone finial and southern pinnacles. The square base stays within its original 1.48 m width. These are close-range objects. At 200 m the visible silhouette occupies only a few pixels.

**Proof.** The 19 poses in `tools/qa/cameras/polish-w356-r10.json` have absolute eye heights. Run `node test/heritage/scene-r10.mjs` from the root with v10 data and the saved comparison images. Named poses show the scene without the selected OSM way or point at left and with it at right. They require at least 250 changed pixels in the central 259 by 259 crop. This counts removal of the source, which can include a longer wall and budget retries. Each view was also inspected visually. The two gate poses supplement the town surveys. The other 17 sites have paired 10, 50 and 200 m captures plus 100 and 400 m for walls, 100 m for mills or 30 m for pillories. Their left halves preserve the pre-polish kit. Additional clear-angle pairs for Oeste, Bragança and Silves were made after wall work but before mill and pillory changes. They retain the original obstructed views for comparison. The CPU scene includes terrain, water, areas, roads, buildings, nearby props and Heritage. Lighting is fixed, rotor time is zero and GPU shaders, dynamic shadows and native landmark switching are outside this check.

Selected target-removal pixel counts from the right-hand scenes follow. These measure visibility rather than the number of pixels changed by the polish.

| Target | 10 m | 50 m | 200 m | Named pose |
| --- | ---: | ---: | ---: | ---: |
| Monsaraz curtain | 58015 | 14604 | 2031 | 3500 |
| Bragança citadel | 56506 | 10144 | 1853 | 2919 |
| Oeste mill, clear 50 m | 38334 | 766 | 77 | 973 |
| Serpa mill | 52177 | 2151 | 137 | 1789 |
| Lagos mill | 49768 | 2628 | 165 | 2417 |
| Graciosa mill | 32000 | 961 | 60 | 744 |
| Monsaraz pillory | 2419 | 98 | 5 | 1655 |
| Valença pillory | 1775 | 72 | 3 | 1801 |
| Bragança pillory, clear long views | 2135 | 90 | 8 | 1499 |
| Silves pillory, clear long views | 2142 | 86 | 5 | 2142 |

**Checks.** All 42 tests passed with `node --test --test-concurrency=1 "test/heritage/*.js"`. The Ultra demo mill used 804 of 850 triangles and the pillory 250 of 320. The 90-tile High audit peaked at 29,856 of 30,000 in Bragança. The terrain audit now fails on an empty footing selection when walls are present. All 66,220 samples were at or below terrain. No browser, rebake, commit, full suite or performance benchmark.

### Round 11 (W356)

**Scope and evidence.** The new fronts in `devotional.js` reuse the existing solid batch and facade selection. No edits to churches.js, walls, mills, pillories, landmark models, OSM data or tile formats. The visual reference is the Terceira inventory and façade field research linked in `client/landmarks/ilhas/RESEARCH.md`. These are stylised regional models, not individual surveyed colour schemes.

**Impérios.** Only in the Azores, an explicit Império word in a source name or a dedicated historic/amenity marker selects the crown, dove, shaped pediment, coloured pilasters and framed openings. Accent and case variants work. Espírito Santo alone does not qualify. Shop, street, bus stop and parenthesised transport references are excluded. A generic church classification alone cannot select this model. Existing landmark, outline, underground and faith exclusions still apply. The model uses the mapped front and building height. A point-only model uses a compact shell at the actual node after building, route, terrain, tile-edge and duplicate checks. No nearest-building guess. When direction is missing the point-only front faces north.

All Terceira Império sources found in this survey were already claimed or contained by claimed outlines. The explicit node exclusions correspond to the existing island registry and should be checked when that registry changes. The Terceira control uses the existing island model 1086460225 and verifies that Heritage stays out. The generic island examples include Faial, Pico, São Miguel, Graciosa and Flores, including standalone OSM node 5042679776 on Flores.

**Small chapels.** The existing chapel type selects the basalt quoins, whitewash and small open bell gable in Madeira and the Azores. Alentejo also requires an Ermida name. Both branches use a 2.4–14 m facade and area up to 220 square metres. This is a typology and size filter, not an elevation classification. The hilltop examples use actual mapped sites. Two low entrance walls are admitted together where they fit clear of paths, neighbouring footprints and steep drops. São Cristóvão in Monsaraz has the pair. The sampled Estremoz and Serpa entrances stay clear. No full perimeter was inferred.

**Headless proof.** The 16 absolute-altitude cameras in `tools/qa/cameras/polish-w356-r11.json` include 13 island views. The Saúde chapel replaces a tree-obscured Grota view. Run `node test/heritage/scene-r11.mjs` with the local v10 tiles and saved reference pairs under `test/heritage/r11/`. Each half is 640 by 360. Named poses remove the subject from the left pass and retain surrounding terrain, roads, water, areas, nearby props, buildings and other heritage. The fixed 10, 50 and 200 m comparisons use round 10 on the left except for the Terceira landmark control, the Flores node and the additional Saúde chapel, which use subject removal. Counts below are target-removal pixel differences in the central 259 by 259 crop. At 200 m the bright gable and trim are the main cues. Small crown and dove details need a closer view. CPU lighting is fixed and does not model all plugins, GPU shading or live shadows.

| Site | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Nobres, Faial | 57883 | 2893 | 173 |
| Mãe de Deus, São Miguel | 34263 | 935 | 79 |
| Sete Cidades, Pico | 16875 | 691 | 44 |
| Fajã Grande node, Flores | 12064 | 614 | 39 |
| Terceira landmark control | 21445 | 1038 | 94 |
| Machico, Madeira | 15616 | 513 | 42 |
| São Cristóvão, Monsaraz | 19265 | 724 | 42 |

**Checks.** All 47 tests passed with `node --test --test-concurrency=1 "test/heritage/*.js"`. Surveyed new building fronts use 629–639 triangles per Império and 649 for the point-only kiosk. The High regional audit peaked at 29,856 of 30,000 in Bragança and the 66,220 footing samples remained at or below terrain. No rebake, browser, full suite, performance benchmark or commit.

### Round 12 (W356)

**Northern parishes.** Direct OSM material and wall tags take priority, followed by the tile's explicit MAT. For unknown finishes the same building seed selects the front, pediment, tower shafts and nave sides at both levels. The threshold rises from 107/256 for smaller buildings to 161/256 at 350 m² and 230/256 for large pre-1900 or historic churches. Dated post-1949 buildings use 48/256. Granite uses the existing ashlar shader with two grey body tones and darker dressings. The sample of 316 distinct northern church and chapel records in 7×7 tile windows around the northern R9 views and nine further town centres gave 90/155 churches and 80/161 chapels in stone (53.8% combined). This is a visual prior, not a historical attribution.

**Mapped precincts and water.** `scan-precincts.mjs` reads local features-v4 and checks v10 coverage for crosses. Its ODbL supplement retains 445 mainland worship dates, 1,058 candidate water records and unclaimed wayside cross positions near worship buildings. Ground keeps highway steps and Landscape keeps perimeter walls. The kit adds ashlar to low returns and stone risers on mapped plaza landings with a 22–72 cm drop. Props retains PT.CROSS, PT.FOUNTAIN and surveyed modern taps. The new fallback uses only actual historic=wayside_cross positions 3–28 m ahead of the selected portal, with clearance and duplicate checks. The High scan emitted 81 crosses, 645 wash sites and 24 historic taps. No overlap with the Props drinkingWater ID set. Closed wash buildings keep their shell and get a shaded arcade, roof-only structures and clear open sites receive divided troughs with inclined boards. Taps have a stone back, brass plate, spout and basin. Steep, obstructed, absent or undersized sites can be skipped. Area holes and private access are excluded. The supplement is a snapshot and needs refreshing with changed OSM inputs.

**Proof.** `node test/heritage/scene-r12.mjs` renders ten full-scene CPU sheets in `test/heritage/r12/`. Rows are 10, 50, 200 m and the absolute-altitude pose in `tools/qa/cameras/polish-w356-r12.json`. Church rows 1–3 retain the prior kit at left. The other comparisons remove only the selected kit contribution at left. Right shows the current scene. Counts below measure visible target pixels inside the central 259×259 crop by removal. CPU colour does not reproduce the GPU masonry shader. All ten named views passed pose-check. Small water features and crosses occupy only a few pixels at 200 m.

| Subject | 10 m | 50 m | 200 m | Pose |
| --- | ---: | ---: | ---: | ---: |
| Paços de Ferreira, lime control | 65039 | 9040 | 522 | 17347 |
| Lousada | 64641 | 4613 | 271 | 12956 |
| Régua | 52195 | 2748 | 161 | 42074 |
| Lordelo street | 67081 | 18592 | 1150 | 57315 |
| Braga | 63955 | 7454 | 456 | 37195 |
| Guarda | 49389 | 2090 | 147 | 47142 |
| Historic tap | 2569 | 111 | 8 | 10082 |
| Covered washhouse | 562 | 12 | 6 | 9721 |
| Open wash basin | 2463 | 132 | 9 | 6517 |
| Wayside cross | 1999 | 90 | 6 | 7357 |

**Checks.** High regional peak 29,854/30,000 in Bragança, zero of 66,220 wall footing samples above terrain. Water tiles peaked at 27,436. After the parallel Norte dependency became available, all 51 module tests passed with `node --test --test-concurrency=1 "test/heritage/*.js"`. No browser, rebake, full suite, performance benchmark or commit.
