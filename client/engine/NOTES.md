# W26 Engine v2

The client loads the 13 Wave 2 plugin IDs from `client/plugins.js`. Main-thread
imports are optional. Initialization, tile notifications and updates follow
ascending `order` with manifest order breaking ties. The engine reports a failed
plugin once and keeps the remaining plugins active. The render plugin can take
over the frame by returning `true`. Sky lighting and the legacy sea surfaces
resume when their replacement is absent or fails.

The first normal session runs a measured WebGL workload and saves the selected
graphics preset. It starts at Praça Luís de Camões in walk mode when the
descending sun is approximately 5° above the horizon. A three-second fly-in
starts once the player has a dry spawn. Manual test sessions use a fixed
initial date when the user has not saved one and skip the fly-in.

The settings dialog opens with Escape and persists quality, render scale, FOV,
civil date and time overrides, time scale, weather, volume and mute. The default
clock is paused. Set a positive time scale to advance the UTC instant with the
simulation. The clock displays civil time for the player's zone. The minimap
opens a north-up map with zone selection, zoom, drag and keyboard navigation.
Click to teleport or press Enter with the map canvas focused to teleport to its
centre.

## Run

```powershell
node --test test/engine/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

- `http://localhost:8080/client/` opens the game.
- `http://localhost:8080/engine/preview.html` runs the game shell with synthetic
  terrain and its pinned Three.js 0.170.0 import map. `?tiles=1` uses the served
  bake. `?selftest=1` renders fixed steps, runs the plugin checks and prints
  `SELFTEST OK` or `SELFTEST FAILED` in the browser console.
- `http://localhost:8080/client/?mock=1&manual=1` exposes the fixed-step test hook.

## Public interfaces

```js
// client/plugins.js
PLUGIN_IDS             // ordered, readonly array of plugin IDs
PLUGIN_PATHS           // readonly map from ID to directory relative to client/plugins.js
importPlugin(id, file = 'plugin.js')               // -> Promise<ESModule>

// client/engine/plugins.js
createUniforms(THREE)                              // -> shared { value } references from WAVE2.md
createMaterialRegistry()                           // -> registry
registry.register(key, material)                   // -> unregister()
registry.get(key)                                  // -> material | undefined
registry.registerModel(key, { geometry, material }) // -> unregister()
registry.getModel(key)                             // -> { geometry, material } | undefined
loadPlugins(ctx, { ids, importer, warn } = {})     // -> Promise<runtime>, initialized in order
runtime.plugins                                    // -> snapshot array of active plugin objects
runtime.has(id)                                    // -> boolean
runtime.onTileAdded(key, group, payload)
runtime.onTileRemoved(key)
runtime.update(dt)
runtime.render()                                   // -> boolean
runtime.selftest()                                 // -> Promise<{ ok, results }>
runtime.dispose()
drawFrame(ctx, runtime)

// client/engine/landmarks.js
loadLandmarkSources(importer = importPlugin)       // -> Promise<(source | null)[]>
indexLandmarks(sources)                            // -> { entries: Map, byTile: Map }

// client/engine/settings.js
loadSettings(storage)                              // -> normalized preferences, quality null on first run
saveSettings(storage, preferences)                 // -> boolean
createClock(settings, instant)                     // -> { set(utcMilliseconds), advance(dtSeconds) }

// Existing browser test hooks and Wave 2 extensions
window.__game = { world, camera, player, teleport, setTime, step, stats, plugins, selftest }
teleport(lat, lon)                                  // -> boolean
setTime(hours)                                      // -> void, local civil time
step(n = 1, dt = 1 / 60)                            // -> void, stops the draw loop and draws once
stats()                                            // -> { fps, draws, tris, tiles, pending, memMB }
plugins                                            // -> snapshot array of active plugin objects
selftest()                                         // -> Promise<{ ok, results }>
```

`ctx.events` exposes `teleport` with `{lat, lon, zone, e, n}`, `qualitychange` with
`{quality, previous, renderScale}`, and `timechange` with `{day, hour, date,
timeScale}`. Ordinary clock progression is read from `ctx.settings.date`.
The weather service may emit `weatherchange` itself. The engine emits a settings
event if the service did not emit one synchronously. W12 supplies `names`,
`setPreset`, `setAuto` and `getState`. W22 supplies `setVolume` and `setMuted`.
The engine applies W12's optional atmosphere patch to standard tile materials
before the render plugin sees the tile.

The worker receives `{type: 'load', id, request: {key, zone, level, x, y, mock,
time, landmarkIds, pluginIds}}` and `{type: 'cancel', id}`. Its responses retain
the Wave 1 shape. `payload.plugins[id]` holds the corresponding builder's `data`.
Geometry and instance batches are appended to `payload.meshes` and
`payload.instances`. A 404 yields `sea: true`, one fallback plane and an empty
plugin-data object. The group first mounts in the cache and emits `onTileAdded`
only when visible. A hidden tile emits `onTileRemoved`, including on a zone
change or shutdown. Returned typed arrays use the existing transferable path.

## Verification

Node v24.19.0 on Windows.

- `node --test test/engine/` passed 27 tests, including 13 Wave 2 checks. They
  cover module absence, load and initialization errors, update order, visibility
  hooks, render takeover, graceful runtime failure, self-tests, worker typed
  data transfer, sea and lake separation, registry aggregation, persistence,
  golden hour, map geometry and data credits.
- A sequential run with ground, buildings, props, shared and server passed
  193 tests in 5.411 s. An engine, ocean and landscape run passed 48 tests in
  2.130 s. In a separate decor run, 14 tests passed and the real-data decor
  assertion at `test/decor/index.js:219` failed. It expects a `Lisboa` label
  in the standalone Camões decor build.
- The project server returned HTTP 200 for six shell and module URLs.
  The sampled L2 map tile retained 16,384 landcover cells and 1,475 road lines.
  The L3 sample retained 16,384 cells and zero road lines, as the format
  specifies. Place search returned the server maximum of 20 entries.
- A Node worker-thread bridge ran the real browser worker entry point against
  the local project server. It transferred 16,641 ground samples, 759 colliders
  and build data for ocean, landscape, decor, life and audio for the Camões
  L0 tile. The same worker returned one legacy plane for an open-sea 404.
- The actual registry imports yielded 27 national models and 50 Lisboa,
  45 Norte, 39 Centro, 36 Sul and 37 Ilhas entries. The merged index contained
  234 unique IDs.
- One Camões payload CPU sample used 5 warm-ups and 15 measured builds per
  variant during concurrent workspace activity. It decoded 237,764 bytes
  containing 759 buildings and 403 roads. The base payload took 69.56 ms
  median (54.78–121.37 ms) and transferred 6,943,474 bytes in 897 buffers.
  With the five available plugin builders, it took 223.16 ms median
  (167.55–512.31 ms) and transferred 7,507,118 bytes in 988 buffers. Both
  produced 15 mesh batches and 21 instance batches. The sample excludes
  OffscreenCanvas textures, worker scheduling and GPU work.

## Integration requests

- **W04, regional replacement and discovery.** In
  `pipeline/bake/inputs.js:loadDependencies`, load `LANDMARKS` from the national
  `client/landmarks/registry.js` and each
  `client/landmarks/{lisboa,norte,centro,sul,ilhas}/registry.js`. Use the same ID
  precedence as the client (regional entries win an identical ID). Preserve
  each regional entry's signed `osmIds`; index non-empty IDs by zone and apply
  them before the existing name/radius matching for `mode === 'replace'`.
  Restrict the heuristic to entries without explicit IDs. Add every registry's
  entries through the existing `finalize.js:buildPlaces` path and rebake for
  regional model replacement and server search. The client already places
  the regional models at their L0 anchors. Existing tiles retain any
  procedural footprints that have no matching baked replacement.
- **W04/W23, credits.** `research/data/DATA_SOURCES.md` lists acquisition
  candidates. When a dataset is included in a bake, publish its reviewed
  attribution string in `manifest.json`'s `credits` array. The settings dialog
  merges those entries from `/api/status` with the required OSM and Copernicus
  credits. The Lisbon map data used here carries those two base sources.
- **W09, map labels and avatar appearance.** The current place endpoint caps
  results at 20. A ranked zone/bounds query over the baked places index would
  fill out labels away from streamed L0 tiles. Existing snapshots drive player
  markers and optional W25 skinned avatars seeded from player IDs. Peer-selected
  appearances need an explicit, validated appearance field in the roster
  and join protocol.

## Limits

- The map has a separate bounded L2/L3 cache. L2 carries the major roads.
  L3 carries landcover only. Labels come from the server's top results,
  local L0 tiles, landmark registries and visited search results. Player
  markers reflect the current zone and the server's 2 km interest radius.
- The graphics benchmark is a first-run heuristic. Browser rendering,
  shader compilation, native pointer lock, WebAudio, the fly-in and
  hardware frame rates require the browser preview or live game. This
  environment's validation did not launch a browser.
- Tile arrival stays asynchronous. Fixed steps advance the same clock and
  simulation for the same starting state and tile admission sequence.
  The displayed memory figure still estimates streamed GPU resources under
  engine ownership and excludes the plugins' private render targets.

## Enum requests

None.

## Wave 1 reference

The original W07 handoff follows for historical measurements and the inherited
interfaces. Its startup time and worker protocol predate the changes above.

The client launches at Praça Luís de Camões (38.7107 N, 9.1432 W), in walk mode at 15:00 local time. It streams the national tile pyramid with a worker pool, floating origin, terrain following and footprint collisions. The shell includes the solar sky, fog, player-following sun shadows, place search, remote avatar interpolation, a tile overlay and the source credits. Mock mode uses the same streaming and collision pipeline with synthetic data.

## Run

```powershell
node --test test/engine/
node server/server.mjs --port 8080 --tiles data/tiles
```

Open `http://localhost:8080/client/?mock=1` for the synthetic world. Open `http://localhost:8080/client/` for baked data. Pass `--tiles data/tiles-lisbon-flat` to W09 to use the available flat-height Lisbon slice. Without W09, `python -m http.server 8080` from the repository root serves the mock URL.

Click the world to lock the mouse. WASD moves or controls the car. Shift sprints in walk mode. F cycles walk, drive and fly. The wheel changes flight speed, Space climbs and C descends. T opens place search. F3 toggles the tile boundaries and performance HUD. The top-right controls set the local date and time. The server sanitizes the optional `?name=` multiplayer display name.

## Public interfaces

```js
window.__game = { world, camera, player, teleport, setTime, step, stats }
teleport(lat, lon)               // -> boolean; switches to walk, resolves the spawn using L0
setTime(hours)                   // -> void; sets local civil time to the nearest minute
step(n = 1, dt = 1 / 60)         // -> void; fixed steps in seconds, then one render
stats()                         // -> { fps, draws, tris, tiles: { 0, 1, 2, 3 }, pending, memMB }
world.sampleGround(e, n)         // -> number | null; absolute height or unavailable
world.collideCircle(e, n, radius, feet = -Infinity, head = Infinity)
                                 // -> { e, n, hit }; projected coordinates in the current zone
```

`camera` is a Three.js PerspectiveCamera. `player` exposes `zone, e, n, h, yaw, pitch, mode, speed, flySpeed, spawning` and the input-key Set `keys`. Player `h` is ground/contact height in walk and drive, and camera altitude in fly. Use `?mock=1&manual=1` for a test session without a requestAnimationFrame loop. A call to `step` also switches an active session to manual mode. Tile jobs still finish asynchronously and subsequent steps admit their results.

```js
// lod.js and cache.js
selectTiles(zone, e, n)                            // -> hierarchical array of root nodes
tileLeaves(nodes)                                 // -> flat array of desired non-overlapping nodes
planTiles(roots, hasTile, previous = new Map())    // -> { visible, requests, protectedKeys }
new TileCache(maxBytes, dispose)
cache.admit(key, value, bytes, protectedKeys = new Set(), essential = false)  // -> boolean
cache.trim(protectedKeys)                          // -> void
cache.touch(key)                                   // -> void
// origin.js and solar.js
new FloatingOrigin(e = 0, n = 0, threshold = 2000)
origin.rebase(e, n, force = false)                  // -> boolean
origin.local(e, n, h = 0)                           // -> [x, y, z]
origin.absolute(x, y, z)                            // -> [e, n, h]
timeZoneFor(zone)                                   // -> IANA time zone
localTimeToUtc(date, hour, zone)                     // -> Unix milliseconds
solarPosition(lat, lon, instant)                     // -> { azimuth, elevation, geometricElevation, equationOfTime, direction }
// mock.js
makeMockTile(zone, level, x, y)                      // -> decoded tile | null for open sea
```

