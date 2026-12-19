# Wave 7

The base stage builds terrain, roads, buildings, water and collision. A tile
can become visible after this stage. The extension adds props and plugin
geometry and data while preserving the original terrain, colliders and
ocean payload. The worker loads the component builders needed for each
stage and keeps their import promises for subsequent jobs.

L2 massing emits the same five faces per valid block into preallocated
typed arrays. L0 collider outer rings and holes share one transferable
buffer. Landcover gets a dedicated buffer because decoding PTT1 can make
the cell grid a view of the complete encoded tile. Collision coordinates,
terrain grids, material keys and the PTT1 schema are unchanged.

```js
listenForTiles(scope) // void, registers the load/cancel message handler
buildTilePayload(request, tile, modules, signal?, timings?) // Promise<TilePayload>
transferables(payload) // Array<ArrayBuffer | ImageBitmap>
```

`scope` provides `addEventListener('message', handler)` and
`postMessage(message, transfers)`. The worker still registers itself in
the browser. With `request.profile === true`, successful replies include
`profile: { timings, bytes, sendAt }` (milliseconds, transferable buffer
bytes and a Unix-epoch timestamp in milliseconds). The Node adapter uses
the same handler and both v3 and v4 bakes. Run the buffer and winding tests
with `node --test test/workers/`. Pipeline results and browser replay are
in the [engine notes](../engine/NOTES.md#wave-7).

### Integration requests

None.

### Enum requests

None.

## Wave 24 (W152)

`packedColliders(tile, infillPlan?, arcadePlans?)` packs coordinates in a
single transferable Float32 buffer. L0 uses the arcade plans collected by
the building renderer. The [engine notes](../engine/NOTES.md#wave-24-w152)
give the collider interface and measured packed counts, bytes and timings.

### Integration requests

None.

### Enum requests

None.

## Wave 27 (W161)

The L0 base worker and cold teleport resolve the same decoded
neighbourhood for the audited urban centres. The read window covers the
planner's 348 m half-width square, aligned to its 4 m working grid, plus
one surrounding ring of possible footprint owners. Centres whose read
windows reach another centre's active tiles share one sorted set of
addresses. The planner owns each synthetic footprint by its centre. It
uses the same joined streets and obstacle context irrespective of load
order. The prepared input also includes the surveyed building contours
exposed by active Centro replacement models, transformed into the owner's
local coordinates. Other replacement models use their decoded footprints.

The worker starts the extra reads after decoding the owner, alongside
builder imports and regional preparation. It holds the decoded neighbours
for this build. Cold teleport seeds a short-lived read map from the
decoded tiles in its regular collision window and shares further reads
across cold owners. It reuses streamed colliders for warm owners, including
their actual synthetic footprints. The existing HTTP route and HTTP
cache handle reuse between worker jobs. Sea, mock, extension, coarse
and non-centre jobs issue no urban neighbourhood reads.

A missing, invalid or failed supplemental tile is omitted. Supplemental
reads have a 3 s deadline and respect cancellation by the parent job.
The planner applies its 24 m margin at unavailable edges. An admitted
tile keeps that choice for its lifetime. There is no background rebuild
on late arrival, since the planner can move existing rows as well as add
houses. The next ordinary build can use the completed neighbourhood.
Failure of teleport's primary collision reads retains its existing
unverified-arrival behaviour.

### Interfaces

```js
listenForTiles(scope, load = loadTile)
isUrbanInfillTile(tile) // boolean, L0 address lookup
urbanNeighbourhoodRequests(tile) // sorted L0 addresses or undefined
prepareUrbanBuildingInput(tile, request, read, signal?)
// Promise<request with neighbours and optional landmarkFootprints> | undefined
// read(address, signal) -> decoded L0 tile, null, or a promise of either
coldBuildingColliders(tile, buildingRequest?, styleRuralBuildings?, {
  includeOutlines = true, planInfill = true,
} = {}) // Collider[]
```

`buildTilePayload` continues to accept the optional
`request.neighbours` and `request.landmarkFootprints`. The real message
handler populates them before invoking the builder. The wire payload is
unchanged. Profiled builds add `prepare.infill` for the supplemental wait.

### Measurements

Node v24.19.0, High/detail 1, v8, 16:00, base jobs. Baseline worker
`b0ae6e5` uses the same W159 building modules as the candidate. The
benchmark alternates 20 pairs of six-build batches in one process after
10 warm-ups per variant. Times are milliseconds per build under shared
desktop load. Building times cover planning plus geometry emission.
They exclude supplemental reads, Ground, packing and GPU work. Ratios
are the median of the per-pair candidate/baseline times.

| Site and owner | Wall p50 before → after | Wall p95 before → after | Wall ratio | Thread CPU p50 before → after | Thread CPU p95 before → after | CPU ratio | Extra reads before → after | Extra gzip body bytes before → after |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Santarém `0/0/-94/-94` | 19.40 → 48.70 | 36.07 → 106.22 | 2.532× | 18.33 → 49.17 | 26.00 → 54.50 | 2.407× | 0 → 24 | 0 → 541,468 |
| Torres Novas `0/0/-69/-41` | 22.50 → 48.12 | 38.97 → 104.49 | 2.469× | 15.50 → 34.00 | 20.83 → 44.00 | 2.397× | 0 → 15 | 0 → 298,036 |
| Baixa `0/0/-171/-207` | 30.49 → 30.92 | 34.91 → 36.66 | 0.996× | 31.00 → 31.00 | 33.83 → 34.00 | 1.000× | 0 → 0 | 0 → 0 |

These are cold-request body totals based on the on-disk gzip tiles the
existing server sends. They exclude HTTP headers and browser cache hits.
The Node adapter supplies the decoded HTTP responses in memory, so its
supplemental wait includes decode and scheduling. That wait was 6.82 ms
p50 / 11.82 ms p95 at Santarém and 5.39 / 14.02 ms at Torres Novas. The
bulk of the extra CPU goes into running the larger W159 planner in each
owner build. Both urban controls exceed 40 ms wall p95 under this load.
The benchmark verified byte-identical complete payloads at the Baixa
against the baseline.

The 300 m audit on v8 compared single-tile infill with neighbourhood
infill. It found no duplicate IDs or intersections with the checked
mapped buildings, road surfaces or surveyed landmark footprints.

| Centre | Single-tile coverage | Neighbourhood coverage | Houses before → after | Houses crossing owner edges |
|---|---:|---:|---:|---:|
| Santarém | 36.38% | 44.83% | 386 → 482 | 39 |
| Torres Novas | 33.50% | 38.14% | 356 → 399 | 25 |
| Cartaxo | 39.40% | 42.82% | 545 → 599 | 33 |

The Santarém camera tile produced 322 synthetic houses from each of
v5, v6, v7 and v8. The new eye-height camera samples baked ground plus
1.65 m on Rua Serpa Pinto, 2.06 m west of the edge crossed by OSM way
163062548. All four cameras satisfy the complete QA schema. Browser
rendering and browser cache traffic still need a host replay.

### Verification

```powershell
node --test --test-concurrency=1 test/workers/index.js test/workers/urban-infill.test.js test/engine/index.js test/engine/*.test.js
node test/workers/measure-urban-infill.mjs data/tiles-v8 b0ae6e5
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The focused suite passed 102 checks. The seam fixture checks 36
synthetic houses in all 24 four-tile orders, with and without a
preloaded decoded neighbour. One owner crosses the seam and the
adjacent plots retain the 0.17 m joint. Separate cases cover the failed
read margin, cancellation, cold/streamed collider equality, the warm
teleport shortcut, unique reads and the unchanged Baixa payload.

The full serial source suite ran 140 explicit entries in 451.39 s.
It recorded 1,988 passes, two skips and three failure entries. The
failures were the v7 ground waterfront budget at Ribeira and Aveiro
(both 31.33 ms CPU batch p95 against 30 ms) and their parent test.
The worker and engine checks passed. The focused run was repeated on
the final tree in 3.99 s.

### Integration requests

Replay [the four camera poses](../../tools/qa/cameras/wave27-W161.json)
with the isolated host capture tool on v8 at High, 21 June 2026 at 16:00,
clear Nortada. Compare 8080 with 8081 and check the Serpa Pinto plot row
from both sides of the tile edge.

### Enum requests

None.

## Wave 27 (W163)

The worker pool retains decoded L0 owners and halo tiles during an urban
visit. Another build in the same worker reuses those objects for its primary
and supplemental reads. The worker memoises an owner's inferred houses after
a complete neighbourhood lookup and reuses them for subsequent builds of
that owner. Geometry and collider construction still run with the normal
building input, including its neighbours for the facade and arcade passes.
Decoded buffers are kept out of the transfer list when a worker still owns
them. The receiver gets their values via structured clone.

The World scopes the memo to its selected L0 leaves and the occupied spawn
tile. Each worker retains at most two neighbourhoods, 32 decoded addresses
and 12 owner plans per neighbourhood, ordered by most recent use. Scoped
exit drops the neighbourhood. A tile eviction invalidates plans for that
neighbourhood. HTTP 404s count as observations, while rejected reads,
timeouts and failed landmark preparation can be retried on the next build.
Connected neighbourhoods above 32 addresses keep bounded decoded reuse
and replan when the full input is outside the memo.
The pool prefers a free worker already assigned to the neighbourhood and
otherwise dispatches to a free worker immediately. This preserves request
priority and allows every worker to keep doing useful work.

### Interfaces

```js
urbanNeighbourhood(tile) // { key: string, requests: TileAddress[] } | undefined
TilePool.sync(requests, buffered = 0, urbanKeys = new Set())
// Main to worker: { type: 'urban-scope', keys: string[] }
buildTilePayload(request, tile, modules, signal?, timings?, regionalReady?, planInfill?)
// planInfill(tile, buildingOpts) defaults to planBuildingInfill.
```

The tile payload and HTTP formats are unchanged. Opt-in timing records
`prepare.urbanTileHit` for a primary decoded hit and `build.infillHit` for
an owner-plan hit. The legacy worker handler path without an urban scope
and the cold teleport path continue to work. Cold teleport already shares
its regular decoded reads across the halo window and uses mounted colliders
where available.

### Measurements

The benchmark runs the worker and pool entry points from `b0e746b` and
this tree with the same Buildings modules (including the W162 worktree).
Node v24.19.0, High/detail 1, v8, 16:00. Three warm-up visits preceded 12
pairs, alternating the version order. Absolute timings are from the
shared desktop run. Each pair visits all four owners with an initially
empty memo and then rebuilds all four with the memo retained. Times cover
planning and building mesh emission. Reads and gzip body bytes include
the four primary requests and all supplemental requests, before any
browser HTTP cache. The in-memory adapter supplies the ordinary decoded
HTTP responses through the same load path.

| Centre | One worker, cold reads / gzip bytes, baseline → W163 | One worker, repeat reads / gzip bytes, baseline → W163 | Cold six-slot dispatch, distinct slots and reads, baseline → W163 |
|---|---:|---:|---:|
| Santarém | 100 / 2,299,584 → 25 / 574,896 | 100 / 2,299,584 → 0 / 0 | 4 / 100 → 4 / 100 |
| Torres Novas | 64 / 1,327,076 → 16 / 331,769 | 64 / 1,327,076 → 0 / 0 | 4 / 64 → 4 / 64 |
| Cartaxo | 80 / 1,311,680 → 20 / 327,920 | 80 / 1,311,680 → 0 / 0 | 4 / 80 → 4 / 80 |

With one worker, each cold visit incurs four planner calls and each repeat
visit gets four owner-plan hits. In the pool replay all four owners arrived
together and all three centres used four different workers. Pool cold gzip
byte totals match the baseline one-worker totals above.

Each timing cell gives p50/p95 before → after in ms and the median paired
after/before ratio. The Windows thread CPU counter advances in about
15.6 ms increments in these runs. A reported 0 means the sampled counter
did not advance, so small warm CPU ratios are below its resolution. Use
wall timings for those samples.

| Centre and owner | First visit wall | First visit thread CPU | Repeat wall | Repeat thread CPU |
|---|---:|---:|---:|---:|
| Santarém −94/−94, first | 51.12/55.31 → 47.17/54.67, 0.939× | 47/63 → 47/47, 1.000× | 48.99/64.55 → 6.63/13.02, 0.147× | 47/63 → 0/16, 0.000× |
| Santarém −94/−93 | 41.96/48.91 → 40.81/51.97, 0.970× | 47/47 → 32/62, 1.000× | 44.82/55.52 → 2.75/3.41, 0.063× | 46/47 → 0/16, 0.000× |
| Santarém −93/−94 | 42.42/53.53 → 43.57/54.23, 1.001× | 47/47 → 47/63, 1.000× | 43.76/51.65 → 5.54/9.59, 0.123× | 47/47 → 15/16, 0.319× |
| Santarém −93/−93 | 39.90/53.57 → 42.16/54.75, 0.991× | 46/63 → 46/63, 1.000× | 40.42/44.09 → 1.06/1.40, 0.027× | 46/47 → 0/16, 0.000× |
| Torres Novas −69/−41, first | 33.93/42.84 → 34.49/46.13, 0.993× | 46/47 → 31/47, 1.000× | 33.53/44.52 → 3.55/7.63, 0.105× | 31/47 → 0/16, 0.000× |
| Torres Novas −69/−42 | 31.69/42.12 → 32.95/39.55, 1.016× | 31/32 → 31/47, 1.000× | 31.61/40.24 → 2.35/4.78, 0.073× | 31/47 → 0/16, 0.000× |
| Torres Novas −68/−42 | 30.17/46.76 → 29.69/35.46, 0.976× | 31/47 → 31/32, 1.000× | 30.73/34.87 → 0.44/0.64, 0.014× | 31/47 → 0/0, 0.000× |
| Torres Novas −68/−41 | 30.41/37.83 → 30.81/34.42, 1.021× | 31/47 → 31/47, 1.000× | 30.60/34.52 → 1.35/5.62, 0.042× | 31/47 → 0/16, 0.000× |

First visits still exceed 40 ms p95 on four Santarém owners and one
Torres Novas owner. The first owner is slightly faster at Santarém and
slightly slower at Torres Novas in wall p95. Every repeat owner is below
40 ms p95. Three of the distinct later owners still exceed 40 ms p95.

### Verification

```powershell
node --test --test-concurrency=1 test/engine/urban-scope.test.js test/workers/urban-cache.test.js
node test/workers/measure-urban-cache.mjs data/tiles-v8 12
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

In the focused runs, 138 worker and engine checks passed in 29.11 s,
followed by both scheduler-scope checks in 0.14 s. The three v8 controls
compare all four owners in all 24 permutations, cold and then warm. They
check exact building buffers, packed colliders and terrain arrays against
the unmemoised worker, and compare cold and streamed teleport poses at
each owner. Across v5, v6 and v7, the same test file passed all 15 checks
in 21.31, 24.05 and 28.09 s, respectively. The original W161 tests passed
without changes. No browser capture was needed for the byte comparison.

The full serial source suite ran 143 entry points in 536.99 s. It
reported 1,997 passes, two skips and four failure entries. The failures
were Ground's v7 waterfront budget at Ribeira (31.17 ms CPU batch p95)
and Aveiro (31.33 ms against 30 ms), their parent test, and Landscape's
Cabo Girão cliff preparation (58.66 ms p95 against 55 ms). The engine
and worker tests passed.

### Integration requests

Defect 103 remains open. The public `planBuildingInfill(tile, options)`
interface returns only the submitting owner's houses. In
`client/buildings/urban-infill.js`, the shared planner internally has
`owner` and `building` after accepting each plot, then pushes to its public
return array only if `owner === tile`. The other public lookup,
`urbanCentresForTile`, exposes centre coordinates and rank. The Buildings
module is outside W163's write scope.

Expose an optional `onUrbanHouse(owner, building)` callback through
`planBuildingInfill` to that successful-placement site, preserving the
current per-owner return. Equivalently expose a separate function returning
all slices for the complete neighbourhood. Confirm that planning with
terrain and geometry-changing styles uses the same canonical mapped
inputs for all owners. That allows one pass to fill the per-worker memo
by owner, including empty slices. Use the existing neighbourhood order,
landmark configuration and incomplete-read rules before publishing the
slices. Re-run the all-owner identity, cold teleport and pool tests against
the whole-neighbourhood output. The pooled result would still require
affinity or plan sharing to avoid a fresh plan in another worker.

### Enum requests

None.

## Wave 27 (W165)

The first scheduled owner of a scoped urban neighbourhood plans all its
eligible owners and publishes the slices to the pool. The pool releases
waiting siblings once the plan arrives and sends each its own slice.
The leader finishes its synchronous building meshes before the relay.
Other tiles still run in ordinary priority order. A waiting sibling adds
zero dispatch round trips to an unrelated request when a slot is idle.
Occupied workers keep the existing scheduling bound of one job per slot.
The pool retains the published plan until the neighbourhood leaves scope.

Each owner still prepares its decoded halo for facade, arcade and cross-edge
terrain queries. Sharing requires complete observations, the same landscape
and landmark configuration, and the same missing-tile set. Explicit
neighbour inputs and extensions use the existing paths. A missing read,
rounded survey rebase or a landscape change to mapped footprint geometry
uses the owner-specific planner. Cancellation releases waiting siblings
immediately. A planning worker crash also requeues its interrupted owner
once on the ordinary path. Cold teleport keeps its existing inputs and
collision reconstruction.

The planner preserves all joined fragments of frontage ways that reach its
working square. Bounds exclude distant road obstacles before offsetting.
Each obstacle is checked at most once per candidate, and rejected candidates
avoid allocating footprint rings. The paired replay verified complete
payload equality against the pre-change worker, including colliders.

### Interfaces

```js
planUrbanBuildingInfill(tile, {
  level = tile.level, synthetic = true, neighbours = [], landmarkFootprints = [],
} = {}) // Map<string, Building[]> | undefined. Keys use zone/0/x/y.
planBuildingInfill(tile, options = {}) // Building[], unchanged single-owner interface
// Pool to worker: { type: 'load', id, request, urbanPlan?: true | { houses, missing } }
// Worker to pool: { type: 'urban-plan', id, owners?: Map<string, Building[]>, missing?: string[] }
```

In opt-in profiles, `build.urbanPlanRuns` marks the first full planner
invocation and `build.infillShared` marks use of a relayed slice. Existing
W163 timings and the tile, HTTP and collision formats are unchanged.

### Paired measurements under load

Node v24.19.0, High/detail 1, 16:00, v8, six worker threads and the normal
base request with Ocean and Landscape. The replay alternated `d693230` and
W165 in the same process, after eight warm-up visits per version and
centre. Each of the 24 pairs started with an empty visit scope. Each owner
led six times. The fetch adapter served encoded v8 tiles from warmed
byte caches. The replay included decode, mesh builds and Node message
transfer. Browser HTTP, texture painting, GPU work and frame admission
were outside the replay. The observed host CPU load includes the replay.

Per-owner timings include infill and building mesh emission. Times are
milliseconds, given as p50/p95 before → after. Ratios are the medians of
paired after/before samples. Windows thread CPU samples are quantised at
about 15.6 ms. Zero entries can be below the counter resolution.

| Centre and owner x/y | Wall p50/p95 | Wall ratio | Thread CPU p50/p95 | CPU ratio |
|---|---:|---:|---:|---:|
| Santarém −94/−94 | 76.06/97.72 → 12.45/43.37 | 0.164× | 63/94 → 16/47 | 0.258× |
| Santarém −94/−93 | 70.00/75.62 → 4.25/35.60 | 0.057× | 62/78 → 0/32 | 0.000× |
| Santarém −93/−94 | 72.06/94.80 → 8.78/36.08 | 0.120× | 63/93 → 15/47 | 0.170× |
| Santarém −93/−93 | 63.56/76.05 → 1.40/25.77 | 0.023× | 47/78 → 0/31 | 0.000× |
| Torres Novas −69/−41 | 47.51/74.22 → 6.18/30.81 | 0.120× | 47/63 → 15/31 | 0.254× |
| Torres Novas −69/−42 | 48.05/62.60 → 4.12/25.64 | 0.083× | 47/63 → 15/31 | 0.254× |
| Torres Novas −68/−42 | 43.95/54.30 → 0.79/28.00 | 0.018× | 47/47 → 0/31 | 0.000× |
| Torres Novas −68/−41 | 44.03/50.12 → 2.22/23.08 | 0.049× | 32/63 → 0/31 | 0.000× |
| Cartaxo −111/−110 | 51.63/67.24 → 13.02/31.95 | 0.273× | 47/63 → 16/31 | 0.340× |
| Cartaxo −111/−109 | 38.93/45.46 → 1.52/21.45 | 0.043× | 32/47 → 0/16 | 0.000× |
| Cartaxo −110/−110 | 40.32/46.25 → 2.66/23.14 | 0.068× | 32/47 → 0/31 | 0.000× |
| Cartaxo −110/−109 | 38.83/45.11 → 1.36/21.64 | 0.037× | 32/47 → 0/31 | 0.000× |

| Centre | Host CPU load | All four replies p50/p95 (ms) | Paired ratio | Planner runs | Plan message (Node serialized bytes) |
|---|---:|---:|---:|---:|---:|
| Santarém | 85.4% | 112.24/146.11 → 87.03/107.35 | 0.765× | 4 → 1 | 161,428 |
| Torres Novas | 84.4% | 79.54/114.28 → 67.43/91.45 | 0.864× | 4 → 1 | 133,618 |
| Cartaxo | 77.1% | 79.59/94.81 → 72.53/92.63 | 0.901× | 4 → 1 | 200,626 |

The single-plan and whole-centre speed goals passed at all three controls.
The building wall p95 met 40 ms at 11 of the 12 owners. Santarém
`0/0/-94/-94` measured 43.37 ms under the recorded load.

A second 24-pair run after the suite stayed within 40 ms at all 12
owners. The slowest owner p95 was 36.54 ms at Santarém, 36.83 ms at
Torres Novas and 32.15 ms at Cartaxo, with host CPU loads of 82.2%,
83.7% and 75.7%, respectively. The four-owner wall ratios were 0.760×,
0.815× and 0.903×, with four planner invocations before and one after
in every measured visit. Cartaxo's completion p95 was effectively
flat in the repeat (93.04 → 93.01 ms).

### Verification

```powershell
node --test --test-concurrency=1 test/buildings/index.js test/buildings/*.test.js test/buildings/benchmark.mjs test/workers/index.js test/workers/*.test.js test/engine/index.js test/engine/*.test.js
node test/workers/measure-urban-pool.mjs data/tiles-v8 24
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The focused suite passed 340 checks in 82.07 s, including the unchanged
W161 and W163 tests. The new pool checks compared full streamed payloads
and cold and warm teleport results for all four owners in all 24 arrival
orders at Santarém, Torres Novas and Cartaxo. They also checked that
cancellation and a crash release the siblings and allow every owner to
complete, and that an unrelated request can take an idle slot in the
original dispatch turn. The real-thread benchmark verified full payload
equality with `d693230` once per centre during warm-up.

Read-only replays on v5, v6 and v7 used the same six-thread harness and
four pairs per site. All nine version/centre combinations matched the
baseline payloads and reduced planner invocations from four to one.

The full serial source suite ran 146 entries in 544.32 s. It passed
2,009 checks and skipped two checks for unavailable Copernicus TIFFs.
All six failure entries were outside W165: four Ground waterfront
timings (Ribeira 33.83 ms, Ribeira das Naus 31.33 ms, Cais do Sodré
33.83 ms and Aveiro 34.00 ms against 30 ms), their parent test, and
the Landscape Cabo Girão cliff timing (55.52 ms against 55 ms).
The nine W156 payload digest checks passed.

### Integration requests

Repeat the paired timing replay on an idle host to establish the
Santarém wall-time margin apart from shared desktop load.

### Enum requests

None.

## Wave 27 (W167)

### Yard props in the tile stream

An L0 full request supplies Props with the resolved `buildingOpts`, including
the owner's `infillPlan`, neighbouring decoded tiles and surveyed landmark
footprints when available. An L0 base request sends yard instances with the
buildings. Its extension sends ordinary Props with `yards: false`.
Neighbourhood reads and plan construction run in the full or base request.
W165's leader and receiving owners each use their own slice for both
buildings and yard clearance. The same Props planner handles mapped homes,
including owners with empty infill slices. Yard vegetation is visual only.
Walking, driving and cold teleport use the existing building colliders.

When a base and extension share a model and instance-colour layout, the tile
adapter joins the batches in ordinary-props-then-yard order. It updates the
payload consumed by tile plugins, disposes the superseded instance buffers,
and fits bounds for the combined mesh. A staged extension keeps its other
prepared meshes. The merged mesh uses the same geometry, material and
instance-colour layout that the staged mesh prepared. Direct and asynchronous
program admission both use the same transferable instance batches.

```js
buildTilePayload(request, tile, modules, signal?, timings?, regionalReady?, planInfill?)
instanceBatchKey({ model, matrices, colors }) // string, shared by worker and adapter
mergeTileInstances(batches) // one batch per model and instance-colour layout
createTileAdapter(ctx, mock, getPlugins?) // Promise<TileAdapter>
adapter.extend(tile, addition, staged?) // void
```

### Paired measurements under load

Node v24.19.0, High/detail 1, 16:00, `data/tiles-v8`. The benchmark runs the
`0454a9c` and current worker and adapter entry points in one process with the
same decoded inputs, Props builder and owner plan. It warms each variant with
12 builds per phase, then alternates order over 24 pairs of 24-build batches.
Host CPU load was 58.0% at Glória do Ribatejo and 57.0% at Santarém. The timer
covers `build.props` only. Staged totals add base and extension. The ratio is
the median paired after/before value. The Windows thread CPU clock advances
in roughly 15.6 ms increments. CPU ratios exclude zero baseline readings,
leaving 20 and 19 of 24 pairs for the full requests, respectively.

| v8 L0 control | Props phase | Wall p50/p95 before → after (ms) | Paired wall ratio | CPU p50/p95 before → after (ms) | Paired CPU ratio |
|---|---|---:|---:|---:|---:|
| Glória do Ribatejo `0/0/-86/-136` | Full | 0.982/1.220 → 2.585/3.212 | 2.615× | 1.250/1.917 → 2.625/5.208 | 2.348× |
| | Base | 0/0 → 1.482/1.761 | — | 0/0 → 0.667/3.250 | — |
| | Extension | 0.979/1.103 → 0.914/1.026 | 0.941× | 0.667/1.333 → 1.292/1.333 | 1.000× |
| | Staged total | 0.979/1.103 → 2.385/2.748 | 2.453× | 0.667/1.333 → 1.958/4.542 | 2.000× |
| Santarém `0/0/-94/-94` | Full | 0.887/1.099 → 2.395/2.882 | 2.558× | 0.625/2.000 → 1.958/4.542 | 1.938× |
| | Base | 0/0 → 1.387/1.670 | — | 0/0 → 1.292/3.250 | — |
| | Extension | 0.806/0.999 → 0.802/0.913 | 0.977× | 0.667/1.333 → 0.667/1.333 | 1.000× |
| | Staged total | 0.806/0.999 → 2.153/2.518 | 2.586× | 0.667/1.333 → 1.958/3.917 | 2.067× |

The baseline L0 base skipped Props, so base timing ratios are undefined.
The adapter benchmark mounts the production catalogue on a Three.js test
double and counts one scene draw per instanced mesh before culling and shadow
passes. At Glória, both completed paths went from 12 to 15 draws (1.250×).
The base carries four yard batches. Joining the shared model avoids the
16th draw. At Santarém both paths went from 17 to 18 draws (1.059×), with
one distinct yard model. The camera replay and GPU cost remain
host checks.

### Verification

```powershell
node --test --test-concurrency=1 test/workers/index.js 'test/workers/*.test.js' test/engine/index.js 'test/engine/*.test.js' 'test/props/*.test.js' test/buildings/index.js 'test/buildings/*.test.js' test/buildings/benchmark.mjs
node test/workers/measure-yard-streaming.mjs 24 24
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The focused suite passed all 395 checks in 80.75 s. The real message handler
transferred the exact W164 yard matrices in both paths, with 48 placements
at Glória, 26 at Ervedosa do Douro and one at Santarém. Nine additional
checks reproduced those counts and the transfer, duplicate and collider
assertions on v5, v6 and v7. The Santarém pool check recorded one centre
planner run for four bases and zero for four extensions. The Baixa control
still makes one read and matches the existing geometry and collider payload
with only the mapped-home yard batches added. The adapter checks exercise
direct and staged admission, separate coloured batches, merged instance
bounds, LOD and disposal. All three camera records match the earlier poses
exactly and pass the complete QA schema.

The full serial source suite ran 148 entries in 510.40 s. It passed 2,024
checks and skipped two for unavailable raw Copernicus TIFFs. The three
failures were the v7 Ground timing test at Ribeira and Aveiro and its
parent. Both controls recorded 31.33 ms CPU batch p95 against 30 ms, in
the previously reported defect 96 range. All nine street and waterfront
payload digest checks passed.

### Integration requests

Replay [the three camera poses](../../tools/qa/cameras/wave27-W167.json)
at High on v8 with the isolated host runner. The poses use 21 June 2026,
11:00 and `clear_nortada`. Check the yard beside the Glória eye camera,
the distribution in the Glória aerial and the street-side view in
Ervedosa do Douro. Capture from the candidate and baseline servers with
the same graphics backend. Browser captures and GPU profiling are pending.

### Enum requests

None.