The module worker receives `{type: 'load', id, request: {key, zone, level, x, y, mock, time, landmarkIds}}` and `{type: 'cancel', id}`. It responds with `{id, type: 'tile', payload}`, `{id, type: 'cancelled'}` or `{id, type: 'error', message}`. The payload contains tile coordinates and size, `meshes`, optional `instances` and `bitmap`, terrain, L0 landcover, named place-label points, and `colliders: [{ring, holes, baseZ, topZ}]`. Open sea has `sea: true`, a plane, and empty colliders and places. `buildTilePayload(request, tile, modules, signal?)` and `transferables(value)` are exported for Node validation.

## Validation

- Node 24.19.0. All 14 W07 tests passed with `node --test test/engine/`. They cover Lisbon LOD counts (64/60/60/25), sampled coverage, atomic sibling replacement, coarse fallback, cache eviction and disposal, negative coordinates, origin rebasing, DST and solar positions, terrain and colliders across tile boundaries, mock generation, worker cancellation and transfer, movement, and avatar interpolation. A combined run with ground, buildings, shared, server and props passed 176 tests.
- The solar test references an offline evaluation of the NOAA GML spreadsheet equations for Lisbon (38.7107 N, 9.1432 W), using zenith and hour angle to derive azimuth independently of the engine's vector formula. At 15:00 local on 2024-06-21, azimuth is 234.53153° and corrected elevation is 66.91857°. At 09:00 local on 2024-12-21, they are 131.31454° and 10.16599°.
- W09 served `/client/?mock=1`, the entrypoint, tile worker and codec with HTTP 200 and the expected MIME types. With the Lisbon slice, a place search for Lisboa returned ten entries and the L0 start tile (−172, −207) returned HTTP 200 with gzip. A missing tile returned 404. Two local clients each received four WebSocket snapshots containing the other player.
- A Node worker-thread shim exercised the real module worker message handler against W09. It transferred 16,641 terrain samples and 759 colliders for the real start tile, built 21 instance batches, streamed the mock start tile, returned one plane for a 404, and acknowledged cancellation.
- A Node geometry benchmark used 3 warm-ups and 15 measured runs per case. The real start tile snapshot was 237,764 bytes after HTTP decompression, with 759 buildings, 403 roads, 759 colliders and 75,668 triangles across 15 batches using the W05/W06 builders. Its median payload build was 10.73 ms (9.43–16.67 ms). The mock start tile produced 48,786 triangles in 2.58 ms median with W05/W06, and 37,344 triangles in 4.19 ms median with the internal fallback. The benchmark excludes browser texture painting, transfer, GPU upload and frame rendering.
- The browser-control host was unavailable. The Windows computer-use surface denied Chrome access, and policy rejected the separate headless launch command. I could verify the HTTP response for the requested URL. Console errors, WebGL drawing, pointer lock and the RTX 4060 frame-rate target remain unverified.

## Design and limitations

- Tiles use 4×4 subdivision as specified by the pyramid. All sixteen children replace their parent together. Loaded descendants cover a missing parent during coarsening. Initial loading and long-distance teleports still need to fetch their first coarse tiles.
- The 512 MiB LRU estimates GPU bytes from streamed attributes, indices, instance buffers and mipmapped tile textures. Shared assets, model bases, debug lines, CPU objects, and the renderer framebuffer and shadow map are outside that estimate. An essential replacement can briefly exceed the estimate while visible tiles are protected. New refinement also backs off when protected tiles fill the budget.
- L0 retains the 129-sample terrain grid. Render grids are 65, 33 and 17 samples per side at L1–L3, with shared-edge samples retained. Ground texture requests use 1024, 512, 256 and 128 pixels from L0–L3 to reduce distant upload cost. The original grid still feeds the per-tile builders.
- One 230 m directional shadow view follows the camera. The engine requests shader facades at L0 and simple building detail at higher levels. It does not stream the optional W05 detail-2 geometry separately.
- Walk and arcade drive follow dry L0 terrain. Road-deck physics, building interiors and swimming are outside this controller. An all-sea destination stays in walk pending a dry spawn until the user switches modes.
- Real mode imports the national landmark registry and models if present. Unknown or absent replacements retain procedural building geometry. The W10 models and final country bake were unavailable for this check.
- Optional build and material modules fall back when their local import fails. The required Three.js import still uses the pinned CDN in the architecture. A browser without access to it cannot start the renderer.

## Enum requests

None.

## Wave 3

The engine now sends the W25 appearance in multiplayer hello, stores optional
roster codes, passes them to `createRemote` and applies later roster details to
an existing actor. The capsule and label fallbacks remain available. V, B, G and H
are listed in Controls. The current player controller provides no authoritative
grounded or vertical-speed values to replicate.

Photo mode streams around its detached camera in projected metres and pauses
the gameplay controller. Walking collision, the player marker and the network
continue using the gameplay pose. The two maps query ranked place labels for
buffered projected bounds in their own zone, with stale queries cancelled.
Settings credits use the layered status manifests.

The worker passes `quality` to active builders and calls the landscape rural
finish helper before building eligible footprints. A quality change cancels
obsolete jobs and refreshes cached visible tiles as replacements arrive. A cached
hidden tile refreshes when visible. Payloads retain the original L0 terrain grid
for collision. Render terrain uses coarser grids where suitable. L0 keeps the
fine surface when the coarser mesh differs by more than 2 cm on high, or 12 cm on
low and medium. High uses 512 px L0 terrain bitmaps and ultra uses 1024 px.

| Quality | L0 distance | L1 distance | L2 distance | L3 distance |
|---|---:|---:|---:|---:|
| Low | 165 m | 1,300 m | 8,500 m | 50,000 m |
| Medium | 340 m | 2,400 m | 12,000 m | 65,000 m |
| High | 560 m | 3,600 m | 15,000 m | 80,000 m |
| Ultra | 1,200 m | 5,000 m | 20,000 m | 80,000 m |

During spawn, the tile directly under the player gets first priority, followed by
its 15 L0 siblings. Until the sibling group is ready and the spawn tile becomes
visible, or the five-second priority window expires, jobs build the geometry,
ground texture, collision and ocean data first. Later jobs extend eligible visible
tiles with W08 props and optional plugin payloads without rebuilding the base
geometry and texture. The queue keeps the existing atomic coverage transitions.

F3 reports `renderer.info` draw and triangle counts per pass and material key
prefix. Before rendering the scene, the engine tests the bounds of each shown tile.
Each shadow light uses its own frustum and only L0 tile roots can submit into
shadows. The main and shadow visibility masks are independent, including for
off-screen casters. Worker meshes with matching keys and compatible attributes
are merged per tile. The ocean replacement flag stays independent of inland
water. W08 instances use existing near and far geometry with distance hysteresis.
Small furniture, inferred parked cars and prop shadows have separate distance
limits by quality. Large trees and landmark models remain in the scene at their
normal tile LOD.

### Interfaces and run

```js
selectTiles(zone, e, n, quality = 'ultra') // -> TileNode[]
spawnTiles(zone, e, n) // -> the sixteen L0 nodes in the containing L1 cell
world.beginSpawn(e, n, now, measuredFrom = now) // timestamps in performance milliseconds
world.setQuality(quality) // -> void
world.streamReady // -> boolean
createFrameRenderer({ THREE, renderer, scene }, visibleTiles)
// -> (draw: () => void, detailed = false) => { draws, tris, passes, byPrefix }

// Worker request additions. Existing requests still use the former ultra sizing.
{ quality?, revision?, baseOnly?, extension? }
// extension: result adds meshes, instances and plugin data to an existing base tile

__game.stats()
// Adds passes, byPrefix and startup to the former counters.
// startup: { budgetMs, pending, firstL0Ms, firstVisibleL0Ms, ringMs } | null
await __game.bench(path = LISBON_BENCH_PATH)
// path: [{ lat, lon, height, yaw, pitch }, ...], one zone, radians, absolute height in metres
// -> { quality, frames, width, height, streamingTimeouts, cpuMs, frameMs, draws, tris, samples }
// Summary metrics contain mean, p50, p95 and max.
```

```powershell
node --test --test-concurrency=1 test/engine/ test/server/
node test/engine/measure.mjs data/tiles-lisbon-flat eebfc3a
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

In the game, show F3 at Praça Luís de Camões and inspect `__game.stats()` after the
spawn. `await __game.bench()` follows 181 fixed camera samples through Chiado,
Baixa and Alfama with a fixed date and 60 Hz simulation steps. The benchmark
reports CPU submission and elapsed animation-frame intervals. It warms the first
view, allows streaming before a timed frame and reports any timed-out samples.
Browser frame intervals include the display's refresh limit. For a renderer and
shader smoke test, open `/engine/preview.html?tiles=1&selftest=1`.

### Measurements

Node v24.19.0 on Windows, using the flat Lisbon bake and the same working-tree
ground, building and plugin builders for baseline and Wave 3. The baseline uses
the Wave 2 world, pool and tile worker from `eebfc3a`. The table counts the
actual topology of candidate worker meshes and W08 prop models at Camões. The
main calculation uses the horizontal 16:9 frustum. The shadow calculation uses
side planes per W13 cascade and counts each admitted L0 caster once per cascade.
These are Node-side candidate counts before Three.js object culling, additional
main-thread plugin geometry and full-screen effects.

| Variant | Main draws | Main triangles | Shadow draws | Shadow triangles |
|---|---:|---:|---:|---:|
| Baseline, before the tile frustum tests | 1,452 | 9,680,706 | 2,732 | 18,175,788 |
| Tile frustums | 542 | 3,472,563 | 1,057 | 7,005,630 |
| Tile frustums and batching | 504 | 3,472,563 | 1,057 | 7,005,630 |
| Ultra | 444 | 2,460,669 | 615 | 3,123,397 |
| High before distance limits for props | 501 | 2,947,755 | 551 | 3,493,275 |
| High | 406 | 1,790,914 | 150 | 791,821 |
| Medium | 394 | 1,685,487 | 134 | 713,223 |
| Low | 389 | 1,645,605 | 47 | 265,761 |

Three fresh six-worker runs per variant used the real decoded tile payloads and
recorded these medians. Time runs from pool startup, including file reads, decode,
builder work, transferable buffers and world admission. It excludes browser
startup, texture painting, first WebGL submission and GPU execution.

| Variant | L0 underfoot ready | L0 underfoot visible | 16 L0 tiles ready |
|---|---:|---:|---:|
| Baseline | 1,210 ms | 1,702 ms | 1,704 ms |
| Ultra | 344 ms | 1,225 ms | 662 ms |
| High | 338 ms | 1,157 ms | 573 ms |

The predecoded Camões payload measured 47.25 ms median and 59.50 ms p95 on
the baseline, 47.02 ms and 70.24 ms for high with all builders, and 23.58 ms and
27.83 ms for high's initial base job. Each case used five warm-ups and twelve
timed builds. The desktop measurements cover the Node worker path. The
RTX 4060 Ti and RTX 5080 targets at 1440p still require browser/GPU measurements.

### Verification

- The engine and server passed all 55 checks. The combined engine, server,
  render, characters, landscape, decor, ground, buildings, props and shared
  run passed 272 checks in 18.99 s. The new cases cover late appearance
  updates, server validation, photo anchoring, tile culling and accounting,
  quality revisions, projected label bounds and deterministic route samples.
- A Node thread ran the actual browser worker message handler against the
  local server. The base Camões job transferred 12 meshes, 759 colliders and
  16,641 elevation samples. The extension transferred 21 instance batches
  and data from landscape, decor, life and audio. Decor returned 11 batches
  at high and nine at low. The map query returned 500 ranked labels and
  status reported two manifest credits.
- Live WebGL drawing, GPU timings, pointer lock and the Windows default
  browser opener remain browser or system integration checks.

### References

- [Three.js r170 renderer and information reset](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js)
- [Three.js r170 shadow light loop and shadow frustums](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLShadowMap.js)
- `data/tiles-lisbon-flat/places.json` supplies the route's place coordinates.

### Integration requests

- **W12/W11, X4000 `f_atmospheric`.** The matching GLSL function is in
  `client/ocean/shaders.js:178` and the call is at line 291. Check the W12
  injected aerial and fog chunk variant with W11. Initialize the function's
  result from the fallback fog, assign the aerial result conditionally, and
  return it once if the driver warning reproduces. Verify both chunk variants.
- **W13, X4000 `f_w13SunVisibility`.** The function is in
  `client/render/shadows.js:44` and is used at line 57. If the driver warning
  reproduces, initialize visibility to `1.0`, assign through a single
  conditional cascade chain, and return it once. Preserve the existing
  transition-band and cascade-count checks.

### Enum requests

None.

## Wave 4

The live frame admits up to three worker results with a 3 ms soft budget. The
first result always makes progress. The budget is checked between results, so
an individual mount or the atomic visibility commit can overrun it. Mounts in
one batch share a single LOD replan and temporarily protect the new cache
entries. Cached hidden roots are detached from the scene. The adapter updates
the world transforms of its static meshes on attachment and rebase. Plugin and
landmark child objects retain their normal Three.js transform lifecycle.

The worker supplies mesh AABBs and collider ring bounds. The adapter uses
cached world-space tile bounds for main and shadow culling and conservative
spheres for mesh and instance culling. Static prop bounds cover both
geometries, so near/far switches reuse the bounds. Stationary cameras skip
the prop distance loop until the quality or visible tile set changes. Shadow
passes restore the main visibility mask once after all cascades. The existing
per-tile batches, per-object culling and per-pass draw counters still apply.

Terrain textures are initialized through Three.js during admission. The
renderer still uploads vertex and index buffers on their first traversal or
draw, initializes shader programs at first use and runs tile plugin hooks
synchronously. A group of newly visible siblings can incur all three costs
in the same frame.

### Interfaces and profiling

```js
world.update(e, n, hour, nowMs, admissionBudgetMs = 3) // -> void
// Infinity retains the three-result fixed limit used by ?manual=1 and step().
await __game.bench(path?, { framesPerLeg: 60 }) // existing result plus p99 in each timing summary
// Available with ?profile=1
__game.profile.start() // -> void
__game.profile.stop() // -> { frames, cpuMs, frameMs, over50Ms, phases, samples }
__game.stats().renderTimings // -> W13 timings snapshot or null in profile mode
```

The opt-in profile records plugin update, render and tile hooks per plugin,
LOD selection/planning/queue, mount/show/hide/remove/extension, texture
initialization and renderer pass CPU time. Each pass subtracts nested pass
calls. Hook, pass and tile timings can overlap with larger scopes such as
`world.update`. The CDP sampler reports hot function self time, including
renderer internals such as sorting, culling and uniform uploads when sampled.
The trace reports major and minor GC pauses on the main renderer thread when
Chrome identifies that thread in the trace. A missing thread yields `null`.

```powershell
node --test test/engine/
node test/engine/measure-wave4.mjs data/tiles-v2 70d4497
node server/server.mjs --port 0 --tiles data/tiles-v2
node test/engine/profile-browser.mjs --base http://localhost:<port>
```

Run the browser command against the release and baseline builds separately,
with the same tile data. It fixes the clock to 21 June 2026 at 15:00 local,
uses clear nortada where the sky service exposes it, and requests a 2560 ×
1440 viewport at DPR 1. It runs `bench()` at Camões, Avenida da Liberdade
and Ribeira, samples live walking at each location, and samples a westbound
flight at 200 km/h from Terreiro do Paço. It emits JSON lines with elapsed
frame percentiles, CPU phase profiles, draw/triangle counts, GPU timings
where exposed, Chrome stack samples, GC pauses and whole-host CPU load.
Use `--browser <path>` to choose Chrome or Edge and `--frames <count>` to
set the number of animation intervals per movement sample.

### Measurements

The Windows machine denied the Chromium GPU subprocess with `0xC0000022`
on Chrome 158.0.8127.108 and Edge 158.0.4370.45. CDP connected, but the
processes terminated before navigation with WebGL. Firefox's content
subprocess also failed to start, and the interactive browser host was
unavailable. The local server on port 64390 returned HTTP 200 for the client,
profiling module and sampled v2 tiles. Browser CPU/GPU timings, GC pauses,
FPS and the removal of over-50-ms frames in the live game remain unverified.

The paired Node 24.19.0 comparison ran on 4 December 2026, 15:05:11–15:05:16
UTC, on a Ryzen 7 7800X3D (16 logical CPUs). It compared commit `70d4497`
and the Wave 4 code against the same national `data/tiles-v2` terrain and
footprints. Each case used 1,800 fixed 1/60 s simulation steps after one
warm-up per implementation, seven repetitions and alternating run order.
The simulation hour was 15:00. The fixture delivers up to six ready results
per tick. It times world updates and movement with no renderer, worker
scheduling, plugin work or real GPU uploads. Browser frames are a different
measurement. Columns show p50, p95 and p99 for steps with streaming work.

| Route | Preset | Host CPU busy | Before (ms) | After (ms) |
|---|---|---:|---:|---:|
| Camões walk | High | 47% | 0.053 / 0.846 / 1.464 | 0.035 / 0.677 / 1.216 |
| Liberdade walk | High | 69% | 0.062 / 1.114 / 1.647 | 0.040 / 0.896 / 1.154 |
| Ribeira walk | High | 62% | 0.056 / 0.739 / 1.288 | 0.031 / 0.498 / 1.060 |
| Tejo flight | High | 74% | 0.067 / 0.913 / 1.519 | 0.034 / 0.727 / 1.099 |
| Camões walk | Ultra | 67% | 0.053 / 0.816 / 1.362 | 0.030 / 0.627 / 0.955 |
| Liberdade walk | Ultra | 62% | 0.061 / 0.984 / 1.821 | 0.030 / 0.725 / 1.064 |
| Ribeira walk | Ultra | 59% | 0.058 / 0.885 / 1.877 | 0.036 / 0.616 / 1.150 |
| Tejo flight | Ultra | 46% | 0.073 / 1.073 / 1.540 | 0.038 / 0.672 / 1.107 |

Across all 12,600 steps per case, including idle steps, the high Tejo
flight p50/p95/p99 was 0.0004/0.118/0.249 ms before and 0.0003/0.078/0.176
ms after. Ultra was 0.0003/0.119/0.299 ms before and 0.0003/0.081/0.179 ms
after. Both versions traversed 1,667 m in flight and approximately 40 m,
41 m and 9 m on the three walking routes. The Ribeira heading reached a
footprint. Both versions recorded zero steps above 50 ms in this fixture.
The streaming p95 fell by approximately 20–37%. The host was under
concurrent load, so individual maxima are noisier than the percentiles.

Node passed all 41 engine tests and all 257 checks in the combined engine,
server, render, QA, ground, buildings, props and shared run. The real server
and worker-payload builders exercised three v2 land tiles
at both presets. Camões emitted 12 bounded mesh batches and 759 colliders.
Liberdade emitted 12 and 599. Ribeira emitted 13 and 565. The engine suite
covers fixed-step admission count, live budget rollover, negative mesh bounds,
hook attribution, pass counting and restoration, old/new tile coexistence,
spawn and quality revisions. See the run commands above for reproduction.

Three.js r170 CPU traversal, shadow scheduling and texture initialization
were checked against the pinned source. [Object3D](https://github.com/mrdoob/three.js/blob/r170/src/core/Object3D.js) · [WebGLRenderer](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js)

### Integration requests

- **W36 / integration host.** Run the CDP route capture on a host that can
  start the browser's GPU process. Compare browser p50/p95/p99, GC spans
  and frames above 50 ms against the baseline. Use the same time, weather,
  display resolution and contention level.
- **W19 decor and W21 landscape.** The current hooks build decor records
  and repopulate scatter as new tiles become visible. If live traces show
  these phases dominating a sibling swap, queue record creation or scatter
  population inside those modules under a per-frame budget. Decor's static
  distance loop can be invalidated by camera pose, season, quality and tile
  membership independently of emissive and wetness uniform updates.

### Enum requests

None.

## Wave 6

The start, place search, map and game hook now resolve arrival from decoded L0
data. They choose the nearest tested point within 150 m, prioritising
pedestrian streets, footways and plazas, followed by sidewalks and then open
ground. Ground contact uses the terrain triangles and landcover raster, with
vector water, walls and footprint clearance checked against the player radius.
Courtyard holes remain usable. A surrounding owner-tile halo covers footprints
that extend across ordinary tile edges. A nearby landmark anchor gives the
camera a height and bearing to aim at and favours a viewpoint with setback and
a clear sampled sightline within the selected group.

If there is no walkable point, the player remains at the requested coordinates
in fly mode, 25 m above the local terrain and roof ceiling. While the L0
requests are pending, or if they fail or time out, the player uses a provisional
3,000 m elevation. A newer teleport cancels the previous lookup, and a pending
lookup cannot move the player after teardown. The search uses the existing
tile loader and needs at most 16 L0 requests. Geometry workers continue to
stream the destination for rendering. The decode window can duplicate work
with those workers, and normal HTTP tile caching applies.

The local character now receives the controller's ground contact and measured
vertical movement through the player pose. The existing remote appearance
path and V, B, G and H control help were verified. Engine tests cover the capsule before the
character service becomes available, late roster updates, leave and reconnect.
Peer snapshots still carry position and movement mode.

### Interfaces

```js
__game.teleport(lat, lon, { exact = false } = {}) // false if rejected; Promise<boolean> otherwise
// The promise settles when the player pose is resolved, independently of rAF.
// It resolves to false if another teleport supersedes the request.
// exact keeps the horizontal coordinates and preserves orientation on dry ground.
// An unsafe exact point resolves to flight at the same horizontal coordinates.
// In manual mode use step() after landing to move the camera and admit render tiles.

// teleport.js
teleportTileRequests({ zone, e, n }, exact = false) // -> { zone, level, x, y, key }[]
findTeleportSpot({ zone, e, n }, tiles, { exact = false, landmark } = {})
  // -> { e, n, h, mode: 'walk' | 'fly', yaw?, pitch?, surface }
  // tiles contains decoded L0 tiles and may contain null for known sea.
connectTeleport(ctx, landmarks, mock, { scope, load, timeoutMs } = {}) // -> disconnect()

// collision.js
collision.overlaps(zone, e, n, radius, feet = -Infinity, head = Infinity) // -> boolean
buildingColliders(tile, { includeOutlines = false } = {}) // -> Collider[]
inPolygon(ring, holes, x, y) // -> boolean

// player.js
player.grounded, player.teleportPending // readonly booleans
player.verticalSpeed // number, metres per second
```

The engine binds through the shell's existing teleport event. The shell's own
search and map callbacks retain their synchronous admission return. Once the
shell exposes its test hook, the engine attaches the optional exact mode and
completion promise there.

### Verification

```powershell
node --test test/engine/ test/server/
node test/engine/measure-teleport.mjs data/tiles-v3
```

Node v24.19.0 passed 69 focused checks. A free-port loopback server exposed
the new engine module with HTTP 200. The production tile loader decoded 15
Funchal tiles and landed on a pedestrian feature 5.78 m from the requested
point. On the same server, the projected Lisbon query returned 500 labels and
the unscoped request returned 20.

The first serial repository run reported 1,085 passes, one skip for missing
raw Copernicus TIFFs and one failure outside W53 ownership. The Douro water
fixture at `test/ground/water-colours.js:76` expected each tested mesh vertex
to be above 2.5 m. That fixture passed when rerun individually. The second
serial run completed with 1,094 reported results and exit code 0. A focused
check still skipped the raw Copernicus fixture because the TIFFs are absent.
Node 24.19.0 could not resolve the aggregate `test/` directory, so both
repository runs used its explicit suite entry points.

The CPU benchmark used the existing v3 bake on 4 December 2026 and measured 60
runs per selector after 10 warmups. The legacy column starts with warmed ground
and collision data. The new selector includes footprint indexing and tests on
predecoded tiles. Time, weather and graphics quality do not affect this search.
The host was also running repository tests. The measurements exclude network,
decompression, worker dispatch and rendering.

| Target | Legacy offset | Wave 6 result | Legacy p50 / p95 | Wave 6 p50 / p95 | L0 gzip bytes |
|---|---:|---|---:|---:|---:|
| Funchal block | 8.00 m | Pedestrian, 5.78 m | 0.235 / 0.451 ms | 2.628 / 3.952 ms | 722,909 |
| Sé do Funchal | 12.00 m | Pedestrian, 47.51 m | 0.231 / 0.293 ms | 26.034 / 30.999 ms | 706,780 |
| Monsaraz | 2.00 m | Pedestrian, 18.62 m | 0.040 / 0.042 ms | 6.928 / 8.274 ms | 250,731 |
| Camões | 0 m | Pedestrian, 0 m | 0.002 / 0.002 ms | 1.649 / 2.778 ms | 797,712 |
| Off Porto | No spawn | Flight, 25 m altitude | <0.001 / <0.001 ms | 2.347 / 3.174 ms | 0 |

The ranking samples candidate positions. It is bounded by the resolution of
the terrain and landcover, the fidelity of the mapped footprints and the
one-tile owner halo. Doorway access and traversal on rendered bridge decks
would require further movement data. The camera sightline uses baked terrain
and buildings, so a tree or a procedural object can still obscure the view.

### Integration requests

- On a host with WebGL2, start the v3 server and open the game with
  `?manual=1`. Set high quality and 21 June 2026, 15:00 local civil time.
  Keep the first-person camera and let the teleport set its bearing.
  Run each call below, then advance `__game.step(1, 0)` between asynchronous
  worker turns until the landing L0 is visible. Check the original target
  is in view and movement from the chosen surface clears the adjacent walls.

  | Call | Expected view |
  |---|---|
  | `await __game.teleport(32.6478, -16.9084)` | Funchal, path at about 32.647749, -16.908388, looking back towards the requested block |
  | `await __game.teleport(32.648199188, -16.908210077)` | Sé do Funchal, 47.51 m setback looking towards the upper façade |
  | `await __game.teleport(38.44310, -7.38093)` | Monsaraz, pedestrian surface at about 38.442952, -7.380830, camera pointed towards the landmark |
  | `await __game.teleport(41.142, -8.704, { exact: true })` | Fly mode, 25 m above open sea, pitched down |

  Isolated Edge startup through `tools/qa/browser.mjs` reached the WebGL2
  probe. Windows denied the GPU process with `0xC0000022`. The helper cleaned
  up the temporary profile. The live camera, rendered views and GPU timings
  remain unverified.

### Enum requests

None.

## Wave 7

The arrival queue prioritises the L1 placeholders, the occupied L0 tile
and the complete L0 sibling families needed to show the nine nearest L0
tiles. The Ribeira and Camões test positions each touch two families.
Available sibling tiles still replace their parent together. The
five-second startup window favours essential geometry. Props and detailed
plugin payloads use the lower-priority extension path for visible
placeholders. Other requests continue on the usual LOD tree.

The pool dispatches another job as soon as a worker returns. It stops
refilling when completed results waiting for main-thread admission reach
one pool's worth. Running jobs can still finish. The pool retains the
six-worker ceiling so other browser work can run concurrently. Admissions
use the request order and check the existing three-millisecond budget
between tiles, with at least one tile allowed to make progress. Fixed
steps retain the three-admission cap and may bypass the wall-clock budget.
The budget covers main-thread geometry preparation, collision indexing
and the existing texture upload when mounting a tile. A single tile can
exceed it. Three.js submits geometry to WebGL on first draw, including
the siblings exposed together in one frame.

```js
spawnRefinement(roots) // { nearby, parents: Map, scaffold: Set, bases: Map }
compareTileRequests(a, b) // number, for Array.sort
pool.sync(requests, buffered = 0) // void
loadTile(request, signal?, timings?) // Promise<DecodedTile | null>
__game.stats().visibleTiles // { 0, 1, 2, 3 }, actual visible tile roots per level
__game.stats().startup.firstVisible9Ms // number | null
__game.stats().startup.nearbyPending // number of target L0 cells still hidden at the milestone
```

`stats().tiles` remains the cache count. The new startup timer measures
until the closest selected L0 cells are visible, including the sea
fallback for absent files. The worker and server notes describe the
unchanged tile representation and the benchmark-only profiling hooks.

### Node replay

```powershell
node tools/bench/measure-streaming.mjs --tiles data/tiles-v4 --quality ultra --runs 3
node tools/bench/measure-streaming.mjs --tiles data/tiles-v3 --quality ultra
node --test test/engine/ test/engine/streaming.test.js test/server/ test/server/tile-cache.test.js test/workers/
```

The harness starts the real game server on an ephemeral loopback port and
runs the production tile source, worker message handler, all available
worker plugin builders, LOD scheduler and transfer lists. Each site
starts a new World and six Node worker threads. The stream clock uses
21 June 2026 at 15:00 local time. At each step it records which roots are
visible and when their detail stage finishes. It reports per-stage
p50, p95, p99 and total elapsed times, transferred bytes and compressed
body sizes. Stage timings overlap across threads. The HTTP response time
includes the server. Server body timing is measured after lookup, and
inflate is timed separately on the client. Transfer delivery includes the
message queue. The JS pixel and draw-command generation runs against a
canvas adapter. Native canvas rasterisation, ImageBitmap transfer,
plugin scene hooks, shader compilation, and WebGL buffer and texture
uploads require a browser. The main-thread staging measurement copies
the buffers in CPU memory as an upload proxy.

### Measurements

The alternating v4 comparison used Node 24.19.0 on a Ryzen 7 7800X3D
with 16 logical threads. Other QA jobs were active and the host CPU
counters reported full utilisation during these windows. The reference
loaded the pre-W68 intake, scheduler, worker and server from `a81e74f`
in memory, with the same current builders and benchmark canvas and HTTP
adapters. Each cell below is the median of three fresh sessions, in
seconds. The two target rows measure visibility, including open-sea
fallbacks. The final row for each site includes the optional L0 detail.

| Site | Milestone | Before | Wave 7 |
|---|---|---:|---:|
| Ribeira | Nearest 9 L0 visible | 5.28 | 2.84 |
| Ribeira | All 64 L0 visible | 6.61 | 4.34 |
| Ribeira | All 64 L0 detailed | 7.34 | 5.55 |
| Camões | Nearest 9 L0 visible | 2.80 | 1.64 |
| Camões | All 64 L0 visible | 3.22 | 2.10 |
| Camões | All 64 L0 detailed | 3.64 | 2.93 |

Wave 7 ranged from 2.68 to 4.31 s for the Ribeira's first nine and
4.14 to 6.86 s for all 64 in this saturated comparison. A separate set of
three v4 instrumented runs gave medians of 2.21 and 3.36 s there, with
all L0 detail at 3.97 s. Camões reached the same milestones in 2.11,
2.80 and 3.64 s. The v3 replay showed all 64 tiles at both sites. It
reached the Ribeira milestones in 2.35, 3.67 and 4.47 s, and the Camões
milestones in 1.55, 2.01 and 2.78 s.

The table below gives representative Ribeira p95 timings per job in
milliseconds from the fully instrumented runs. Those runs were collected
before and after the implementation while other modules were changing.
In particular, the Norte bridge builder appeared during Wave 7 and
filesystem contention differed. The alternating comparison above holds
the builders fixed and measures the user-visible milestones.

| Stage | Before p95 | Wave 7 p95 |
|---|---:|---:|
| Server path lookup | 2.88 | 20.95 |
| Server body read and send | 2.94 | 12.80 |
| Server gzip compression | 0.00 | 0.00 |
| Loopback HTTP response including lookup | 10.01 | 36.69 |
| Client gzip inflate | 2.88 | 9.53 |
| PTT1 decode | 4.85 | 10.33 |
| Terrain geometry | 2.86 | 3.86 |
| Roads | 12.74 | 19.69 |
| Areas | 18.67 | 43.71 |
| Water | 5.09 | 7.74 |
| Buildings | 47.13 | 85.09 |
| L2 blocks | 50.22 | 10.08 |
| Ground texture preparation | 26.41 | 35.12 |
| Props | 4.04 | 4.42 |
| Ocean | 23.48 | 35.16 |
| Landscape | 18.24 | 29.62 |
| Decor | 41.34 | 44.80 |
| Heritage | 8.79 | 14.66 |
| Events | 9.10 | 4.67 |
| Life | 11.18 | 16.63 |
| Characters | 0.30 | 0.20 |
| Audio | 3.41 | 3.95 |
| Norte bridge data | | 0.10 |
| Merge | 2.99 | 3.60 |
| Transfer buffer listing | 1.22 | 0.92 |
| Posting transferable payload | 1.51 | 0.86 |
| Transfer and delivery | 10.76 | 9.26 |
| Main-thread base buffer staging proxy | 2.57 | 5.90 |
| Main-thread detail buffer staging proxy | 0.30 | 0.32 |

L2 block construction fell from 1,977 to 372 ms of aggregate worker
wall time in those runs. Transfer volume through the full L0 detail
milestone fell from 667.19 to 658.15 MB. The Node adapter always makes
loopback HTTP requests. A real browser may also reuse its HTTP cache
for detail requests and revisits.

### Browser replay

Use the architect's browser pane with v4 tiles at `/?manual=1&profile=1`.
Select Ultra and 21 June 2026 in Settings. Let the initial position
settle before measuring the Ribeira. Before measuring Camões, teleport
to Madeira and wait for the landing to clear the mainland scene cache.
Disable the DevTools HTTP cache during the cold runs.
Use the following loop for each site, setting the target arguments and
yaw from the table. The first-person camera stays at the snapped height.
Start the teleport and the updates together so the test includes the
teleport lookup. Browser expectations on an idle host are under 3 s for
the Ribeira neighbourhood and under 6 s for its 64 visible L0 tiles.
Verify both estimates with the wall-clock times below.

| Site | Latitude | Longitude | Yaw | Pitch |
|---|---:|---:|---:|---:|
| Ribeira, Porto | 41.14048 | -8.61342 | -2.35 | -0.10 |
| Praça Luís de Camões, Lisbon | 38.7107 | -9.1432 | -0.65 | -0.10 |

```js
const game = __game;
game.setTime(15);
game.profile?.start();
const start = performance.now();
const landing = game.teleport(41.14048, -8.61342).then(ok => {
  if (ok) Object.assign(game.player, { yaw: -2.35, pitch: -0.10 });
  return ok;
});
let firstNine, all64;
while (performance.now() - start < 30_000) {
  game.step(1, 0);
  const { startup, visibleTiles } = game.stats();
  const elapsed = performance.now() - start;
  if (startup?.firstVisible9Ms != null) firstNine ??= elapsed;
  if (visibleTiles[0] >= 64) all64 ??= elapsed;
  if (firstNine != null && all64 != null) break;
  await new Promise(resolve => setTimeout(resolve, 16));
}
console.log({ landed: await landing, firstNine, all64, stats: game.stats(),
  profile: game.profile?.stop() });
```

Use the streaming phase summaries to check `tile.mount`,
`tile.textureUpload`, and the first visible frame's render cost. The
loop reports 9 and 64 visible roots. Optional detail may still be
streaming when it returns.

### Verification

The focused command above passed all 76 tests, including the ordering
across L1 boundaries, worker backpressure, live and fixed-step admission,
gzip headers and validators, collider transfer, teleport snapping, peer
appearance and multiplayer. No browser was started for W68. GPU upload
and first-render timing remain open.

`node --test test/` could not resolve the aggregate directory on Node 24.
The repository run used explicit `index.js`, `*.test.js` and
`*.test.mjs` entry points with concurrency 2. It reported 1,310 passes,
19 failures and one skip in 247.61 s. The failures were outside W68's
paths. The Centro, Ilhas, Lisboa and Sul landmark suites accounted for
17 failures, including catalogue counts, missing Ilhas model fixture
metadata and the Lisboa Estufa Fria height assertion. The Ground p95
benchmark recorded 37.21 ms against 30 ms, and the shared codec p95
recorded 23.260 ms against 15 ms. In a separate serial check, the
codec passed at 4.188 ms p95 and Ground recorded 31.33 ms p95.

### Integration requests

- Replay both v4 locations in the architect's browser pane on an idle
  host to measure the full first-render and 64-tile milestones. Keep the
  GPU model, preset, cache state and step cadence with the result.

### Enum requests

None.

## Wave 7 — W73

Streamed tile groups now expose `group.userData.tileKey` and
`group.userData.tileLevel`. Drawables already exposed
`object.userData.meshKey`. The real-tile Node probe and the browser camera
poses are documented in [Ocean W73](../ocean/NOTES.md#wave-7--w73).
The same tile metadata is available with fully detailed, base-only and
missing-tile payloads.

The following console snippet records the submitted materials for the main
camera and restores the original hooks after one manual frame. It includes
the two independent Ocean meshes for the Foz hidden-surface comparison.

```js
const game = __game;
const roots = game.world.cache.values().map(tile => tile.node).filter(node => node?.parent?.isScene);
const scene = roots[0].parent;
const rows = new Map(), restore = [];
function trace(object, root) {
  if (!object.isMesh) return;
  const previous = object.onBeforeRender;
  object.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    if (camera === game.camera) {
      const { tileKey, tileLevel } = root?.userData ?? {};
      const key = object.userData.meshKey || object.name || material.type;
      const name = material.name || material.type;
      rows.set(JSON.stringify([tileKey, key, name]), { tileKey, tileLevel, key, material: name });
    }
    previous.call(this, renderer, scene, camera, geometry, material, group);
  };
  restore.push(() => { object.onBeforeRender = previous; });
}
for (const root of roots) root.traverse(object => trace(object, root));
for (const object of scene.children) if (object.isMesh) trace(object);
try { game.step(1, 0); } finally { restore.forEach(reset => reset()); }
console.table([...rows.values()]);
```

### Integration requests

Capture the Foz, Ponta da Piedade and Ponta Delgada views listed in the
Ocean notes. The isolated browser launcher could not read
`Win32_Process` in the managed session, so no browser was started.

### Enum requests

None.

## Wave 8

The start, place search, map and walking game-hook teleports use the decoded
L0 footprint, landcover, water, barrier, road and plaza data. The selector
compares distance across mapped walkable surfaces within 150 m. It can use
a dry open-ground candidate when there is no clear mapped street or square.
Every ordinary walking arrival needs a 1.5 m radius clear of above-ground
footprints, walls and water. The disk test covers diagonal landcover cells,
known sea and unavailable ground across tile boundaries. The selector reads
one layer of neighbouring owner tiles for footprints that cross tile edges.
Bridges and tunnels are excluded because walking follows the ground surface.
The view faces along the street or towards the search result or landmark.

An exact arrival preserves the requested easting and northing. Dry ground
uses the original capsule-clearance check. An unsafe exact arrival retains
its coordinates in the air. A flying game-hook teleport preserves its
orientation and altitude where clear, and can rise above overlapping roof
volumes. Find a place always requests a walking landing, including when
selected from flight. The loading status stays visible while selecting a
pose or waiting for the landing L0 to be visible. A cross-tile snap retargets
W68's startup queue and keeps the original timer. Walking now checks each
substep across the capsule's elevation change and rejects unresolved or
oversized building collision corrections.

### Interfaces

```js
__game.teleport(lat, lon, { exact = false, mode, h } = {})
  // false on invalid admission, otherwise Promise<boolean> for pose resolution
  // mode can be 'walk' or 'fly'; omitting it keeps flight for a flying player
  // h is an optional absolute flight altitude in metres, defaulting to player.h
  // Exact mode preserves the requested horizontal coordinates.
findTeleportSpot(target, tiles, { exact = false, landmark, flightHeight, faceTarget = false } = {})
  // -> { e, n, h, mode, yaw?, pitch?, surface }
  // A finite flightHeight selects flight and checks the requested altitude.
CollisionWorld.prototype.dryDisk(zone, e, n, radius) // -> boolean
CollisionWorld.prototype.clearFlightHeight(zone, e, n, height, radius = 0.1) // -> number
World.prototype.retargetSpawn(e, n) // -> void
```

### Verification and measurements

```powershell
node --test --test-concurrency=1 test/engine/ test/server/ test/workers/ test/engine/streaming.test.js test/server/tile-cache.test.js
node client/engine/measure-arrival.mjs data/tiles-v6 3 78438ca
node client/engine/measure-arrival.mjs data/tiles-v6 3
```

All 85 focused tests passed on Node 24.19.0. The v5 and v6 walking tests
sprinted from the Alfama and Funchal arrivals in 16 directions for 180
fixed steps per direction on both bakes. All 11,520 poses kept the capsule
out of the building volumes. Each bake produced 1,219 wall contacts in
Alfama and 1,899 in Funchal. The synthetic and integration cases cover a
blocked alley, the nearer sidewalk, exact and flying arrivals, stacked
roof volumes, diagonal raster water across a seam, place-selection routing,
superseding requests, L0 retargeting and the loading status.

The whole suite ran once with 55 explicit `index.js`, `*.test.js` and
`*.test.mjs` entry points at concurrency 1. It reported 1,418 passes,
37 failures and one skip in 152.09 s. The failures were outside W81:
33 Sul models or plugin checks failed at `materials.js:71` when calling
`setHex`; the general landmark placement audit saw 547 entries against
572 expected; the bake waterfront and DEM cliff-cut tests each failed
one check; and the ground suite failed the tidal colour continuity check.
The Copernicus fixture skipped because the raw TIFFs were unavailable.

The replay uses Windows, a Ryzen 7 7800X3D, six workers, Ultra quality and
the v6 tiles. It passes 15:00 to the builders. Each streaming cell is the
median of three fresh worlds on a loopback server. The reference loads
the pre-W81 engine sources from `78438ca` with the same worker builders.
The first scene milestone requires the resolved pose, visible terrain
buffers in its occupied L0 and a visible building batch in the nearest
nine L0 selections. The pose column includes HTTP and decode. The isolated
snap column times the selector on predecoded tiles over 60 samples after 10
warmups. It includes footprint indexing. The machine was shared with other
wave workers. The replay covers CPU geometry and streaming. It uses a canvas
adapter and excludes Three.js mounting, buffer upload, rasterisation and
WebGL frame time.

| Site | Snap median / p95 before → after (ms) | Pose before → after (ms) | First scene before → after (s) | Nine nearest L0 before → after (s) | All 64 L0 before → after (s) |
|---|---:|---:|---:|---:|---:|
| Funchal | 1.70 / 3.32 → 1.58 / 2.69 | 44.48 → 38.35 | 1.25 → 1.11 | 1.25 → 1.11 | 1.25 → 1.11 |
| Ribeira | 4.70 / 5.51 → 3.67 / 4.58 | 39.93 → 40.16 | 1.77 → 1.49 | 1.78 → 1.50 | 2.63 → 2.25 |
| Belém | 17.45 / 19.18 → 5.99 / 8.92 | 37.20 → 28.45 | 1.11 → 0.99 | 1.11 → 0.99 | 2.23 → 2.07 |
| Évora | 2.21 / 3.25 → 1.35 / 2.67 | 27.41 → 32.95 | 0.97 → 1.06 | 0.97 → 1.06 | 1.56 → 1.66 |
| Alfama | 2.61 / 3.62 → 2.45 / 3.76 | | | | |

W68 measured 2.84 s for the Ribeira's first nine and 4.34 s for all 64 on
v4, and the architect measured 1.0 s and 15.9 s in the v5 browser. Those
runs used different bakes, loads and render overhead. The paired v6 replay
is the direct CPU comparison. The selector stayed on the main thread.
Street and square sampling uses approximately 1 m along streets and 2 m
across square interiors. Clearance is exact for the sampled footprints
and known occupancy. The choice depends on the baked resolution and the
owner-tile halo.

### Integration requests

Run the browser replay on a host where the isolated QA helper can initialise.
`node tools/qa/browser-selfcheck.mjs` stopped at `Win32_Process: Access denied`
before launching a browser here. Browser pixels and first-frame timing
remain unverified.

Use the v6 client at `/?manual=1`, Ultra quality, 21 June 2026 at 15:00
local time. Disable the HTTP cache for cold runs and use a fresh session
for each site. For the walking check, call the hook with `{ mode: 'walk' }`,
allow the pose to settle and keep the first-person camera. The following
values are the v6 walking poses for the game hook. Height is ground contact, with
the walking eye 1.68 m above it. For a control view at the original anchor
use `{ exact: true, mode: 'walk' }` and check its projected coordinates.

| Site | Requested latitude, longitude | Camera mode | h (m) | Yaw (rad) | Pitch (rad) |
|---|---|---|---:|---:|---:|
| Funchal old town | 32.6478, -16.9084 | walk | 15.85 | -1.374 | 0.000 |
| Ribeira | 41.14048, -8.61342 | walk | 4.00 | -0.077 | 0.068 |
| Belém | 38.69708, -9.20790 | walk | 5.81 | -2.705 | -0.076 |
| Évora | 38.57244, -7.90735 | walk | 310.02 | preserve starting yaw | 0.000 |
| Alfama stairs | 38.7122, -9.1299 | walk | 50.77 | -2.297 | 0.000 |

The Funchal walking arrival is at `32.6477393292, -16.9083856192`, 6.86 m
from the request. The exact control holds the original coordinates and
uses fly mode at 99.28 m. For the local roof-only check, set yaw and pitch
to zero, then call `teleport(32.6478157704, -16.9084591940,
{ exact: true, mode: 'fly', h: 29.84 })`. Expect the same location and
31.34 m altitude, 0.50 m above the local roof. Select a nearby result in
Find a place from that pose and verify the mode returns to Walk.

For the wall check, repeat the walking arrivals. Set yaw to `Math.PI / 4`
at Funchal and `-Math.PI / 4` at Alfama, with pitch zero. Hold forward and
sprint for 180 steps at 1/60 s. The v6 Node reference stops or slides against
the adjacent wall at 1.85 m and 2.46 m net displacement respectively.

For timing, start the hook and `performance.now()` together. Advance
`__game.step(1, 0)` about every 16 ms. Record elapsed time after the first
draw with a resolved pose and non-null
`__game.stats().startup.firstVisibleL0Ms`; confirm terrain and buildings in
the viewport. The loading status should remain visible during the gap.
For Évora use yaw 0 before teleporting to make the view repeatable.

### Enum requests

None.

## Wave 20 (W137)

The L0 base worker plans synthetic infill from the same styled tile and
options that it passes to the building builder. It sets `opts.infillPlan`
for W139's builder and packs the same house rings, bases and tops into the
shared collider coordinate buffer. Synthetic records carry `synthetic: true`.
The base payload includes mapped outline buildings. The walking, driving and
audio consumers use the same payload. Tile extensions carry no second
plan or collider buffer.

Teleport uses cached L0 colliders when available and uses the same building
input and infill planner on nearby decoded tiles on a cold arrival. The
decoded tiles still provide streets, plazas and water. A blocked target
first searches mapped walkable surfaces within 60 m. It takes the closest
clear sample and faces along the street in the direction with greater
immediate clearance. The search can extend to the existing 150 m fallback
when the first pass finds no landing. Walk arrivals require a 1.5 m clear
disk. Exact and flight options preserve their existing horizontal intent
and clear the new volumes.

### Interfaces

```js
buildingColliders(tile, { includeOutlines = false, infillPlan = [] } = {}) // -> Collider[]
// Collider: { ring, holes, bounds, baseZ, topZ, synthetic?: true }
findTeleportSpot(target, tiles, {
  exact = false, landmark, flightHeight, faceTarget = false, buildingRequest, styleRuralBuildings,
} = {}) // -> { e, n, h, mode, yaw?, pitch?, surface }
// A decoded tile may carry colliders from its L0 payload.
// buildingRequest may supply quality, time, pluginIds, landmarkIds, neighbours and landmarkFootprints.
buildTilePayload(request, tile, modules, signal?, timings?) // -> Promise<TilePayload>
// request.neighbours and request.landmarkFootprints are optional building planner inputs.
// Profiled L0 builds record build.infill and build.colliders in milliseconds.
```

### Worker measurements

Node v24.19.0, L0 v8, High quality, 15:00, base payload with the Ground,
Buildings, Landscape and Ocean CPU stages. The paired run compared the
worker from `880206c` with W137 using the same installed builders, including
W139's `infillPlan` handoff. Each side ran 10 warmups and 40 measured builds
with alternating order. Times exclude initial regional preparation, file
reads and decoding, textures, transfer and GPU work. Packed bytes count the
shared coordinate buffer, including holes. Each four-corner synthetic ring
adds 32 bytes. Other work was active on the host.

| v8 L0 tile | Worker p50 / p95 before → after (ms) | Colliders before → after | Packed bytes before → after |
|---|---:|---:|---:|
| Monsanto `0/0/169/81` | 9.461 / 12.988 → 9.245 / 12.302 | 17 → 182 | 696 → 5,976 |
| Piódão `0/0/51/121` | 8.834 / 11.392 → 8.807 / 10.624 | 29 → 110 | 1,096 → 3,688 |

The infill planning p50 / p95 was 3.466 / 4.790 ms at Monsanto and
2.733 / 3.815 ms at Piódão. Packing p50 / p95 was 0.016 / 0.024 →
0.089 / 0.139 ms and 0.017 / 0.041 → 0.048 / 0.091 ms, respectively.

### Verification

```powershell
node --test --test-concurrency=1 test/engine/ test/workers/ test/engine/villages.test.js test/engine/streaming.test.js
```

All 70 focused tests passed. The Monsanto fixture checked identical plans
with neighbour and landmark exclusions, equal rendered buffers, packed ring
and height parity, and 360 walking steps against a synthetic house. The
teleport checks include warm and cold collision, wall heading, v5/v6
sprinting replays and the v8 Funchal reproduction. A separate packed L0
replay landed at the same Funchal pedestrian position on v5, v6, v7 and v8
with a dry 1.5 m clear disk on each bake.

The full serial suite took 384.01 s, with 1,866 passes, zero failures and
two skips for unavailable raw Copernicus TIFFs. The focused run was repeated
after the final cached-sea guard. The serial run used explicit entries to
avoid discovery over the national tile files.

```powershell
$suiteFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suiteFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suiteFiles
```

Three v8 collision probes start inside a collider. Measured clearances are
the distance to the nearest packed footprint boundary. The selector also
checks mapped walls and a dry landcover disk.

| Site | Requested lat, lon | Offset (m) | Footprint clearance (m) | Landing |
|---|---|---:|---:|---|
| Monsanto | 40.0384757246, −7.1149456810 | 7.527 | 1.501 | Sidewalk |
| Piódão | 40.2292232156, −7.8242697761 | 7.192 | 1.949 | Pedestrian lane |
| Funchal | 32.6478000000, −16.9084000000 | 6.862 | 1.769 | Pedestrian lane |

### Integration requests

Replay the [three landing cameras](../../tools/qa/cameras/wave20-W137.json)
on v8 at High quality. The file meets the complete QA schema and stores the
resolved coordinates because capture uses exact teleports. Its walk heights
are ground contact in metres ASL, so the engine puts the eye 1.68 m higher.
To exercise the snap itself at 15:00 on 21 June 2026 in clear Nortada weather,
call `await __game.teleport(lat, lon, { mode: 'walk' })` with the request
coordinates above and step until the landing L0 is visible. The browser
capture remains a host check under the Wave 5 browser rule.

Architect change at integration: the payload colliders exclude outline
buildings again, so walking, driving and audio keep using building parts
(an outline can span arcades and passages). Teleport adds the outlines of
nearby tiles to its own collision world, so a spawn still avoids them.
The following note described W137's original version: an outline with
detailed building parts contributed its whole volume to movement and audio. Genuine gaps between its parts can have more
conservative collision. Production tile jobs still use local footprint
inputs. Neighbor and landmark footprint options are forwarded when supplied.
Mapped roads and plazas are sampled at the existing metre-scale resolution.

### Enum requests

None.

## Wave 21 (W146)

The arrival queue dispatches the occupied L0 before the nearby L1 placeholders.
The L0 remains eligible after the five-second neighbourhood arrival budget while
the camera is still in that tile. Visibility still requires complete sibling
coverage. A missing tile with only the fallback sea plane consumes one quarter
of a tile's admission and backpressure allowance. Sea payloads with coastal
plugin data consume the full allowance. The wall-clock admission budget still
applies in live frames.

Fine worker requests start the address-only coast and waterfront reads during
the tile fetch. After decoding, the existing prepare hooks supply the full
coast, waterfront, lake and coastal survey coverage. Terrain resolution, infill,
building meshes and L2 massing can run while those hooks are pending. Ground and
the plugin builders wait for preparation. The worker preserves mesh order,
colliders, plugin data and the separate detail extension protocol. Missing coarse
tiles use the fallback plane without importing those builders or reading shards.

### Interfaces and reproduction

```js
replayTeleport(camera, { createWorker, quality?, count?, cadence?, timeout?,
  now?, wait?, mock?, pluginIds?, hash? }) // Promise<ReplayResult>
pool.queued // number of sorted jobs waiting for a worker
buildTilePayload(request, tile, modules, signal?, timings?, regionalReady?)
  // Promise<TilePayload>; regionalReady is an optional () => Promise<void>
```

In the profiled worker, `prepare.<plugin>` is each asynchronous hook's elapsed
time and `prepare.wait` is the part still on the critical path when a consumer
needs the data. The replay emits one JSON line per visit with phase count,
aggregate milliseconds and percentiles, HTTP regional index and shard counts,
wait times, status and byte totals, dispatch order, cancellations, queue depth
and mounted and visible tile counts. Timings across concurrent jobs overlap.

```powershell
node client/engine/measure-island-streaming.mjs --tiles data/tiles-v8
node client/engine/measure-island-streaming.mjs --tiles data/tiles-v8 --load
node client/engine/measure-island-streaming.mjs --cadence 120 --load --hash cabo-girao madeira-calheta-poios-near lisbon
```

The replay uses cold Node workers, the production World and scheduler,
an ephemeral loopback game server, the real v8 tiles and worker builders.
`--load` runs a separate process with two CPU-bound threads. The canvas
adapter runs bitmap pixel and vector-command generation and transfers the
pixel buffer. Native canvas rasterisation, scene plugin hooks, native landmark
models, GPU uploads and drawing require the integrated browser. The adapter
streams procedural fallback geometry for the baked landmark footprints.

### Measurements

Node 24.19.0, Windows, Ryzen 7 7800X3D, six workers, High, v8, 30 ms between
manual updates. Two fresh streams per configuration, with the original engine
and worker from `5e9cc08` loaded against the shared checkout for comparison.
The host was also shared with other sessions. Each entry is the midpoint of
the two measured visits, in seconds.

| Site | Occupied L0 admitted, no added load | Visible land L0, no added load | Idle, no added load | Occupied L0 admitted, two added CPU threads | Visible land L0, two added CPU threads | Idle, two added CPU threads |
|---|---:|---:|---:|---:|---:|---:|
| Cabo Girão offshore camera | 0.28 → 0.26 (sea) | 1.53 → 1.43 | 2.78 → 2.31 | 0.30 → 0.30 (sea) | 1.58 → 1.63 | 2.89 → 2.49 |
| Calheta | 0.76 → 0.77 | 1.54 → 1.60 | 2.66 → 2.42 | 1.00 → 1.53 | 2.07 → 2.45 | 3.24 → 3.48 |
| Funchal | 0.91 → 0.92 | 2.59 → 2.62 | 4.83 → 4.24 | 1.10 → 0.89 | 2.87 → 3.66 | 5.04 → 5.81 |
| Sete Cidades | 0.63 → 0.51 | 1.70 → 1.47 | 3.42 → 2.72 | 0.55 → 0.78 | 1.68 → 1.99 | 3.46 → 3.43 |
| Lisbon | 0.85 → 0.73 | 2.28 → 2.24 | 4.74 → 4.59 | 1.14 → 1.14 | 3.15 → 3.45 | 6.05 → 7.41 |
| Cabo Girão land control | 0.92 → 1.02 | 1.80 → 2.16 | 3.12 → 2.93 | 0.93 → 1.08 | 1.92 → 1.89 | 3.14 → 2.90 |

The Cabo Girão tour pose is over absent tile `1/0/-38/-45`. An occupied
**land** L0 cannot appear in that view. The harness therefore reports the
first visible land L0 in the view and also replays an exact land position
at `(32.6542, -17.005)` in `1/0/-38/-43`. With added load, the slowest
candidate visit across those two Cabo Girão positions and Calheta reached a
visible land L0 in 2.91 s and settled in 3.95 s, within the 8 s and 25 s
headless targets.

In the slowest loaded Lisbon candidate visit, idle reached 9.66 s and
aggregate tile fetch time increased to 14.03 s from 4.19 s in the other
candidate visit. Two more paired Lisbon visits gave idle times of
6.11 → 5.93 s and 5.78 → 5.64 s. The median of all four loaded Lisbon
visits per version was 5.95 → 5.79 s. The 120 ms paced replay exercises
admission pressure with two extra CPU threads and payload hashing enabled.
Idle was 8.59 → 6.08 s at Cabo Girão, 8.00 → 6.47 s at Calheta and
11.44 → 11.00 s at Lisbon. First visible land L0 was 3.13 → 2.93 s,
3.37 → 3.25 s and 4.36 → 4.63 s respectively. This cadence is a CPU-side
simulation of slower frames.

A separate Ultra visit with two additional CPU threads reached visible
land and idle in 1.51 / 3.07 s at Cabo Girão offshore, 1.72 / 3.29 s at
Calheta and 1.60 / 3.35 s at the Cabo Girão land control.

| Site | Mounted L0/L1/L2/L3 | Visible L0/L1/L2/L3 at idle | 404 sea L0/L1/L2/L3 | Peak queue, no added load | Loads / cancellations |
|---|---|---|---|---:|---:|
| Cabo Girão | 32/64/48/30 | 32/62/44/27 | 19/35/31/22 | 108 → 106 | 199 / 0 |
| Calheta | 32/64/32/27 | 32/62/28/25 | 14/28/15/19 | 68 → 68 | 178 / 0 |
| Funchal | 64/64/64/31 | 64/60/60/27 | 15/30/39/23 | 165 → 153 | 268 / 0 |
| Sete Cidades | 32/64/64/32 | 32/62/60/28 | 0/11/52/24 | 102 → 89 | 236 / 0 |
| Lisbon | 32/64/64/30 | 32/62/60/26 | 0/0/16/10 | 154 → 154 | 236 / 0 |
| Cabo Girão land control | 16/48/48/30 | 16/47/45/27 | 3/19/31/22 | 98 → 85 | 167 / 0 |

The omitted sea ring explains 107 of the 174 base admissions at Cabo
Girão and 76 of 155 at Calheta. Existing land payloads spent most builder
time in Ground terrain and bitmap work, Ocean and, at Funchal and Lisbon,
Buildings. Six new workers fetched copies of the shared indexes. The fixed
poses issued zero cancels. In the 30 ms visits without added load, the
remaining preparation wait fell from 943 to 683 aggregate ms at Cabo
Girão and 1,056 to 686 ms at Calheta. Lisbon fell from 1,138 to 736 ms.
This compares the original blocking `prepare` with the candidate's
`prepare.wait`.

Aggregate worker stage milliseconds for the candidate, averaged across
the two visits without additional CPU load.

| Stage | Cabo Girão | Calheta | Funchal | Sete Cidades | Lisbon | Cabo Girão land |
|---|---:|---:|---:|---:|---:|---:|
| fetch | 2,862 | 2,480 | 3,870 | 3,414 | 3,538 | 2,685 |
| decode | 174 | 160 | 302 | 144 | 427 | 231 |
| imports | 674 | 824 | 820 | 699 | 725 | 1,038 |
| prepare | 2,203 | 1,966 | 3,841 | 1,561 | 4,246 | 2,964 |
| prepare.ocean | 1,815 | 1,447 | 3,146 | 929 | 3,800 | 2,517 |
| prepare.landscape | 1,850 | 1,666 | 3,511 | 1,295 | 3,611 | 2,549 |
| prepare.wait | 683 | 686 | 710 | 714 | 736 | 759 |
| build.rural | 13 | 10 | 15 | 9 | 26 | 15 |
| build.infill | 294 | 265 | 375 | 146 | 4 | 322 |
| build.terrainResolution | 14 | 20 | 44 | 10 | 13 | 20 |
| build.buildings | 981 | 650 | 2,083 | 333 | 2,711 | 1,465 |
| build.blocks | 96 | 106 | 171 | 60 | 355 | 174 |
| build.terrain | 1,402 | 920 | 3,083 | 1,740 | 4,576 | 2,236 |
| build.roads | 198 | 217 | 1,025 | 128 | 1,217 | 250 |
| build.areas | 37 | 56 | 384 | 29 | 660 | 43 |
| build.water | 265 | 332 | 455 | 557 | 323 | 383 |
| build.props | 380 | 500 | 781 | 630 | 460 | 593 |
| build.ocean | 1,061 | 1,394 | 1,922 | 1,344 | 2,212 | 1,636 |
| build.landscape | 362 | 771 | 1,194 | 703 | 726 | 557 |
| build.decor | 53 | 102 | 783 | 45 | 1,249 | 77 |
| build.heritage | 131 | 76 | 224 | 58 | 484 | 164 |
| build.events | 4 | 10 | 127 | 6 | 283 | 7 |
| build.life | 21 | 37 | 299 | 18 | 344 | 35 |
| build.characters | 1 | 2 | 5 | 2 | 6 | 1 |
| build.audio | 54 | 50 | 107 | 48 | 141 | 68 |
| build.landmarks-norte | 1 | 1 | 2 | 1 | 3 | 1 |
| build.lakeFloor | 1 | 1 | 1 | 39 | 1 | 3 |
| build.texture | 1,616 | 2,125 | 3,659 | 1,774 | 2,720 | 2,323 |
| build.colliders | 10 | 11 | 31 | 7 | 39 | 12 |
| merge | 24 | 14 | 28 | 15 | 23 | 17 |
| bounds | 90 | 85 | 144 | 51 | 238 | 89 |
| transfer.list | 8 | 9 | 34 | 9 | 39 | 8 |
| transfer.delivery | 42 | 77 | 148 | 58 | 205 | 80 |

Regional HTTP requests and aggregate request wait in ms, including the
dataset index. Entries are `requests/ms` before → after, with no added
load. Requests for independent shards can overlap, so their sum can
increase even when the tile's preparation barrier gets shorter.

| Site | Coast | Lakes | Waterfront | Coastal survey |
|---|---:|---:|---:|---:|
| Cabo Girão | 106/1715 → 109/1749 | 6/85 → 6/88 | 30/363 → 30/513 | 44/454 → 45/586 |
| Calheta | 118/2082 → 119/2478 | 6/110 → 6/193 | 40/551 → 42/1424 | 50/625 → 53/768 |
| Funchal | 117/2086 → 117/2474 | 6/78 → 6/339 | 33/454 → 33/1074 | 42/511 → 43/766 |
| Sete Cidades | 109/1406 → 114/1613 | 22/247 → 23/314 | 28/350 → 29/440 | 68/852 → 71/794 |
| Lisbon | 249/4691 → 240/5396 | 6/99 → 6/679 | 42/488 → 39/525 | 22/239 → 22/857 |
| Cabo Girão land control | 112/2202 → 114/3696 | 6/99 → 6/251 | 29/368 → 28/1239 | 45/459 → 44/616 |

### Verification

The 120 ms paired replay matched 613 of 613 payload checksums across Cabo
Girão, Calheta and Lisbon, with no tile or stage missing. Checksums cover
the JavaScript values and exact typed-array bytes, independently of V8's
representation of boxed numbers. Both versions ran with the same quality
and tile bake. The focused fixture checks the first dispatch, eventual
visibility, idle and deep equality of the base and extension payloads.
The remaining tests cover a result that arrives after the startup window,
a camera crossing the occupied boundary, weighted sea admission, worker
backpressure and the Ground/Buildings preparation barrier.

The focused engine and worker suite passed all 74 tests in 2.18 s,
including the teleport and village fixtures.

```powershell
node --test --test-concurrency=1 test/engine/index.js test/engine/streaming.test.js test/engine/island-streaming.test.js test/engine/villages.test.js test/workers/index.js
```

The whole serial suite recorded 1,892 passes, two skips for unavailable
Copernicus TIFFs and five failure entries in 464.82 s. The failures were
the four v7 waterfront CPU p95 cases and their parent. Ribeira recorded
39.00 ms, Ribeira das Naus 33.83 ms, Cais do Sodré 31.33 ms and Aveiro
33.83 ms against the 30 ms limit. The engine and worker checks passed.
Independent High runs on v5, v6 and v7 at Calheta verified visible
land and idle in 2.28, 2.17 and 2.22 s respectively.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

### Integration requests

The four 35-second camera records are in
[`client/engine/wave21-W146.json`](wave21-W146.json) because the Wave 21
ownership table restricts W146 to engine and worker paths. The file passed
`validateCameras(shots, { complete: true })` and can be passed directly
to the tour runner.

```powershell
node tools/qa/tour.mjs http://localhost:8080 client/engine/wave21-W146.json logs/qa/wave21-W146
```

Run the integrated renderer check on the host through the Wave 5 isolated
browser launcher. Compare idle times at the same preset and verify visible
land before capture. The CPU replay does not establish a browser deadline
under arbitrary shared desktop load.

### Enum requests

None.

## Wave 22 (W147)

Incoming base and extension geometry stays off-scene until its material programs are ready. The LOD planner retains the preceding coverage during the wait.
See [Render NOTES](../render/NOTES.md#wave-22-w147) for interfaces and validation.

### Integration requests

See Render NOTES.

### Enum requests

None.

## Wave 24 (W152)

The L0 building worker uses the rendered arcade plans for collision. A lower
prism follows the recessed footprint, one prism represents each pier, and the
original footprint begins again at the arcade ceiling. The worker transfers
prism contours in one Float32 buffer. Audio reads the `baseZ` and
`topZ` ranges directly. The arcade opening is rectangular in collision below
the ceiling. The curved masonry above the spring line is a visual detail.

Driving uses the original footprint down to ground level. Changing from walk
to drive checks the vehicle footprint and relocates it to a clear ground pose
when necessary. Cold teleport prepares the same building input and arcade
plans as the worker using the decoded tiles. It gives a clear requested arcade
target the same 0.42 m disk clearance as exact teleport and checks the full
1.8 m walking volume. An enclosing outline can be disregarded for that test
because the test still checks the building parts, piers and rear wall.

Giraldo uses its existing mapped Arcadas and plaza frontage. The Guimarães
sobrados keep their existing site and frontage rule at every quality preset.
In Porto and other Alentejo squares, the renderer opens architectural arcade
frontages where an aligned baked footway provides evidence of a passage.
Named arcade paths and sunken non-tunnel pedestrian links are the available
baked cues. The v8 Ribeira match is on Rua da Lada, where the v4 source
includes ways 459641950, 459834381 and 1383663816 tagged `covered=arcade`.
Decorative arches model closed frontages where the baked links give insufficient
evidence of a passage.

### Interfaces

```js
planBuildingArcades(tile, { detail?, quality?, neighbours?, infillPlan? } = {})
  // Map<Building['ring'], { fronts, ring, holes, groundRing, baseZ, topZ }>
// Each frontage provides a, b, ux, uy, len, edgeIndex, back, depth, ceiling,
// bays, span, pier, rise, spring, reveal, piers: Array<[left, right]>, and kind.
buildBuildings(tile, { onArcades?: (building, plan) => void, ...opts })
buildingColliders(tile, { includeOutlines = false, infillPlan = [], arcadePlans } = {})
packedColliders(tile, infillPlan?, arcadePlans?)
CollisionWorld.collide(zone, e, n, radius, feet = -Infinity, head = Infinity, vehicle = false)
CollisionWorld.underArcade(zone, e, n, head)
World.collideCircle(e, n, radius, feet, head, vehicle?)
World.spawn(e, n, radius, vehicle?)
```

`vehicleBaseZ` is optional on the upper prism and applies to vehicle contact.
Callers using the fallback building renderer can omit the plan and use bare
footprints. A successful nearby teleport whose target is clear within an arcade
reports `surface: 'arcade'`.

### Measurements

The Node v24.19.0 benchmark uses High and v8. The replay cameras use
21 June 2026 at 15:00 in Évora, 14:30 in Guimarães and 12:30 in Porto. The
packed-collider benchmark reads a 3 × 3 tile window and its centre tile
in isolation. It runs the original packing and collider
implementation from 934ca7c and the current implementation in the same process,
with identical decoded tiles and infill. Current plans are collected during the
visual build, as in the worker. After 120 warm-ups, 200 samples alternate order
and average eight operations per tile. The count measures individual prisms.

| Site | Window prisms | Window p50 (ms/tile) | Window p95 (ms/tile) | Centre prisms | Centre p95 (ms) |
|---|---:|---:|---:|---:|---:|
| Giraldo, 0/0/38/-238 | 6,479 → 6,544 | 0.1372 → 0.1235 | 0.1807 → 0.1525 | 1,075 → 1,140 | 0.2310 → 0.2373 |
| Oliveira, 0/0/-27/384 | 905 → 984 | 0.0188 → 0.0187 | 0.0251 → 0.0251 | 209 → 248 | 0.0527 → 0.0605 |
| Ribeira, 0/0/-79/319 | 5,459 → 5,466 | 0.1202 → 0.1092 | 0.1483 → 0.1369 | 565 → 572 | 0.1643 → 0.1400 |

The three windows meet the 10% count and timing target. The central Oliveira
tile contains seven sobrado plans and exceeds 10% on both prism count
(+18.7%) and isolated p95 (+14.8%, or 0.0078 ms). Cold plan reconstruction
measured 0.474, 0.973 and 0.621 ms/tile p95 in the same windows, respectively.
Packed coordinate totals rose by 2,584, 3,160 and 264 bytes.

### Verification

```powershell
node --test --test-concurrency=1 test/engine/arcades.test.js test/buildings/wave23.test.js test/workers/index.js
node --test --test-concurrency=1
```

All 18 focused tests passed on the final code in 1.073 s. They cover rendered
edges and pier intervals, walking into, along and out of a Giraldo gallery,
physical stops, vehicle exclusion, cold and transferred-worker spawn parity,
audio rays and the three real v8 poses. A read-only replay on v5, v6, v7 and
v8 confirmed all 12 exact walking landings and all 12 eye-level free-camera
heights. The full serial suite recorded 2,096 passes, zero failures and two
skips in 1,364.041 s.

### Integration requests

Replay [the three interior cameras](../../tools/qa/cameras/wave24-W152.json)
in High with v8 using the Wave 5 browser rule. The static cameras use fly mode
to set eye altitude explicitly. To test walking in the browser, call
`__game.teleport(lat, lon, { exact: true, mode: 'walk' })` with the same
coordinates and use the movement controls. Browser rendering and frame rates
still need an integrated run on the host.

### Enum requests

None.

## Wave 27 (W161)

Cold teleport uses the same urban infill neighbourhood as the base
worker. The lookup shares decoded reads across the teleport window and
uses the cached colliders where the world already has a tile. The
[worker notes](../workers/NOTES.md#wave-27-w161) describe the read scope,
edge fallback, collision checks and measured costs.

### Integration requests

See the linked worker notes for the camera replay.

### Enum requests

None.

## Wave 30 (W298)

### Tile recovery

The pool sets an 8,000 ms wall deadline when it dispatches a tile. The
deadline covers cold imports, fetch, decode, regional preparation, an
urban plan when requested, geometry and result transfer. It is over
26 times the slowest isolated Rocha L0/L1 replay (297 ms), permits the
existing 3 s urban neighbour-read budget, and leaves 4 s of the 20 s
target after two full job deadlines. A silent worker is terminated even
after cancellation. A current job that times out, throws or reports a
failure is logged once with its tile key and phase. A fresh worker
gets one retry without a shared urban plan. A timed-out plan releases
its waiting siblings so ordinary per-tile jobs can proceed. Stale
replies dispose their transferred bitmaps.

After the second failure World removes the request from the current
visit. A failed base cell is missing. Other siblings can refine, and
the planner can still request descendants of a failed coarse tile.
An extension failure keeps the visible base. A new spawn, zone or
quality can request the tile again. When a landing tile fails, the
HUD reports unavailable ground in walk or drive and clears the
loading message in flight.

World also bounds its separate wait for GPU programs. If a staged
tile has waited 5,000 ms, World releases the staging queue and admits
subsequent tiles without waiting on program promises for the rest of
that visit. A shared unfinished program may affect many tiles, so
giving each group a separate delay can still block a useful view.
The existing per-mesh render gate continues to skip draws with
unready programs. Late promise callbacks use a key and ticket so
they cannot re-admit or retain released geometry. Normal preparation
still waits for shaders and uses the existing admission budgets.

```js
new TilePool(count, createWorker, receive, { jobTimeoutMs: 8000, warn: console.warn })
// After the single retry: receive(request, { type: 'error', message, reported: true })
new World({ ...options, programWaitMs: 5000 })
planTiles(roots, hasTile, previous, missing)
// World.stats() adds preparing, buffered and startup?.groundUnavailable.
```

The snippet shows the defaults for the optional timeouts and logger.
`previous` and `missing` default to an empty `Map` and `Set`.

### Rocha replay and diagnosis

The High pose `rocha-air` in `tools/qa/cameras/stall-w43.json` is at
37.09584517 N, 8.38493884 W, h 78 m ASL, yaw 1.3992, pitch −0.4218,
15:00 local on 21 June 2026 in `clear_nortada`. The replay reads v10
gzip tiles and regional JSON directly. It runs the production tile
worker and the pool in Node 24.19.0, with a Canvas 2D stand-in and no
WebGL. All 96 selected fine addresses completed within their deadline.
Fifty-three returned land and 43 returned sea, including the absent
`0/0/-44/-559` and `0/0/-43/-559`. The only selected address in an
urban neighbourhood was `0/0/-41/-557`. It completed its isolated
ordinary build in 297 ms. The real six-slot stream used the urban
scope and finished without a failure. The normal candidate replay
showed land L0 at 2.02 s and settled at 2.75 s, with 20 visible land
L0 and 191 distinct addresses requested. The evidence did not
identify a defective tile or a pathological CPU builder.

A program-preparation promise that stays pending reproduces the
coarse-only view and frozen queue on `7869ff2`. Under fault injection
at the same pose, the baseline still had 0 visible land L0 and 109
pending (98 queued) at 7.00 s. With the new admission deadline, the
same injected stall produced its first visible land L0 at 8.22 s
and settled with 20 visible land L0 and no pending requests at
8.41 s. This isolates an engine backpressure deadlock. The browser
report had ten outstanding items outside the worker queue (28
pending minus 18 queued). A maximum of six could occupy worker
slots, so at least four were buffered replies or staged tiles. Since
the probe continued stepping and the admission queue drains at least
one reply per update, the stable counts implicate staging. The
counters cannot identify the original program or rule out an
additional browser-specific worker delay. Native Canvas rasterization,
HTTP timing, and GPU readiness are outside the CPU replay. In pinned Three.js r170,
`compileAsync` polls program readiness without a deadline. An upstream
fix also documents a pending promise when a tracked material loses
its program during polling. The project's compiler uses separate
material aliases, so matching that case would require evidence that
the tracked alias lost its program. [Three.js r170 source](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js#L987-L1042),
[upstream disposed-material reproduction](https://github.com/mrdoob/three.js/pull/34378).

```powershell
node test/engine/replay-rocha.mjs data/tiles-v10 --fine
node test/engine/replay-rocha.mjs data/tiles-v10 --stall-stage --baseline=7869ff2
node test/engine/replay-rocha.mjs data/tiles-v10 --baseline=7869ff2 --benchmark
node --test --test-concurrency=1 'test/engine/*.js' 'test/workers/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Benchmarks and tests

The focused Engine and Workers run passed all 156 checks in
106.525 s. Fault tests cover a silent urban leader, progress on
another slot, a cancelled job that never replies, worker errors,
terminal base and extension failures, a frozen program wait and
the HUD's unavailable-ground state.

The first-build replay used High v10 base tiles, with 24 alternating
pairs per site after eight warm-up pairs, measured under desktop load.
Both implementations used the same worker, with warmed modules and
regional data and no decoded tile visit cache. The numbers cover
dispatch, file read, decode, build and result transfer. The reference
is `7869ff2`. The paired after/before median stayed within +5% at all
three controls.

| Site | Baseline wall p50 (ms) | Candidate wall p50 (ms) | Paired median ratio |
|---|---:|---:|---:|
| Rocha `0/0/-44/-558` | 166.94 | 169.75 | 1.041 |
| Ribeira `0/0/-79/319` | 158.33 | 151.23 | 1.006 |
| Baixa `0/0/-172/-207` | 301.75 | 267.82 | 0.936 |

An initial run used a separate fresh thread for each arm, warmed
by one adjacent job. Its 12-pair ratios were 0.970, 1.069 and 1.055
respectively. That run includes differences in import/JIT and cache
warm-up between threads. The shared-worker comparison keeps those
conditions common while each tile is still freshly decoded and built.

Both isolated v7 waterfront runs passed all seven tests in 161.508 s
and 159.067 s. The provided benchmark alternates 396 builds per
variant and site against `a7d71b8`. Times are under desktop load.

| Site | Wall p50 ratio, isolated 1 / isolated 2 / full | CPU ratio, isolated 1 / isolated 2 / full | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.035 / 1.006 / 1.052 | 1.030 / 1.028 / 1.004 | 41.67 / 44.33 / 49.50 |
| Ribeira das Naus | 1.023 / 0.980 / 0.985 | 1.016 / 0.993 / 1.017 | 39.00 / 34.00 / 39.00 |
| Cais do Sodré | 0.966 / 1.013 / 1.029 | 1.003 / 1.029 / 1.017 | 41.67 / 39.17 / 44.33 |
| Gaia | 1.025 / 1.011 / 0.901 | 0.981 / 0.970 / 0.960 | 23.33 / 20.83 / 23.33 |
| Aveiro | 0.979 / 0.996 / 0.986 | 0.970 / 0.990 / 1.053 | 44.17 / 39.00 / 44.33 |

The full serial run with a 4,096 MB Node heap completed in
2,545.553 s with 2,997 passes, 2 skips and zero failures. The
waterfront and buildings benchmarks both passed their assertions.

### Integration requests

Capture `rocha-air` with the isolated browser on the architect's host.
Check that `world.stats()` reaches `pending === 0` with visible land
L0 within 20 s and inspect the promontory and chapel. If staging times
out, compare `world.stats().preparing` and `world.stats().buffered`
with `world.pool.pending` and the compiler's pending count
(`__game.stats().pending - __game.world.stats().pending`). The code
path to instrument is `client/engine/render.js:stage` →
`client/render/programs.js:prepareWorld` → `submit`/`finish`. The
minimal CPU reproduction above substitutes a never-settling program
promise for High land L0/L1 staging. The actual unresolved program
or browser-side operation and the final visual capture remain open.
No rebake is indicated.

### Enum requests

None.

## W355 tiers1 - Quality budgets

`quality-budgets.js` applies 1x to each existing Low and Medium value, 2x
to the existing High value at High and 4x to that same value at Ultra.
Only selected geometry fields use the policy. Tile-cache allowances are
512, 896, 3,072 and 6,144 MiB.

- Decor: triangle cap, detail, reach, window box and pot allowances.
- Props: tree instances and island-field geometry. Static prop culling
  still uses the engine's existing distances.
- Landscape: scatter triangles, density and reach, woodland instance
  caps, ground-cover instances and cliff subdivisions. Woodland LOD
  handoff distances and the ground-cover sampling footprint are retained.
  Extra ground-cover candidates use independent seeds so that sparse
  verges remain sparser than grassland.
- Ground: the L0 lit-road subdivision cap is 64/64/128/256. Baked roads
  generally already meet the 9 m spacing criterion. Terrain grid and
  texture resolution are unchanged.
- Life: traffic and simulated crowd counts, model batch capacities and
  walker colour triangle budget. Shadow caster limits and simulation radii
  are unchanged.

The Decor draw cap, label ranges, sampler budgets and GLSL limits are
unchanged. The full-frame draw total can depend on range and placements
and remains an acceptance check. The High triangle assertions rebased
were the Fanal aerial plan and two ground-cover cases. Low and Medium
triangle assertions remain binding. The archived Life probe overlays the
budget dependency when it overlays current modules.

A quiet synthetic L0 control ran the normal `buildTilePayload` worker
entry with Ground, Props, Decor and Landscape. It used a flat 129 by 129
terrain, grass cover and no mapped features. Per tier, the median CPU
time per tile across nine groups of 40 fresh tile builds, after eight
warm-ups, was 3.525 ms before and after for both High and Ultra.
This control does not measure dense-tile CPU cost. The architect's
override deferred the six dense 1440p views, including their 11.0/16.6 ms
p95 limits, exact draw totals and dense L0 CPU ratio.

Validation used 16 directly affected test files, with 105 passes and
zero failures. The full suite, dense timings and waterfront benchmarks
were excluded.

### Integration follow-up

High keeps the doubled simulation population and the 151,098-triangle
colour-plus-three-cascade envelope. The far batch uses the same
animation attributes with a 69-triangle dry silhouette and casts no
shadow. The shared Life/shopping shadow allowance stays at 12 casters
for High. If even the far silhouettes exceed the remaining envelope,
admission retains the highest-ranked poses and excludes the excess
from both colour and shadow. Ultra uses the compact far mesh with
its own geometry allowance.

The six v10 High replays submitted 522 to 793 unique walkers and
118,596 to 150,342 combined triangles. The pose digests were updated
for the new population, while the near, stance and triangle
assertions retain their limits. The Augusta replay also exposed a
ground-plaza route below its paved surface. Ground plazas without a
route surface now use the visible pavement, with the original height
guard retained for layered routes.

The Decor closeup fixture already differs at the old 1x High values
with the remaining working tree fixed. Baixa submits 27,322 triangles
at 1x and 43,336 at 2x. Alfama submits 26,664 and 45,047. Each result
was stable across three builds at its setting. The transform and
colour digests were left unchanged.

### Sky look hooks (`sky.js`)

`createSky` now returns `setLook(nameOrObject, renderer)`, `getLook()` and `getEnvironmentStats()`. All four look fields are exact no-ops at neutral (the fill and fog density are multiplied by 1, the horizon is copied from an unchanged base colour each frame).

- `fillScale` multiplies the hemisphere fill intensity; `fogScale` multiplies `uniforms.uFogDensity` and `scene.fog.density` together, so custom shaders reading `uFogDensity` stay consistent.
- `fogSunTint` lerps the horizon colour toward `uSunColor` by `fogSunTint * sunStrength`. The horizon colour object is `uniforms.uFogColor.value` and is also the dome horizon and `scene.fog.color`, so shaders reading `uFogColor`, the fog and the sky all see the same tinted colour.
- `ibl > 0` builds `scene.environment` with `THREE.PMREMGenerator.fromScene` on a private scene holding one extra dome mesh (shared geometry, same shader plus a darker warm lower hemisphere and a 0.25 sun aureole so the sun's specular highlight comes from the DirectionalLight only). Default 256 px cube. It rebuilds when the sun direction moves more than 2 degrees, the horizon or zenith colour changes by more than 0.02 (sum of channels), `uCloudCover` or `uWetness` change by more than 0.05, never more than once per second; the previous render target is disposed on every rebuild. `scene.environmentIntensity = ibl`. Setting `ibl` back to 0 clears `scene.environment` (only if it is ours), restores intensity 1 and disposes the target, PMREM generator and temporary material. A renderer is required (main.js passes it through `setLook`).
- Toggling `scene.environment` changes the `envMap` define of every `MeshStandardMaterial`, so materials recompile once on each toggle.
- Tests: `test/engine/sky-look.test.js` (THREE stub, no WebGL).
