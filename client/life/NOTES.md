# W20 Life

The worker builds a directed driving and pedestrian graph from L0 tiles. The main thread stitches projected endpoints across tiles, simulates right-hand traffic and crowds, and streams procedural vehicles and people as instanced meshes. The service catalogue covers 31 rail and water services, independent of tile admission order.

## Run

```powershell
node --test test/life/
node client/life/benchmark.mjs
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open [the standalone preview](http://localhost:8080/life/preview.html) for the synthetic street grid. The traffic and pedestrian sliders scale demand. The time slider changes the civil clock. Use Street view or orbit the scene to inspect the plaza and the tram line. Append `?tiles=1` for Baixa–Chiado and `?selftest=1` for a fixed-step render check. Combine them as `?tiles=1&selftest=1`. The console reports `SELFTEST OK` or the shader, renderer, or simulation error. The preview uses the pinned Three.js r170 import map.

The shipped data uses the local OSM feature buckets and Copernicus terrain. Regenerate it with `node client/life/generate-routes.mjs [featuresDir] [terrainDir]`. The optional fourth command-line positional argument is an ID regex for diagnostics and leaves the catalogue file untouched. A complete run requires a path in both directions for every bidirectional service before publishing. The generator snaps guide points onto the local railway network, searches connected tracks, resolves station stops and tunnel flags, samples elevation, and packs integer centimetre deltas. It makes no network requests.

## Public interfaces

```js
// client/life/build.js (tile worker)
build(tile, opts = {}) // -> { data } for L0, {} otherwise

// client/life/plugin.js (main thread)
export default { id: 'life', order: 50, init, onTileAdded, onTileRemoved, update, selftest, dispose }
createLifePlugin({ routes } = {}) // -> interchangeable life plugin, uses the national catalogue by default
init(ctx) // -> Promise<void>
onTileAdded(key, group, payload) // -> void, reads payload.plugins.life
onTileRemoved(key) // -> void
update(dt, ctx) // -> void, dt in seconds
selftest() // -> { ok, routes?, tiles?, junctions?, roads?, vehicles?, walkers?, transit?, draws?, triangles?, instances? }
dispose() // -> void

// ctx.services.life, installed by init
getNearbyTrams(zone, e, n, radius = 155) // -> [{ id, route, zone, e, n, h, speed, bell }]
setDensity(traffic, crowd) // -> void, each accepted range is 0–3
stats() // -> { tiles, junctions, roads, vehicles, walkers, transit, draws, triangles, instances }

// client/life/transit.js, pure timetable APIs
decodePath({ packed, stops, vertices }) // -> { points, lengths, length, stops, hidden }
createPath(points, stops = [], hidden) // -> same path structure
createService(spec, paths) // -> a service with timings and direction bounds
localServiceSeconds(unixSeconds, timeZone = 'Europe/Lisbon') // -> number
collectTransit(services, time, player, radius) // -> [{ id, index, model, route, at, yaw, grade, speed, stop, bellAt }]
```

The coordinate order in a route path is easting, northing, absolute height. The last three fields of a transit pose are metres per second, the stop name during a dwell, and the optional civil-clock instant of a bell. `createService` accepts `{ id, zone, model, every, speed, dwell, hours, water? }`. All headways use minutes, dwell uses seconds and service hours use civil decimal hours with values above 24 for overnight service.

The worker payload has `{ zone, originX, originY, size, style, nodes, nodeMeta, edges, attrs, ids, coords, plazas }`. `nodes` and `coords` are Float32 XYZ arrays in tile-local easting and northing with absolute Z. Int32 `nodeMeta` contains layer and signal count. Each Int32 `edges` row contains start node, end node, shape offset in vertices, shape length in vertices, road class and flags. `attrs` contains width, lane count, walk mask and density weight. Float64 `ids` preserves OSM IDs. Each plaza row contains two XYZ endpoints and a density weight.

W21 consumes `getNearbyTrams` for positioned rolling noises and its tram bell. A `trambell` event carries `detail: { id, route, zone, e, n, h, de, dn, grade, segment }` and fires for nearby arrivals during normal clock advance. The standalone preview synthesizes the bell after user interaction. W12's optional `services.sky.patchMaterial` supplies the aerial, fog, cloud shadow and wetness path. Standard scene fog and shared wetness cover hosts without W12.

## Simulation and transport

- Driving uses centimetre grid keys, grade-aware stitching, road class and right-hand lane offsets. Bridge approaches can change layer at an aligned shared endpoint within 0.65 m of the adjoining deck. A 12 Hz update applies IDM braking, class and right-side junction yielding, a short crossing reservation, and two-axis signal phases. Vehicles spawn in an annulus and are retired outside it. Each spawn pass examines a bounded number of lanes. [Treiber's IDM formulation](https://mtreiber.de/MicroApplet/IDM.html).
- Sidewalks follow tags and context, with explicit footways and bounded plaza paths outside polygon holes. Demand responds to landcover and nearby POIs. A 2 m spatial grid supplies steering and speed changes from neighbours. Near pedestrians have a separate low-poly mesh. The shader swings legs and arms in opposite phases and bobs the body. The low, medium, high and ultra limits are 45/130/300/420 road vehicles and 140/500/1,500/2,300 pedestrians. Daytime demand commonly stays below those ceilings.
- Lisbon uses yellow and cream Remodelados with a dark roof and roof-mounted trolley pole on 12E, 18E, 24E, 25E and 28E. 15E uses a modern yellow articulated unit. The historic tram body uses the operator's 8.385 m length. The three yellow funicular pairs run on their own OSM lines, with synchronous counter-running cars. These are representative services for the game world, including the historic full 28E to Prazeres and funicular operations during present-day closures. [Carris route list](https://www.carris.pt/viaje/carreiras), [28E timetable](https://www.carris.pt/viaje/carreiras/28e/), [12E and downtown termini](https://www.carris.pt/viaje/alteracoes-de-servico/carris-regressa-a-rua-da-prata/), [15E articulated fleet](https://www.carris.pt/descubra/os-novos-eletricos-da-carris/), [historic vehicle dimensions](https://www.carris.pt/descubra/frota/eletricos-historicos/), [funicular fleet](https://www.carris.pt/descubra/frota/ascensores/), [Lavra timetable](https://www.carris.pt/media/aqypmllh/elav_52e_20122024.pdf).
- CP has Alfa Pendular formations on the Norte and Sul corridors, Lisbon suburban sets on Cascais, Sintra and Azambuja, and Porto suburban sets on the Aveiro and Braga lines. The regional diesel services cover the Douro, Oeste, Vouga and both Algarve corridors. The grey Alfa has tapered cabs. The Lisbon EMUs use a red band on a silver-grey body, the Porto units use a warmer red on silver, and the diesel units use white, yellow and dark glazing. [CP service timetables](https://www2.cp.pt/info/web/cp/w/trains-timetables-pdf), [CP fleet](https://www.cp.pt/info/pt/automotoras), [CP Alfa Pendular history](https://www.cp.pt/info/en/w/institucional/comboios-alfa-pendular), [CP fleet assignments](https://www.cp.pt/info/documents/20117/866085/contas-consolidadas-2025-en.pdf/44f9064d-b7a8-2296-8cce-db2a34fc8b12?download=true).
- Porto lines A and D use silver and yellow light rail. Line D uses both mapped upper-deck bridge ways, OSM 165660757 and 31572985. A 62.5 m deck datum is a procedural alignment value. The red and white Lisbon Metro sets surface around Campo Grande, Senhor Roubado and Odivelas on the yellow and green corridors. Segments mapped as tunnels remain in the timetable but their individual cars are culled. [Metro do Porto timetable](https://www.metrodoporto.pt/metrodoporto/uploads/document/file/723/frequencias_web_08_09_2025.pdf), [Ponte Luiz I](https://visitporto.travel/pt-PT/poi/5cd04b46f979e00001234af3), [Lisbon Metro frequencies](https://www.metrolisboa.pt/viajar/horarios-e-frequencias/).
- The Tagus includes Cais do Sodré–Cacilhas, Belém–Porto Brandão–Trafaria, Terreiro do Paço–Barreiro, and Cais do Sodré–Seixal. The short routes use deep blue hulls, white cabins and warm orange bands. The longer services use twin hulls. The Douro rabelo uses dark timber, a mast and visible cargo shapes. The Aveiro moliceiro follows the OSM Canal Central and Canal das Pirâmides with original decorative panels and painted trims. [TTSL timetable](https://ttsl.pt/passageiros/horarios-de-ligacoes-fluviais/), [TTSL fleet](https://ttsl.pt/terminais-e-frota/frota/), [Navy Museum](https://cultura.marinha.pt/pt/museumarinha_web/exposicoes_web/exposicaopermanente_web/Paginas/trafegofluvial.aspx), [Aveiro municipal craft reference](https://www.cm-aveiro.pt/cmaveiro/uploads/document/file/20052/anexo_iii__embarcacoes_tradicionais.pdf).
- Yellow city buses, ivory-beige taxis, sea-green-over-black taxis, covered tuk-tuks and motorbikes use original silhouettes and materials. The Carris and CP models convey fleet identity through form and colour. All models omit logos. [Carris fleet context](https://www.carris.pt/a-carris/historia/), [taxi colours and roof light](https://diariodarepublica.pt/dr/legislacao-consolidada/portaria/2023-870515838).

## Validation

- Node 24.19.0 passed all **12** W20 tests. The combined engine, ground, codec, server, audio and life suites passed **108/108**. Tests use the actual W26 worker payload and loader, cover tile removal, negative tile coordinates, right-hand lanes, red/green transitions, a bridge approach, plaza holes, arrival order and fixed steps, a real Lisbon tile, national paths, the upper-deck Porto alignment and the W21 tram query.
- The road and crowd shader modifications compiled and linked in **four** ANGLE GLES 3 shader cases, with and without W12's atmospheric shader patch. The check used the installed RTX 5080 D3D11 backend and a minimal standard-material scaffold. The browser preview and full Three.js shader assembly remain unverified. HTTP returned 200 and the expected MIME for both preview URLs, the preview entry point, main plugin, generated catalogue and a real gzipped Lisbon tile.
- The national asset contains **31 services, 61 directions, 108,455 points and 795 scheduled stop entries**. It is **997,046 bytes** as a JavaScript module and **591,917 bytes** with default gzip. The packed paths use local map and terrain observations and the authored route waypoints. A second full generation produced the same SHA-256 digest.
- The terrain-backed Lisbon start tile has **403 input roads, 490 graph nodes, 613 traversable shape sections and 238 plaza paths**. The worker transferred **83,268 data bytes**. After 20 warm-ups, 80 builds took **1.342 ms p50**, **1.833 ms p95** and **2.060 ms max**.
- The fixed-step CPU benchmark loaded nine Lisbon tiles, with **3,906 nodes, 4,872 edges and 714,192 worker data bytes**. Over 600 frames after warm-up it reached **300 vehicles, 1,500 pedestrians and 15 visible transit units** in the distance envelope. Road/crowd CPU time was **0.218 ms mean**, **0.946 ms p95** and **1.509 ms max** per update. The 120 updates that ran a 12 Hz tick took **1.179 ms p95**. Timetable sampling took **0.018 ms p95**. The synthetic grid peaked at **300 vehicles, 1,500 pedestrians and 5 trams**, with **0.663 ms p95** for road/crowd updates. Mesh upload, GPU draws, full frame throughput and the RTX 4060 Ti target were outside this benchmark.
- Forward-route probes at 20 m intervals found water in all sampled cells for Cacilhas, Trafaria, Seixal and the Douro rabelo. One of 408 Barreiro probes was marked land near the terminal. The narrow Aveiro canals follow mapped OSM centrelines, including where the coarse WBM classified the canal as land.

## Limits and integration requests

- The game uses representative headways, inferred track speeds, approximate ferry alignments and local terrain grade. There is no live operating feed, public holiday calendar, complete national train network or rail traffic control. Shared tracks can host more than one scheduled service at a time. The three cable services use a paired lateral offset on a centreline. The fleet meshes and livery colours are procedural interpretations.
- Traffic obeys baked lane and direction information and uses inferred priorities where data is missing. Routes are local and pedestrians use local avoidance. There is no traffic input from player physics or a movement collision response to NPCs. Existing W08 signal furniture has fixed lens colours. The phase currently controls simulated vehicles.
- **W01/W04.** Preserve `route` and `aerialway` and emit linear ferry ways or route relations if the main pipeline should replace the authored ferry routes. Reverse `oneway=-1` geometry during baking, including left and right sidewalk flags. Keep the existing forward `RF.ONEWAY` bit after reversal. Apply `RF.TUNNEL` to `ROAD.SUBWAY` from explicit tunnel or underground tags, and retain known surface and elevated Metro guides in the ground pass.
- **W26/W09.** The timetable samples the engine's `settings.date` or an optional `services.clock.unixSeconds()` returning an authoritative UTC epoch number. Seeds use the civil service day and route ID. Clients at the same instant resolve the same train pose without replication. The current game permits independent local time settings. A session-shared instant through that clock service would synchronize timetables across independently configured players.
- **W08.** If the signal props should display the active phase, use the same snap point, approach tangent and simulation time as `signalAllows(node, de, dn, clock)` from `simulation.js`. This avoids a separate animation clock for the same junction.

## Data attribution and enums

OpenStreetMap contributors, ODbL. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA.

No new enums requested.

## Wave 6

Life now gets bulk pedestrian looks from
`ctx.services.characters.appearanceAt(seed, { zone, e, n })` when the service
is present. It assigns a look on the walker's first update, before render
culling. A civil-hour change, the W46 evening threshold, weather thresholds,
a change of zone or path style, or movement into a new 32 m context cell
invalidates the look. Existing walkers refresh at most 48 per update.
The civil hour key also changes across dates, weekdays and seasons. When
the characters service is missing, the original seeded clothes, skin tone
and proportions are used.

Wardrobe overrides the base outfit when available. The two existing
instanced LODs handle all looks with shared materials. Each look carries
upper and lower colours, hair and skin colours, and stature and width.
Jacket width, sleeve length, shorts and skirts vary in the shader. Full
character rigs and scene-specific accessories remain with W46. Fine
context boundaries, such as a landmark radius or a region boundary that
crosses a cell, can resolve at the next cell or path style change.

The worker passes the optional W57 `tile.ferryGuides` through the existing
life payload, including guide-only sea tiles. Clipped fragments of the
Cacilhas, Seixal, Barreiro and Trafaria routes guide the offline timetable
poses where the mapped geometry is present. The same vessel ID, clock,
position and speed feed rendering and the audio query. At an uncovered
guide end, the pose blends back towards the catalogue path. Other ferry
relations can supply a representative schedule when their visible fragments
join between endpoints inside their respective L0 tiles. An unmarked
reverse relation that shares the same line and reverses the named terminals
uses the opposite orientation. Gaps and incomplete or cross-zone routes
do not start new services. Standalone ways carry no relation schedule.
The implementation uses simulated headways and sea-level height, with no
live service feed or terminal dwell inferred from the guide field.

The tram snapshot supplies a model and a stable ID for each run. If a
leading articulated cab is outside the visible path, the first available
carriage supplies the bell. The event and snapshot share that run ID.
Funiculars remain available for the cable audio, while tram bell events
reflect tram arrivals. Curvature can still come from the audio tile sampler.

For legacy v3 tiles, a 12,969-byte index built from 65 reverse one-way roads
in `data/features-v3` identifies v3 fragments following the original OSM
order. Life reverses those fragments and swaps their sidewalk bits. Already
normalised fragments are left in the baked travel direction, allowing old
and new tiles to stitch. A fragment outside the index or with geometry
that cannot be matched keeps its baked direction. The graph also follows
the same physical sidewalk when a way continues across a split or seam.
The index is derived from local OSM features, © OpenStreetMap contributors
(ODbL).

### Interfaces

```js
build(tile, opts = {}) // existing payload plus optional data.ferryGuides at L0
life.getNearbyFerries(zone, e, n, radius = 850)
// -> [{ id, route, zone, e, n, h, speed }] in metres and metres per second
life.getNearbyTrams(zone, e, n, radius = 155)
// -> [{ id, route, zone, e, n, h, speed, bell, model }]
// trambell detail remains { id, route, zone, e, n, h, de, dn, grade, segment }
LifeModels#put(model, at, yaw, grade, seed = 0, gait = 0, speed = 0, look)
// Optional look resolved by crowdLook(value) in appearance.js.
```

### Run and measurements

```powershell
node --test test/life/
node --test test/life/ test/audio/ test/characters/
node client/life/measure-wave6.mjs
node client/life/generate-legacy-directions.mjs
```

Node v24.19.0 on Windows passed 21 life tests and 75 combined life, audio
and characters tests. Real v3 routing, mixed-order sidewalk continuity,
appearance caching and regional palettes, the W57 codec/worker transfer,
ferry lifecycle and audio, and articulated tram arrival events passed.
The serial repository run reported 1,171 passes and one skip in 401.350 s
across the explicit Node test entries. The skip was the real Copernicus
raster test because the source TIFFs were absent. The directory shortcut
`node --test test/` cannot resolve a root index in this repository.
The native ANGLE D3D11 compiler on the RTX 5080 compiled and linked four
GLES 3 cases from the production hooks with a standard-material scaffold,
covering both materials with and without the Sky patch.

In the Baixa fixture at `(38.7107, -9.1366)`, 14 July 2026 at 13:00 civil
time, High preset, nine v3 L0 tiles fed the same stationary simulation
on the `d1ce5ab` baseline and the Wave 6 build.
The fixture runs 180 warm-up steps and 600 measured steps at 60 Hz. The
after case uses the real W46 regional look and context functions with the
local place index. Active instance batches count one draw each in the main
pass before camera culling. Timings use a Three.js scene-graph test double.

| Metric | Before | After |
|---|---:|---:|
| Peak pedestrian draw submissions | 2 | 2 |
| Peak Life draw submissions | 11 | 11 |
| Settled walkers | 1,133 | 1,133 |
| Settled Life triangles | 157,120 | 170,716 |
| Simulation and instance update p50 / p95 | 0.722 / 1.513 ms | 0.713 / 1.707 ms |

The extra 13,596 triangle submissions correspond to the 12-triangle skirt
geometry in each walker's shared silhouette. The shader collapses those
triangles on other looks. Other workspace jobs were active. The final
repeat returned the same counts with p50 / p95 of 1.468 / 6.039 ms, so the
timings do not isolate the cost of the appearance change. These counts
cover Node-side batches. The Win32 sandbox denied the Chrome GPU process with
`0xC0000022`, including the software renderer attempt through the
isolated QA helper. Both temporary profiles were cleaned up.

The final W57 Lisbon slice supplied 240 ferry guide records in 52 L0 tiles
and 12 relations. The consumer admitted routes for the three catalogue
crossings present in the slice and assembled both Seixal–Barreiro runs.
For OSM road 23686739 in L0 `0/0/-173/-207`, the current v3 and final
rebaked layouts yielded identical directed endpoints for both lane sections.

### Integration requests

- On a WebGL-capable host, open the integrated game via the isolated QA
  helper with `?manual=1`. Set High, set the date to 14 July 2026 and pause
  the clock. Call `__game.teleport(38.7107, -9.1366)` and
  `__game.setTime(13)`. Wait for visible L0 and an idle stream, then step
  about 10 seconds at 60 Hz. Use walk height, south-facing yaw `Math.PI`
  and pitch `-0.07` after teleport settles. Compare the Life prefix in the
  detailed HUD between the baseline and this build in the same view.
- At 13:00, compare a walk-height view along the Ribeira at
  `__game.teleport(41.1407, -8.61325)` on 4 December 2026 with a walk-height
  view at Faro's Jardim Manuel Bivar at
  `__game.teleport(37.01696, -7.93456)` on 14 July 2026. Face east
  (`yaw = -Math.PI / 2`) with pitch `-0.07`. Check for more jackets and
  heavier palettes in Porto and lighter clothes in Faro.
- Serve the final W57 Lisbon slice over the v3 bake for the Tagus check.
  At `__game.teleport(38.7043, -9.1455)`, inspect from 30 m above the pier
  facing south (`yaw = Math.PI`, `pitch = -0.15`). Set 14 July 2026,
  13:00 and let civil time advance for an inbound or outbound Cacilhas
  run. Verify the vessel follows the approach and the horn follows its
  position after audio unlock.

### Enum requests

None.

## Wave 26 (W157)

Life and the supplemental W155 shopping walkers use the same indexed procedural
humanoids. The close silhouette has rounded shoulders, a neck, a shaped jaw
and skull, facial details, tapered limbs, hands and separate shoes. The
characters service supplies the W25 skin, hair and outfit tables, including the
W46 regional wardrobe overrides. Each population submits at most three draws
across all looks. Shopping allocates each batch for its existing Ultra cap of
132 walkers. Traffic, routes, pedestrian demand and the individual encounter
actors retain their existing code paths.

The render update computes both shoe targets from the same metres travelled as the
simulation. The shader bends the two-segment legs towards the targets and
swings the arms against the legs. A planted shoe moves back along the local
stride axis at the character's forward speed. The swing path joins the stance
path with matching velocity at both ends.

All three meshes share their basic proportions and gait. Complementary 4 × 4
screen-door coverage fades near to mid across 21–29 m and mid to far across
69–81 m. Distance is measured from the camera to the body, with the player
as the observer for hosts without a camera. The two adjacent LODs can submit
the same walker within each band. At far distance the hair colours are
integrated into the head mesh and the hands into the sleeves.

### Interfaces

```js
crowdGeometry(THREE, lod) // -> indexed BufferGeometry (walkerNear, walkerMid or walkerFar)
crowdFeet(phase, width, feet) // writes left lift, left Z, right lift, right Z and returns void
new LifeModels(ctx, { walkerCapacity } = {})
models.begin() // clears active batches and captures the observer
models.putWalker(at, yaw, seed, gait, speed, look) // fields in zone metres, radians and m/s
models.end() // updates the instance upload ranges
models.stats() // { draws, triangles, instances } with both meshes counted in a fade
```

### Run

```powershell
node --test --test-concurrency=1 test/life/ test/life/crowd.test.js test/characters/ test/characters/shopping.test.js
node client/life/measure-crowd.mjs
node client/life/measure-crowd.mjs --view=lisboa-augusta-walker-3m --walkers
```

The [four QA cameras](../../tools/qa/cameras/wave26-W157.json) pass the camera
schema check. At 60 simulated seconds, the close view faces southbound
shopping walker seed 3660547030 from 3.00008 m horizontally and 1.65 m above
the walker's ground height. In the integrated client, the close view depends
on tile arrival and the simulation steps taken after teleport.

### Measurements

The Node 24.19.0 replay uses nine v8 L0 tiles per camera, High quality, a
67° vertical field of view, a 16:9 aspect ratio and a fixed civil clock at
16:00 on 22 June 2026. It advances Life and Shopping for 60 simulated seconds
at 60 Hz and times the last 1,200 updates. The baseline uses a67d6b1.
The CPU timings cover the crowd simulation and instance writes through a
Three.js test double, with traffic and transit disabled for the replay.
The draw, triangle and instance counts cover both crowds at the final frame.

| Camera | Draws before → after | Triangles before → after | Instances before → after | CPU p50 / p95 before (ms) | CPU p50 / p95 after (ms) |
|---|---:|---:|---:|---:|---:|
| Rua Augusta towards the arch | 3 → 4 | 40,896 → 84,552 | 369 → 369 | 0.435 / 1.683 | 0.391 / 1.394 |
| Rua de Santa Catarina | 4 → 5 | 49,320 → 101,194 | 446 → 453 | 0.502 / 1.686 | 0.497 / 1.517 |

Both runs simulate 1,244 Life and 84 Shopping walkers at each pose.
Seven walkers contributed both LODs in the settled Porto frame. The
new meshes use 976, 512 and 190 triangles at near, mid and far distances.
These counts include submitted triangles for optional garments. Both CPU
p95 results are within the 2 ms budget. The browser frame time remains
unmeasured in the worker environment.

### Verification

- The targeted Life and Characters run passed 51 tests in 1.825 s, including
  the W155 shopping fixture and W46 encounters.
- The near head fixture has at least ten distinct radial angles across the
  crown. Over widths 0.85–1.16 and speeds 0.19–1.64 m/s, maximum sampled
  straight-line foot displacement during stance was 0.00003 mm against a
  10 mm threshold. Local avoidance, lane turns, reversals and uneven ground
  still affect contact on the street.
- A 300-walker fixture across 60 looks submitted three draws and 420 instances
  including the overlap bands. The same foot targets reach both adjacent
  meshes. Four orientations of the bind silhouettes gave a minimum
  adjacent-LOD area ratio of 0.900.
- ANGLE GLES 3 on the RTX 5080 compiled and linked the transport, crowd, and
  sky-patched crowd hooks with a standard-material scaffold. The integrated
  Three.js rendering and visual assessment remain for the isolated QA run.
- The serial repository run over the test tree and the two colocated
  landmark test files reported 2,118 passes, two skips and eight failures
  in 596.268 s. The failures were in Ground. They cover the dense L0 budget
  at 46.18 ms, the v7 paving controls at Praça Gonçalo Velho Cabral and
  Portas da Cidade, and the waterfront group. The waterfront subtests
  measured Ribeira 33.83 ms, Ribeira das Naus 31.33 ms, Cais do Sodré 31.33 ms
  and Aveiro 36.50 ms against 30 ms.

### Integration requests

Capture the four QA cameras through the isolated browser tools. The close
view checks the head, clothing and stance, and the two 16:00 high-traffic
views are the checkpoints for browser frame timing.

### Enum requests

None.

## Wave 27 (W160)

Life shares the [vehicle library and parking batches](../props/NOTES.md#wave-27-w160)
with Props. The walking simulation anticipates conflicts and favours the right
of each route. The near Life and Shopping meshes share a 0.50 m body-centre spacing
rule. Individual W46 actors run through the existing character service.
The benchmark, camera set, tests and remaining limitations are in the linked
Wave 27 report.

### Integration requests

See the linked report for the Cascais 16:00 replay and the road vehicle timing views.

### Enum requests

None.

## Wave 28 (W170)

Life binds the optional pavement surface from Ground when a tile is
admitted, including after a base-to-extension upgrade. Lane sampling,
crowd offsets and stance targets use the actual pavement height at the
updated position. Moving cars use the same surface for contact and
orientation. Bridges and layered roads keep their graph elevations.
See the [Ground notes](../ground/NOTES.md#wave-28-w170) for the interface,
worker replay, measurements and QA poses.

### Integration requests

See the linked report for the Linhares and Ervedosa checks.

### Enum requests

None.

## Wave 29 (W186)

After 20:00 civil time, evening spawning and junction choices favor walkable
lanes near open mapped food venues. The score counts up to four active food
points within 80 m of the lane midpoint. It ramps in over 90 minutes and
follows each point's representative civil closing window through midnight.
Rain or wet surfaces suspend the preference. Bridge paths retain base
demand. A revision-aware index follows the streamed zone and the lane cache
follows the local minute. The spawn pass normalizes relative demand over the
sampled local lanes. The existing `intensityAt(hour, true)` cap applies at
every hour. Walkers already present can follow the evening preference at
junctions as well as arriving on newly weighted lanes.

```js
build(tile, opts = {}) // existing payload with optional data.foodVenues
// foodVenues: Float64Array [OSM id, tile-local e, tile-local n, ...]
walkerLaneWeight(lane, hour, venues, sample?) // number, unnormalized lane weight
weightedLanes(tiles, player, radius, activity, salt, demand, vehicle, weightWalker?)
// -> [{ seed, lane, s }], with optional evening pedestrian weights
LifeSimulation#eveningWeights(zone, hour) // (lane) => number, or undefined
LifeSimulation#update(dt, player, options = {}) // options.dry === false suspends bias
```

The 15:00 fixture compares weight bytes to the base graph and checks the
same sampled candidates. The 22:30 fixture fills the same budget with the
preference active or inactive and finds more walkers on the lane near four
open venues. The rain, removal and after-close checks restore base demand.
The payload is optional for older clients and a tile with missing food data
retains base behavior. Benchmarks and commands are in the [Characters
notes](../characters/NOTES.md#wave-29-w186).

In the v8 replay the settled population remains at 368 walkers in both
Atalaia runs and 281 on Rua das Flores. Walkers within 80 m of an open food
point go from 363 to 365 on Saturday at Atalaia, from 363 to 367 on Tuesday,
and from 272 to 280 on Rua das Flores. At 15:00, Rua Augusta retains 1,204
walkers and identical crowd submissions. The production worker transfer
preserves the 276 Atalaia points and 6,624 Life payload bytes in v5–v8.

### Integration requests

See the linked report for the street poses and the shared closing-window
request. Opening hours and per-tenant frontage metadata come from authored
and procedural estimates in the current bake contract.

### Enum requests

None.

## Wave 30 (W198)

### Frame trace

Sky publishes its weather snapshot and surface wetness ahead of Life and
Characters. At Rossio at 12:30, Life passes `dry: true` in both presets. The
flag only gates evening venue weights in the simulation. The same decoded
v10 tiles, capture steps and observer produce 1,096 baseline Life walkers
under both presets. The instanced baseline pose and outfit digests match.
The existing outdoor-dining weather gate removes the two visible café actors
at the December pose in the front. Encounters can change the total cast
seen on screen. They have no path into the Life walker list.

The first W198 version applied its rain cap and seeded filter to Life spawns
and retention. In the revised High replay the front kept 682 walkers overall.
Within 69 m, the all-direction pool fell from 26 to 10 and the pool meeting
the production frustum call fell from eight to one. The same single candidate
passed the seed cutoff when it was applied to the full eight-person visible
pool. The global ratio masked a sparse local sample. `WalkerSpace.place`
receives the submitted candidates within 64 m and returns every one of them
with at most 0.56 m of lateral separation. The LOD distance is computed before
that offset. Shopping uses its own slots and submits after Life. It submits
no shoppers or venue guests within 69 m at this Rossio pose.

Life now keeps its walking simulation budget and applies rain turnout at
submission. It preserves distant thinning by seed, and rounds the quota for
the frustum-qualified pool within 69 m. It apportions that quota between
walkers eligible for the near LOD and the rest of the full mid range, with
one place in each populated band when the quota permits. The seeded rank
selects the same pedestrians for an identical pool and rain value. Walkers
keep their lanes and continue to advance at the rain-adjusted pace.
At noon the front increases free walking pace by 16.4%, with 62.2% turnout.
A storm increases free walking pace by 26%, with 40% turnout. Avoidance can
reduce actual speed. The simulation keeps paying for the full walking tick
so that a change in turnout cannot change the whole spawn pool.

A deterministic equipment roll gives roughly 80% of wet walkers an umbrella
and the rest a hooded rain shell. Umbrellas start opening at rain 0.20. At or
below 0.10, they stay open for three seconds before folding over about 0.67 s.
The wind lowers the windward edge by up to 0.30 radians. The three crowd LODs
share the rain gear and their dither crossfades. The far silhouette uses a
10-triangle double-sided canopy. Near, mid and far add 98, 74 and 34 submitted
triangles per instance in a batch with rain gear, including the hood and
the near/mid shaft. The shader hides gear per instance. Dry draws skip the
gear index range.

### High-quality paired replay

```powershell
node client/life/measure-crowd-weather.mjs db9b665 data/tiles-v10
node client/life/measure-crowd-weather.mjs db9b665 data/tiles-v10 rossio-dec-clear rossio-dec-rain --spawn-family
```

The replay uses the real ordered Life and Characters plugin hooks, decoded
v10 L0 worker payloads with Ground surfaces, the production weather controller,
the QA camera projection and a CPU Three.js adapter. It follows the capture
sequence of nine 1 s steps, sixteen 0.25 s steps, eight 1/30 s steps and the
final zero-dt frame. Life's capped clock reaches 8.767 s. The front reaches
rain 0.63 and uniform wetness 0.333. The headless host starts from a fresh
simulation at the survey pose. It omits browser boot history, WebGL drawing
and GPU occlusion. The LOD rows use positions from submitted instance matrices
and report cumulative counts at 21, 29, 69 and 81 m, with umbrella counts.
The unique totals use the same head-height distance and count crossfades once.
The Rua Augusta pose derives its missing absolute height from the baked
ground and the recorded 1.65 m eye height.

| Rossio playback | Preset | Near 21/29/69/81 m | Mid 21/29/69/81 m | Far 21/29/69/81 m | Unique walkers within 69 m | Umbrellas within 69 m |
|---|---|---:|---:|---:|---:|---:|
| All selected L0 | Clear | 0/0/0/0 | 0/0/8/15 | 0/0/0/7 | 8 | 0 |
| All selected L0 | Front | 0/0/0/0 | 0/0/5/10 | 0/0/0/5 | 5 (62.5%) | 4 |
| First L0 family | Clear | 0/2/2/2 | 0/2/15/15 | 0/0/0/0 | 15 | 0 |
| First L0 family | Front | 0/1/1/1 | 0/1/9/9 | 0/0/0/0 | 9 (60%) | 9 |

The fully admitted headless Rossio view has no candidate eligible for the
near LOD in either weather preset. The initial L0 family supplies that
regression case: the front submits a canopy in the near batch and nine
in the mid batch, with one crossfading canopy counted in both. The all-tile
front submits 112 far walkers against 179 clear (62.6%). The Rossio noon
storm retains three of eight within 69 m, with two umbrellas. The architect's
browser counts of 7 near, 4 mid and 262 far have a different starting
population. The archived replay reproduces the wet loss of static encounters,
while its baseline moving crowd stays equal between presets. The precise
source of the baseline browser population difference remains unverified.

The torso visibility estimate adds a line-of-sight probe against baked
ground and building colliders. Props, trees, the crowd itself and partial
silhouettes can change what is visible on screen. Instanced submission cost
covers the Life and Shopping pedestrian batches before this probe.

| Survey pose | Life and Shopping in sight, base to candidate | Umbrellas in sight | Character actors in sight, base to candidate | Draws, base to candidate | Triangles, base to candidate |
|---|---:|---:|---:|---:|---:|
| Rossio, December front | 29 to 17 | 13 | 0 to 4 | 3 to 3 | 42,640 to 31,844 |
| Rossio, June clear | 29 to 29 | 0 | 3 to 3 | 3 to 3 | 44,160 to 44,160 |
| Rossio, December clear | 29 to 29 | 0 | 2 to 2 | 3 to 3 | 42,640 to 42,640 |
| Rua Augusta, December front | 13 to 7 | 7 | 0 to 0 | 3 to 3 | 77,986 to 53,762 |
| Ribeira quay, December front | 81 to 51 | 43 | 2 to 0 | 4 to 4 | 147,558 to 109,746 |
| Ribeira quay, December clear | 81 to 81 | 0 | 2 to 2 | 4 to 4 | 147,558 to 147,558 |
| Rossio, December noon storm | 29 to 12 | 10 | 0 to 4 | 3 to 3 | 42,640 to 19,558 |
| Rossio, December night storm | 13 to 4 | 3 | 0 to 4 | 3 to 3 | 22,436 to 9,098 |

The instanced dry digests match the archived baseline at all three clear
poses. The Rossio regression test measures rounded local turnout against
clear and requires umbrellas in the submitted near and mid geometry when
the clear pool contains near candidates.

With `--timings`, 12 alternating pairs of 60-update batches measured both
plugins on the same thread. At Rossio in the December front, wall p50/p95
went from 1.092/1.361 to 1.060/1.375 ms per update. Thread CPU p50/p95 went
from 1.050/1.567 to 1.033/1.300 ms. The December clear wall p50/p95 went
from 1.172/1.298 to 1.127/1.294 ms. Thread CPU p50/p95 went from 1.050/1.300
to 1.050/1.317 ms. These timings cover the CPU plugin path.

### Walker shader link regression

Each walker LOD had 17 declared vertex attribute locations, above the
WebGL2 minimum of 16. The Three.js r170 prefix contributes one each for
`position`, `normal`, `uv`, `color` and `instanceColor`, plus four columns
for `instanceMatrix`.
The walker declarations added `lifeTint`, `lifeJoint`, `lifePivot`,
`lifeSkin`, `lifeWalk`, `lifeLook`, `lifeFeet` and `lifeRain`. The walker LOD
fade is `lifeWalk.z`. The separate `vehicle.fleet` program includes
`aVehicleFade` in its 12 locations. `life.transport` has 11 locations.
The walker defines add no extra UV sets, tangent or skinning inputs.

`lifePartData` now carries the tint, signed joint and shoulder pivot XY in
one `vec4`. The shader reconstructs the original zero Z offset. The total
is 15 locations, counting the declared `uv` even on the untextured mesh.
The packed per-vertex data works with the same per-instance canopy colour,
signed hunch and wind tilt at every LOD.

The guard builds the Life and Shopping venue batches for all three LODs and
runs the production material hooks, including Sky, against a StandardMaterial
shader fixture with the matching r170 attribute prefix. ANGLE links all six
fixture programs and keeps `uv` active in the smoke shader. Restoring the
separate inputs in a negative control produced 17 locations and reproduced
ANGLE's `Too many attributes (lifeRain)` error. No browser was used.

The v10 Rossio replay reproduced the round-two local counts above. Across
the full submitted near and mid batches, all selected L0 tiles produce 0/15
in clear and 0/10 in rain. The first L0 family produces 2/15 in clear and 1/9
in rain. Within 69 m, umbrella shares among unique Life walkers are 0/8 and
4/5 for all tiles, and 0/15 and 9/9 for the first family, in clear and rain
respectively. The first-family rain run carries one canopy in the near batch
and nine in the mid batch, with one present in both during its crossfade.

### Validation

The round-two targeted run passed 70 tests. The shader fix targeted run
passed 72 tests, including the attribute budget and native ANGLE link checks.

```powershell
node --test --test-concurrency=1 test/life/ test/characters/ 'test/life/*.test.js' test/characters/shopping.test.js test/characters/venue-encounters.test.js
```

The round-two serial suite had 2,201 passes in 593.821 s. After the shader
fix, one serial run had 2,203 passes, zero failures and two skips in
549.594 s on Node 24.19.0. Both skips required unavailable raw Copernicus
TIFFs.

```powershell
$entries = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
node --test --test-concurrency=1 @entries test/buildings/benchmark.mjs
```

### Integration requests

Repeat the recorded Rossio frames at High and compare the Life walker
batches, including instances carrying umbrellas. Check that the open canopy
reads at the two close LODs and that the transition folds the umbrella after
rain. W198 resume verification ran without a browser.

### Enum requests

None.
## Wave 30 (W200)

The worker checks the walking centreline or sidewalk offset at source
vertices and between them. Bounding boxes bypass dry paths, and an edge
grid finds crossings narrower than the 0.75 m sampling interval. A point
within 1.5 m of dry land or an accessible deck edge can move onto that
surface. Unsupported crossings split the lane and leave the usable
approaches. The same rule applies to generated park and square segments.
A clipped side retains its original two spawn slots and uses its longest
remaining portion for spawning.

The graph attaches the transferred path parts on tile arrival. Live poses
and crowd spacing use a compact support description with polygon levels,
relevant deck ribbons and packed marine cells. The lane guard uses the
terrain already transferred by Ground.

On v10 tile `0/0/-87/211`, the lower Aveiro footbridge
`959734927` retains 52.85 m of directional walking lanes, up from 31.54 m.
At the crossing, a 5.03 m base matches the 5.08 m road surface. The baked
footbridge carries the bridge flag and has no mapped lamp on its ribbon.
The stacked fixture verifies lamp placement at both elevations.

In the High Ground Pinhão replay, the first W200 filter kept 272 of the
292 directional lanes. The resumed implementation keeps all 292. Cais 4,
5 and 6 retain four each and every gangway retains both directions. The
replay checked 11,838 nominal and lateral poses at 3 m intervals with zero
unsupported poses. See the [deck measurements](../ground/NOTES.md#wave-30-w200).

The v10 audit samples L0 tiles by the same seeded hash as the first pass.

```powershell
node client/life/measure-water-placement.mjs data/tiles-v10 64
```

The tool indexed 655,989 L0 tiles and decoded 10,220, including 12 Pinhão
controls. It counted 672 original route vertices or generated endpoints
discarded and 719 moved to a bank or a deck, per walking side and before
duplicating travel directions. It clipped 859 sides, including crossings
between usable vertices. The planner kept 50,134 lamps, rejected 35
unsupported insertions and moved three. The audit uses the deck profiles
and nominal graph heights. The Pinhão replay also uses the High Ground
pavement triangles. The original 6,763 count included dry vertices on
discarded sides and used a different removal rule.

| Tile | Site | Removed | Evidence from the v10 tile and OSM feature buckets |
|---|---|---:|---|
| `0/0/223/465` | Corredor Verde do Fervença, Bragança | 111 | Generation issue. The park spans the Fervença and all removed points were generated inside river polygons. |
| `0/0/-33/-552` | Rio dos Côcos, Boavista | 88 | Mixed data issue. The pool overlaps a garden and plaza for 74 generated points. Footways 696646948 and 1238841347 account for 14 points inside the pool polygon. A raised crossing is unverified. |
| `0/0/-84/277` | Parque Ambiental do Buçaquinho, Matosinhos de Baixo | 59 | Generation issue. All 59 points were generated inside the two southern lagoons within the park. |
| `4/0/14/48` | Terra Nostra and Dona Beatriz do Canto, Furnas | 54 | Mixed data issue. The park generator supplied 52 points within the mapped pools, ponds or channels. Two steps ways have unsupported endpoints in the baked water footprint. |
| `0/0/-200/-206` | Lagoas Park and nearby parks, Moinho das Rolas | 36 | Generation issue. All 36 points were generated in three ponds within park polygons. |

These are classifications of the baked and mapped evidence. Field
conditions for the two sets of mapped crossings remain unverified.

### Validation

The targeted Decor, Life, Props and Ground run covered 370 checks.
The Rua dos Murças control exposed an island marine classification
error. After the fix, the paving and lamp controls passed. A final
focused run passed all 32 checks, including the W83 island lamp control
and the L0 terrain retained above marine cells.

The single serial repository suite over 245 files reported 2,401 passes,
11 failures and two skips. The W83 control ran twice before the final
marine terrain fix and passed when replayed afterward. The v7 waterfront
timing checks still exceeded the relative budget at three sites.
Three island-field failures and two standalone urban-worker comparison
failures appeared in the concurrent workspace. All 15 island-field checks
passed when replayed with the updated fixture set. The Pinhão worker
replay passed a real payload through structured clone with all its
transferables.

### Third-round measurements

The attachment replay alternated 400 measured tile additions per variant
after 120 warm-up pairs. The reference is the session's starting HEAD,
`764849d`. The transferred walking data includes the clipped paths and
the compact pose guard. Size is measured with Node's V8 serializer.

| v7 tile | HEAD p50, ms | Current p50, ms | Previous water bytes | Current walking bytes |
|---|---:|---:|---:|---:|
| Ribeira | 2.734 | 2.663 | 110,303 | 63,749 |
| Ribeira das Naus | 1.504 | 1.521 | 107,660 | 21,801 |
| Cais do Sodre | 2.029 | 1.953 | 96,583 | 15,589 |
| Gaia | 1.058 | 1.028 | 87,991 | 15,481 |
| Aveiro | 1.539 | 1.480 | 95,930 | 57,941 |

The same seeded v10 audit sampled 10,220 of 655,989 L0 tiles.
It found 676 discarded route points, 718 projected points, 863 clipped
sides, 35 discarded lamp candidates and three moved poles. The sample
rejected nine road lifts above 1.50 m. The selected Rio Tua and Douro
controls rejected ten roads and one area across those two tiles.

The High Ground Pinhão worker replay retains 292 directional lanes and
has zero unsupported poses in 11,838 probes. The worker payload is
deterministic across repeated builds and survives a structured clone with
all transferables.

The final attachment optimisation passed all 56 Life checks, including the
native walker shader replay. The serial full-suite run recorded 2,373
passes, eight failures and two skips. The W181 benchmark passed during that
run. Four native checks encountered a missing `ProfileDarkSky` reference
in the shared ANGLE harness. The wet-ground readback and the walker shader
replay passed when rerun individually. The other failures were in surf
foam, star counts and two urban worker payload comparisons.

## Wave 30 (W210)

### Diagnosis and implementation

The v10 squares already contain pedestrian areas. The original L0 worker
adds short walkers' segments inside these areas, then the 240-probe spawn
pass samples their lanes together with streets throughout High's 640 m
radius. The short area segments reverse at their ends. Walkers within 9 m
are excluded by the ordinary spawn pass. Once the global population is
full, the pass has no way to reserve space for nearby square crossings.
The baseline replay found abundant area lanes and far submissions at all
three controls. It also found some close walkers, unlike the architect's
particular Rossio browser capture. The Node replay admits its L0 tiles
together, advances a fixed 40 seconds and approximates the render frustum
and terrain/building occlusion. Streaming order and landmark or furniture
occlusion can produce different captures.

The L0 worker plans extra pedestrian links from mapped plazas and surrounding
activity. Transit entrances and mapped footway ends seed the approaches,
with perimeter points filling gaps in the mapping. Each bidirectional
crossing has clearance for pedestrian offsets and avoids carriageways,
garden footprints, buildings, holes and water. Shared entrances let walkers
continue on another crossing. Adjacent polygons keep their own tile-local
plans. Very narrow or isolated fragments keep their ordinary pedestrians.

The simulation reserves part of its existing population for the nearby
square links. Demand uses mapped polygon area, food and shop POIs, transit,
civil time, weekday, season and rain. Seeded pairs share their walking pace.
Waiting and conversation groups occupy safe space by entrances and basins.
Bench and modelled fountain sitters use their seat heights. The existing
Decor batch supplies terrace seats when the complete table-and-chairs
footprint is present. The daytime terrace interval leaves late service to
the existing Characters venue scheduler. A mapped water polygon supplies
a standing-group anchor but does not imply a seatable rim. Active rain
and residual wetness clear outdoor seating. Moving people still use W198's
pace, turnout and umbrellas, and the live W200 support guard.

### Interfaces

```js
planPlazaCrowds(tile, paths, heightAt, water) // -> tile-local Square[]
// Square: { id, bounds: [west, south, east, north], metres, shops, transit,
//           flows: Float32Array[], groups: [{ kind, anchor?, people }] }
// Each flow stores two XYZ positions in tile-local metres and absolute height.
// Each person has { x, y, z, yaw, seat? }, where seat is above its floor.
terraceSeats(decor, quality) // -> [{ kind, x, y, reach, people }]
plazaActivity(hour, weekday, month, transit, rain) // -> normalized turnout
// weekday is 0 for Sunday through 6 for Saturday, month is 1 through 12.
LifeGraph#add(key, data, surface, terrain, terraces?)
LifeModels#putWalker(at, yaw, seed, gait, speed, look, surface, canWalk, seat?)
// Life's existing L0 build payload optionally includes data.squares.
// Stats include plazaGuests. The walkers field counts all moving Life pedestrians.
```

### Reproduction

```powershell
node --test --test-concurrency=1 'test/life/*.test.js' test/life/index.js
node client/life/measure-plaza-crowds.mjs --survey rossio-crowd-close rossio-jun-clear rossio-dec-clear porto-santa-catarina-crowd comercio aliados
node client/life/measure-plaza-crowds.mjs --timings rossio-crowd-close
node client/life/measure-plaza-crowds.mjs --low --timings rossio-crowd-close
node client/life/measure-plaza-crowds.mjs coimbra-republica giraldo guimaraes-oliveira-eye
```

The harness compares `0cccf6f` against the working tree on v10. It reports
walking lane classes and LODs, separating simulation counts from instanced
submissions and approximate torso visibility. The same agent is counted
once in the distance bands and can submit to two LODs during a crossfade.
The default 17:00 comparisons use 15 May 2026, `clear_nortada`, a 67°
vertical field of view, 16:9 and a 40 s settle.

| Site | Baseline directional lane candidates, area / footway / sidewalk | Mean area lane (m) | Baseline agents beyond 70 m | Baseline submissions, near / mid / far |
|---|---:|---:|---:|---:|
| Rossio | 462 / 108 / 80 | 9.0 | 1,246 of 1,298 | 4 / 28 / 230 |
| Comércio | 570 / 46 / 16 | 8.1 | 1,252 of 1,298 | 5 / 33 / 483 |
| Aliados | 172 / 82 / 80 | 8.4 | 1,280 of 1,298 | 6 / 12 / 339 |

Lane candidates use the distance from the closer endpoint with an allowance
of half the lane length, an upper bound on the number of nearby lanes.
Despite plenty of source segments, at least 96% of the baseline agents
were beyond 70 m at all three views. The close LOD was active when the
simulated agents reached its envelope. The improvement comes from funding
local travel inside the existing cap and connecting longer crossings.

| 17:00, clean weather | Moving visible at ≤30 m, baseline → W210 | Moving visible at ≤70 m, baseline → W210 | Directional crossings near the probe | W210 near / mid / far LOD submissions |
|---|---:|---:|---:|---:|
| Rossio | 4 → 24 | 25 → 52 | 94 | 35 / 60 / 178 |
| Comércio | 6 → 8 | 31 → 48 | 52 | 7 / 61 / 396 |
| Aliados | 6 → 26 | 10 → 89 | 40 | 26 / 87 / 325 |

The 52 moving figures at Rossio include 36 on the new crossings. Fifteen
additional people wait by transit or stand at basins. The approximate
torso line-of-sight probe also sees the same 52 moving people within 70 m.
Comércio shows two daytime terrace sitters. Aliados shows two terrace
sitters, a bench sitter and a modelled fountain sitter.

Quality limits stay at 140 moving or lingering Life figures on Low and
1,500 on High, using the existing three Life LOD batches. The paired CPU
run measures 12 alternating 240-update simulation batches and 12
alternating 120-update full replay batches per variant, at 30 Hz under
desktop load. Full replay includes traffic, timetable, instance writes,
Characters and the test harness weather update.

| Rossio, 17:00 | Simulation thread CPU p50 / p95 (ms) | Full replay thread CPU p50 / p95 (ms) | Crowd draws | Submitted crowd triangles |
|---|---:|---:|---:|---:|
| High, baseline | 0.588 / 0.654 | 1.433 / 1.692 | 5 | 63,972 |
| High, W210 | 0.713 / 0.850 | 1.825 / 2.208 | 5 | 100,732 |
| Low, baseline | 0.067 / 0.067 | 0.258 / 0.392 | 3 | 6,212 |
| Low, W210 | 0.067 / 0.129 | 0.392 / 0.525 | 5 | 28,400 |

Isolated simulation wall p50/p95 was 0.630/0.889 → 0.773/0.868 ms on High
and 0.065/0.112 → 0.086/0.115 ms on Low. The High simulation thread CPU
p95 changes by +0.196 ms per frame against the +0.3 ms requirement. The
triangle count rises as nearby people are admitted to detailed models and
their existing LOD crossfades. The preset's caps and batch count ceiling
are unchanged.

The v10 source tiles beneath the Rossio north and south strips supplied
407 and 507 legacy area spans. W200 altered four and five respectively,
and dropped one span in total. The Comércio centre tile altered four of
917 and dropped none. The Aliados centre tile kept all 748. This rules
out lost W200 area spans as the principal cause in these controls.

| v10 L0 Life build, cold decoded tiles | Wall p50 / p95 before (ms) | Wall p50 / p95 after (ms) | Paired median wall ratio |
|---|---:|---:|---:|
| Rossio north `0/0/-171/-206` | 8.880 / 12.735 | 20.905 / 25.325 | 2.392× |
| Rossio south `0/0/-171/-207` | 7.821 / 13.537 | 18.222 / 32.014 | 2.148× |
| Comércio `0/0/-171/-208` | 20.752 / 31.660 | 40.557 / 48.297 | 1.931× |
| Aliados `0/0/-79/321` | 7.336 / 9.549 | 23.085 / 27.020 | 3.072× |

These are 20 alternating pairs in one Node process, under desktop load.
Decoding is outside the measurement. The scoped crossing planner adds
11–20 ms at the median on these selected L0 builds. This cost occurs
when the worker plans a tile. The frontend frame benchmark above measures
the separate cost once the tile has arrived.

### Civil-time and rain survey

The cells below are unique moving Life figures within 70 m and in the
camera frustum, `clear_nortada / atlantic_front`. Each run is a fresh
40-second replay at the stated civil hour on the pose's original date.

| Pose | 03:00 | 09:00 | 13:00 | 17:00 | 21:00 |
|---|---:|---:|---:|---:|---:|
| Rossio, 15 May | 2 / 1 | 20 / 11 | 41 / 16 | 52 / 18 | 21 / 8 |
| Rossio, 21 June | 1 / 1 | 14 / 7 | 41 / 15 | 56 / 20 | 20 / 6 |
| Rossio, 10 December | 1 / 1 | 14 / 7 | 39 / 15 | 57 / 17 | 19 / 6 |
| Rua de Santa Catarina, 20 December | 0 / 0 | 2 / 1 | 3 / 1 | 7 / 1 | 2 / 1 |
| Comércio, 15 May | 3 / 2 | 37 / 19 | 40 / 21 | 48 / 24 | 26 / 16 |
| Aliados, 15 May | 1 / 0 | 37 / 11 | 59 / 19 | 89 / 27 | 38 / 11 |

At the December 12:30 Rossio pose, 40 walkers clear become 14 in the front
(35%). Crossings account for 28 → 7 and background walks for 12 → 7.
Eleven of the 14 wet walkers carry an umbrella. At the June 12:30 pose,
18 of the 39 moving figures in the frustum are within 30 m. The December
11:00 Santa Catarina control remains at two visible Life walkers within
70 m in this replay. It uses a street pose outside the new near crossings.
At Coimbra, Giraldo and Guimarães the additional 17:00 poses go from
11 → 78, 12 → 66 and 0 → 30 moving figures within 70 m, respectively.

### Validation

Node 24.19.0 passed all 51 Life tests, including the production worker and
assembly hooks, plaza crossings over metre-sampled paths, lingering and
seat placement, rain, water, distance bands and the native ANGLE shader
link fixture. The legacy Rossio payload retains its W198 turnout regression.
The plaza fixture exercises the optional new field on the v10 data and
preserves the older payload contracts.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools server -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 --test-reporter=tap @suite
```

The serial repository run over 191 entries reported 2,255 passes, two
skips and eight failed test entries in 857.362 seconds. All failures were
outside Life. Ground's paired v7 waterfront budget failed at Ribeira
(wall/CPU ratios 1.087/1.055) and Aveiro (1.086/1.045), plus its parent
test. Landscape's v8 pre-migration cliff-buffer hashes differed at
Marinha, Benagil, Peniche and Piedade, plus their parent test. Those
assertions exercise Ground and Landscape geometry without the Life plan.

### Integration requests

Capture `rossio-crowd-close`, `porto-santa-catarina-crowd`, `rossio-jun-clear`,
`rossio-dec-clear` and `rossio-dec-rain` from the existing Wave 30 surveys.
The additional eye-level views are listed below. Use fly mode, High, 15 May
2026 at 17:00, `clear_nortada`, pitch −0.05 and a 40-second settle.

| View | Latitude | Longitude | Height (m ASL) | Yaw (rad) |
|---|---:|---:|---:|---:|
| Praça do Comércio | 38.70774 | −9.13669 | 4.790 | 0 |
| Avenida dos Aliados | 41.1480 | −8.6110 | 70.789 | 0 |
| Praça da República, Coimbra | 40.209388 | −8.419990 | 70.563 | −1.35 |
| Praça do Giraldo | 38.57084 | −7.90954 | 295.937 | −1.6 |
| Largo da Oliveira | 41.442846 | −8.292712 | 196.715 | 0.23 |

Camera height is 1.7 m above sampled ground. The camera harness is Node-only.
The full rendered composition and GPU draw timings are unverified here.

### Enum requests

None.

## Wave 30 (W214)

The L0 planner estimates walkable area on a bounded grid over each mapped
square. It excludes carriageway buffers, buildings, gardens and water.
The simulation sums streamed pieces by zone and OSM ID, and counts shared
shop and transit points once. A square's demand is linear in usable area
at a given footfall and turnout, with a ceiling of 40 reserved places per
1,000 m² of usable surface. Other pedestrians can pass through on their
ordinary routes. Nearby squares share 34% of the current High walker
limit and thin proportionally when demand exceeds it. Low reserves at
most 64 places. Total moving and lingering figures stay within the
existing quality caps.

Perimeter targets use equal arc-length spacing. Their safe snapped
positions join mapped entrances, sparse interior points and narrow
openings between tree trunks. The planner uses straight segments with
clearance for the full walking offset, with a pass that spreads links
along narrow promenades. It considers every eligible plaza and can
attach a sufficiently large adjoining footway area to its capacity.
Touches are checked in the source tile. A footway on the other side of a
carriageway keeps its ordinary walking routes.

Each permitted carriageway crossing is transverse and bounded by its
kerbs. Service and living streets are crossable within the plaza.
Primary through residential roads require a nearby signal or a short
mapped footway with ends at opposing kerbs. Pedestrians wait while a
simulated vehicle on the crossing way is within 10 m of the crossing
with allowance for its body length. Vehicles yield to people already
crossing. The existing water support guard still validates live poses.
Mapped trees use 1.10 m of centreline clearance, including lateral
walking and body clearance. Other street furniture keeps its W210
envelope.

Large plazas have standing groups around mapped monuments and along
open perimeter edges. Benches, fountain rims and matched terrace seats
retain their floor and seat heights. The busiest sites reserve some of
the street population on nearby mapped footways and pavements. Their
walkers stay on the local network at junctions. Time, weather and
outdoor seating rules still control both cohorts.

### Interfaces

```js
planPlazaCrowds(tile, paths, heightAt, water) // -> Square[]
perimeterPortals(ring, spacing = 12) // -> { x, y, arc }[]
plazaRingArea(ring) // -> number, m²
plazaCapacity(walkable, footfall, turnout, crowd = 1) // -> number
plazaBudget(walkLimit, quality) // -> integer
plazaReplayInput(view, tileDir, options) // -> Promise<CrowdWeatherInput & { polygons }>
plazaReport(simulation, polygons, player, selected?) // -> square rows merged by OSM ID
```

The optional `data.squares` worker payload adds `walkable` (m²),
`capacityId`, `shopIds`, `transitIds` and sparse `gates` indexed by
flow. Each gate carries `{ id, at, reach, x, y }` in tile-local metres
and references the OSM road ID. `at` is distance along the stored
outbound flow and `reach` is the distance from its centre to the stop
point. Flow XYZ arrays, existing group records and all other worker
payload fields keep their format. The graph accepts W210 square
payloads and older payloads with no square records.

### Reproduction

```powershell
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js'
node client/life/measure-plaza-crowds.mjs comercio-arch aliados-arch aliados-arch-17 rossio-crowd-close
node client/life/measure-plaza-crowds.mjs --survey comercio-arch rossio-dec-clear
node client/life/measure-plaza-crowds.mjs --timings rossio-crowd-close comercio-arch
node client/life/measure-plaza-crowds.mjs --baseline=0cccf6f --timings rossio-crowd-close comercio-arch
node client/life/measure-plaza-crowds.mjs --low --timings rossio-crowd-close comercio-arch
node client/life/measure-plaza-crowds.mjs --worker
```

The harness builds the Life payload with each revision and pairs
alternating timing batches in the same Node process. For comparisons
of submitted triangles and CPU work with a common renderer, the
candidate loaded the five W213-owned Life render and gait modules
from `743f0fc` with a read-only Node module hook. The live Life tests
used the working tree's renderer. The probe counts unique Life figures
in the existing LOD submissions and uses 4 m polygon samples for flow
coverage. It also reports approximate torso occlusion separately.

### Replay results

High on v10, 15 May 2026, clear weather, 40 seconds of settle. The
distance columns count the 0–30 m and 30–70 m frustum bands.

| Pose | W210 or brief baseline | W214 | Flow coverage |
|---|---:|---:|---:|
| Comércio, 17:00 | 7 / 30 | 22 / 46 | 34.2% → 90.9% |
| Aliados, 13:00 | 0 / 8 | 17 / 36 | 58% → 90.3% on −3012011 |
| Aliados, 17:00 | 0 / 11 | 16 / 53 | 90.3% on −3012011 |
| Rossio, 17:00 | 35 / 32 | 31 / 22 | 52.2% → 77.9% across its four pieces |
| Santa Catarina, 17:00 | 4 / 7 | 17 / 9 | 84.6% on −3047133 |

Comércio has 523 figures inside 35,207 m², including ordinary pedestrian
routes, up from 240 (6.82 → 14.85 per 1,000 m²). The planner estimates
30,518 m² of usable surface. Both Aliados
−14169425 pieces have flows and together cover 76.2%. Praça da
Liberdade, Giraldo and Viana da República measure 29.38, 27.04 and
26.25 figures per 1,000 m² respectively. Rossio measures 15.96 and
has 41 moving figures visible within 70 m. At 03:00 the Rossio and
Comércio moving counts fall to 3 and 2, respectively. On the December
Rossio control, rain retains 18 of 47 (38.3%) moving figures within
70 m. The December Comércio fixture also passed the 18–47% rain band.

The square reservation at 17:00 uses 440 of 441 places at Rossio and
441 of 441 at Comércio. Comércio also uses 76 places from the
ordinary street allocation on mapped approaches. The Low replay
has fewer nearby figures than W210 at both benchmark views under
its proportional budget.

### Cost

Thread CPU p95 per frame (ms), 12 alternating batches per case on
the shared desktop. The simulation batches advance 240 updates and
the complete replays advance 120 frames.

| Case | Reference | Reference simulation / replay | Candidate simulation / replay |
|---|---|---:|---:|
| High Rossio | `0cccf6f` | 0.458 / 1.175 | 0.650 / 1.433 |
| High Comércio | `0cccf6f` | 0.521 / 1.433 | 0.654 / 1.700 |
| High Rossio | `743f0fc` | 0.650 / 1.433 | 0.783 / 1.558 |
| High Comércio | `743f0fc` | 0.650 / 1.692 | 0.717 / 1.692 |
| Low Rossio | `743f0fc` | 0.067 / 0.267 | 0.067 / 0.267 |
| Low Comércio | `743f0fc` | 0.067 / 0.258 | 0.067 / 0.267 |

The final High replay resolves the reserved cohorts' wardrobes in the
frustum. The Low and `0cccf6f` rows used the same simulation before
that submission optimisation. High Rossio and Comércio submit
89,016 and 111,974 crowd triangles in 5 and 4 draws with the W210
renderer. Some secondary views submit six combined Life and Shopping
draws using the existing batches. No new batch is needed.

| V10 L0 Life build | W210 p50 / p95 (ms) | W214 p50 / p95 (ms) | Paired median ratio |
|---|---:|---:|---:|
| Comércio `−171/−208` | 22.83 / 26.31 | 25.89 / 34.71 | 1.139× |
| Rossio north `−171/−206` | 9.72 / 15.10 | 11.14 / 14.99 | 1.133× |
| Rossio south `−171/−207` | 9.64 / 15.58 | 11.01 / 17.80 | 1.174× |
| Aliados `−79/321` | 13.37 / 20.29 | 14.12 / 20.27 | 1.086× |

The build check uses 20 alternating pairs in one process, with five
warm-up pairs and decoding outside the measurement.

### Validation

All 61 Life checks passed on Node 24.19.0 with the working-tree renderer.
The tests cover repeat-build and structured-clone equality, perimeter
portals, mapped crossings, vehicle holds, tree gaps, ten eligible
squares in one tile, walkable area, shared capacity, proportional
thinning, rain and both v10 city replays. The W210 Rossio test passes
with its original assertions. Browser compositing and GPU frame
timings remain for integrated QA.

The serial repository run over 194 entries finished in 607.190 seconds
with 2,291 passes, two failures and two skips. The failed entries came
from the v7 waterfront budget against W181. The isolated rerun passed
all six entries, including the five sites. Every Life entry passed.

### Crossing height follow-up

The saved portals already matched the tile DEM. The western end of
Comércio flow 61 was at 12.24 m and its eastern end at 8.18 m. Between
them the linearly interpolated height was 11.45 m where the terrain
was 3.37 m. Between road ribbons the square lanes fell back to the
linear interpolation.

Square lanes now sample terrain at each walking position, lateral step
and render-time foot probe. At tile edges they can query the adjacent
loaded terrain. An area with a mapped raised deck carries the deck floor
and footprint from Ground. The floor applies within that footprint.

```powershell
node client/life/tools/w214-probes/heights.mjs
```

The audit compares each stored vertex and live lane positions at intervals
of at most 0.25 m, with lateral offsets of −0.65, 0 and +0.65 m. The
largest stored-vertex error was 0.00002 m before and after. The table shows
the largest absolute height gap at any sampled live lane position.

| Site | Vertices | Live samples | Before (m) | After (m) |
|---|---:|---:|---:|---:|
| Comércio | 258 | 102,198 | 8.07779 | 0.00000 |
| Aliados | 138 | 21,864 | 1.21278 | 0.00000 |
| Rossio | 232 | 38,466 | 3.27904 | 0.00000 |
| Liberdade | 174 | 30,228 | 2.41474 | 0.00000 |
| Giraldo | 64 | 12,438 | 1.77437 | 0.00000 |
| Viana | 58 | 12,867 | 1.11544 | 0.00000 |

Ground's rendered terrain `heightAt` matched the DEM along the same
centrelines, with a maximum difference of 0.033 m at a Rossio cut.

In the 40-second Node replay at 38.70774, −9.1365, the count of moving
walkers more than 1.5 m from the terrain within 150 m fell from 117 to
zero. The six tile-backed checks reject any gap over 0.3 m. A synthetic
quay also checks the baked vertices, live lane and footprint edge.

In the High Node replay, Comércio retained 523 figures inside its polygon
(14.85 per 1,000 m²) and 90.9% crossing coverage. Rossio retained 302
figures (15.96 per 1,000 m²) and 77.9% coverage. Its December rain replay
retained 18 of 47 moving walkers in the frustum within 70 m. Aliados at
13:00 stayed at 14 / 36 moving walkers in the two frustum bands.

| CPU p95 (ms) | Rossio reference → W214 | Comércio reference → W214 |
|---|---:|---:|
| High simulation vs `0cccf6f` | 0.458 → 0.717 | 0.521 → 0.783 |
| High full replay vs `743f0fc` | 1.558 → 1.567 | 1.692 → 1.825 |
| Low simulation vs `743f0fc` | 0.067 → 0.067 | 0.067 → 0.067 |
| Low full replay vs `743f0fc` | 0.267 → 0.267 | 0.267 → 0.267 |

With the same W210 renderer as round one, High submits 89,016 triangles
in 5 draws at Rossio and 116,486 in 4 draws at Comércio. The concurrent
working-tree renderer submits 143,566 and 156,460 respectively on the same
replay. The latter exceeds the standalone W214 threshold of 151,098.
Against `743f0fc`, paired Life build median ratios in the original tile
order are 1.232×, 0.990×, 1.108× and 0.921×. Comércio build p95 is
34.82 ms. The 68 Life tests passed with the working-tree renderer.

The serial repository run over 194 entries finished in 531.447 seconds
with 2,297 passes, three failures and two skips. Ground's v7 waterfront
budget failed at Ribeira and Cais do Sodré, which also failed their parent
test. The two skips require raw Copernicus TIFFs. All Life checks passed.

### Legacy Rossio rain follow-up

The weather replay treated the first component of `lifeWalk` as a
stride phase whenever `lifeFeet` was present. The HEAD renderer already
has `lifeFeet` and stores signed arm swing there, so the replay dropped
walkers according to their arm position. The replay now captures the
motion and seat arguments of each submitted Life instance. The umbrella
and hood assignment still uses the walker seed at submission.

On HEAD plus W214, the Rossio replay without square data matched HEAD's
instance digest in clear weather and in rain with both tile-loading
variants. With `spawnFamily: false`, there were eight dry walkers, five wet walkers
and four umbrellas within 69 m. With `spawnFamily: true`, the counts
were 15, nine and nine. At Comércio in the Atlantic front, the wet
submissions included nine umbrellas and two hoods on square flows,
and two umbrellas and three hoods on approach routes.

The High triangle ceiling is 1.5 times W210's 100,732 submitted crowd
triangles, or 151,098. [W214 brief](../../briefs/W214.md#verification)
The Node replay on HEAD plus W214 submitted 89,016 triangles at Rossio
and 116,486 at Comércio.

All 66 Life tests passed on HEAD plus W214. All 68 passed in the shared
tree. The single serial run over 193 repository entries recorded 2,293
passes, two skips for missing raw Copernicus TIFFs and two failures.
Ground's Ribeira benchmark exceeded the W181 timing ratios, which
also failed its parent test. All Life checks passed in that run.

### Integration requests

Capture the recorded replay poses at High, fly mode, eye 1.7 m above
sampled ground, yaw 0, pitch −0.05, 40 seconds of settle, 15 May 2026
and `clear_nortada`. Rossio uses the original survey pose.

| View | Latitude | Longitude | Hour |
|---|---:|---:|---:|
| `comercio-arch` | 38.7080 | −9.1365 | 17:00 |
| `aliados-arch` | 41.1475 | −8.6110 | 13:00 and 17:00 |
| `liberdade` | 41.14625 | −8.61115 | 17:00 |
| `viana-republica` | 41.69339 | −8.82838 | 17:00 |

### Enum requests

No enum change is required. Future tile editions could preserve
explicit vehicle access and pedestrian crossing metadata for service
ways and marked crossings. V10 supplies road class, width, mapped
signals and footway geometry for the current inference.

## Wave 30 (W213)

The instanced walker appearance, deformation, LOD shadows, timings and
contact sheets are documented in [Characters](../characters/NOTES.md#wave-30-w213).

## Wave 30 (W218)

Life's view submission now ranks walkers by projected height and distance.
A projected 90 px at 720p gets priority, with the pixel threshold scaling
linearly with viewport height. Walkers within 29 m can take the remaining
near slots. The limits are 6, 12, 24 and 40 at Low, Medium, High and Ultra.
Selection stays in the renderer after surface placement, spacing and wardrobe
resolution. A 10% retention band keeps small distance and apparent-size
changes from exchanging the same slots every frame. The moving crowd and
the shopping crowd share the remaining triangle and instance allowances in
plugin order. On High, Life reserves 31,098 of the 151,098 triangles for
shopping and batched venue guests. Shopping can also use any remainder.

The policy keeps a mid model for the near-distance crowd as budget permits,
and uses one colour LOD per walker. The managed mid geometry has broader
front and back profiles, six-sided calves and shoes and the near rain-gear
outline. It submits 801 triangles dry and 899 with rain gear, against
2,898 and 2,996 at near. The selected casters reuse the original mid model
and copy the colour pose and animated weather parameters. The shared caster
allowance is up to half the near instance limit, within 25 m plus the
retention band. Each selected caster is charged once per cascade. The
shadow mesh restores a zero instance count after each draw.
[Three.js r170 shadow hooks](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLShadowMap.js)
and [zero-count instanced draw behaviour](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLIndexedBufferRenderer.js).

```js
new LifeModels(ctx, { walkerCapacity = QUALITY.ultra.walkers, budgetWalkers } = {})
// Life enables budgetWalkers. Inherited Shopping models join it through services.life.
// begin(weather), putWalker(...), end() and stats() retain their call signatures.
// walkerSubmission is { triangles, near, shadows }, including all reserved cascade draws.
crowdMidGeometry(THREE) // -> indexed BufferGeometry with the W213 attributes
```

### Replay results

The existing plaza/character replay used v10, 40 seconds at 30 Hz, a
67° vertical FOV, 16:9 and `clear_nortada`. It replays the same tile inputs
on pre-change HEAD `597e2b6` and W218. The SHA-256 signature includes unique
submitted positions, clothing, skin, hair, gait, foot offsets and rain
attributes across both populations. Every High and Medium hash matched.
`N/M/F` lists colour submissions by LOD. The old fades can submit one
walker to two batches. Travel, occupancy, and turnout are unchanged.

| View | Preset | Unique | N/M/F before → after | Colour triangles before → after | Shadow triangles per cascade before → after | Total after, 3 cascades | Colour/shadow draws per cascade before → after |
|---|---|---:|---|---:|---:|---:|---|
| Comércio, arch | High | 378 | 23/69/309 → 2/23/353 | 177,873 → 91,289 | 119,163 → 9,132 | 118,685 | 4/2 → 4/1 |
| Comércio, arch | Medium | 146 | 4/19/126 → 4/21/121 | 49,991 → 51,403 | 26,051 → 2,283 | 58,252 | 3/2 → 3/1 |
| Comércio, centre | High | 451 | 22/105/366 → 8/16/427 | 213,201 → 117,130 | 143,661 → 761 | 119,413 | 3/2 → 3/1 |
| Comércio, centre | Medium | 155 | 11/44/127 → 11/18/126 | 89,492 → 70,236 | 65,362 → 4,566 | 83,934 | 3/2 → 3/1 |
| Rossio | High | 240 | 31/45/188 → 13/20/207 | 159,803 → 93,024 | 124,083 → 9,132 | 120,420 | 5/3 → 5/1 |
| Rossio | Medium | 88 | 7/12/74 → 7/10/71 | 43,478 → 41,786 | 29,418 → 4,566 | 55,484 | 5/3 → 5/1 |
| Aliados, 13:00 | High | 344 | 16/64/287 → 10/15/319 | 149,602 → 101,605 | 95,072 → 7,610 | 124,435 | 5/3 → 5/1 |
| Aliados, 13:00 | Medium | 120 | 8/42/83 → 10/38/72 | 70,916 → 73,098 | 55,146 → 3,805 | 84,513 | 5/3 → 4/1 |
| Aliados, 17:00 | High | 387 | 15/79/320 → 8/14/365 | 164,389 → 103,748 | 103,589 → 6,849 | 124,295 | 5/3 → 5/1 |
| Aliados, 17:00 | Medium | 136 | 11/44/94 → 12/27/97 | 83,222 → 74,833 | 65,362 → 4,566 | 88,531 | 5/3 → 4/1 |
| Rua Augusta | High | 393 | 49/51/314 → 15/39/339 | 240,473 → 139,119 | 180,813 → 3,805 | 150,534 | 5/4 → 6/2 |
| Rua Augusta | Medium | 133 | 30/29/89 → 12/26/95 | 125,919 → 73,652 | 109,009 → 4,566 | 87,350 | 4/3 → 4/1 |

Multiply the dry N/M/F counts by 2,898/761/190 before and 2,898/801/190
after for per-LOD triangles. The replay command emits each population and
LOD separately, including shadow batches, full digests and draw counts.
Shadow counts are conservative submissions to all three maps, before
triangle clipping or shader variant collapse.

### Paired CPU and ANGLE tests

The 300-walker Node benchmark alternated 24 pairs of 100 timed frames
after 1,200 warm-up frames per path, with a moving observer. Wall p95
increased by 0.0245 ms. The Windows thread CPU clock had coarse resolution
at this sample size. Measurements reflect the current shared-machine load.

| Node path | Wall p50 / p95 ms per frame | Thread CPU p50 / p95 ms per frame, batch means |
|---|---:|---:|
| HEAD | 0.1781 / 0.3223 | 0.16 / 0.32 |
| W218 | 0.1897 / 0.3468 | 0.16 / 0.32 |
| W218 selection alone | 0.0295 / 0.0587 | 0.00 / 0.16 |

The offline native fixture used ANGLE D3D11 on the RTX 5080, 2560 × 1440,
three 1024² shadow submissions, a fixed directional light, resident
buffers and 150 walking instances. Each of four ABBA runs contained 120
GPU timestamp queries. It exercises the production shader and batching
under a fixture camera. Full integrated frame time is a separate check.

| ANGLE variant | Colour triangles | Triangles per cascade | Total triangles | GPU p50 ms | GPU p95 ms |
|---|---:|---:|---:|---:|---:|
| HEAD | 436,890 | 436,890 | 1,747,560 | 0.134 / 0.134 | 0.143 / 0.142 |
| W218 | 117,276 | 761 | 119,559 | 0.037 / 0.031 | 0.041 / 0.038 |

Five looks, one with an open umbrella, were rendered at each distance
against transparent backgrounds. Intersection over union uses alpha.
Mean absolute luminance difference uses the shared silhouette and 8-bit
Rec. 709 luminance. Every case met IoU ≥ 0.92 and luminance MAD below 6.

| Switch distance | Minimum silhouette IoU | Maximum interior luminance MAD |
|---|---:|---:|
| 8 m | 0.9491 | 5.775 |
| 11 m | 0.9476 | 5.846 |
| 24 m | 0.9417 | 5.050 |

```powershell
node test/life/walker-lod-replay.mjs --baseline=597e2b6
node test/life/walker-lod-replay.mjs --cpu
node test/characters/crowd-capture.mjs --lod-budget
node --test --test-concurrency=1 test/life/walker-lod.test.js
```

The Life and Characters indices plus their individual test files passed
113 checks in 112.544 s. That includes the moving and fixed-camera
10-second hysteresis replay, the three quality caps, the per-cascade
shadow hook test, and six High pose and budget assertions.

The full serial run used 274 explicit entry paths and took 1,246.312 s.
It recorded 2,522 passes, two Copernicus TIFF skips, and eight failure
entries outside W218. Ground's dense test measured 39.00 ms CPU batch p95
against 30 ms, and passed alone at 15.50 ms CPU batch p95. The paired
waterfront wall/CPU ratios were 1.080/1.068 (Ribeira), 1.084/1.046
(Cais do Sodré), 1.066/1.096 (Gaia) and 1.088/1.114 (Aveiro). Their
parent test also failed. The isolated waterfront group passed all five
sites and its parent. In the same order as the failures above, its
wall/CPU ratios were 1.058/1.020, 1.009/1.007, 1.012/0.963 and
1.056/1.008. The two urban infill and pooling measurement scripts
reported instance-buffer differences against their pinned baselines,
also observed in W213.

```powershell
$testEntries = @(rg --files test -g '*.js' -g '*.mjs' -g '*.cjs') + @(rg --files client pipeline shared tools -g '*.test.js' -g '*.test.mjs' -g '*.test.cjs')
node --test --test-concurrency=1 @testEntries
```

### Limits

The far mesh is the minimum submitted geometry for every admitted walker.
An exceptionally dense view whose far geometry already exceeds the
allowance keeps the people and can exceed the budget. Fixed seated or
standing venue geometry counts against the remaining colour allowance and
keeps its distance selection. The compact shadow batch covers moving
walkers and Life square guests. The fixed late-venue batch receives shadows.

### Integration requests

Use the following fly cameras with the game at High and tiles-v10,
67° FOV, `clear_nortada`, and 40 seconds of settle. Heights are metres
above sea level. Check the density, nearest silhouettes and shadow
coverage while moving at 1.4 m/s, and measure live GPU time.

| Place | Latitude | Longitude | Height | Yaw | Pitch | Civil time and date |
|---|---:|---:|---|---:|---:|---|
| Comércio, arch | 38.7080 | -9.1365 | Ground + 1.7 m | 0 | -0.05 | 17:00, 2026-05-15 |
| Comércio, centre | 38.70774 | -9.1365 | Ground + 1.7 m | 0 | -0.05 | 17:00, 2026-05-15 |
| Rossio | 38.7140 | -9.1395 | Ground + 1.7 m | 0 | -0.05 | 17:00, 2026-05-15 |
| Aliados | 41.1475 | -8.6110 | Ground + 1.7 m | 0 | -0.05 | 13:00 and 17:00, 2026-05-15 |
| Rua Augusta | 38.71100850 | -9.13781446 | 24.13 m | -2.856 | 0.01 | 16:00, 2026-06-22 |

### Enum requests

None.

## Wave 30 (W239)

### Fishing boats

Life places procedural open botes, steel or painted-wood seiners and Nazaré
xávega boats. The xávega hull has a high pointed stem, a broad run aft, painted
strakes and bow eyes on both sides. The seiner has a white glazed wheelhouse,
working mast, net drum and deck fittings. The bote has an open cockpit,
thwarts and a small outboard. Both LODs preserve hull, wheelhouse and mast
silhouettes. The close xávega casts a shadow. Boats share the existing
instanced Life transport material and form one batch per type and LOD.

The 6,965-byte source catalogue in `fishing-grounds.js` covers 21 harbours
and six beach staging areas. It stores OSM berth and beach edges in zone
metres with provenance IDs and signed water or sand sides. No boat transforms
are shipped. Harbour slots follow usable edge length, with a cap of 40 per
harbour, and the worker rejects any slot that cannot fit. A stable slot owner
handles signed tile seams, even when a berth is tried farther from its quay.
The footprint must fit entirely inside its owner's L0 tile and clears mapped
buildings, roads, paving, piers, pools and yacht marinas. The worker samples
the water level across moored hulls and requires an approved vector beach,
sand landcover and dry terrain across a beached hull.

The packed water datum is the fallback for moored boats while Ocean has no
valid sample. Once it does, the instance follows the sampled surface at 8 Hz
with a staggered phase and interpolation. Beached boats stay at the sampled
sand elevation. The player zone, camera frustum, distance and quality preset
control submission. Normal tile removal and extension replacement release
the old record. The exported 210 m Câmara de Lobos exclusion covers W232's
landmark harbour and leaves its xavelhas to that landmark.

### Interfaces

```js
// fishing-boats.js (worker-safe)
planFishingBoats(tile, water?, heightAt?, sites?) // Float32Array | undefined
excludesFishingBoat(zone, e, n, clearance = 0) // boolean
FISHING_BOAT_EXCLUSIONS // [{ landmark, zone, e, n, radius }]

// Life build() adds data.fishingBoats when a tile has accepted slots.
// Each Float32 row has eight values. The hash is limited to 24 exact bits.
// [tile-local east, tile-local north, support m ASL, yaw, scale, type, seed, beached]
// Types 0/1/2 mean xávega, seiner and bote; beached is 0 or 1.

// fishing-fleet.js (main thread)
FishingFleet#add(key, data) // void
FishingFleet#submit(models, player, quality, ocean, visible, elapsed, dt) // void
LifeModels#putFishingBoat(type, far, at, yaw, scale, seed) // void
```

`water` defaults to Ground's existing water-site query and `heightAt` defaults
to the terrain sampler. `sites` can replace the catalogue for a synthetic
fixture. `at` is `{ e, n, h }` in zone metres. Cameras use radians and
absolute heights.

The Life worker's `prepare(tile, signal?)` hook requests the existing
regional coast and waterfront data for catalogue tiles. This covers an
extension built in a worker that did not prepare the base tile. The regional
loader deduplicates reads and the current coarse inputs remain the fallback.

### Sources and limits

- Berth and beach edges are surveyed from local `data/features-v4`, © OpenStreetMap
  contributors, ODbL. Named fishing areas, piers, quays, slipways and the Nazaré
  display point delimit the catalogue. The v10 area and landcover layers
  validate each runtime placement. Fishing and recreation in the same harbour
  use separate mapped water where available.
- The municipality describes the pointed high bow, flatter aft section and
  colours of the xávega craft. Its municipal collection documents the permanent
  display on Praia da Nazaré. [Municipal diagnosis](https://www.cm-nazare.pt/cmnazare/uploads/writer_file/document/428/diagnostico_territorial_e_posicionamento_do_turismo.pdf#page=63)
  [Municipal collection](https://www.cm-nazare.pt/visitar/todos-os-eventos/evento/exposicao-permanente-de-embarcacoes-no-areal-da-praia-da-nazare).
- Mainland fishing-port identity follows the DGRM and Docapesca listings. The
  Olhão municipal exhibition documents the working proportions of the local
  traineiras and small open boats. W232's Madeira landmark supplied a separate
  proportion check for small boats. [DGRM fish auctions](https://portalformacao.dgrm.mm.gov.pt/pt/web/guest/pesca-mi-lotas)
  [Docapesca port regulations](https://www.docapesca.pt/pt/paginas/regulamentos-portos)
  [Olhão exhibition](https://www.olhaocubista.pt/Pesca/Embarca%C3%A7%C3%B5es.htm).
- The shipped extraction does not preserve `harbour=*`, `industrial=*` or
  `seamark:*` keys. The catalogue uses surviving named areas and mapped
  waterfront features. Coverage is limited to its surveyed sites, and the
  boats approximate available spaces without assigning real vessel identities.
  Yacht-only basin polys are masked. Cross-tile hulls are declined, so a berth
  near a streaming boundary can be empty. Fishing boats have no physics or
  gameplay collision.

### Verification

```powershell
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
node test/life/fishing-boat-benchmark.mjs --cpu bc1b95b
node test/life/fishing-boat-benchmark.mjs --gpu
```

The v10 fixture measures 456 moored boats and 23 beached boats in 41 populated
L0 tiles, with at most 1,216 bytes of boat data in any tile. The required
traineira ports supply the following total and seiner counts.

| Harbour | All fishing boats | Seiners |
|---|---:|---:|
| Peniche | 40 | 33 |
| Sesimbra | 26 | 23 |
| Matosinhos | 30 | 25 |
| Póvoa de Varzim | 7 | 6 |
| Portimão | 15 | 13 |
| Olhão | 26 | 22 |
| Vila Real de Santo António | 31 | 25 |

The Nazaré beach has four xávega boats and four botes. Sesimbra, Ericeira,
Baleeira, Salema and Burgau have 1, 4, 1, 4 and 5 beached botes respectively.
The near/far triangle counts are 252/128 per xávega, 420/228 per seiner and
196/124 per bote. The busiest surveyed tile submits at most 12,712 triangles
at near LOD including three shadow cascades. The Node fixture checks signed
tile ownership, slot seeds, water and sand support, spatial exclusions, LODs,
payload transfer and the mount/remove cycle.

The native ANGLE D3D11 test on the RTX 5080 uses 2560 × 1440 colour and three
1024² shadow submissions, production boat geometry and instance transforms,
the Life material hooks, and a fixture lighting shader. It runs each view in
ABBA order with 120 GPU queries per configuration. Only the boat batches are
added to the baseline clears. The integrated browser frame and appearance
are for the architect's captures.

| High v10 camera | Boats | Colour draws / triangles | Baseline p95 (ms) | With boats p95 (ms) | Largest increase (ms) |
|---|---:|---:|---:|---:|---:|
| Nazaré beach eye | 5 | 3 / 1,020 | 0.004–0.009 | 0.015–0.017 | 0.013 |
| Nazaré beach 60 m | 8 | 3 / 1,380 | 0.004–0.004 | 0.015–0.016 | 0.012 |
| Peniche harbour 60 m | 38 | 3 / 10,344 | 0.004–0.004 | 0.016–0.017 | 0.013 |

The fixture frustum also admits one bote at the Sesimbra beach pose and
20 boats from three colour batches at the Olhão pose.

The first-build CPU check alternates baseline `bc1b95b` and the candidate
on the same Node 24.19.0 thread under shared desktop load. Each side
builds 96 independently decoded v10 tiles per control after two warm-up
batches. Existing Life payload fields match byte for byte at every control.
The three current Ground benchmark locations generate no boat records and
stay within +5% in both pooled Life CPU and CPU batch p95. Gaia and Aveiro
are additional historic controls.

| v10 tile | Wall p50/p95 before → after (ms) | Pooled thread CPU before → after (ms) | CPU batch p95 before → after (ms) |
|---|---:|---:|---:|
| Ribeira | 59.52/104.59 → 63.45/107.82 | 44.43 → 43.48 | 54.63 → 52.75 |
| Ribeira das Naus | 54.11/120.75 → 53.62/102.85 | 39.56 → 39.40 | 46.88 → 45.00 |
| Cais do Sodré | 59.26/122.22 → 58.39/110.36 | 41.66 → 39.90 | 44.88 → 46.88 |
| Gaia | 17.50/63.15 → 18.67/66.08 | 14.65 → 12.85 | 17.63 → 17.63 |
| Aveiro | 53.54/95.43 → 53.44/135.94 | 41.02 → 37.93 | 46.88 → 50.75 |
| Nazaré beach | 6.46/33.71 → 7.62/22.78 | 5.02 → 6.20 | 9.75 → 11.75 |
| Peniche | 24.13/58.32 → 24.06/63.52 | 19.40 → 20.03 | 23.50 → 23.50 |

This times the Life worker build phase after region preparation and decode.
The Nazaré tile adds 1.18 ms of pooled CPU and the Peniche tile adds 0.64 ms.
Wall timing was variable and the Aveiro batch p95 rose 8.3% on unchanged
output outside the catalogue.

The Life run passed 84 of 84 tests in 169.769 s. The final fishing-specific
run passed six of six in 2.821 s, including the production worker extension
and transferable buffer. The full serial run took 2,404.127 s and reported
2,554 tests, with 2,549 passes, 3 failures and 2 skips. Life and
`test/ground/waterfront.test.js` passed in that run. The three failures
were the W237 feature survey replay, the landmark registry origin audit
and the landmark survey fixture regeneration.

### Integration requests

This is the round 1 camera record. Use the [round 2 camera block](#w239-round-2)
for the current beach captures.

Use the following v10 camera block at High. The two Nazaré poses check the
strakes and stem at eye height and the distribution on the sand at 60 m.
The Peniche and Olhão poses check the sheltered working berths. The Sesimbra
pose looks along the sand towards the botes. The camera height is absolute.

```json
[
  {"name":"nazare-fishing-eye","lat":39.596662729,"lon":-9.073012965,"h":7.3934,"yaw":-1.35,"pitch":-0.115,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"nazare-fishing-60m","lat":39.596333534,"lon":-9.073625536,"h":60,"yaw":-1.58,"pitch":-0.61,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"peniche-fishing-60m","lat":39.353061026,"lon":-9.375144117,"h":60,"yaw":0.03,"pitch":-0.35,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"sesimbra-fishing-beach","lat":38.442427367,"lon":-9.109419286,"h":3.7044,"yaw":-0.46,"pitch":-0.06,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"olhao-fishing-60m","lat":37.024490518,"lon":-7.835580350,"h":60,"yaw":-1.03,"pitch":-0.31,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35}
]
```

### Enum requests

None.

## W239 round 2

Defect 177 replaces the xávega hull at both LODs. A flat central bottom runs
into a pointed, sharply upswept stem, and the sheer rises from the centre of
the boat towards both ends. Wide painted strakes wrap the exterior. A seeded
palette supplies the hull and trim colours, and a painted eye follows the
surface of each bow cheek. The four Nazaré xávegas use four distinct liveries.
The bote uses three simpler bands with lighter colours. Four plane glazing
panels on the seiner keep that type within budget while retaining the cabin
windows. [Nazaré municipal boat description](https://www.cm-nazare.pt/cmnazare/uploads/writer_file/document/429/estrategia_de_desenvolvimento_territorial.pdf#page=63)
[Restored Três Irmãos Leais](https://www.cm-nazare.pt/autarquia/noticias/arquivo-de-noticias/noticia/barco-tres-irmaos-leais-regressa-ao-areal-da-praia-da-nazare-apos-restauro)
[Restored Perdido](https://www.cm-nazare.pt/autarquia/noticias/arquivo-de-noticias/noticia/embarcacao-tradicional-perdido-foi-restaurada-e-ja-regressou-a-exposicao-no-areal-da-praia-da-nazare).

| Type | Near triangles | Far triangles |
|---|---:|---:|
| Xávega | 334 | 196 |
| Bote | 174 | 92 |
| Seiner | 380 | 188 |

The busiest audited v10 tile submits at most 11,478 triangles including
three shadow cascades. Tests check the prow and sheer, paint coverage, seed
stability, and outward-facing painted eyes at both LODs. Native ANGLE colour
readbacks showed the profile and bands at 8 m, the diagonal boat line at
30 m, and the single beached bote at Sesimbra under fixture lighting.

Defect 178 uses absolute heights and looks at the streamed boats. The pose
audit projects onto the v10 High worker terrain and ground overlay triangles,
including beach and sand. Each pose has at least 3 m of clearance when using
the higher of its projected ground and the architect's reported in-game
height of 7.7 m at Nazaré or 6.0 m at Sesimbra. The ray test samples the view
along the line to the target hull. Integrated scene framing remains for the
architect's capture.

| Camera | Horizontal range (m) | Projected ground (m) | Conservative clearance (m) | Minimum ray clearance (m) |
|---|---:|---:|---:|---:|
| `nazare-fishing-8m` | 8.03 | 7.50 | 3.50 | 1.28 |
| `nazare-fishing-30m` | 30.28 | 7.65 | 4.60 | 1.61 |
| `sesimbra-fishing-beach-r2` | 24.57 | 1.91 | 4.00 | 0.60 |

```json
[
  {"name":"nazare-fishing-8m","lat":39.59671095787152,"lon":-9.072617790954787,"h":11.2,"yaw":-1.7527620907982133,"pitch":-0.26334605790821447,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"nazare-fishing-30m","lat":39.596169773854164,"lon":-9.07271525593442,"h":12.3,"yaw":-0.640924345685834,"pitch":-0.10783174515764377,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35},
  {"name":"sesimbra-fishing-beach-r2","lat":38.44237303652553,"lon":-9.109452916289634,"h":10,"yaw":-0.44350891438194046,"pitch":-0.28016758940549674,"mode":"fly","time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":35}
]
```

### Round 2 verification

```powershell
node test/life/fishing-boat-benchmark.mjs --pose-audit
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain, roads and areas track the 30 ms L0 budget' test/ground/waterfront.test.js
node test/life/fishing-boat-benchmark.mjs --gpu
```

The v10 Life suite passed all 85 tests in 87.77 s. The full repository suite
was outside this round's verification scope.

Two isolated, sequential waterfront runs passed all five sites and their parent
test in 121.35 s and 123.17 s. Each site measured 396 first builds per variant
against `a7d71b8`. All paired wall p50 ratios satisfy the 1.055 limit.

| Site | Run 1 wall p50 / CPU ratios | Run 2 wall p50 / CPU ratios |
|---|---:|---:|
| Ribeira | 1.024 / 1.014 | 1.016 / 1.023 |
| Ribeira das Naus | 1.008 / 1.013 | 0.994 / 1.000 |
| Cais do Sodré | 1.029 / 1.030 | 1.005 / 1.047 |
| Gaia | 0.976 / 1.000 | 0.939 / 0.877 |
| Aveiro | 1.026 / 1.018 | 1.006 / 0.983 |

The RTX 5080 native ANGLE fixture measured the main pass and three shadow
passes at High. The largest p95 increase over fixture clears was 0.014 ms.

| Camera | Boats | Colour draws / triangles | Largest p95 increase (ms) |
|---|---:|---:|---:|
| Nazaré 8 m | 2 | 2 / 508 | 0.012 |
| Nazaré 30 m | 7 | 4 / 1,556 | 0.014 |
| Peniche 60 m | 38 | 3 / 8,872 | 0.011 |

## Wave 30 (W253)

### Outdoor life and Porto transit

Life streams deterministic herds on mapped grass and on the Alentejo's
wooded pasture. São Miguel, Terceira and Minho use Holstein cows. Évora and
the wider Alentejo use sheep and black pigs, with pigs near cork-oak cover.
The low Lezíria uses black bulls and Lusitano horses. Each active L0
tile owns a compact group and rejects water, steep ground, roads, walls
and building footprints. A seeded GPU cycle lowers and raises each
animal's head and drifts less than 0.35 m from its anchor. Animal geometry
uses 315–341 triangles near and 60 far.

Beach sites use mapped beach polygons, baked sand and dry terrain. Named
beaches have a finer layout than unnamed coves. Longer stretches at the
same width provide more sites. The planner samples eight points around
each footprint, leaves room around roads, buildings and beached fishing
boats, and checks above the standard Ocean tide. At Praia da Nazaré,
striped tents follow rows parallel to the promenade with regular access
aisles. Other slots use parasols, reclining bathers on towels and
lifeguard poles. From June through September the equipment appears
between 08:00 and 20:00 when the sun and fair-weather conditions allow.
The programme hides it in rain, wind, fog and night. Low sand sites
check the live Ocean service when it supplies a surface height.

The route generator traced all three Porto services on local `railway=tram`
ways. Line 1 links Infante and Passeio Alegre (4,728 m each way). Line 18
links Passeio Alegre and Carmo (4,638 m each way). Line 22 runs a 2,097 m
loop via Clérigos, Batalha and Aliados. Displayed headways are 20, 30 and
30 minutes. The services use a shared brown and cream Brill-style body
with a raised trolley pole and the existing sound query. The 31 previous
catalogue rows match the starting revision. The three additions cost
14,622 source bytes and 7,893 additional gzip bytes. Within the approximate
STCP service footprint, Life road traffic uses a white and blue bus.
When the L0 track tile streams in, the electric car takes its height
and local pitch from the rendered street bed. The route catalogue
supplies the fallback above unloaded tiles and on disconnected surfaces.

### Interfaces

```js
// outdoor-placement.js, worker-safe
planOutdoorLife(tile, style, heightAt, water, fishingBoats) // -> { herds?, beach? }
prepareBeachLife(tile, signal?) // -> Promise | undefined
// Both payload arrays have OUTDOOR_STRIDE = 8 Float32 values per site.
// [local east, local north, support m ASL, yaw, scale, kind, seed (24 bits), pitch]
// ANIMAL kinds are COW, SHEEP, PIG, BULL, HORSE (0–4).
// BEACH kinds are PARASOL, TENT, FLAG (0–2).

// outdoor-runtime.js, main thread
beachOpen(month, hour, uniforms, weather) // -> boolean
OutdoorLife#add(key, data) // -> void, replaces or clears an existing tile
OutdoorLife#submit(models, player, quality, visible, beachActive, ocean?) // -> void
LifeModels#putOutdoor(animal, kind, far, at, yaw, scale, seed, grade) // -> void
// at = { e, n, h }; e and n are zone metres and h is m ASL.

// porto-buses.js / porto-tram-support.js / simulation.js
isStcpArea(zone, e, n) // -> boolean
portoTramSurface(payload) // -> ((e, n, fallback) => number) | undefined
alignPortoTram(pose, surface?) // -> void, updates pose.at.h and pose.grade
trafficCategory(lane, seed, hour) // -> string
// Life's L0 payload can carry stcp: true and portoTramTrack: true.
```

### Sources and limits

- Placement uses the local v10 world. OSM features and train alignments
  retain OpenStreetMap ODbL attribution. These are representative herds
  with no ownership records, pathfinding or collision. The approximate
  Lezíria and STCP boundaries are game regions. Buses use local traffic
  simulation, and trams use the shared representative timetable.
  [Azores pasture management](https://drrf.azores.gov.pt/pastagens-baldias/)
  [São Miguel Holstein Frísia](https://agricultura.azores.gov.pt/noticias/governo-dos-acores-felicita-associacao-agricola-de-sao-miguel-por-sucesso-do-concurso-micaelense-holstein-frisia-de-outono/)
  [Alentejo pig breed](https://www.dgav.pt/wp-content/uploads/2021/01/Folheto-S_Alentejano1.pdf#page=2)
  [Vila Franca Lezíria](https://www.cm-vfxira.pt/uploads/document/file/839/Roteiro_n_1_-_Lez_ria.pdf#page=1).
- The tent fabric and row alignment follow the municipal exhibition and
  concession plan. The dry sand grade and available mapped beach can
  interrupt a row. The lifeguard flags are decorative.
  [Nazaré tent exhibition](https://www.cm-nazare.pt/visitar/todos-os-eventos/evento/exposicao-do-centro-cultural-da-nazare)
  [Beach concessions plan](https://www.cm-nazare.pt/cmnazare/uploads/document/file/12731/228___relatorio_final_conc__publico_para_direito_de_utilizacao_privada_do_dpm_ot_1_202_2027.pdf#page=53).
- The STCP publications specify the river lines, the 2026 restarts and the
  museum's fleet. The layout generator uses the mapped track and stop nodes
  plus operator waypoints. Stops follow the extraction and the simulation
  does not dispatch services live.
  [STCP network map](https://stcp.pt/uploads/mapa%20de%20rede/Mapa%20da%20rede%20de%20transportes%20da%20STCP%20-%20Cidade%20do%20Porto%20pdf.pdf#page=1)
  [Line 18](https://stcp.pt/en/news/historic-line-18-electric-tram-returns-to-carmo.-)
  [Line 22](https://staging.stcp.pt/en/news/line-22-of-the-historic-tram-car-will-resume-service-in-porto-starting-saturday)
  [Museum tram fleet](https://stcp.pt/pt/aluguer-de-eletricos).

### Reproduction and measurements

```powershell
node client/life/generate-routes.mjs data/features-v4 data/terrain-v7 --porto
node test/life/outdoor-survey.mjs --density
node test/life/outdoor-survey.mjs --cpu
node test/life/outdoor-survey.mjs --gpu
node test/life/outdoor-survey.mjs
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain, roads and areas track the 30 ms L0 budget' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Sample windows are 5 × 5 L0 tiles, with 7 × 7 for the Lezíria. Pasture
counts baked grass cells, plus cork-oak cells in the Évora window. The
five samples each exceed one herd per 2 km² of eligible cover.

| v10 window | Eligible km² | Herds | Animals |
|---|---:|---:|---|
| Sete Cidades | 0.682 | 5 | 45 Holsteins |
| Terceira | 0.691 | 3 | 30 Holsteins |
| Minho | 0.259 | 4 | 35 Holsteins |
| Évora | 5.591 | 12 | 108 sheep and 24 black pigs |
| Lezíria | 0.677 | 4 | 19 bulls and 17 Lusitanos |

Nearby coastal windows produced 450 parasols and 20 flags around Praia da
Rocha, and 429 parasols, 200 striped tents and 25 flags around Nazaré.
These windows include adjoining beaches. The parasol-and-bather unit has
229/55 triangles at near/far; the tent 150/54 and the flag 29. Per-tile
planning reserves at most 25,100 near beach triangles plus at most 4,800
for one herd. The existing fishing boat placement checks still pass.

Measurements use the v10 camera block at High on 15 August. The Node
timing alternates eight 500-frame batches with and without instanced
outdoor submission, after 400 warm-up pairs. It includes selection,
camera culling and instance-buffer writes. It omits the renderer and
other Life workloads. ANGLE D3D11 on an RTX 5080 draws the production
geometry and instanced material hooks at 2560 × 1440 in a resident-buffer
fixture, with 120 GPU queries per configuration in ABBA order. The
fixture does not reproduce the integrated world's shader or draw load.

| High probe | Instances / draws / triangles | Node added p95 (ms) | ANGLE p95 before → after (ms) | Largest ANGLE increase (ms) |
|---|---:|---:|---:|---:|
| Sete Cidades eye | 10 / 1 / 3,350 | 0.008 | 0.004–0.009 → 0.013–0.014 | 0.010 |
| Évora montado eye | 7 / 1 / 2,205 | 0.006 | 0.004–0.005 → 0.014–0.018 | 0.014 |
| Praia da Rocha | 109 / 3 / 8,727 | 0.109 | 0.004–0.009 → 0.015–0.021 | 0.017 |

### Test results

The first clean targeted Life run passed 91 of 91 tests in 103.190 s, including
fishing boat placement and rendering fixtures. Three earlier Lisbon walker
digest mismatches did not recur in the final run. Against session baseline
`eef27dc`, the archived same-input replay had identical walker digests at
Comércio eye, Comércio centre and Rua Augusta.
After the street-bed alignment change, all 92 Life tests passed in
115.058 s, including the new tram contact and fallback regression test.

The two sequential isolated Ground waterfront benchmarks took 160.277 s
and 135.259 s. Four sites passed in the first run, while Cais do Sodré
failed and failed the aggregate test. All five sites and the aggregate
passed in the second run. Each site measured 396 first builds per variant.
The benchmark invokes the Ground terrain, road and area builders.

| Site | Run 1 wall p50 / CPU ratios | Run 2 wall p50 / CPU ratios |
|---|---:|---:|
| Ribeira | 1.022 / 1.000 | 1.004 / 1.031 |
| Ribeira das Naus | 0.987 / 0.996 | 1.020 / 1.044 |
| Cais do Sodré | 1.081 / 1.073 | 1.012 / 1.031 |
| Gaia | 0.969 / 0.968 | 0.984 / 1.011 |
| Aveiro | 0.982 / 1.005 | 0.993 / 1.010 |

The serial repository run completed in 988.573 s with 2,644 passes,
two skips for missing Copernicus inputs and two failures. The landmark
placement audit found 649 controls for 655 records. The survey replay
reported missing controls for the Furnas lagoon caldeiras, Biscoitos
pools, Machico bay, Capela dos Milagres and Forte do Amparo. The
waterfront benchmark passed in that run. It preceded the final
Porto street-bed and camera correction.

### Integration requests

Capture these poses at High on v10. They were checked offline against
rendered Ground worker mesh triangles and the engine's `sampleTerrain`.
The eye poses clear the higher of the two by 2.35 m. The three eye rays
clear the terrain by at least 0.74 m and face the subject. Passeio Alegre
uses the local timetable to select a passing line 1 car at 14:01.
The car base samples 8 mm above its rendered street bed, at rail-head
height. Visual verification in the integrated game remains pending.

```json
[
  {"name":"sete-cidades-pasture-eye","lat":37.84656035525434,"lon":-25.802910582856725,"h":344.05,"yaw":3.14,"pitch":0.04116684667601606,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"sete-cidades-pasture-40m","lat":37.84580583127935,"lon":-25.802888762774362,"h":399.52114712819457,"yaw":0,"pitch":-0.8133250176858944,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"evora-montado-grazing-eye","lat":38.514354335437474,"lon":-7.985661299303326,"h":215.54,"yaw":-1.55,"pitch":-0.13227449842250721,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"leziria-bulls-40m","lat":38.9587197177766,"lon":-8.98114028224112,"h":41.92590962076247,"yaw":0,"pitch":-0.6788734371869843,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"praia-da-rocha-beach-life","lat":37.11623428738732,"lon":-8.535108662411528,"h":30,"yaw":-0.9,"pitch":-0.5343440543346905,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"nazare-tent-rows","lat":39.59743855432287,"lon":-9.07385591070131,"h":30,"yaw":-2.35,"pitch":-0.49105716105428604,"mode":"fly","time":15,"date":"2026-08-15","weather":"clear_nortada","wait":35},
  {"name":"passeio-alegre-tram-eye","lat":41.14737463852187,"lon":-8.666713282126016,"h":6.75,"yaw":-0.4861502787782637,"pitch":-0.07252556456026618,"mode":"fly","time":14.016666666666667,"date":"2026-08-15","weather":"clear_nortada","wait":35}
]
```

### Enum requests

None.

## Wave 30 (W259)

At Chaves, planned square crossings and a local plaza route met beside the
same pavement. Walkers on those paths repeatedly slowed each other to a
standstill. The simulation now uses seed order to break ties between
intersecting flows in a stalled crowd. Same-direction following and vehicle
holds at crossing gates still apply.

Near submissions on narrow sidewalks and in stalled plaza queues reserve
0.80 m between same-floor body centres. Life tries a lateral offset along
the path normal first, within the lane bounds. When necessary it samples
along the same path up to 1.60 m away and respects the crossing hold point.
The existing water, surface height and building checks apply to relocated
poses. Life skips an individual submission if every compatible position is
occupied. This reserve applies within 64 m and leaves free-flowing plaza
pairs under the existing placement policy.

The fleet material stores a parked marker in the existing signed fade
attribute and decodes it before the dither. In the parked glass branch it
caps the peak component of combined direct and indirect specular at 0.32
in linear HDR, scaling both contributions together to retain the hue.
Diffuse paint, lights, the Props fallback and moving fleet use their
existing shading. Parked and moving instances still share the same LOD
batches, with no added attribute or draw call.

### Interfaces

```js
WalkerSpace#place(at, yaw, seed, group, surface?, canWalk?, queue?) // -> { e, n, h, next } | undefined
// queue: { lane, lateral, de, dn, distance, bound, stop } in the lane's metric frame
LifeModels#putWalker(at, yaw, seed, gait, speed, look, surface?, canWalk?, seat?, queue?) // -> void
createLifeVehicleMaterial(THREE, uniforms) // -> MeshStandardMaterial with the Life fleet shader hook
```

### Reproduction and measurements

```powershell
node test/life/w259-replay.mjs --baseline=8c2cacb
node test/life/parked-glass-readback.mjs
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js' test/characters/crowd-pose.test.js
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The Chaves Node replay uses High, v10, 21 June 2026 at 11:00 civil time,
clear nortada, 70 simulated seconds of warm-up and 200 steps at 12 Hz.
The eye is 364.352 m ASL. Peak same-floor submissions with a neighbour
closer than 0.60 m fell from 11 to 2. Frames above the two-walker limit
fell from 200 to 0. The final replay checked 21,392 pairs and saw a peak
of 18 placements, compared with 27,093 pairs and 20 placements before.
The closest pair over the full replay, including ordinary free-flowing
placements, was 0.2656 m before and 0.5526 m after. At the final frame
the Node visibility probe returned six visible Life walkers in both runs.

The `rossio-4m` and `alfama-golden` High controls retained the same
walker submission hashes (`e9858b526b28` and `f34b6b697889`). The W218
six-camera tests pin the updated poses, with the original instance and
cross-cascade triangle limits.

The W213 sweep exercised 43 outfit variants, 177,408 evaluated poses
and 116,433,504 active vertices. It measured a maximum forearm angle of
52.61° against the 55° limit and a maximum horizontal pose radius of
0.678 m against the 0.90 m limit. The stance knee reached 9.17°, the swing
58.83° and sole slip 0.00003 mm. The existing cycle covers 1.197 m in two
steps of about 0.598 m. The dry gait rotates the chest through ±4° of yaw
and adds no forward torso pitch. The Rossio gait stayed within the W213
limits and needed no animation change.

For `vila-vicosa-eye`, ANGLE D3D11 on the RTX 5080 rasterised the v10
parked van geometry with the real material hooks, the camera's ground
height plus 1.70 m and a Filmic display at +2.4 EV. The isolated material
fixture excludes the scene, atmospheric and post-processing passes.

| Lighting | Rear-glass pixels | Maximum luma before → after | Pixels above 245 before → after |
|---|---:|---:|---:|
| Solar direction at the camera date and time | 2,442 | 175.77 → 175.77 | 0 → 0 |
| Specular alignment stress at the same pose | 2,442 | 255.00 → 228.30 | 2,442 → 0 |

The unmarked moving material matched within one RGBA8 level across
both renders. The archived w32 screenshot's specified crop peaks at
240.21 luma, with a visibly concentrated white glint. That archived
frame and the isolated shader fixture have different lighting coverage.

### Test results

The focused Chaves, lateral reservation and shared fleet tests passed
3 of 3 in 10.795 s. The first Life and W213 run passed 89 of 96 in
171.121 s. The six W218 replay pose hashes and their parent used the
previous placement and failed. The revised tests pin the new hashes
and retain the limits on near instances and shadow-inclusive triangles.

All six revised W218 replays passed in the full suite. Triangle counts
include all three shadow cascades. The High limits are 24 near instances
and 151,098 triangles.

| View | Unique walkers | Near | Triangles |
|---|---:|---:|---:|
| Comércio, arch | 369 | 13 | 119,173 |
| Comércio, centre | 441 | 10 | 119,874 |
| Rossio, close | 250 | 11 | 120,570 |
| Aliados, 13:00 | 340 | 11 | 124,550 |
| Aliados, 17:00 | 383 | 8 | 124,146 |
| Rua Augusta | 384 | 14 | 150,488 |

The two sequential isolated waterfront runs passed 7 of 7 each in
125.195 s and 151.258 s. Each site measured 396 first builds per variant
under shared machine load.

The waterfront gate also passed in the full suite. CPU batch p95 is in
milliseconds per build. The paired gate uses wall p50 and pooled CPU
ratios against W181.

| Site | Run 1 wall / CPU ratios | Run 2 wall / CPU ratios | Full wall / CPU ratios | CPU p95, runs 1 / 2 / full |
|---|---:|---:|---:|---:|
| Ribeira | 0.999 / 1.010 | 1.030 / 1.038 | 1.032 / 1.070 | 39.00 / 36.50 / 46.83 |
| Ribeira das Naus | 1.000 / 1.017 | 1.008 / 0.991 | 0.989 / 1.017 | 36.50 / 34.00 / 36.50 |
| Cais do Sodré | 0.997 / 0.978 | 0.967 / 0.968 | 1.006 / 1.031 | 36.50 / 36.50 / 44.33 |
| Gaia | 0.942 / 0.903 | 0.924 / 0.940 | 0.963 / 0.974 | 18.33 / 18.33 / 20.83 |
| Aveiro | 0.981 / 1.003 | 0.993 / 0.983 | 0.991 / 1.004 | 34.00 / 39.17 / 41.50 |

The requested serial repository run completed in 1,314.479 s with
2,670 passes, one failure and two skips for unavailable Copernicus
TIFFs. The failed test was the Props
island field benchmark. Pico L1 built in 10.25 ms median and 12.73 ms
p90 against a 10 ms median limit. The isolated rerun passed with 5.85 ms
median and 7.65 ms p90, with one draw, 1,760 triangles and 11,264 bytes
in both runs. The Life, W213 and waterfront tests passed in the full run.

### Integration requests

Capture `chaves-eye` and `vila-vicosa-eye` from `wave30-street.json` and
`rossio-eye`, `rossio-4m` and `alfama-golden` from `tour-national.json` on
v10 at High. Use the same eye-level capture setup as the w32 reference.
Compare pedestrian centres and the glass hotspot in the W259 crop
regions. The worker did not launch a browser or run an integrated image
comparison.

### Enum requests

None.

## Wave 30 (W268)

Life consumes the furniture layout from Decor's live pavement fit.
Terrace guests take each chair's local easting, northing, facing and
base elevation, with the seat 0.46 m above the chair base. A group that
fails terrace clearance or terrain fit offers zero seats. The existing
square association, opening hours, weather and crowd budgets apply.
Tile-only replay callers retain the original table datum and rounded
pose coordinates. Older Decor payloads retain the box and cylinder
lookup.

The square allocator skips a bench group if Decor's live clearance query
rejects the bench footprint. The query uses the same OSM seed and
orientation as the rendered Prop bench. Generic Props remain in
their existing batches. The outdoor activity planner, fishing boat and
transit models, moving crowd placement and parked glass are unchanged.

### Interfaces

```js
terraceSeats(decor, quality) // [{ kind: 'terrace', people, x, y, reach }]
// Each person has tile-local x/y, absolute z, yaw and seat height.
// Life receives accepted groups through ctx.services.streetFurniture.decor(key).
```

### Verification

```powershell
node --test test/life/plaza-crowd.test.js test/life/walker-lod.test.js
```

The seat test compares guest bases with the fitted chairs on sloping
pavement and checks that rejected furniture contributes no sitters.
The two-file run passed 31 tests, including all six v10 High camera
pose digests and their three-cascade triangle budgets. The rendered
pavement audit, model budget and replay camera are in the
[Decor notes](../decor/NOTES.md#wave-30-w268).

### Integration requests

None.

### Enum requests

None.

## Wave 30 (W303)

Life streams moored sailing yachts, motor cruisers and small tenders from
the existing L0 tiles. The planner uses baked marina outlines, Ocean's
classified harbour-water IDs, wooden footways, and mapped pier polygons.
Where a source line retains its tags, explicit piers, pontoons and seamark
berths are also eligible. The v10 tiles supply the production geometry and
OpenStreetMap contributors (ODbL) supply the mapped features.

Slots follow pontoon arc length at approximately 4.25 m pitch, with a
maximum pitch of 5 m. The existing finger piers divide these rows where
mapped. Each hull must fit inside the basin and its owning tile. Dry raster
cells, elevated shore terrain, buildings, paving, pier footprints and
road ribbons exclude berths. A reserved 15 m long rectangle ahead of the
bow stays clear of fixed obstacles and other hulls. The same geometry
respects fishing hulls already produced by W239. Slot ranking and rounding
select roughly 78–84% of eligible berths from a stable basin seed, with
whole-boat rounding on small tile fragments.

The three models each have a detailed and simplified instanced batch.
The far sailing silhouette keeps its mast and hull. The near/far geometry
uses 240/40 triangles for yachts, 176/48 for motor cruisers and 148/28 for
tenders. Life draws them with the existing transport material in the
colour pass. The High preset simplifies at 235 m and culls at
1,350 m. Ultra reaches 1,500 m, with tenders capped at 650 m across presets.
Ocean's surface sample supplies tide and wave height, interpolated from
staggered 0.32 s sampling. Inland marinas with a confirmed standing-water
datum use that height. A seeded five-to-nine-second motion adds up to
3.5 cm of bob and 0.012 rad of roll. The mast rolls with the hull.

### Interfaces

```js
planMarinaBoats(tile, heightAt?, fishingBoats?, summary?) // Float32Array | undefined
// Optional summary array receives { id, eligible, occupied } per basin.
// Life's optional data.marinaBoats has Float32 rows of stride 8:
// [local east, local north, datum ASL, yaw, length, beam, model index, 24-bit seed]
// Model indices 0, 1 and 2 select the yacht, cruiser and tender.
MarinaFleet#add(key, data) // void
MarinaFleet#submit(models, player, quality, ocean, visible, elapsed, dt) // void
LifeModels#putMarinaBoat(type, far, at, yaw, scale, width, seed, pitch, roll) // void
```

### Verification

```powershell
node --test --test-concurrency=1 test/life/ 'test/life/*.test.js'
node --test test/life/marina-boats.test.js
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Node 24.19.0 passed all 104 Life tests in the module run, including the
existing fishing-boat tests. A targeted run after adding the inland
datum case passed all nine marina tests, including Caniçada at 150.53 m ASL.
The independent waterfront runs each passed 7 of 7 tests in 180.546 s
and 186.696 s. The table gives paired CPU batch p95 in milliseconds per build.
The serial repository suite finished in 2,568.497 s with 3,033 passes,
zero failures and two skips because the raw Copernicus TIFFs were absent.
It included all nine marina tests and the waterfront benchmark.

| v7 waterfront control | Run 1 p95 | Run 2 p95 | Full suite p95 |
|---|---:|---:|---:|
| Ribeira | 41.67 | 46.83 | 44.33 |
| Ribeira das Naus | 36.50 | 34.00 | 41.67 |
| Cais do Sodré | 41.67 | 41.67 | 46.83 |
| Gaia | 20.83 | 18.33 | 20.83 |
| Aveiro | 44.33 | 41.67 | 44.33 |

| v10 marina | Eligible | Occupied | Occupancy | Test floor |
|---|---:|---:|---:|---:|
| Cascais | 457 | 369 | 80.7% | 110 |
| Vilamoura | 876 | 731 | 83.4% | 170 |
| Marina da Horta | 104 | 82 | 78.8% | 49 |

Horta adds 34 boats at Cais de Santa Cruz and 14 in the adjoining harbour
water, for 130 in the replay area. The floor allows approximately one
boat per 10 m of mapped pontoon spine, leaving room for shore constraints,
tile edges and opposing rows. All 1,230 placed hull centres fell in wet
cells in the existing Ocean worker atlas at the three replay areas.
The decoded v10 coverage audit found occupied berths in all 20 coastal
locations named by W303, from 42 in Peniche's Marina da Ribeira to 731
in Vilamoura. The Caniçada fixture filled 38 of 48 eligible berths.

The paired CPU fixture ran the normal full-payload Node worker adapter
on four decoded v10 L0 tiles per marina, alternating Life from
`efa5cb4` and the candidate in one process. It warmed up six pairs and
measured 24 pairs. Regional inputs were prepared before timing. The
record includes base geometry, buildings, props and the available plugin
builders. CPU values are thread time per four-tile group under shared
desktop load. Browser bitmap painting and GPU uploads are outside the
Node timing. The initial coastal version and the final candidate returned
the following measurements.

| Marina and run | Mean CPU (ms) and change | CPU p50 / p95 before → after (ms) | Wall p50 / p95 before → after (ms) |
|---|---:|---|---|
| Cascais, coastal | 227.83 → 236.42 (+3.77%) | 219 / 282 → 234 / 282 | 263.06 / 385.61 → 283.01 / 381.21 |
| Vilamoura, coastal | 282.50 → 289.79 (+2.58%) | 282 / 328 → 297 / 345 | 352.93 / 583.60 → 369.31 / 445.47 |
| Cascais, final | 231.17 → 227.79 (−1.46%) | 234 / 266 → 234 / 281 | 283.61 / 361.55 → 282.50 / 399.02 |
| Vilamoura, final | 292.92 → 287.13 (−1.98%) | 297 / 344 → 281 / 328 | 333.92 / 429.97 → 360.78 / 472.93 |

Mean CPU meets the +5% target in both rounds. Tail measurements under
shared load varied by about one Windows thread timer increment. CPU
p95 reached +5.18% in the initial Vilamoura run and +5.64% in the final
Cascais run.

The native `CrowdCapture.cs` ANGLE/D3D11 fixture measured the three replay
poses on an RTX 5080 at 2,560 × 1,440. It drew the submitted geometry,
instance poses and Life material hooks with a fixture lighting shader
on a clear baseline with three empty shadow passes. Each ABBA entry
used 120 GPU queries. Integrated rendering costs, including reflections
and screen-space passes, require the client replay.

| Pose | Submitted boats | Draws / triangles | Baseline p95 (ms) | Boat p95 (ms) | Largest increase (ms) |
|---|---:|---:|---:|---:|---:|
| Cascais | 369 | 3 / 14,408 | 0.004–0.009 | 0.022–0.028 | 0.024 |
| Horta | 129 | 3 / 5,020 | 0.004 | 0.015–0.018 | 0.014 |
| Vilamoura | 731 | 6 / 33,824 | 0.004 | 0.030 | 0.026 |

### Replay and limits

Use High, 21 June 2026 at 15:00, in fly mode. Coordinates are latitude then
longitude. Height is in metres above sea level and angles are in radians.
The first two poses are the positions in `tools/qa/cameras/tour-w44.json`,
with fixed heights for the measurement.

| Camera | Lat, lon | Height | Yaw | Pitch |
|---|---|---:|---:|---:|
| cascais-marina-air | 38.688805, -9.415123 | 90 | 0.695 | -0.25 |
| horta-marina-air | 38.529305, -28.622555 | 102 | 0.785 | -0.25 |
| vilamoura-marina-air | 37.0738, -8.119 | 93 | 0.52 | -0.29 |

Coverage follows mapped berthing structures and confirmed water. The
coastal fallback is 0 m ASL. Inland marinas need a supporting mapped
water level. Missing or clipped structures, narrow
unmapped slips, and hulls or aisles crossing a tile edge can leave gaps.
The navigation clearance is local to each berth and the fleet is visual.
The retained screenshot evidence
shows the original empty pontoons. Live browser appearance is awaiting
the integrated replay.

### Integration requests

The implementation uses the existing bake and tile schema.

### Enum requests

None.

## Wave 40 (W335)

### Sparse trail populations

The 15:00 failures reproduce without evening venue weighting. Each refresh
(~0.38 s threshold at 12 Hz) offers more distinct seeds until the global
quality and time budget fills. Reducing the probability of one spawn only
delays saturation. The evening normalization still redistributes walkers
between lanes after the local population limit is known.

Life now builds sparse 64 m activity cells from decoded L0 features and
retains them on graph tiles. The cached demand samples buildings at 300 m
and 1 km, and visitor destinations within 300 m. The strongest normalized
signal, cubed, blends a small trail allowance into the original ceiling.
The allowance recognizes paths, tracks, footways, nearby parking as a
trailhead proxy, transit, food, shops, viewpoints, mapped landmarks and
May–September beaches. Dense areas retain the original candidate sequence.
The worker uses the existing walkable network. Tracks supply context but
do not create new walking rights.

Remote arrivals rank the two directions with separate seeded variation,
reject neighbours within 12–29 m at spawn and let one in four walkers
rest for 15–54 seconds before moving. This produces individual hikers.
There are no new poses, meshes or changes to vehicle demand.

### Interfaces

- `build(tile, opts = {})` adds `data.activity` (plain tile-local cells).
- `LifeGraph.add(key, data, surface, terrain, terraces, sampleGround)` retains
  these alongside the existing lanes. Old payloads retain the old ceiling.
- `weightedLanes(tiles, player, radius, activity, salt, demand, vehicle, weightWalker = undefined, remote = false)`
  returns candidates. Only remote pedestrian candidates receive spacing and ranking.
- Internal helpers in `trail-demand.js` are `activityCells(tile)`,
  `localDemand(graph, player, month)`, `demandAt(graph, player, month, previous)`,
  `walkerLimit(demand, ceiling, intensity)`, `rankHiker(choice, at, player)`
  and `hikerPause(seed, count)`. Tuning is grouped in `TRAILS`.

### Measurements

Node v24.19.0, local v10 data, working tree before and after W335.
Run `node client/life/measure-trails.mjs` for the two W80 poses, the three
W70 controls and Comércio. It uses the plaza tool's replay input, High,
760 m tile filter, decor, 40 s of simulation and clear weather. Undated
views use 22 June 2026. Totals exclude square guests. The 69 m column
counts submitted moving Life walkers. In sight counts submitted Life poses
inside the replay visibility test, including stationary figures. Digests
cover instance data, not rendered pixels.

| Camera | Walkers before → after | Moving within 69 m | In sight | Digest before → after |
|---|---:|---:|---:|---|
| Fanal | 1204 → 5 | 36 → 1 | 256 → 1 | 63a464c2a41d → bc8ce6ad8960 |
| Ribeiro Frio | 1204 → 13 | 49 → 0 | 262 → 2 | a777e82947bd → a6c0eb15a66e |
| Jerónimos front | 1217 → 1217 | 35 → 35 | 167 → 167 | 5a0657e5f1a5 unchanged |
| Clérigos | 1168 → 1168 | 45 → 45 | 51 → 51 | 4fb83860427e unchanged |
| Porto Ribeira night | 599 → 599 | 30 → 30 | 1 → 1 | cdacb54f537a unchanged |
| Comércio | 1244 → 1244 | 78 → 78 | 124 → 124 | a3a3c7d7c94b unchanged |

`node client/life/measure-crowd.mjs` measured Baixa (Augusta arch)
at 1244 → 1244 simulated walkers plus 84 → 84 shopping pedestrians,
399 → 399 instances. Rossio had 1220 → 1220 plus 84 → 84, 404 → 404
instances. `node client/life/measure-plaza-crowds.mjs comercio` also
ran before and after. The matching Comércio replay above includes
54 → 54 additional square guests. All urban count changes were 0%.

### Limitations and integration

Activity depends on loaded L0 coverage. Features use a representative
first vertex and cell centre, so a long road or large beach can be missed
near the radius boundary. Demand is recomputed after 16 m of movement,
on graph revisions, month or zone changes. Sparse settlements and city
edges are heuristic. The replay does not establish pixel visibility or
occlusion. Browser verification belongs to the architect. No rebake,
enum, external data, or cross-plugin changes are required.

### Validation

- `node --test --test-concurrency=1 test/life/ "test/life/*.test.js"`
  passed 109/109 in 91.125 s, no skips. The first development run exposed
  a building-free synthetic town. Dense POI activity now also supports full
  street demand. Four new tests cover refills and replay, direction, pauses
  and restart, urban equality, monotonic demand and season or tile changes.
- Two isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 each in 107.132 s and 106.592 s. Paired wall p50 ratios were
  0.947–1.024 and 0.956–1.027. Ribeira wall p50/p95 was 28.34/36.05 ms
  and 29.13/40.45 ms.
- Full suite, once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`:
  3160 tests, 3156 passed, 2 skipped, 2 failed, 0 cancelled in 1683.757 s.
  Both failures came from the same assertion at `test/engine/wave2.js:45`.
  It expects 15 plugin IDs. The working tree includes the additional
  `energy` entry in `client/plugins.js` (16 IDs). Both paths are outside
  W335 ownership. The integrated waterfront checks and Life tests passed.

### Round 2 — Summer beaches (W82 survey)

#### Diagnosis

The old summer gate was already open on 10 August at 15:00. Beach sites
never pass through the pedestrian lane normalization. The main failure
at Albufeira was range. The nearest sampled v10 sand cell inside a mapped
beach at or above 1.19 m was about 339 m from the camera, past the 275 m
High cutoff. Rocha had qualifying sand from about 247 m. The old 11 m
named / 17 m unnamed grid, 104-parasol limit per L0 tile and 25,100
triangle allowance charged at full near cost also eliminated sites before
the runtime chose an LOD. The original 320-instance batches were not full
at any W82 pose. At Nazaré the original survey submitted 91 parasols
and four flags. One parasol included one person on a towel.

#### Placement and runtime

- Coastal beach polygons get a 4.4 m grid aligned with a weighted mean
  of nearby rendered coastline directions. Aisles and seeded jitter break
  up the rows. Centres stay at least 8 m inland, leaving over 6 m clear
  after the 1.65 m support radius. Dry sand, slope, hole, road, building
  and fishing boat checks remain. Nazaré's existing striped tent rows
  retain priority. The old sparse planner remains a fallback without a
  usable coastline.
- The tile schema has no concession marker. Alternating blocks of aligned
  sunbeds use food POIs within 72 m as beach bar proxies, at least 32 m
  back from the coastline before jitter. The existing reclining figure is
  reused on the raised bed and on standalone towels. Swimmers use water-
  relative heads and shoulders 3–9 m offshore with mapped beach inland.
  Ocean supplies live heights when present and rejects dry samples.
- The worker stores candidate rows. The runtime samples round-one activity
  cells within 680 m of the tile centre, including adjacent tiles. Peak
  attendance ranges from 2.5% to 100% according to buildings and visits.
  Season and hour select stable subsets using the crowd weather rank.
  June and September use 48% of peak. July and August peak from 11:00
  through 17:00. The existing wind, cloud, rain, night and preset gates
  remain. No trail, plaza, vehicle or pedestrian demand changes in round 2.
- Detailed, medium, water and distant batches share a conservative 25,100
  triangle beach allowance per view. High uses 36/160/850 m cutoffs,
  32 detailed, 110 medium, 64 distant swimmers and up to 2,200 distant
  canopy instances. The latter use eight triangles including a reclining
  silhouette. Overflow canopies fall back to cheaper LODs. A seed histogram
  spreads the distant allowance over the visible beach. The distant batch
  writes transforms directly in floating-origin coordinates.

#### Interfaces and measurements

`planOutdoorLife(tile, style, heightAt, water, fishingBoats)` retains its
eight-float record layout. The internal BEACH table adds SUNBED, TOWEL,
SWIM and the runtime-only DOT. `beachTurnout(month, hour, uniforms, weather,
crowdWeather)` returns a fraction. `OutdoorLife.submit(models, player,
quality, visible, beachActive, ocean)` accepts a fraction or the original
boolean. `OutdoorLife.remove(key)` and `OutdoorLife.clear()` release
neighbourhood state. `LifeModels.putCanopies(sites, count)` fills the
distant batch. The new helper functions are `beachShore(tile)`,
`dryStrip(shore, x, y)` and `beachRows(tile, area, shore, place, swim)`.

Run `node test/life/outdoor-survey.mjs --summer --gpu --cpu`. High,
local v10 tiles, W82 camera coordinates and angles, eye used as height
above sea level, 2560 × 1440. Counts are submitted outdoor instances,
including flags and distant proxies, not pixel-visible individual people.
The native ANGLE/D3D11 test on RTX 5080 used 120 GPU queries per sample
in disabled/enabled/enabled/disabled order. Increases below use the
highest enabled p95 minus the lowest disabled p95.

| Camera | Instances before → after | Draws / triangles after | GPU p95 increase (ms) | Node p95 increase (ms) |
|---|---:|---:|---:|---:|
| Pescadores August | 0 → 132 | 2 / 1,204 | 0.009 | 0.079 |
| Rocha August | 23 → 2,234 | 2 / 18,008 | 0.035 | 0.834 |
| Nazaré August | 95 → 988 | 7 / 15,743 | 0.033 | 0.853 |
| Nazaré January | 0 → 0 | 0 / 0 | — | — |

The 100 × 64 m test beach required at least 100 people per 100 m of
shoreline. It produced 238 in August, 133 in June, 126 at 09:00 and
six in the remote fixture. January, night and rain produced zero.
A separate v10 neighbourhood check with a 3 × 3 tile window retained
196 of 3,537 candidates before LOD at Bordeira (0/0/-134/-536), versus
2,272 of 2,272 at Rocha (0/0/-70/-554). The same two round-one
measurement commands, `node client/life/measure-trails.mjs` and
`node client/life/measure-crowd.mjs`, reproduced all six round-one
instance digests and the same Augusta and Rossio counts.

The survey isolates outdoor rendering without live waves, occlusion,
or the rest of the scene. The live weather replay with Life and Characters
also confirmed turnout 1 at all August poses and 0 in January. Albufeira's
camera is over a missing sea tile, so that replay loaded terrain from
0.004° north before restoring the original camera coordinates. Bathymetry
and bar classification are approximate. Visual verification remains with
the architect. No browser, rebake, external assets or enum requests.

#### Round 2 validation

The same commands and 4096 MB Node heap as in round one gave the following
results on the shared working tree.

- Life: 112 passed, no skips or failures, 99.925 s.
- Isolated v7 waterfront terrain checks: 7/7 twice, 111.790 s and 110.105 s.
- Full suite, one serial run: 3,167 tests, 3,159 passed, six failures,
  two skipped, none cancelled, 1,838.166 s. No Life failure.
- The two occurrences of the engine plugin assertion still saw 16 IDs
  against 15 expected. The settled terrain shader measured 117,473
  characters against 117,000 allowed. Three QA fake-process tests failed
  during Windows UserDataDir policy verification.
- Targeted repeats passed all three QA checks and the terrain shader
  check. Only the engine assertion reproduced. No changes were made to
  the engine, plugin manifest, QA launcher, policy or Ground.

## Wave 40 (W350)

### Street-level mesh audit and changes

Compared with fc5bb30 using Node 24.19.0. The original fleet already had
wheel openings with returns, tread, rims, a bumper stripe and night lights.
The same small hatch and panel van covered two size classes each. The side
glazing was drawn 8 mm outside a solid cabin, the mirrors were boxes, the
doors usually had no cuts, and the taxi board was blank. Counts are
triangles per vehicle, before and after at near, then unchanged mid and far.

| Body | Before | Near | Increase | Mid | Far |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small hatch / compact | 406 | 500 | 23.2% | 306 | 132 |
| Saloon / estate / crossover | 406 | 480 | 18.2% | 306 | 132 |
| Small van / panel van | 430 | 472 | 9.8% | 302 | 132 |
| Green-roof / beige taxi | 418 | 524 | 25.4% | 318 | 144 |

- Life retains the shared lower shell, wheels and lamp assemblies. The new
  cabin has recessed panes, painted reveals, divided side lights, a crowned
  roof, swept mirrors, door seams and pulls. The grille has a separate bright
  blade. LED strips use the existing night uniform. Taxi signs have two
  readable directions. Neutral paints still dominate, with the old muted
  slate swatch replaced by dark green in both submission paths.
- The seven profiles share five regular batches plus two taxi batches per
  LOD. Scale comes from the moving seed or the parked tile-local position.
  Small and compact share a base mesh with different proportions and a
  switched rear quarter pane. The short van has side glass where the long
  one has a pressed panel. These are size and glazing variants, not seven
  separate mesh assets. The parked scale range of 0.95 to 1.05 keeps the
  short and long van matrix lengths on opposite sides of 1.0.
- The existing near walker already had eight scalp styles, articulated
  thumbs, separate shoe joints and garment colours. Its neck was mostly
  covered by the collar and its two leg tubes met the shirt without a
  pelvis. Lowered the neckline, filled the hips with a trouser band, shaped
  the shoulders, extended the mittens and thumbs, added a sole lip, swept
  the short cut up and added a strapped daypack with a pocket for one of
  five packed-style residues. Seated and venue poses omit the bag. Smaller
  eye and scalp rings pay for these changes. The final Life near batch
  retains 2,898 dry / 2,996 wet triangles. High mid stays 801 / 899, standard
  mid and shadow 761 / 835, far 190 / 224. No new attributes or draws.
- Kept the shared car fade at 25–35 m and 76–94 m. Extending near to
  60 m would change simultaneous draws. Walker promotion by projected
  size now also respects a hard 60 m radius. The usual 29 m near threshold,
  hysteresis, gait, route selection and parking positions are unchanged.
  Transit and the separate Props fallback are unchanged.

### Interfaces and constraints

- `streetCarGeometry(T, model, lod = 0) -> BufferGeometry` and
  `bodyScale(model, seed) -> number[3] | undefined` in
  `client/life/street-cars.js`. Internal Life helpers. The near builder
  expects the non-indexed Props triangle stream and its belt-line boundary.
  Surface codes -1, -2 and -3 denote paint, van side panel and hatch quarter
  pane respectively, resolved by the Life material. Glass remains opaque.
- `crowdGeometry(THREE, lod, includeWeather = false, { matchNear = false, bags = false } = {}) -> BufferGeometry`.
  Only Life opts into daypacks, using tint 19 in its colour and shadow
  programs. Other consumers retain the default. No simulation, schema,
  enum or tile changes. No integration requests or rebake.

### Reproduction and evidence

- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w350.json --fix --out logs/polish-w350-final-fixed.json`
  passed eight of eight without movement on v10. Use a fresh output name
  for a repeat. Camera heights are absolute, computed from 1.65 m above
  ground except the A1 at 20 m. High CPU replays after 30 seconds gave
  the following near submissions (walkers, cars) before depth occlusion.
  These are frame samples. A live capture can differ.

| Pose | Walkers | Cars | Inspect |
| --- | ---: | ---: | --- |
| baixa-rua-aurea | 0 | 4 | van glazing and parked paint |
| avenida-liberdade | 7 | 3 | kerb silhouettes and walking |
| porto-aliados | 8 | 0 | shoulder line and clothing |
| funchal-avenida-mar | 7 | 4 | hatch proportions and mirrors |
| suburban-parking | 2 | 6 | wheels and ride height |
| a1-traffic | 0 | 1 | moving LOD transition |
| rossio-night | 0 | 2 | front and rear emission |
| comercio-arsenal | 14 | 2 | near crowd and vehicles together |

- `node test/life/polish-angle.mjs` and
  `node test/life/polish-angle.mjs baixa-rua-aurea` use the W344 native
  ANGLE timer, D3D11 RTX 5080, 1920 × 1080, 100 alternating pairs of 16
  frames after warm-up. Under load, the final Arsenal replay was 41,384
  to 41,552 triangles, three draws both ways. Baseline/candidate p50
  0.02354/0.02230 ms, p95 0.17810/0.16008 ms, paired difference p95
  +0.11973 ms. Rua Áurea was 1,648 to 1,912 triangles at four draws,
  p50 0.01418/0.01373 ms, p95 0.10793/0.07971 ms, paired +0.04784 ms.
  Earlier Arsenal runs before adding hatch quarter glass gave paired
  +0.07796 and +0.14610 ms. The timer measures expanded, static near
  triangles at matched High poses and scales with a simple fragment
  shader. It omits skinning, other passes, actual instancing and full scene
  lighting. The fleet shader hooks compiled separately in the same run.
  The measured geometry delta is inside +0.25 ms. Integrated frame cost
  and visual appearance remain unverified. No browser launched.
- The first near/mid mask check after raising the side-part hairstyle
  gave a minimum area ratio of 0.85967 against >0.86. Kept the side part
  intact and gave the separate short cut the swept crown. The existing
  four-angle test now gives 0.869 without relaxing its limits.
- Two serial isolated runs of `node --test --test-concurrency=1 --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 each in 185.311 and 149.791 seconds. Paired wall p50 ratios
  against a7d71b8 in Ribeira, Ribeira das Naus, Cais do Sodré, Gaia and
  Aveiro order were 0.996/1.020/0.986/1.134/0.993 and
  1.036/0.990/0.980/0.934/0.984. Other workers shared the machine.
- `node --test --test-concurrency=1 "test/life/*.js"` passed 126/126,
  no skips, 160.812 s on the final revision of the meshes. It covers
  ANGLE walker shader links, projected LOD masks, a gait cycle, seven
  bounding-box profiles, paint, glazing, model determinism, the 60 m cap
  and a 96-instance mixed fleet with seven draws. The initial module pass
  before the last refinements and extra regression test passed 125/125.
- Full suite once with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
  3,265 tests in 1,877.059 s, 3,261 passed, two skipped (missing Copernicus
  TIFFs), two failures, none cancelled. Node counted the Ribeira timing
  assertion and its parent waterfront group. Paired wall p50 ratio 1.103
  exceeded 1.055 and CPU ratio 1.073 exceeded 1.02. The candidate wall
  p50/p95 was 45.42/104.13 ms against 41.38/82.91 ms. Both earlier
  isolated checks passed. The full run overlapped other work, including
  final Life verification. The cause of the timing difference is uncertain.
  No Life test failed. No Ground files or thresholds were changed.

### Round 2

The eight comparisons in `logs/w3501-r1/` showed that even with recessed
glass the flat bonnet, straight flanks and square-ended roof still
dominated at street distance. The red crossover in Alto da Faia and the
dark car in Rua Áurea were particularly clear. The A1 shot had no close
car at capture time. The Aliados view primarily showed pedestrians.

The near branch of `streetCarGeometry(T, model, lod = 0)` now constructs
the whole shell in `street-cars.js`. It no longer extracts triangles from
the shared Props model. The same API, instance scales, shaders, batches,
fades and unchanged Props mid/far geometry remain in use. No changes to
walkers, placement, simulation, transit, camera files or tiles this round.

- A rising, crowned bonnet reaches the windscreen at the front axle.
  Five or six transverse bows curve the roof longitudinally and across
  the narrowed cabin. The saloon's rear window ends at the rear axle,
  leaving a boot deck. The hatch ends behind that axle. The van extends
  to the last corner and has the steepest windscreen. The short and
  panel van retain the sliding glass/paint switch.
- The sill widens through two side segments and turns inward at the
  belt crease. Painted flares stand 34 mm proud of each side (51 mm on
  the crossover). The dark wheel wells close the former daylight gap.
  The revised wheels spend triangles on exposed tread, a dark inner
  face and dished eight-sector rims. Sill heights before placement are
  145 mm on the saloon and 260 mm on the crossover.
- Both bumpers turn down into a dark valance. Lamp clusters wrap around
  the corners. The plain 520 × 110 mm white plates have a 42 mm blue
  strip on the viewer's left, front and rear.

| Model | Original | Round 1 | Round 2 | Change vs original | Screen angle from horizontal |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hatchback / compact | 406 | 500 | 522 | +28.57% | 28° |
| Saloon | 406 | 480 | 498 | +22.66% | 26° |
| Estate | 406 | 480 | 496 | +22.17% | 29° |
| Crossover | 406 | 480 | 496 | +22.17% | 33° |
| Van | 430 | 472 | 486 | +13.02% | 47° |
| Both taxis | 418 | 524 | 542 | +29.67% | 26° |

Angles are measured from glass normals before instance scaling. Both
hatch scales also pass the 25–30° test. The regression test now pins
the original fc5bb30 triangle counts. The taxi has only one triangle of
headroom. The exact window and wheel silhouettes change during the
existing 25–35 m dither because the mid mesh remains unchanged.

Validation on Node 24.19.0

- `node --test --test-concurrency=1 "test/life/*.js"` passed 129/129
  in 88.655 s, zero skips. Added checks for rake and bonnet rise,
  crown and tumblehome, hatch versus boot, convex sides, arch lips,
  ride height and the plate dimensions, colour and winding.
- Local CPU projections in `logs/w350-r2-compare.png` show the original
  and revised side views, then original and revised front three-quarter
  views. `logs/w350-r2-profiles.png` also shows the rear. These use flat
  lighting and unscaled meshes without the variant shader. They helped
  catch wheel-well gaps and an initially peaked roof. No browser launch.
- `node test/life/polish-angle.mjs` with the default view, then with
  `baixa-rua-aurea` and `suburban-parking`. Same High replay and timer
  as round 1, RTX 5080 D3D11 under shared load. Fleet shader linked on
  all runs. Times below are milliseconds for the near geometry only.

| View | Original → new triangles | Draws both | Original p50 / p95 | New p50 / p95 | Paired p95 delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| Comércio / Arsenal | 41,384 → 41,592 | 3 | .01373 / .01591 | .01453 / .01631 | +.00230 |
| Rua Áurea | 1,648 → 1,976 | 4 | .01087 / .03321 | .01090 / .02453 | +.01224 |
| Suburban parking | 8,256 → 8,814 | 5 | .01148 / .01333 | .01132 / .01317 | +.00140 |

All paired deltas were below +0.25 ms. Integrated GPU time and in-game
appearance remain unmeasured. Use the same eight W350 cameras, especially
the parking and Rua Áurea fronts and the Liberdade rear, for comparison.
The same CPU comparison against the integrated first round (b89ef09) is
in `logs/w350-r1-vs-r2.png`. Each pair shows round 1 first.

- Isolated `v7 waterfront terrain` runs passed 7/7 twice in 127.229 and
  128.476 s. The full-suite waterfront test also passed.
- One full serial run with `NODE_OPTIONS=--max-old-space-size=4096` and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  took 1,675.695 s. Of 3,298 tests, 3,295 passed, one failed and two
  skipped for missing Copernicus TIFFs. The only failure was the Props
  Pasture L1 warm build at 10.74 ms median against a strict 10 ms limit
  (`test/props/island-fields.test.js:489`). An isolated repeat with
  `--test-name-pattern="island fields bound per-tile"` passed at 8.09 ms.
  The timing failure did not reproduce. Its cause is undetermined.

## Wave 40 (W358)

### Scope and ranked audit

Ranked by visible missing structure in the pre-change builders at d885414,
then grouped by shared geometry. The first eleven families changed.

1. Motorbike. The rider had no limbs, the handlebar lacked forks and the
   helmet was a box. Added a connected rider, visor, forks and wheel hubs.
2. Moliceiro. The old floating benches and flat bow panels gave way to a
   continuous swept hull with coloured strakes and embedded seats.
3. Lisbon Remodelado. Added faceted ends, three front cab windows, steps, timber doors, a raised roof and a jointed
   collector. The funicular shares the body without the collector.
4. Carris-style and STCP-style buses. Replaced shallow window strips with
   framed glass, twin passenger doors, mirrors, hubs and a deeper windscreen.
5. Articulated tram. Added low-floor door bays, bellows and a centre collector.
6. Cacilheiro. The single cabin block now has deck edges, a wraparound
   wheelhouse, radar, funnel and a continuous rubbing strip.
7. Tagus catamaran. Retained both narrow hulls, added blue deck bands,
   cabin end glazing, side bays and a separate bridge roof.
8. Lisbon and Porto suburban units. Added double doors, cab glazing,
   roof shoulders, two axles per bogie and collectors on the cab cars.
9. Lisbon and Porto metros. Shared the urban doors and connections,
   with overhead collection only on the Porto model.
10. Intercity and diesel. Reworked the Alfa sloping windscreen, lights
    and coupler. Both use the longer passenger bays and paired axles.
11. Porto heritage tram. Retained the brown palette and single pole,
    added a solid pole section, stepped roof and closely spaced bays.

The tuk-tuk already had a separate roof, seating, glazing and three wheels.
The rabelo retains the same dimensions, mast and cargo. Fishing models
(xavega, seiner and bote) already have dedicated near/far hulls, painted
detail or working gear. Marina craft have their own LOD and mooring system.
No separate moving bicycle, kick scooter or scooter service exists in
Life. The motorbike is the only powered two-wheeler in the traffic selector.
Adding a new category would change the simulation. The cycle lane and
Nazaré are controls, not guaranteed spawns.

### Interfaces and verification

No public API, animation, route, schedule, capacity, shader, tile or
enum changes. LifeModels.put(model, at, yaw, grade, seed = 0, gait = 0,
speed = 0, look, fade = 0, surface, weather, seat, shadow = false) still
submits one instance for each of these models. Near and mid use the same
geometry in one batch per model. The amber display marks are deliberately
generic because a batch can serve multiple lines. All new surfaces use
the existing opaque material. No transparency or additional passes.

The new transport.test.js submits 23 models at 10, 50 and 200 m in two
independent builds. It checks matching geometry attributes, 69 positions,
23 batches and the common material. The local 1,024 triangle guard covers
the 940-triangle tram. An initial experimental 900 guard did not.
The Three adapter also rejects non-finite attributes and degenerate triangles.

Run node test/life/transport-pixels.mjs with d885414 available in git.
A CPU depth buffer compares flat RGB at 1280 by 720, vertical FOV 67
degrees, near plane 0.1 m and a 0.9 radian three-quarter view. Percentages
use the union of covered pixels. This measures visible change, including
palette changes, not visual quality. At 10 m long vehicles are cropped.
The motorbike at 200 m has only 13 covered pixels.

| Model | Triangles before / after | 10 m % | 50 m % | 200 m % |
| --- | ---: | ---: | ---: | ---: |
| Motorbike | 148 / 420 | 61.63 | 62.18 | 38.46 |
| Lisbon bus | 404 / 684 | 49.61 | 49.93 | 48.80 |
| Porto bus | 432 / 684 | 96.05 | 94.54 | 96.17 |
| Lisbon tram | 460 / 940 | 53.01 | 52.12 | 56.02 |
| Porto tram | 636 / 912 | 94.84 | 93.68 | 94.21 |
| Articulated cab | 348 / 516 | 45.49 | 52.67 | 54.20 |
| Articulated centre | 276 / 524 | 57.19 | 63.46 | 67.59 |
| Lisbon suburban cab | 468 / 668 | 42.72 | 51.46 | 49.26 |
| Porto suburban cab | 420 / 628 | 53.79 | 52.29 | 54.82 |
| Lisbon metro cab | 420 / 596 | 47.98 | 54.41 | 55.03 |
| Porto metro cab | 348 / 516 | 42.23 | 50.86 | 47.08 |
| Alfa cab | 506 / 568 | 45.33 | 50.30 | 46.13 |
| Diesel cab | 468 / 596 | 42.61 | 53.00 | 49.89 |
| Moliceiro | 184 / 284 | 100 | 100 | 100 |
| Ferry | 284 / 472 | 49.28 | 42.91 | 42.33 |
| Catamaran | 312 / 476 | 51.61 | 40.15 | 37.87 |

### Cameras and High replay

Run node tools/qa/pose-check.mjs tools/qa/cameras/polish-w358.json --fix
--out <fresh-output-path> on one line. The final eight poses passed with
zero displacement. The Conceição rails, Praça do Comércio bus stop and
Belém cycleway positions were corrected against decoded v10 tiles.
At 15:00 on June 22 check platform and door alignment, contact at the
wheels, roof silhouettes and the waterline. The pose check does not
verify vehicle visibility or arrival times.

Run node test/life/transport-angle.mjs. The High replay uses a 760 m
tile radius and 30 s settling. In camera order the changed batches
submitted 22, 9, 28, 27, 2, 8, 0 and 22 instances. Lisbon bus stop was
busiest by submitted triangles, 9,712 before and 18,152 after, five
draws each. The native ANGLE timer uses the same poses, expanded geometry
and simple fragment shader at 1920 by 1080 on RTX 5080 D3D11. It measures
geometry cost under shared load, not integrated frame time. No browser.

Run node test/life/transport-angle.mjs lisbon-bus-stop --repeat to
repeat the busiest replay three times. Initial results under shared load
with Life tests active, milliseconds per draw sequence.

| Run | Before p50 / p95 | After p50 / p95 | Paired p50 / p95 |
| --- | ---: | ---: | ---: |
| Survey | .09428 / 1.72216 | .46507 / 1.67662 | .00111 / 1.14849 |
| Repeat 1 | .01448 / 1.72395 | .01409 / 2.12749 | .00006 / .77776 |
| Repeat 2 | .01264 / 1.11284 | .01286 / 1.07458 | .00004 / .05853 |
| Repeat 3 | .06214 / .22624 | .10268 / .28630 | .02931 / .19323 |

Two of four paired p95 results exceeded +0.2 ms. The timer includes
glFinish and wall-clock scheduling. The cause of the variance is uncertain.

### Serial validation

- node --test --test-concurrency=1 "test/life/*.js" passed 130/130
  in 280.715 s without skips after the interrupted session.
- node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
  ran twice in isolation. First 7/7 in 267.035 s, then 5/7 in 297.778 s.
  Ribeira and its enclosing benchmark failed on the second run. Paired
  wall p50 ratio 1.184 exceeded 1.055 with CPU ratio 1.034 above 1.02.
  The first run measured 1.029 wall and 1.053 CPU. No ground edits.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  took 3,487.988 s. Of 3,542 tests, 3,538 passed, two failed and two
  skipped for missing raw Copernicus TIFFs. The failures were Cais do
  Sodre (wall 1.083 versus 1.055 and CPU 1.026 versus 1.02) and its
  enclosing waterfront performance test. Ribeira passed in this run.

### Post-suite ANGLE checks

Same selection and timer after the full run. Add --control after --repeat
to submit the candidate twice as an A/A control.

| Run | Before p50 / p95 | After p50 / p95 | Paired p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| 1 | .01169 / .12317 | .01226 / .11327 | .00054 / .04254 |
| 2 | .19213 / .58775 | .16362 / .67217 | -.00187 / .40806 |
| 3 | .01264 / .04701 | .01332 / .07058 | .00006 / .05509 |
| A/A 1 | .01346 / .08393 | .01361 / .05653 | -.00003 / .01291 |
| A/A 2 | .01026 / .01169 | .01039 / .01783 | .00025 / .00614 |
| A/A 3 | .05381 / .18632 | .06558 / .15665 | -.00049 / .11989 |

Overall four of seven A/B runs passed. Even identical inputs yielded up
to +.11989 ms paired p95, but this does not explain all the excursions.
The +.2 ms target remains unverified under variable machine load. Repeat
on a quiet GPU before performance sign-off. Integrated appearance and
frame timing were not tested.

### Integration requests

No tile rebake, new enums or dependency changes required.

### Round 2 ? scheduled views and transport detail

Round 1 proved valid camera poses but did not check the subject. The
new tools/qa/cameras/polish-w358-r2.json preserves the approved Cacilhas
view and adds separate 15E and STCP views to the original eight subjects.

The manual capture starts at noon on the specified date, freezes civil
time, rounds setTime to a whole minute and steps Life independently of
the timetable. I searched the generated services with collectTransit at
whole local minutes on 2026-06-22. I used the mapped stop and cycleway
positions with seeded Life traffic for the two buses and the motorbike.
These have no timetable. Their positions depend on the exact High warm-up
and the available road tiles. The cycleway looks across the Cascais line
and the adjacent road. There is no bicycle entity. The beach uses the
actual beached xavega records instead of looking out over open water.

Run node --test test/life/transport-cameras.test.js. It replays the
existing High capture warm-up using v10 L0 tiles within 760 m, the Life
plugin, weather and the character plugin. It samples a final zero step,
matches service names to actual submitted positions and projects every
vertex with instance yaw, grade and scale. The full mesh must lie inside
95% of the normalized 67-degree vertical field at 1280 by 720 with the
near/far planes enforced. A ray to the body must also clear the sampled
terrain and building colliders. The test checks a minimum on-screen size
and the exact camera list. It skips data-dependent cases without v10.
No mock spawns, timetable edits, fixed vehicle poses or runtime hooks.

| Camera | Civil time | Target | Distance m | Projected bounds px |
| --- | --- | --- | ---: | ---: |
| conceicao-28e | 11:01 | 28E | 12 | 220 x 289 |
| porto-tram-1 | 11:14 | Porto-Tram-1 | 11 | 373 x 270 |
| lisbon-bus-stop | 15:00 | Bus from Avenida Infante Santo stop view | 101 | 25 x 19 |
| sodre-train | 11:07 | CP-Cascais cab | 19 | 483 x 240 |
| cacilhas-ferry | 15:00 | Cacilhas | 65 | 266 x 128 |
| aveiro-moliceiro | 11:01 | Aveiro-Moliceiro | 13 | 516 x 148 |
| nazare-boats | 12:30 | Xavega | 13 | 356 x 137 |
| belem-cycle-lane | 11:17 | Motorbike and CP-Cascais | 92 / 32 | 6 x 10 / 310 x 127 |
| belem-15e | 11:05 | Articulated 15E cab | 18 | 318 x 141 |
| porto-stcp | 15:00 | STCP from Avenida dos Aliados | 141 | 39 x 13 |

11/11 camera tests passed in 29.654 s. The separate pose check with
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w358-r2.json --fix
--out <fresh-output-path> reported ten clean views and zero movement.
Bounds are not pixel coverage. The traffic exclusion radius at spawn
(192 m on High) limits close bus and motorbike shots. Small dynamic
subjects, foliage, props and other vehicles can obscure one another.
The tests do not establish final screen visibility through those objects
or verify text readability. No browser or integrated screenshots.

#### Model changes

The Lisbon and Porto cars now use single solid trolley poles, pivot
bases and contact shoes, shaped buffers, timber window bevels, transoms
and projecting destination cases. The articulated tram has a swept
double-shell cab, contrasting skirts, roof equipment and ribbed gangways.
Suburban cabs have divided glazing, lamp housings, collector insulators,
contact strips and continuous upper and lower livery bands. Both city
buses get forward mirror arms with separate rear-facing glass, door
rails, sills and panels. Raised amber segments mark the LED boards.
No company marks or fixed route number on shared models. Moliceiro
paint follows the high curved prow and stern. Xavega and bote hulls
use brighter palettes and higher stems at both LODs. No change to
Cacilhas, simulation, fleet sizes, placement, public APIs or materials.
The geometry tests now check the distinct poles, collectors, doorside
mirrors, lights and hull heights.

#### Round 1 to round 2 offscreen comparison

node test/life/transport-pixels.mjs uses the original git baseline by
default. For the incremental comparison W358_SNAPSHOT pointed at a
local copy of round 1 models.js and fishing-geometry.js saved before
editing. The comparison uses the same flat RGB raster and union metric
as round 1. Fishing instance tints are not included.

| Model | Triangles before / after | 10 m % | 50 m % | 200 m % |
| --- | ---: | ---: | ---: | ---: |
| Both buses | 684 / 912 | 7.39 | 7.25 | 6.19 |
| Lisbon tram | 940 / 992 | 8.03 | 7.97 | 14.87 |
| Porto tram | 912 / 1012 | 7.97 | 6.40 | 14.51 |
| Articulated cab | 516 / 628 | 20.71 | 16.81 | 10.37 |
| Articulated centre | 524 / 632 | 25.86 | 26.93 | 20.62 |
| Lisbon suburban cab | 668 / 836 | 25.19 | 11.93 | 8.81 |
| Porto suburban cab | 628 / 796 | 16.33 | 12.97 | 10.03 |
| Moliceiro | 284 / 416 | 92.40 | 85.59 | 80.56 |
| Xavega near | 334 / 334 | 11.25 | 7.03 | 6.59 |
| Xavega far | 196 / 196 | 12.65 | 7.92 | 5.38 |
| Bote | 174 / 174 | 7.02 | 7.54 | 4.35 |

#### High replay under shared load

node test/life/transport-angle.mjs --r2 --repeat uses the new cameras
and capture warm-up. Cais do Sodre had the highest submitted cost with
31 instances and five draws. Original, round 1 and round 2 submitted
8,820, 18,304 and 20,416 triangles respectively. Repeated the same view
with sodre-train and W358_SNAPSHOT, then with --control to compare the
round 2 geometry to itself. RTX 5080 D3D11, paired milliseconds.

| Comparison | Paired p50, three runs | Paired p95, three runs |
| --- | --- | --- |
| Original to round 2 | .00130 / .00166 / .02729 | .00408 / .97721 / .78198 |
| Round 1 to round 2 | .00072 / -.00012 / .00561 | .19607 / .30825 / .82426 |
| Identical round 2 | .01189 / -.00013 / .00034 | .69133 / .12248 / .22328 |

Each group exceeded the +.2 ms bound twice, including the identical
control. Timing is inconclusive. The extra 2,112 triangles are real.
No change to the threshold or timer. No tile rebake or enum requests.

#### Round 2 validation results

- node --test --test-concurrency=1 "test/life/*.js" passed 142/142 in
  187.335 s, no skips. All ten camera checks also passed in the full run.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  took 3,864.758 s. Of 3,617 tests, 3,607 passed, eight failed and two
  skipped for missing Copernicus TIFF inputs.
- The eight failures were Ribeira (wall/CPU ratios 1.080/1.109), Cais do
  Sodre (1.084/1.086), the enclosing waterfront benchmark, Cabo Girao
  cliff preparation (79.64 ms p95), dense Props (38.03 ms median),
  island fields Pasture L0, the QA hand-off fixture (Windows UserDataDir
  policy verification failed before the expected exit diagnostic), and
  dense tile decoding (43.855 ms p95). No changes to these modules.
- git diff --check passed for the Life edits. No commit.

### Round 3

The historic trams carry actual route digits on a 3 by 5 grid, with a timber
surround, divided glazing and a heavier trolley pole. The transit submitter
passes only the heritage line number through the seed slot. Two 15-bit
numeral masks use the existing instance colour channels and negative tint
indices select the lit cells. No additional materials, textures or batches.
The 15E gains twin wheelsets with hubs clear of the paired doors, darker
window bands, bellows and a collector on the middle module. The suburban
cabs have split glazing, projecting couplers, stronger waist bands and
roof collectors. The shared passenger window treatment also affects metro,
diesel and Alfa stock. Both bus bodies have stepped glazing, separate door
leaves, contrasting handles, wheel arches, destination LEDs, a rear grille
and light stacks. No changes to traffic, routes, timetables or spawn counts.

The ferry and catamaran have a raised bridge, rails, lifebuoys and a capped
funnel. The moliceiro has a swept returning stem, contrasting painted panels,
mast and yard. The xavega has eyes inset into the strake, bright hull bands,
a raised foredeck and contrasting thwarts. The near/far xavega uses 374/188
triangles against 400/200. Both buses reach 1,024 triangles. The fixed
transport placement test still submits 69 instances in 23 batches.

#### Camera replay and isolated pixel proof

tools/qa/cameras/polish-w358-r3.json retains seven poses. All ten passed
pose-check with --fix --out to a separate file. At 17:00 the actual passing
traffic seeds 579609346 (Lisbon) and 3087776594 (Porto) are 16 and 14 m
away. The legacy Lisbon camera name identifies a passing bus, with no
scheduled dwell. At 11:01 the canal edge pose aims towards the painted
stem. The forward section (local z <= -3.6 m) projects to 479 by 424 px,
37.4% of frame width. No submitted pedestrian centre crossed the tested
foreground corridors for either bus or the bow.

The test replays the High capture warm-up on v10 tiles with frozen civil
time, checks the submitted model, route or moving seed, projected bounds
and terrain/building sight line. The mask tool uses those same transforms.
It isolates one instance per camera, including just the cab for rail views
and the Cascais cab at the cycle lane. The 15E collector belongs to the
separately measured middle module. The CPU depth raster uses 1280 by 720,
67 degree vertical field, flat vertex colours and instance tint. It excludes
other vehicles, props, water, lighting, shadows and post-processing. These
are model differences, not a guarantee of unobstructed final scene pixels.

Set W358_SNAPSHOT to the directory containing the pre-edit round 2 copies
of models.js and fishing-geometry.js (SHA256 prefixes 16762165EF9E6956 and
F578568DD138EFCF). Both were uncommitted. Without that override the tools
compare to d885414. Run node test/life/transport-masks.mjs [new.png] for
the following table and optional paired crops in camera order. Denominator
is the union of both silhouettes. Changed includes any RGB or coverage
difference. Strong counts coverage changes or at least 32 levels in any
8-bit channel. Outline counts coverage changes alone.

| Camera | Distance m | Changed / union | Changed % | Strong % | Outline % |
| --- | ---: | ---: | ---: | ---: | ---: |
| conceicao-28e | 12 | 17379 / 43212 | 40.22 | 27.05 | 0.67 |
| porto-tram-1 | 11 | 22484 / 56910 | 39.51 | 19.43 | 2.38 |
| lisbon-bus-stop | 16 | 20692 / 39404 | 52.51 | 23.56 | 1.15 |
| sodre-train | 19 | 31475 / 65075 | 48.37 | 15.96 | 2.44 |
| cacilhas-ferry | 65 | 7602 / 21753 | 34.95 | 34.23 | 7.13 |
| aveiro-moliceiro | 8 | 191232 / 191232 | 100.00 | 74.09 | 32.99 |
| nazare-boats | 13 | 7736 / 17689 | 43.73 | 43.73 | 0.08 |
| belem-cycle-lane | 32 | 10883 / 23993 | 45.36 | 13.80 | 1.73 |
| belem-15e | 18 | 19082 / 34127 | 55.91 | 30.19 | 3.88 |
| porto-stcp | 14 | 25116 / 47400 | 52.99 | 29.11 | 0.70 |

node test/life/transport-pixels.mjs measures a standard three-quarter view
with default tint and viewport clipping for large vessels. Changed shares
in percent are independent of the above camera replay.

| Model | 10 m | 20 m | 50 m | 200 m |
| --- | ---: | ---: | ---: | ---: |
| Carris bus | 60.93 | 60.93 | 60.38 | 55.71 |
| STCP bus | 61.90 | 62.03 | 61.43 | 58.57 |
| Lisbon tram | 39.00 | 38.97 | 39.12 | 40.53 |
| Porto tram | 38.88 | 39.32 | 39.13 | 40.84 |
| 15E cab | 54.64 | 55.81 | 56.36 | 57.38 |
| 15E middle | 66.18 | 60.81 | 58.87 | 62.36 |
| Lisbon EMU cab | 57.15 | 52.68 | 52.87 | 55.12 |
| Porto EMU cab | 52.56 | 49.20 | 50.06 | 49.75 |
| Moliceiro | 100 | 100 | 100 | 100 |
| Ferry | 24.11 | 23.02 | 25.99 | 23.97 |
| Catamaran | 20.32 | 23.48 | 25.57 | 24.88 |
| Xavega near mesh | 35.61 | 30.11 | 25.95 | 21.98 |
| Xavega far mesh | 36.63 | 31.66 | 28.10 | 25.26 |

#### Round 3 validation

node test/life/transport-angle.mjs --r3 --repeat selected sodre-train,
31 transport instances, 20,416 to 21,328 triangles. Paired p95 deltas on
RTX 5080 ANGLE D3D11 were +0.03199, +0.02601 and +0.03536 ms, within
+0.2 ms. This times geometry with the native test shader. The actual
route colour shader chunks compiled and linked separately in all three
runs. No browser, tile rebuild or commit. No integration cells required.

- All 13 targeted transport checks passed. The serial module run
  (node --test --test-concurrency=1 "test/life/*.js") passed 142/142
  with no skips in 339.764 s.
- Two isolated v7 waterfront terrain runs on test/ground/waterfront.test.js
  passed 5/7 and 4/7 including the enclosing test. Ribeira exceeded the
  timing gate both times (paired wall/CPU ratios 1.135/1.041 and
  1.106/1.041). Cais do Sodre also exceeded it on run two (1.096/1.111).
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  took 4,859.892 s. Of 3,759 tests, 3,742 passed, 15 failed and two
  skipped for missing Copernicus TIFF inputs. All ten camera checks passed.
  Failures were three PowerShell timeouts in buildings/wave15, five
  waterfront timing checks (Ribeira, Ribeira das Naus, Cais do Sodre,
  Gaia and Aveiro) plus their parent, Cabo Girao p95 166.57 ms against
  55 ms, four QA fake startup checks involving Windows profile policy
  or unexpected diagnostics, and a Node timeout in render/exposure.
  No Life test failed. The causes outside Life were not investigated further.

### Round 4

#### Fleet and ownership

- The six-car Alfa has white bodywork, graphite skirting, a wine-red band,
  wraparound cab glass and raised collectors. A visual lean uses the signed
  heading difference between nearby car centres, their spacing and speed.
  The whole instance rolls by at most 0.085 rad, including its running gear.
  This is a visual approximation. No track, timetable or collision changes.
- The timetable has no Intercidades entry. Odd departure ordinals on
  Alfa-Norte use a shorter double-ended electric locomotive and five
  passenger coaches in the same six slots. The leading mesh retains the
  trailing coupling position. The service identity remains Alfa-Norte.
  The diesel stock gains new cab glazing, coupling, roof and waist bands.
  Both mapped Porto Metro lines share the new silver light rail body,
  yellow door frames, wrapped glass, bellows and recessed running gear.
  No Lisbon Metro changes.
- A per-vehicle WeakMap keeps a stable skin across road changes. Odd seeds
  on motorway, trunk and link bus slots use a high-floor express coach.
  Suburban generic bus slots use a lower green regional body unless already
  assigned an express. Luggage bays, mirrors, glazing and door placement
  fit the existing 10.5 m footprint. No new town services are scheduled.
- Lisbon uses the existing tukTuk slot. Porto has no native tuk-tuk class
  in its traffic selector. A quarter of two-wheeler seeds on historic Porto
  tertiary through residential streets use a compact tricycle body within
  the existing 2.05 m length. These retain motorbike behaviour. No new car
  models, traffic counts, road classes or lane rules. There is no moving
  cycle-lane cyclist or scooter in Life. A new lane simulation is outside
  this geometry pass.
- A braced square sail, six hooped casks, raised steering platform and long
  steering oar replace the rabelo blocks. Odd Douro-Rabelo departures show
  a two-deck sightseeing launch. Both follow the existing water path.
- Infrastructure NOTES assigns W303 hulls, rigging and deck work to Life.
  Retained the marina records, berth planner, Ocean height sampling, mast
  height, culling and far meshes. Kept pier and mole surfaces with Ground,
  kiosk pontoons with Buildings, lighting and reflections with Ocean.
  Adjacent coloured hull strakes, a furled mainsail, cabin glazing, teak
  cockpit, radar and outboard details now use 192/204/176 near triangles
  for sailing yacht, cruiser and tender. Far counts remain 40/48/28.
  Largest road mesh added is 1,014 triangles, largest rail mesh 908 and
  rabelo 928. Variants reuse the opaque transport material. Separate skins
  can occupy separate batches when several types occur in the same view.

#### Camera and scene proof

All twelve poses in tools/qa/cameras/polish-w358-r4.json use absolute
altitude and frozen civil minutes on 2026-06-22. All passed pose-check
with --fix --out to a separate file. High replay checks model, route or
traffic seed, projected bounds, sampled terrain/building visibility,
submitted pedestrian corridor, at least 2,000 visible pixels and at least
70% of the silhouette remaining after depth testing. The two bus cameras
use passing vehicles on the A5 corridor, including a suburban regional
variant. The regional camera has some foreground road geometry at the rear.

The 1280 by 720 CPU raster includes local terrain, roads, water, fallback
building meshes and other submitted Life meshes. It uses flat colours,
undeformed crowd meshes and a local depth buffer. It omits production
lighting, ocean shading, trees, detailed facades, separate static instances
and post-processing. This is a scene visibility check. Final integrated
captures remain with the architect. In paired images only the subject
changes. Both sides retain the other candidate vehicles and the same pose,
including tilt. The measured rail subject is the leading vehicle. The
percentage changed uses the union of visible subject masks after occlusion.

| Camera | Horizontal m | Visible / projected | Changed / union | Changed % |
| --- | ---: | ---: | ---: | ---: |
| alfa-norte | 26 | 40898 / 40924 | 17561 / 40905 | 42.93 |
| intercidades-norte | 26 | 28350 / 28380 | 41026 / 41080 | 99.87 |
| metro-gaia | 15 | 48767 / 50422 | 23173 / 48767 | 47.52 |
| metro-matosinhos | 16 | 45992 / 45994 | 18779 / 46063 | 40.77 |
| douro-rabelo | 21 | 35377 / 37482 | 35792 / 35792 | 100.00 |
| douro-cruise | 21 | 41761 / 44575 | 42401 / 42401 | 100.00 |
| regional-douro | 21 | 50717 / 50717 | 13614 / 50717 | 26.84 |
| cascais-yacht | 17 | 20762 / 23393 | 15437 / 20788 | 74.26 |
| cascais-cruiser | 12 | 22082 / 24704 | 14876 / 22232 | 66.91 |
| cascais-tender | 10 | 7483 / 8367 | 5876 / 7512 | 78.22 |
| motorway-coach | 25 | 18900 / 18900 | 15348 / 18999 | 80.78 |
| regional-bus | 13 | 48513 / 50336 | 42321 / 48757 | 86.80 |

A 192 m spawn exclusion and the capped 8.77 s of simulation warm-up
prevent a 7.5 m/s Lisbon tuk-tuk from reaching close range in a new static
capture. Separate tests move the observing camera to 11 m after warm-up,
without inserting traffic. Seeds 1832416258 in Lisbon and 3086352044 in
Porto produced 5,134 and 7,891 visible pixels. These observations are
separate from the twelve static captures.

Set W358_SNAPSHOT to the saved pre-edit round 3 directory. SHA256 prefixes
for models.js, marina-geometry.js and fishing-geometry.js are respectively
AC5257B5CECB8740, 5DE6CE6E9F2E6001 and 4FEE406D369A1115. The local copies
were uncommitted. Reproduce the pairs with
node test/life/transport-scene-proof.mjs <unused-output-prefix> --r4.
The standard isolated three-quarter test is
node test/life/transport-pixels.mjs --r4. Its changed percentages follow.

| Mesh | 10 m | 20 m | 50 m | 200 m |
| --- | ---: | ---: | ---: | ---: |
| Alfa front | 31.33 | 45.42 | 40.52 | 45.19 |
| Alfa coach | 34.29 | 30.58 | 34.98 | 42.86 |
| Intercity locomotive | 99.59 | 99.53 | 98.91 | 98.38 |
| Intercity coach | 37.88 | 39.45 | 41.31 | 44.17 |
| Porto Metro front | 43.27 | 41.04 | 40.43 | 43.56 |
| Porto Metro middle | 29.82 | 26.90 | 26.99 | 27.90 |
| Diesel front | 29.92 | 26.36 | 27.00 | 29.30 |
| Diesel coach | 29.45 | 25.99 | 29.07 | 28.51 |
| Express | 76.41 | 77.90 | 77.29 | 79.77 |
| Regional | 73.63 | 75.07 | 74.83 | 77.68 |
| Lisbon tuk-tuk | 94.60 | 94.52 | 94.50 | 89.29 |
| Porto compact tricycle | 92.99 | 92.51 | 92.53 | 92.00 |
| Rabelo | 100 | 100 | 100 | 100 |
| Sightseeing launch | 100 | 100 | 100 | 100 |
| Yacht | 87.28 | 80.88 | 78.97 | 63.33 |
| Cruiser | 81.43 | 78.30 | 77.08 | 84.29 |
| Tender | 84.29 | 84.26 | 82.38 | 76.32 |

#### Round 4 validation

The High sweep with node test/life/transport-angle.mjs --r4 --repeat
selected cascais-yacht with 219 instances and six draws. Native ANGLE
on RTX 5080 D3D11 timed geometry, with route shader linkage checked
separately. The first 44,760 triangle version had paired p95 deltas
+0.07165, +0.40053, +0.15889 ms. Identical candidate streams using
--control gave +0.12708, +0.76422, +0.07333 ms. The reduced hulls take
37,884 triangles versus 39,604 in round 3. Their paired p95 deltas were
+0.08223, +1.32923, +0.06014 ms. Two runs met the +0.2 ms limit. The
remaining outlier and the A/A spikes prevent consistent certification.

After the full suite, three more isolated runs on the final geometry
(--r4 --repeat cascais-yacht) gave paired p95 +0.88834, +0.40827 and
+1.02368 ms. The immediate identical-stream control gave +0.37379,
+0.87940 and +0.31355 ms. All six failed the +0.2 ms gate, including
the controls. Do not treat the timing budget as passed.

- Serial Life tests passed 157/157 in 331.391 s, no skips. All twelve
  static poses and both moving observations also passed in the full run.
- Isolated v7 waterfront terrain tests passed 3/7 then 4/7 counting the
  parent. Ribeira and Cais do Sodre failed both runs and Ribeira das Naus
  failed the first. Paired wall/CPU ratios were 1.126/1.093, 1.234/1.174
  and 1.123/1.082 respectively on run one, 1.234/1.034 and 1.218/1.157
  on run two.
- One full run with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
  took 6,800.933 s. Of 3,824 tests, 3,809 passed, 13 failed and two
  skipped for missing Copernicus TIFF inputs. The failures were three
  buildings/wave15 PowerShell timeouts, dense ground p95 35.25 ms against
  30 ms, three waterfront timing checks plus the enclosing test, four
  landmarks-norte checks (Corpus Christi, wave 8 budgets, regional
  self-test and Trindade survey), and the QA hand-off diagnostic.
  No Life test failed. No changes to those other modules.
- git diff --check passed on Life paths. No browser, tile rebuild or commit.
  No integration cells required.

### Round 5

#### Cold starts and the two bus failures

The first road probes hashed a global lane index. Different admitted L0s and
previous simulation time could pick different lanes. The ordinary High refill
excludes the nearest 192 m. Even with the original seed on the right lane,
lighter traffic could let the Lisbon bus pass the observer during warm-up.

- Reserve two active service entries on mapped sources 238581556 and
  35384689, by start node, direction and lane. Use the same seeds as the
  original observations. Initial distances are 33 and 70 m along those
  segments. Entry is enabled between 06:00 and 23:00, within the ordinary
  traffic limit. Service buses keep a three-second launch gap, cruise at
  most 80 km/h and obey the same junctions, signals and leader braking as
  other drivers. These are passing services, not stationary stop props.
  No code checks camera names or injects meshes for screenshots.
- Retain the exact two round-three poses, civil times and absolute heights.
  In a separate simulation check with pedestrians disabled, ten prior elapsed
  times (0, 1, 2, 4, 10, 40, 51, 60, 90, 600 s) at two admission radii
  gave Lisbon 16.0-17.7 m and Porto 14.2 m. All 40 centre bearings were
  within 0.094 rad of the original camera yaw.
- The urban start reserves up to 18 nearby vehicles at peak, 11 by day and
  three at night, within one sixth of the current limit. The seeded choices
  use existing driving lanes 10-105 m away, with 8 m minimum centre spacing
  plus the normal lane clearance. They start slower and preview the next
  13 m for tight bends. Later refills keep the existing exclusion radius.
  Lisbon's historic streets and modern areas without a secondary or tertiary
  feeder retain normal arrivals to avoid delaying plaza crossings. STCP
  now receives the same city speed and junction occupancy treatment as Carris.

#### Fleet and ownership

- The common private fleet now has 16 neutral and four accent paint slots,
  with mostly light vans. One third of crossover reservations take the
  smaller hatchback shell. Kerb choices use local matrix positions before
  rebasing. Retained the W350 dark green swatch, original parking locations,
  collision margins and shared parked/moving batches. No new parking slots
  were fabricated. The six visible Rua Aurea vehicles use the mapped kerb.
- Reduced taxi allocation on eligible urban streets, keeping former taxi
  reservations at saloon length. Enlarged the near taxi board with its
  lettering and adjusted green and beige finishes. A small subset of saloons
  shares an unmarked white patrol shell with blue or green door bands and a
  blue roof bar. No real insignia. One extra possible batch per visible LOD.
- Retained the Cacilhas and Barreiro schedules, paths and ferry-guide
  alignment. Added the orange upper saloon, benches and bollards, and gave
  the fast catamaran a fine glazed bow, extended upper deck and twin aft
  uptakes. Simplified hidden glazing faces. Final ferry budgets are
  1,018 and 974 triangles. Taxis remain at 542 and the patrol uses 534.
- No changes to characters, W350 street-car geometry, props, infrastructure,
  parking placement or tile generation.

#### Full-frame depth proof

Run `node test/life/traffic-scene.mjs <unused-output-prefix>` from the
repository root. Optional trailing names select individual shots. The
eight poses in `tools/qa/cameras/polish-w358-r5.json` passed pose-check
with a separate output file. High, 67 degrees vertical, 1280 by 720,
2026-06-22, fixed civil time, normal capture warm-up and zero-step draw.
The CPU raster uses the v10 ground, building meshes, trees, street furniture,
parked and moving fleet, Life walkers and transit in a common depth buffer.
It merges dithered LOD IDs and counts surviving pixels per vehicle after all
occluders. Replays use production Life and character placement. The local
raster uses flat colours, static walker silhouettes and bounded distances.
It does not reproduce every plugin, GPU deformation, materials, lighting,
weather effects or post-processing. Architect renderer review remains useful.

| View | Visible evidence | Distance | Pixels |
| --- | --- | ---: | ---: |
| lisbon-bus-stop | passing yellow bus | 16 m | 35,488 |
| porto-stcp | passing blue and cream bus | 14 m | 46,789 |
| aliados | five traffic vehicles, leading STCP | 37 m | 3,601 |
| marques-de-pombal | patrol and green taxi among five vehicles | 12 / 33 m | 14,619 / 1,344 |
| rotunda-boavista | six vehicles, leading STCP | 27 m | 7,142 |
| baixa-kerb | parked van among six parked vehicles | 15 m | 6,594 |
| cacilhas | Cacilhas ferry | 38 m | 41,774 |
| barreiro | Barreiro catamaran | 39 m | 44,704 |

Both bus tests also reverse tile admission and reduce the input radius from
760 to 560 m. Visible bus pixels were 38,533 and 46,789 respectively.
Neither proof depends on an isolated mask. PNGs are local temporary
outputs under the prefix `w358-r5-verified`.

Supplementary near-geometry comparison using
`node test/life/transport-pixels.mjs --r5` with W358_SNAPSHOT pointing
to the saved pre-round-4 meshes. These models were unchanged in round 4.
The diagnostic holds near LOD constant, selects seed 11 and measures
changed pixels over the projected union, including colour changes.
It is separate from the in-scene measurements above.

| Model | 10 m | 20 m | 50 m | 200 m |
| --- | ---: | ---: | ---: | ---: |
| Cacilhas | 5.84% | 4.73% | 6.54% | 6.73% |
| Barreiro | 3.34% | 16.69% | 17.57% | 18.26% |
| Black and green taxi | 2.71% | 3.17% | 4.45% | 2.94% |
| Beige taxi | 59.61% | 58.73% | 55.66% | 47.06% |
| Patrol vs saloon | 60.86% | 60.01% | 56.32% | 45.45% |
| Hatchback | 57.05% | 56.31% | 53.71% | 51.61% |
| Van | 55.10% | 53.87% | 54.87% | 46.00% |

#### Round 5 validation

- The camera and transport selection passed 38/38. All eight scene tests
  passed again in the final serial Life run. The first run exposed a missed
  Lisbon pass in the reduced stream. The speed and headway fixes above
  corrected it without changing either camera or weakening the pixel test.
- `node --test --test-concurrency=1 "test/life/*.js"` with a 4096 MB heap
  produced 164 passes, 5 failures, zero skips in 390.844 s in the shared
  working tree. Four walker pose digests differ in comercio-eye,
  comercio-centre, rossio-crowd-close and lisboa-augusta-arco. The fifth
  failure is the enclosing test in walker-lod.test.js.
- Integration control kept the final Life code and loaded only the modified
  client/decor JS modules from HEAD via a Node registerHooks load hook
  before importing test/life/walker-lod.test.js. All ten tests passed,
  including all six camera digests, in 83.340 s. Other workers' files and
  expected digests are unchanged by this worker. Reconcile terrace and
  plaza placement with the decor owner before changing any references.
- git diff --check passed for Life. No browser, rebake, commit, full suite,
  waterfront or dense benchmark. The architect owns the performance run.
  The +0.2 ms p95 budget remains unverified. No integration cells required.

### Round 6

**Fishing and rivers.** Reused the mapped mainland fleets, including the
beached Nazare xavegas. Seiners and wooden botes have regional paint,
contrasting trim and working gear (thwarts, oars, crate, winch, nets and
derrick as appropriate). Six palettes are art direction, not vessel IDs.
Rabo de Peixe uses features-v4 basin 1338615916 and piers 440111917 and
440105763 (OpenStreetMap contributors, ODbL). The prepared v10 coast
admits 29 botes there. Keep the 210 m Camara de Lobos exclusion. The
Madeira harbour landmark already supplies six floating and three hauled
xavelhas. The proof uses its builder and Life adds no copies.

Three furled rabelos sit west of the existing Gaia landmark group. A
cruiser and tender on each of the Douro and Tagus follow offset loops,
heading along the tangent. L0 admission checks a 25 x 9 water grid per
berth and five offsets at 360 stations per circuit. Missing water rejects
the placement. Tests sample moving hull corners every second.

**Aprons.** Infrastructure still owns the parked fleet at all five
airports. Life reuses the prop mesh with generic cabin and livery detail.
Two Lisbon runs and one Ponta Delgada run use mapped ways 398077611,
217176479 and 1583605885 inside aprons 112027708, 112027716 and 784011686.
Tests check wing and body vertices at 33 positions against the apron,
holes, stand clearance and centreline. These are short taxi, dwell,
pushback and hold cycles, with interpolated ground profiles. No takeoffs
or invented links. Porto, Faro and Funchal retain static stands only.

**Streaming and cost.** Optional harbourTraffic lives in the runtime Life
payload. A tile owns its whole movement and retires it on removal.
Simulation time advances with Life when civil time is frozen and resets
on seeks and teleports. New harbour submissions stop at 420 m. Shared
meshes cost 968 triangles per active turboprop and 928 per moored rabelo.
Seiner near/far cost 398/200, bote 290/120 and xavega 374/188 triangles.
Worst surveyed fishing tile including shadow passes was 12,776 / 40,000.
Diagnostic changed pixels over the isolated union at 10/50/200/300 m
against the pre-R4 fishing meshes (seed 358, northern seiner and Azores
bote) were 50/49/43/45% and 97/97/93/91% near, 48/45/42/41% and
97/98/92/90% far. Furled vs sailing rabelo was 7/9/9/5%.

**Scene proof.** Run `node test/life/harbour-scene.mjs --png` for the
20 files under test/life/r6. Cameras in tools/qa/cameras/polish-w358-r6.json
use absolute altitude. The 1280 x 720 CPU replay prepares the coast and
shares a depth buffer across local terrain, buildings, foliage, props,
pedestrians, vehicles and relevant infrastructure or landmark geometry.
This measures visibility after occlusion. Flat colours and selected scene
layers approximate the engine. GPU shading, all plugin interactions and
the +0.2 ms p95 target still require architect review.

| Camera | Leading visible subject | Distance m | Visible pixels |
|---|---|---:|---:|
| nazare-xavegas | xavega | 22 | 8962 |
| peniche | seiner | 42 | 7007 |
| matosinhos | seiner | 42 | 18111 |
| povoa-de-varzim | seiner | 38 | 12789 |
| sesimbra | seiner | 39 | 28238 |
| olhao | seiner | 38 | 9105 |
| camara-de-lobos | xavelha material group* | 66 | 1821 |
| rabo-de-peixe | bote | 32 | 1981 |
| gaia-moored | rabelo | 39 | 10333 |
| douro-leisure | cruiser | 34 | 4936 |
| tagus-leisure | cruiser | 35 | 4939 |
| ponta-delgada-airport | jet | 31 | 44969 |
| faro-airport | jet | 69 | 9676 |
| lisbon-airport | widebody | 92 | 13609 |
| funchal-airport | jet | 41 | 54789 |
| porto-airport | jet | 69 | 10591 |
| lisbon-taxi | turboprop | 42 | 16493 |
| ponta-delgada-taxi | turboprop | 45 | 14427 |
| peniche-basin | seiner | 157 | 1937 |
| gaia-quay | rabelo | 267 | 139 |

*The landmark merges hulls by material. Its distance uses the first
vertex and its pixel count covers that group across boats.

**Validation.** Pose checks passed for all 20 views. The serial Life
module run passed 188/193. Four walker-lod.test.js digests (comercio-eye,
comercio-centre, rossio-crowd-close, lisboa-augusta-arco) and their parent
failed as in Round 5. All 10 walker tests passed with just the modified
client/decor JS files loaded from HEAD in memory through registerHooks.
No references or other workers' files were changed. After the final coast
preparation and frozen-clock changes, the serial harbour-traffic.test.js
and fishing-boats.test.js run passed 32/32 including all 20 depth checks.
No browser, tile rebuild, full suite, waterfront or dense benchmark.

### Round 7

**Cascais and Reboleira.** Replaced the fixed tan deck and cockpit finishes
with cool white mouldings. Hull colour uses the berth seed at both LODs.
The Cascais v10 sample (x -219..-214, y -215..-209) returned 275 white,
76 navy/red/green and 18 varnished hulls out of 369 (74.5/20.6/4.9%).
The Douro cruise launch has a flared, raked stem, dark topsides, a gold
boot stripe, two stepped glazed saloons and an open railed aft sun deck.
It uses 808/1024 triangles in the existing batch. No route or berth edits.

Changed share of the union of projected vehicle pixels against the
pre-R7 working tree. Flat 1280 x 720 three-quarter views, 67 deg vertical
FOV, pooled over seeds 0..19 for the marina craft.

| Model | 10 m | 50 m | 200 m |
|---|---:|---:|---:|
| River cruise | 86.84% | 86.95% | 89.86% |
| Yacht | 69.92% | 63.36% | 44.60% |
| Cruiser | 74.32% | 74.35% | 73.91% |
| Tender | 64.14% | 66.61% | 66.67% |

**Wildlife placement.** The L0 outdoor planner uses the existing rural
field classes LC.GRASS and LC.FARMLAND. These are v10 raster proxies for
pasture and farm fields. They do not preserve individual farm operations
or animal inventories. Five ground samples per animal check cover, water
and height, with additional polygon exclusions, 7 m road-edge clearance
and a 3.4 m spacing test. A tile must have open ground around its herd
centre. At most one group per eligible alternating tile, with additional
thinning on all-crop tiles and exclusion above 60 buildings per tile.

- Barrosa cattle have brown coats and swept horns in Minho and Tras-os-Montes.
  Holsteins retain black-and-white markings across the Azores.
- Sheep graze the Alentejo and Serra da Estrela above 600 m in the latter.
  Black pigs require a pasture or farm cell next to mapped cork oak at
  the 24 m probes. Lusitano groups in the low Leziria are capped at five.
- Rossio, Aliados and Praca do Comercio use their mapped plazas, a single
  tile owner and 6-9 pigeons each. Every foot position is tested against
  the plaza, buildings, water and road widths plus 0.62 m.
- Each eligible tile owns at most one gull flock. Seeded beach sites use
  three birds. Fishing berths use four or ten near busy ports. The Ribeira
  quay uses ten. Nine fly above each selected fish market building group
  at Olhao, Matosinhos and Peniche. Source data from OpenStreetMap contributors,
  ODbL, features-v4 via v10. Building IDs are in outdoor-placement.js.
  Birds circle on staggered ellipses, alternating wing beats and glides.
  The replay clock advances during a civil-time freeze. These are short
  local orbits without dynamic obstacle avoidance.

**Cost.** Livestock costs 315-361 triangles near, 60 at intermediate
range, then 28-36 as crossed silhouettes beyond 150 m. Gulls use 62/6 and
pigeons 200/4 triangles with the same 150 m transition. Their respective
cutoffs are 300 and 190 m. All are instanced and retire with their tile.
At most 12 x 315 = 3,780 livestock triangles plus 10 x 62 = 620 gull
triangles alongside the 25,100 beach allowance fit within 30k. Pigeon
groups occur only at the three city plazas.

**Proof.** Run `node test/life/wildlife-scene.mjs --png` for the twenty
PNGs under test/life/r7. All poses use absolute altitude in
tools/qa/cameras/polish-w358-r7.json. The R5/R6 CPU scene harness uses
a shared depth buffer for streamed terrain, buildings, near props, foliage,
pedestrians, vehicles and wildlife. The tests require at least 150 visible
pixels on one target after occlusion. Distances below are horizontal.
Flat CPU colours, static grazing poses and the selected local layers
approximate the engine. GPU shading, all plugin interactions and the
+0.2 ms p95 budget remain for architect review.

| View | Leading subject | m | Visible pixels |
|---|---|---:|---:|
| douro-cruise | River cruise | 21 | 41895 |
| cascais-yacht | Yacht | 17 | 20762 |
| cascais-cruiser | Cruiser | 12 | 22082 |
| sao-miguel | Holstein | 12 | 2587 |
| terceira | Holstein | 12 | 2540 |
| minho | Barrosa | 12 | 3803 |
| montado | Black pig | 15 | 1076 |
| leziria | Lusitano | 12 | 2741 |
| alentejo | Sheep | 12 | 1461 |
| estrela | Sheep | 12 | 1259 |
| rossio | Pigeon | 5 | 626 |
| aliados | Pigeon | 7 | 234 |
| comercio | Pigeon | 6 | 440 |
| gulls-matosinhos | Gull | 10 | 366 |
| gulls-peniche | Gull | 5 | 1975 |
| gulls-nazare-xavegas | Gull | 4 | 2154 |
| gulls-olhao | Gull | 5 | 1617 |
| gulls-ribeira | Gull | 10 | 343 |
| gulls-market | Gull, Olhao halls | 10 | 422 |
| gulls-matosinhos-market | Gull, Matosinhos hall | 11 | 350 |

**Validation.** Pose check with --fix to a separate file found no remaining
bad poses. The first tighter open-ground check moved the Estrela herd
and the depth test detected the stale camera. Re-aiming at the new seeded
position restored the view. Final outdoor-life and wildlife runs passed
33/33. Serial test/life/*.js passed 213/220 in 328.34 s. The failures were
the six walker-lod.test.js pose digests (comercio-eye, comercio-centre,
rossio-crowd-close, aliados-arch, aliados-arch-17, lisboa-augusta-arco)
and their enclosing test. The same Life code passed all 10 walker tests
in 42.37 s with only modified client/decor JS files loaded from HEAD via
an in-memory Node registerHooks override. No expected values or other
workers' files were edited. No browser, rebake, full suite, waterfront
or dense benchmark. No integration cells required.

### Round 8

#### Walker regression isolation

Reproduced 3/10 in walker-lod.test.js before any round 8 edits. All seven
reports come from one upstream input change. Six child assertions at line
97 compare the spaced pose digest, and the enclosing "v10 High camera
replays keep deterministic spaced poses within the three-cascade budget"
fails on those children. There is no independent seventh failure or
evidence of a triangle overrun in these assertions.

High replay terrace survey, HEAD to working client/decor. Removed and
added count table centres rounded to centimetres on the listed tiles.

| Failed view | Tiles | Tables | Removed / added | Unique walkers |
| --- | --- | --- | --- | --- |
| comercio-eye | -171/-208 | 20 to 10 | 14 / 4 | 369 unchanged |
| comercio-centre | -171/-208 | 20 to 10 | 14 / 4 | 441 unchanged |
| rossio-crowd-close | -172/-207, -172/-206, -171/-207, -171/-206 | 95 to 54 | 62 / 21 | 250 unchanged |
| aliados-arch | -79/320, -79/321 | 45 to 29 | 24 / 8 | 340 unchanged |
| aliados-arch-17 | -79/320, -79/321 | 45 to 29 | 24 / 8 | 383 unchanged |
| lisboa-augusta-arco | -171/-207 | 41 to 8 | 38 / 5 | 384 to 398 |

Uncommitted Decor commerce.js changes gate terraces on outdoorTables(tags)
for cafes, pastry shops and regional towns, also changing kiosk seating.
POI filtering, shop interleaving and host-aware wall selection in commerce.js
and sites.js change the candidate anchors. Removing only the cafe/pastry/town
gate in memory restores both Aliados digests. Lisbon still differs even
after also lifting the kiosk gate. The isolated Lisbon cause is the changed
set of table positions, with no attribution to a single guard.

LifeRuntime.onTileAdded consumes terraceSeats from Decor placements on
square tiles. Seats alter seated guests and plaza choices before spacing
and deduplication, so equal counts need not give equal poses. Control via
Node registerHooks loaded a second HEAD Decor build for the same tiles
and options, substituting only decor.terraces from terraceSeats on that
build into the live payload. All live Life code and all other live Decor
data retained. Result 10/10 in 35.38 s on final code. No Life-owned
failure among these seven. Kept walker references and Decor untouched.

#### Context and budgets

Tile-owned activities use separate instanced meshes and deterministic
IDs outside the walker graph. Civil time controls opening, advancing
Life seconds control movement. Net repairs run 07:00-17:00 on validated
industrial quay edges in Nazare, Peniche and Olhao. Two workers
share a net with floats, rack and crate. Surfing, running and cycling run
07:00-19:00. One surfer per break rides in for 12 seconds and paddles
out for 30 on a sampled 42 m water corridor at Ribeira d'Ilhas, Peniche
and Praia do Norte. Runtime samples ocean height. Timing is stylised.

Ribeira das Naus, Belem, Foz and Aveiro use 18 mapped path sections on
11 tiles. Longest usable dry stretches exclude bridges and tunnels, with
traffic clearance sampled at most a metre apart. Runners and cyclists
turn back on their own section at 2.86 and 4.7 m/s with six pose phases.
These are local segments, with no continuous journey or live avoidance
of passing pedestrians. Morning queues of four (07:00-11:30) require
a named pastelaria or confeitaria POI near a clear pedestrian segment
within 13 m on a seeded subset of tiles. Card tables (14:00-18:30) use
mapped squares in Braga, Coimbra, Setubal and Evora.

Kept the area and length scaled v10 beach rows, sand and water checks,
June-September 08:00-20:00 daylight and weather gate and 25,100 triangle
beach cap. Striped parasols include a seeded seated reader variant on
one third of near seeds (207 triangles versus 229 reclining). Context
models cap at 16 instances each and cull at 95 m (surf 155 m). Triangle
counts per group are 1,561 net, 1,710 cards, 1,195 queue, 311 runner,
694 cyclist and 328 standing or 145 prone surfer.

#### Evidence

tools/qa/cameras/polish-w358-r8.json holds 20 High absolute-altitude
views. All passed pose checks. Run node test/life/context-scene.mjs --png
to regenerate test/life/r8/ (20 matching 1280x720 PNGs). CPU scene
replay depth-tests against terrain, buildings, foliage, nearby props,
solid Decor boxes, vehicles, pedestrians and wildlife. Surf views use
mapped water on a 4 m grid at +0.006 m above the zero datum seabed.
Flat colour CPU evidence omits GPU water shading, post effects and some
plugins. Final engine capture and frame-time verification remain with
the architect.

Visible subjects at 50+ pixels, largest subject pixels and rack/table
pixels after shared depth testing. Tests require 500 pixels for the lead,
at least two menders, three people for queues/cards/beaches and 150
pixels for the rack or table where applicable.

| View | Visible | Lead | Prop |
| --- | ---: | ---: | ---: |
| net-nazare | 2 | 9784 | 7957 |
| net-peniche | 2 | 8003 | 7076 |
| net-olhao | 2 | 8646 | 7677 |
| surf-ericeira | 1 | 4693 | |
| surf-peniche | 1 | 4857 | |
| surf-nazare | 1 | 4919 | |
| run-naus | 1 | 2991 | |
| ride-naus | 1 | 3702 | |
| run-belem | 1 | 2917 | |
| ride-belem | 1 | 3975 | |
| run-foz | 1 | 3031 | |
| ride-foz | 1 | 3894 | |
| run-aveiro | 1 | 2905 | |
| ride-aveiro | 1 | 3925 | |
| queue-braga | 4 | 4970 | |
| queue-evora | 4 | 8675 | |
| cards-setubal | 4 | 6233 | 1406 |
| cards-coimbra | 4 | 4779 | 1080 |
| beach-albufeira | 25 | 6221 | |
| beach-nazare | 74 | 29784 | |

Final context, summer-beaches and outdoor-life runs passed 36/36 in
52.40 s. Serial node --test --test-concurrency=1 "test/life/*.js"
passed 239/246 in 300.93 s with only the seven reports above.
No browser, rebake, full project suite, waterfront or dense
benchmark, or commit.

### Round 9

#### Night streets, festas and winter

The walking demand multiplier ramps down another 32% from 22:00 to
23:00 and recovers by 06:00. December through February apply a separate
0.82 multiplier to the ceiling and lane sampling. Existing evening lane
weights near open food venues, Characters wardrobes, moving umbrellas,
rain thinning and wet bench rules remain active. No walker reference
or Decor changes.

night.js adds sparse activity around 12 surveyed OSM venue points in
Bairro Alto, Cais do Sodre, Porto Ribeira and Albufeira old town, plus
five taxi ranks and nine feast sites. Source is local features-v4
(OpenStreetMap contributors, ODbL). The baked point classes conflate
amenities, so the survey preserves the actual amenity subtype by ID.
Rows contain district, role, tile, way ID, point ID, subtype, local
metres and tangent. L0 planning rechecks the way, POI within 18.1 m
where applicable, slope, water, building and motor road clearance at
11 stations. No new lane or routing data. No access to camera names.

Times are representative local civil hours, not business opening data.
Groups of four from 19:00 stay until midnight at restaurants, 02:00
at bars and 04:00 at nightclubs. Delivery scooters with insulated boxes
wait outside bars and restaurants until midnight. Two taxis wait at
each selected rank 20:00-04:00. These vehicles are static. On raised
pavement the tile admission step samples the front and rear axles from
gnd.calcada and retains only two fitted poses per rank. This fixed
partially buried wheels on Rua da Misericordia. Winter pairs wear
coats and scarves, including a daytime window 10:00-17:00. Rain pairs
use the CrowdWeather opening threshold, leaving residual wetness out.

Month and day come from the same civil clock as the walkers. Santo
Antonio decorations are restricted to Alfama, Mouraria and Bica on
June 12 and 13. Sao Joao uses Ribeira and Fontainhas on June 23 and
24. Each date has two strings of lights and pennants, with a striped
stall, charcoal grill, sardines, cook and eight guests from 16:00
until 03:00 within those dates. Overlapping bar groups are suppressed
on Rua do Cais da Ribeira. Generic materials use the Life night
emissive attribute without dynamic light sources. Static groups do
not reserve navigation space against passing walkers or Decor props.

90 m culling, 16 instances per local mesh. Triangle counts are 552
lights, 764 stall, 323 cook, 293 per guest (3,983 total per dry feast),
317 scooter, 318 coat and 391 raincoat with canopy. Taxis reuse the
existing traffic batches. Frame time remains for architect measurement.

#### Verification

18 High fly views in tools/qa/cameras/polish-w358-r9.json, absolute h,
11 at or after 22:00 or before 05:00 and five festival views. All passed
tools/qa/pose-check.mjs. Run node test/life/night-scene.mjs --png for
the 18 matching 1280x720 proofs under test/life/r9/. Shared CPU depth
uses local terrain, buildings, foliage, props, solid Decor boxes and
Life including vehicles and walkers. Flat twilight shading approximates
the night multiplier and reads lifeGlow. It omits GPU lighting, rain
effects, walker shader deformation and some plugins. Final engine review
is still needed. The visibility tests require more than 1,000 lead
pixels, a second subject over 500 pixels for pairs, three guests at
night and four guests plus 1,000 light-rig pixels at feasts.

| View | Lead pixels | Additional visible evidence |
| --- | ---: | --- |
| night-alto | 4761 | 4 guests |
| night-cais | 5986 | 5 guests including a distant group |
| night-ribeira | 4480 | 4 guests |
| night-albufeira | 4293 | 4 guests |
| taxi-misericordia | 42766 | 13412 second taxi |
| taxi-bolsa | 32656 | 14935 second taxi |
| taxi-albufeira | 37255 | 9864 second taxi |
| delivery-alto | 26180 | 4 guests |
| delivery-albufeira | 26764 | 4 guests |
| feast-alfama | 8092 | 25950 lights and 8 guests |
| feast-mouraria | 10251 | 15681 lights and 8 guests |
| feast-bica | 11578 | 23695 lights and 8 guests |
| feast-ribeira | 8687 | 20708 lights and 8 guests |
| feast-fontainhas | 8182 | 23962 lights and 8 guests |
| rain-alto | 11609 | 6175 second canopy wearer |
| rain-ribeira | 11130 | 5049 second canopy wearer |
| coat-cais | 9367 | 5536 second coat |
| coat-albufeira | 8815 | 5321 second coat |

Final node --test --test-concurrency=1 test/life/night.test.js passed
23/23 in 59.84 s after the rank fit and its regression test.
The serial module run (node --test --test-concurrency=1 "test/life/*.js")
started before the axle adjustment and passed 261/268 in 424.33 s.
Only the six unchanged Round 8 Decor-dependent walker digests and their
parent failed. The additional axle test is in the final 23-test run.
No browser, rebake, commit, full project suite, dense or waterfront benchmark.

### Round 10 - decor integration

#### Scope and diagnosis

Re-ran node --test test/life/walker-lod.test.js on the shared tree before
editing. Three passed and seven failed in 69.29 s. Six distinct High pose
hashes differed. The other failure was their parent, with no reference
of its own. No edits to Decor, Characters, Props, Ground or tile data.

Compared the preceding committed Decor build and working W353 build in
memory for the same L0 square owners. Commerce eligibility, storefront
selection and frontage anchors changed which table centres enter Life's
plaza allocation. Door and shop changes matter indirectly through that
allocation. No evidence that every discrepancy was a door collision.
Totals below count raw tables across square-owner tiles, with centres
rounded to centimetres for the removed/added comparison. Repeated views
of the same tiles are not additive.

| High reference | Tables old to new | Removed / added | Fitted | Walkers before fix to final | New SHA-256 prefix |
| --- | ---: | ---: | ---: | ---: | --- |
| comercio-eye | 20 to 9 | 15 / 4 | 9 | 368 to 331 | dd48c503cb5e |
| comercio-centre | 20 to 9 | 15 / 4 | 9 | 440 to 401 | 961d29f4c515 |
| rossio-crowd-close | 95 to 45 | 64 / 14 | 44 | 250 to 237 | d4a7e0e342b9 |
| aliados-arch | 45 to 22 | 28 / 5 | 21 | 340 to 314 | f4b1a9e36bd2 |
| aliados-arch-17 | 45 to 22 | 28 / 5 | 21 | 382 to 356 | 9fff38c819a7 |
| lisboa-augusta-arco | 41 to 4 | 40 / 3 | 4 | 391 to 378 | b872d91efd11 |

Reasons for replacing each reference after inspection, including issues
that predated this Decor integration. Counts are submitted centres in the
initial frame, not unique defects across multiple cameras.

- comercio-eye. The new frontage mix on -171/-208 changed plaza choices.
  The initial audit detected 33 body probes in building colliders and
  19 low pavement samples. The final pose check also covers far walkers.
- comercio-centre. The centre view of the same tile had 34 building hits,
  one overlap with a narrow solid Decor part and 21 low samples.
- rossio-crowd-close. Four square tiles changed. One of the 45 tables
  failed the pavement fit. Ten building hits, one Decor overlap and
  four high samples warranted checking actual foot support.
- aliados-arch. Both sides of the tile seam changed. The 13:00 view
  included 24 building hits, a chair and a tabletop overlap and six
  high samples. One terrace failed the surface fit.
- aliados-arch-17. The same chair and table conflicts appeared at 17:00
  with a different allocation, 24 building hits and seven high samples.
- lisboa-augusta-arco. On -171/-207 only four raw tables remain. Two
  of four submitted diners missed the fitted chair datum by over 2 cm.
  There were also 13 building hits and nine high samples.

#### Fixes and regeneration

Life now checks final render positions after lateral and queue adjustments
for both ordinary and shopping walkers. Tile-owned 8 m bins hold building
colliders and unseasoned box/cylinder furniture. An obstructed standing
pose is omitted for that frame, so the simulated path can continue. This
can cause a brief disappearance on a route through an obstacle. The fix
does not reroute agents or change the road graph. A separate lazy index
samples raised walking surfaces without changing vehicle heights. Large
vertical differences preserve distinct levels. The index is released
with its tile. Extra memory and frame time have not been benchmarked.

Live accepted Decor terraces take precedence. Raw headless placements
now go through Decor's own pavement fit, with the tile margin and actual
chair bases. Without meshes, incomplete seat pairs are rejected and each
chair supplies its own height. Replay input includes bench and fountain
instances. The headless fit has no live neighbouring furniture service,
so it does not reproduce every possible dynamic suppression.

Ran walkerViews in order through the existing walkerReplayInput and
walkerReplay exports of test/life/walker-lod-replay.mjs, High, v10, 40 s
settle, clear_nortada. Replaced only the six spacedPoses values after the
geometry audit and budget checks. No change to pose serialisation, hashing,
the 24 near cap or the 151,098 triangle limit. The test now independently
checks the submitted anchors, Prop seats, real Decor chair surface within
2 mm, collision volumes, solid furniture, and planted soles against
pavement triangles. Swing feet are excluded. This is a geometric replay,
not a GPU capture or a whole-body mesh intersection proof.

| View | Seats | Planted soles | Near | Triangles with three shadow cascades |
| --- | ---: | ---: | ---: | ---: |
| comercio-eye | 1 | 393 | 13 | 119124 |
| comercio-centre | 1 | 470 | 13 | 119787 |
| rossio-crowd-close | 2 | 297 | 12 | 120197 |
| aliados-arch | 1 | 383 | 13 | 124415 |
| aliados-arch-17 | 3 | 437 | 11 | 124085 |
| lisboa-augusta-arco | 4 | 431 | 14 | 150570 |

The six inspected frames contained 2,017 submitted centres, 12 seated
poses including four diners, and 2,411 stance probes. Maximum measured
absolute sole offset was 0.00343 m. No unsupported seated anchors,
building contacts or standing Decor overlaps remained in these frames.

#### Coast checks

Scanned local features-v4 natural=beach features in the five zones.
v10 can omit access fields. beach-access.js excludes nine named naturist
polygons and three access=no polygons by OSM ID, checks explicit tags
and names, and applies a conservative 350 m buffer to three point-only
designations. This radius is an assumption because those points have no
boundary. Future OSM changes that drop their tags in the bake require
the ID survey to be refreshed. Both beach rows and surf corridors check
the policy. No changes to the underlying data.

None of the three net crews had a PT.BOLLARD within 25 m. All are seated
inland. A 10 cm grid survey of the water mask found nearest seat-to-water
distances of approximately 4.03 m in Nazare, 11.65 m in Peniche and
1.90 m in Olhao. No credit is assumed for railings or bollards. Planning
now requires a dry 1.2 m sampled radius around both seat positions,
including a margin for footprint and sampling. No fixtures were added.

#### Test results

- Targeted pavement, plaza and weather tests passed 30/30.
- Integration checks passed 4/4 including actual beach and surf planners.
- node --test --test-concurrency=1 "test/life/*.js" passed 273/273
  in 431.53 s with no skips. All six regenerated hashes reproduced,
  including the seated upper-body obstruction checks. Peak submission
  was 150,570 triangles against the existing 151,098 cap.
- git diff --check passed for client/life and test/life.
- No browser, rebake, commit, full project suite or dense/waterfront benchmark.

### Round 11

#### Atlantic breaks and quay crews

The old surf path had two hard cutoffs, 160 m for tile submission and
155 m for the actor. A single rider spent 30 of 42 seconds prone and
could move 42 m out of a close shot. The unchanged R8 cameras actually
put the active rider about 8 m away at the replay phase. The old range
explains distant loss, but does not establish why every original GPU
capture was empty.

- Keep the mapped beach IDs and 07:00-19:00 surf window. At each of the
  three breaks, check the whole 42 m lane at 1 m intervals and 2 m
  lateral margins against water level, terrain, obstacles and restricted
  beaches. Four rides start 10.5 seconds apart. Three surfers sit astride
  boards, including two out behind the take-off. The wave atlas confirms
  open water at each sampled pose. These lanes approximate a surf zone,
  without detecting or synchronising with individual breaking crests.
- Both distance gates now allow 450 m for surf. Near boards follow live
  surface height and two slopes. Beyond 150 m use a thicker dark silhouette,
  light deck and a white V wake on the riding pose with one height query.
  Standing, prone and seated costs are 340/145/234 triangles near and
  64/44/42 far. Other daytime activities retain the 95 m limit.
- Each quay uses its own seating offsets for placement and drawing.
  Different caps, shirts, lean, stitching phases, crates, rope and mesh
  distinguish Nazare (two, teal), Peniche (three, blue) and Olhao (one,
  red). Two fans of netting spread onto the paving. Rack plus crew
  totals are 1,270 / 1,586 / 923 triangles within 1,600. Each actual
  seat retains the dry margin check from Round 10.

#### Summer shoreline

- Beach turnout now covers May to September, with May at 30%, June
  and September at 48%, and July and August at full seasonal weight.
  Daylight, weather, local demand, seeded thinning and access filters
  still apply. The afternoon window for new groups is 12:00-19:00.
- Reserve up to nine strips per tile parallel to mapped shore edges before
  packing towels. Check sand, beach containment, height, grade, road and
  building clearance, fishing boats and access. Walkers turn on a 13 m
  path, a child stays with an adult, and two paddle players exchange
  a ball over 6.4 m on wide sand. Pause flooded groups. Existing swimmer
  rows follow water height with a recovery arm and surface splashes.
- The closest four eligible groups within 82 m share the 25,100 beach
  triangle cap with swimmers and parasols. Reserve 340 per walker, 720
  per family or 765 per rally. The near swimmer costs 113, distant 12.
  No new crowd graph, Decor changes or tile format changes.

#### Evidence

tools/qa/cameras/polish-w358-r11.json contains 17 absolute-altitude
views. The first six match R8 verbatim. All passed pose checks. Run
`node test/life/coast-scene.mjs --png` for the matching 17 PNGs at
1280x720 in test/life/r11/. The CPU scene pass shares depth across
ground, buildings, nearby props, Decor boxes, Life and water. It uses
the prepared coast atlas, lowerSeaFloor, surfExposure and verticalWave
with fixed 8.76667 s wave time, swell 1.55 and zero tide. filterLegacyWater
stands in for marine masking so a flat legacy sea cannot hide boards
in troughs. The proof uses flat colours and a sampled wave grid. It
does not reproduce GPU shading, foam, post-processing or live weather.

Visible pixels at 11:00 on 16 July, after depth testing. Far distances
are horizontal. The three far views also show all three seated surfers.

| Break | Near rider | Near seated (largest) | Far range | Suit | Deck | Wake | Far total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ribeira d'Ilhas | 7269 | 1815 | 187 m | 16 | 9 | 15 | 40 |
| Casal da Vala | 5846 | 8281 | 278 m | 6 | 4 | 9 | 19 |
| Nazare | 8131 | 2196 | 372 m | 3 | 4 | 8 | 15 |

| View | Visible subject pixels |
| --- | --- |
| net-nazare | crew 9800 + 3657, net 10494 |
| net-peniche | crew 8581 + 5235 + 4505, net 8288 |
| net-olhao | crew 7965, net 10745 |
| walk-nazare / walk-vilamoura | 1998 / 2358 |
| family-nazare / family-carcavelos | adult + child 4219 + 2786 / 4179 + 2814 |
| rally-carcavelos / rally-inatel | pair + ball 3061 + 2641 + 64 / 3058 + 2609 + 64 |
| swim-carcavelos / swim-nazare | nearest swimmer 874 / 750 |

The eight beach views use 15:00. Walks are 11 and 15 m inland from
the mapped edge, families 8 and 15 m, rallies 32 and 11 m. The selected
swimmer anchors lie within 12 m of the atlas shoreline. Actual waterline
and depth depend on waves, tide and source resolution.

#### Validation

- `node --test --test-concurrency=1 "test/life/*.js"` passed 295/295 in
  615.79 s with zero skips, including all six walker references.
  After the coastal portion ran, the far silhouette was widened without
  adding triangles. Regenerated the three far PNGs and repeated
  `node --test --test-concurrency=1 test/life/coast.test.js` on the final
  geometry and stricter colour checks, 22/22 in 47.37 s.
- Sampled each 42 s cycle at 0.5 s intervals for wet poses, at least
  one rider and at least one framed surfer. Tested the 150 m switch,
  400 m submission, 451 m rejection, all four quality caps, dry strips,
  season boundaries and every camera against shared scene depth.
- No browser, rebake, commit, project-wide suite or performance benchmark.

### Round 12

#### Civic activity

- Read fitted Decor terrace seats, table tops and food front anchors
  from the existing payload and furniture service. Keep any already
  allocated square guest and fill the remaining physical chairs with
  dated patrons. The schedule supports up to three seats if furnished.
  The current Decor tables have two chairs. Coffee peaks at 09:00–11:00,
  lunch at 13:00–14:30 and dinner at 19:30–22:00. After 23:00 a seeded
  minority of tables can retain a single patron until 00:30. Coffee
  cups and meal settings use the fitted table height. A path-tested
  waiter sometimes carries a tray from the host frontage to a serving
  position beside a table.
- Seat older men at the actual Props bench model heights. Choose a
  reader or a talking pair with different turns and shoulder poses.
  Reserve clear paved space for one small card table per eligible tile.
  Bench groups and card games run 09:00–12:00 and 15:00–19:00. Shopping
  walkers with bags use public footways in the morning. Dog walkers
  use park paths and sections of the existing surveyed promenades at
  06:00–09:00 and 17:00–22:00. Motion advances with Life time and
  starts at a phase derived from the route and local date.
- The v10 area enumeration does not retain marketplace tags. The
  generated market index contains 244 suitable outdoor polygon parts
  across 334 L0 tiles from the local Portugal OpenStreetMap extract
  (ODbL), including multipolygon holes. Node-only sites and indoor or
  covered halls are excluded. Rows are aligned in world coordinates
  and sampled against the source polygons, surface height, buildings,
  fixtures, water, surface tracks and traffic. They avoid the static
  Props market-stall reservations. The Props displays have their own
  lifecycle. Render the Life booths, sellers and shoppers on one
  synthetic local weekday per market, from 07:00 to 13:00. The selected
  weekday is a simulation choice. Stall stock is generic produce,
  clothing and household goods.
- Drop to closed low-triangle silhouettes past the near distance
  for each preset. Civic submission uses no more than 4,200 / 6,800 /
  10,400 / 13,800 triangles from Low to Ultra, deducted from the existing
  25,100 Outdoor detail allowance. Stall and table occupants require
  their furniture to be submitted first. Walker submission checks
  displayed stall and card-table footprints after spacing. Civic
  placements do not enter the pedestrian graph or change its seeds.

#### Headless scene evidence

Run `node test/life/civic-scene.mjs --png` for the 19 1280×720 PNGs
in `test/life/r12/`. The absolute camera positions and angles of
eight terrace views are exact repeats from W353 Round 10 at 10:00 and
20:30. They use the pastry frontage in the São Vicente area
(`w353-mouraria-7659317960-pastry`), the Viseu pastry frontage and
both Almedina views. The extra cameras were placed against the v10
furniture, paths and source marketplace outlines. The two waterside
walks follow Belém at 08:00 and Foz at 18:00.

The CPU raster shares depth across actual ground and building meshes,
Props, fitted Decor base and close-up primitives, traffic and Life.
It uses flat colours and approximate night ambient light. The engine
shaders, illumination, contact shadows and frame times require separate
validation.

| Scene | Visible subject evidence |
| --- | ---: |
| São Vicente terrace, coffee / dinner | 23,435 patron pixels at each hour |
| Viseu terrace, coffee / dinner | 11,600 patron pixels at each hour, 2,550 waiter pixels |
| Almedina square and Nicola | Seated patrons and table settings visible at both hours |
| Ponte da Barca / Castelo Mendo | 7,669 / 7,934 pixels on the nearest talking pair member |
| Marvão / Mourão | 6,778 newspaper-reader pixels / 7,048 talking resident pixels |
| Barcelos / Arganil / Almodôvar | Baskets, clothing and housewares in separate rows with visible vendors |
| Belém / Foz | 1,509 / 1,522 dog pixels after scene occlusion |
| Nazaré / Talasnal | 8,449 card-table pixels / 3,601 shopping-walker pixels |

#### Validation

- The absolute camera pose check passed all 19 views. Round 12
  passed 27/27, including all 19 depth checks. Targeted Life
  integration, outdoor and plaza tests passed 32/32.
- Five historic pedestrian references reproduced their stored digest.
  Augusta produced 384 submitted walkers, 18 near, and 150,227 triangles
  against the 151,098 ceiling. Its digest
  `4d1049b9082c1d05d00730f89c07f18afcf278fc79bec3a3dfff74995ad215ad`
  reproduced with civic submission disabled. The current parallel
  Decor payload admits more existing terrace diners in that reference
  (14 instead of 4). The historical digest remains in the test.
- Rounds 8 and 11 passed 46/48. Both approved rally camera checks failed
  in the current shared scene. Removing both civic planning and civic
  submission in memory reproduced the same rally actors and visibility.
  At Carcavelos the nearest planned rally is 283.76 m from the camera,
  beyond the 82 m submission radius. The sampled frame is identical
  without Civic. At Inatel the demand is 1.0, both players and the ball
  submit at the same dry positions, and the second player and ball are
  outside the right frame boundary. Only 285 pixels of the first player
  are visible in either run. The previously approved poses, assertions
  and evidence were retained.
- No browser, rebake, commit, project-wide suite, dense or waterfront
  performance benchmark.

### Round 13

The rejected bundle imported `client/props/amenity-data.js` from the
Life civic worker planner. That Props file exists in the parallel
working tree and is absent from `f14721f`. An isolated archive with
only the reviewed Decor and Life changes reproduced
`ERR_MODULE_NOT_FOUND` on entry to `life/build.js`. The real worker
treats this import failure as an absent optional builder. Its response
for the Nazaré L0 detail tile `0/0/-158/-14` was an ordinary `tile`
message with Decor present and the entire Life payload missing. The
main-thread Life plugin therefore had neither its pedestrian lanes nor
its civic anchors. The independent character population could still
submit a few figures. The R12 proof used a direct builder call in the
combined working tree, where the Props file existed.

The planner now uses its own market polygons and the L0 features.
Attachment rejects overlaps against the permanent Props stalls that
are present in the merged instance matrices. It reads supported
terrace seats from the mounted Decor service. The real worker
structured-clone transfer retains the Life typed arrays, market site
objects and L0 origin/key. Decor registers at order 40 before Life
at order 50. The base-only tile mounts without Life, then receives the
extension. Development reports one error for a pedestrian detail
payload missing Life and for an attempted civic submission with no
visible attached instances. The Life self-test reflects those errors.
Only successfully allocated civic instance slots consume the Outdoor
detail allowance. The ordinary walker pool and its triangle budget
remain independent.

Restoring the payload exposed a smaller placement issue. The R12
collision check discarded two existing walking submissions around the
Nazaré card table and also affected shoppers using the shared models.
The R13 path finds a clear lateral pose when available and transfers the
spacing reservation to it. Civic furniture alone does not suppress an
existing walker when the search has no valid result. For mounted Decor
obstructions, admit a side step only across a public walking surface
with matching height, building clearance, furniture clearance, room for
the walker and the original queue bounds. An unsupported or obstructed
pose remains excluded. Almedina/Nicola at dinner illustrates the
difference. The same pedestrian seed (`516723447`) was present in the
simulation in both controls. Current Decor blocked its old body centre
with furniture, leaving 204 walking centres versus 205 in clean HEAD.
The supported side step restores the count to 205.

#### Replay and evidence

The Round 13 manifest is byte-identical to Round 12. The replay uses
the engine clock, the worker's base/detail lifecycle and transfer list,
the normal plugin loader and update order, mounted Decor, and visible
Life instance matrix buffers. The archive comparison uses the same
Props and either the original or the reviewed Decor. The walker census
deduplicates colour LODs by centimetre-quantised position within the
camera frustum. The raster uses those published matrices and performs
scene depth testing. Without a local Three r170 module it uses the
matrix/scene fixture. A local r170 can be selected with
`PT1TO1_TEST_THREE`. Shader compilation, GPU output and frame timings
are outside this headless measurement.

Run `node test/life/civic-client.mjs --png` for the HEAD plus Decor
comparison and the proofs. Run `node test/life/civic-client.mjs --pure-head`
for the other control. The 19 proof PNGs are under `test/life/r13/`.
The fixed weather warm-up advances Life time by 8.7667 seconds, and
the final raster does not advance the clock.

Civil-time controls included Nazaré on 18 September at 16:00
(94 to 94 pedestrians and eight civic instances), the scheduled
morning markets on 20 September at 09:30, and Marvão on 22 September
at 16:00 (689 to 689 and a visible newspaper reader). Arganil on
22 September at 16:00 retained 130 walking centres. Its Life market
was closed, unlike the market-day 09:30 view in the manifest.

| View | Bare HEAD | HEAD + Decor | Round 13 | Civic instances in view | Pixels on one requested subject |
| --- | ---: | ---: | ---: | ---: | ---: |
| São Vicente coffee | 189 | 189 | 189 | 4 | 23,433 patron |
| São Vicente dinner | 160 | 160 | 160 | 4 | 23,433 patron |
| Viseu coffee | 267 | 267 | 268 | 8 | 11,600 patron, 2,550 waiter |
| Viseu dinner | 277 | 277 | 278 | 7 | 11,600 patron, 2,550 waiter |
| Almedina square coffee | 210 | 210 | 210 | 17 | 2,272 patron |
| Almedina square dinner | 189 | 189 | 189 | 14 | 2,272 patron |
| Almedina Nicola coffee | 228 | 228 | 228 | 27 | 16,018 patron |
| Almedina Nicola dinner | 205 | 204 | 205 | 24 | 16,018 patron |
| Ponte da Barca | 404 | 404 | 405 | 2 | 7,669 resident |
| Castelo Mendo | 179 | 179 | 179 | 4 | 7,934 resident |
| Marvão | 689 | 689 | 689 | 3 | 6,778 reader |
| Mourão | 445 | 445 | 445 | 12 | 7,048 resident |
| Barcelos | 151 | 151 | 151 | 17 | 256,513 stall |
| Arganil | 81 | 81 | 81 | 24 | 61,949 stall |
| Almodôvar | 328 | 328 | 328 | 23 | 53,542 stall |
| Belém | 242 | 242 | 242 | 1 | 1,509 dog |
| Nazaré | 94 | 94 | 94 | 8 | 2,699 player, 8,448 table |
| Talasnal | 7 | 7 | 7 | 2 | 3,601 shopper |
| Foz | 132 | 132 | 132 | 1 | 1,522 dog |

#### Checks

- All 19 absolute poses passed. Every view retained at least as many
  unique pedestrians as both controls and showed its expected civic
  subject after depth testing.
- The new client/worker regressions passed 5/5, and the pavement
  and lateral-offset tests passed 3/3. The targeted civic, integration
  and Outdoor tests passed 38/38. Five of six historical
  pedestrian references again matched exactly. The Rua Augusta
  replay reproduced the same Decor-dependent digest recorded in
  Round 12, with 384 poses, 18 near, and 150,227 triangles against
  151,098. The historical assertion remains.
- The round used no browser, rebake, commit, full suite, or dense or
  waterfront benchmark.

### Round 14

#### Quays, church squares and public transport

- Quay crews work around crates and folded netting in the six surveyed
  harbours. The worker first tries mapped pier polygons and pier, quay or
  wharf ways. It probes the landward ends of open dock ways, then the
  adjoining mapped working aprons. Candidates closer to the same original
  quay geometry are preferred. Equipment and feet stay within the source
  pier or within 34 m of that geometry. Each apron group must have a clear
  connection to the mapped way across land, with a tolerance of 3.2 m at
  the water end for the coarse shoreline raster. The connection is rejected
  if it crosses a road, a building or a stretch of water with another bank.
  The worker limits groups per tile and leaves a 6 m gap from the Round 11
  net-menders. At public shore approaches a pair of observers
  faces the water. A short guard can be added on the waterside verge where the
  mapped public approach is exposed and the existing scene has no guard or
  raised wall there.
- Church conversation groups of two to four stand on mapped plazas and adros
  adjacent to church or chapel footprints between 09:30 and 12:30 on dry
  Sundays. Quay crews work between 06:00 and 15:00, and shore watchers appear
  between 08:00 and 19:00 in dry weather. Bus and station groups appear from
  06:00 to 22:45 and thin between 10:00 and 16:00. City, town and smaller
  settlement capacities are five, three and two at bus stops, and eight,
  five and three on platforms. Those capacities are ceilings after placement
  and visibility checks. Where a place label is absent, nearby building
  counts supply the settlement estimate. These are game schedules.
- Bus passengers use existing OSM stop points and platform passengers use
  outdoor, public OSM platform polygons. The Life source index contains
  1,153 closed platform ways in the mainland and islands and 91 line or
  polygon quay ways in the six surveyed harbour areas. Areas tagged as
  indoor, disused or private are excluded. Sites absent from the source
  geometries, including platforms mapped only as lines or relations, do not
  get inferred waiting positions.
- The worker checks a footprint around the feet for dry, flat ground and
  clearance from buildings, fixtures, at-grade carriageways, tracks, traffic
  polygons and car parks. The plugin fits valid positions to the mounted
  surface, including the Ground kerb batch used by platforms and the bank
  batch used at quays. It filters low sites against the current sea surface
  during submission. All data is read at the existing worker and tile
  mounting boundaries. No new dependency on pending Ground or Props
  modules is needed.
- The Round 13 civic priorities and triangle ceilings are preserved. In High
  quality, the civic pool has 10,400 triangles and deducts its usage from the
  25,100-triangle Outdoor detail allowance. Round 14 uses the balance after
  the previous civic roles, with detailed figures at normal street distances
  and simplified instances farther away. Crew equipment is submitted before
  the dependent crew, and the guard before its dependent observers. Six
  gathering models with two detail levels use global instanced meshes. The
  tile payload contains placement data and owns no draw batch.

#### Evidence

The 16 street-level poses are in
`tools/qa/cameras/polish-w358-r14.json`. Heights are absolute. The Sunday
church scenes use 20 September 2026 at 10:45. Harbour and transport scenes
use 22 September 2026 at 08:00 and 08:30 local time respectively.
`node test/life/gathering-client.mjs --png` renders the 1280 × 720 software
proofs in `test/life/r14/`. The proof uses the isolated `7465e37` client and
worker with candidate Life and the Decor overlay method used by the Round 13
regression. It streams the base before its transferable detail,
runs the plugin clock and lifecycle, and tests published instance matrices
and visible pixels in the full depth-tested scene. It also checks the
decoded source geometry, the feet and equipment, quay access, and the mounted
Ground triangles in the transferred payload. A figure on the transferred
walkable ranges must stand on a mapped pedestrian way. Calls in the table are
nonempty shared instanced batches, and triangles are all published instances
in those batches. They measure submission, with GPU performance left to
the architect's client pass.

| Camera | Round 14 calls / triangles | All civic calls / triangles | Quay way and max distance to the subject (m) |
| --- | ---: | ---: | --- |
| Peniche | 2 / 1,280 | 2 / 1,280 | 1237390102 / 3.02 |
| Sesimbra | 4 / 1,616 | 4 / 1,616 | 156262949 / 1.01 |
| Olhão | 4 / 2,308 | 4 / 2,308 | 100977589 / 0.00 (inside the pier polygon) |
| Matosinhos | 4 / 2,020 | 4 / 2,020 | 160504341 / 0.00 (inside the pier polygon) |
| Câmara de Lobos | 4 / 2,508 | 4 / 2,508 | 1116563564 / 3.88 |
| Ponta Delgada | 2 / 1,684 | 2 / 1,684 | 169829034 / 0.00 (inside the pier polygon) |
| Guimarães church | 2 / 1,456 | 2 / 1,456 | |
| Évora church | 2 / 1,456 | 2 / 1,456 | |
| Vila Baleira church | 2 / 1,092 | 15 / 7,616 | |
| Ponte de Lima church | 4 / 1,576 | 7 / 2,068 | |
| Lisbon bus stop | 4 / 3,584 | 4 / 3,584 | |
| Pavia bus stop | 2 / 764 | 2 / 764 | |
| Santa Apolónia platform | 4 / 2,468 | 4 / 2,468 | |
| Malveira platform | 4 / 1,500 | 4 / 1,500 | |
| Campanhã platform | 4 / 4,056 | 5 / 4,128 | |
| Câmara de Lobos observers | 2 / 824 | 2 / 824 | 1116563564 / 13.01 |

The landward setbacks in Peniche, Sesimbra and Câmara de Lobos leave space
for the group and its equipment beside the mapped way. In Câmara de Lobos
the pontoon shares its landward end with a vertex on the OSM road-area
outline. Its dry approach and every crew member stay outside that polygon.
In Ponta Delgada the crew stands on the Pesqueiro pier, 29.75 m from the
nearest at-grade service lane edge and 41.52 m from the nearest mapped
car park. Distances in the table are the maximum for the submitted local
group and its equipment, or for the guard and observers in the final row.
OSM and the baked terrain constrain the placement. The exact public guard
position at Câmara de Lobos is inferred from the exposed mapped approach.

#### Checks

- The absolute-pose checker passed all 16 views. The isolated worker and
  client proved the expected actors and equipment in full-scene depth,
  including the physical guard at Câmara de Lobos. All 16 proofs measure
  1280 × 720.
- The final Gathering and Round 13 client regression tests passed 10/10.
  Nazaré retained 94 unique ordinary pedestrians in both control and
  candidate and showed 11 civic instances in view. The targeted Life civic,
  integration, gathering and outdoor test run passed 43/43.
- Round 14 peaks at four shared batches and 4,056 triangles across these
  views. All civic roles peak at 15 shared batches and 7,616 triangles.
  No browser, rebake, commit, full suite, or dense or waterfront benchmark
  was used.

### Round 15

#### Stop and platform passengers

- Bus-stop positions come from the baked OSM stop node. The worker samples
  the served side of the street within 4 m of the node and checks the floor
  around each person. Groups without an eligible site are skipped.
  At stations the worker samples the mapped platform polygon beside an
  at-grade track. The client also requires the transferred platform
  paving, tactile zone or coping at the passenger's position. A nearby
  kerb, an inferred centreline and the underlying terrain alone are
  insufficient. Carriageway and car park polygons are excluded.
- The worker samples along the site and across its depth. The renderer
  retains connected groups as clearance, visibility, time of day and the
  shared budget reduce occupancy. Standing members face the vehicle's
  approach with up to 40 degrees of individual variation. Close pairs can
  glance toward each other. One-way streets use the mapped direction. Rail
  uses a mapped running direction when available, the connected end for a
  detectable terminus and the platform side for an undirected through
  track. This estimates the approach from map geometry.
- Coats and heights are sampled without replacement per group and civil
  date. The standing and seated models share the civic instancing system.
  Carry options are a backpack, shopping bag, phone, briefcase or free
  hands. Submission allows at most one briefcase per four people drawn
  from the group. Passengers use a bench when the Props seat, its platform
  and the foot position all fit and clear the traffic geometry.
- The former stationary bus pairs in the plaza planner retain their
  original seeds and share of pedestrian demand. They now pass through on
  an existing plaza walking lane. Other entrances, plaza formations and
  walking routes keep their previous planning. The approved quay and
  church gathering placement, outfits and schedules are unaffected.

#### Worker and client evidence

The five transport views are in `tools/qa/cameras/polish-w358-r14.json`.
Santa Apolónia was shifted 1.9 m sideways and raised 0.54 m to clear the
timetable board at adult eye level. It retains the same platform and pair.
The other four poses are unchanged. `node test/life/waiting-client.mjs
--png` writes the five PNGs to `test/life/r15/`. The original Santa
Apolónia coordinates can be replayed with `--original-santa`.

The positive proof archives `701b4ee`, overlays Life and Decor, and copies
the current Ground, Props and their Landmark dependencies into the
temporary checkout. The real worker produces base and transferred detail,
which the normal plugin registry mounts before updating the clock and
publishing the instances. The proof checks their matrices, linear instance
tints, geometry tint masks and the installed material's colour shader
hook. Scene colours and station markings in the PNGs use a software
approximation. The proof does not run WebGL. It also checks the baked stop
and platform geometry, spacing, heading spread, outfits, briefcases,
mounted seat positions and depth-tested subject pixels.

The isolated `701b4ee` Ground control lacks the rail-platform surface pass
from the current Ground tree. It continues to load the Life worker
extension. Railway passengers remain absent until a compatible platform
surface mounts. There is no source import from Life to the new Ground or
Props rail modules. `--head-ground --no-raster` reproduces this control.

| Camera | Main group | Round 14 gathering calls / triangles | Round 15 passenger calls / triangles | Round 15 all civic calls / triangles |
| --- | ---: | ---: | ---: | ---: |
| Igreja da Conceição Velha | 5 | 4 / 3,584 | 7 / 3,332 | 7 / 3,332 |
| Pavia | 2 | 2 / 764 | 2 / 764 | 2 / 764 |
| Santa Apolónia | 2 | 4 / 2,468 | 5 / 1,124 | 7 / 1,352 |
| Malveira / Casal das Coutadas | 3, plus a nearby seated passenger | 4 / 1,500 | 8 / 1,900 | 8 / 1,900 |
| Campanhã | 8 | 4 / 4,056 | 7 / 3,440 | 8 / 3,512 |

Calls are nonempty global instanced batches. Counts include submitted
instances outside the closest group. Separate pooled geometry represents
carried items and the seated pose. The High quality civic ceiling remains
10,400 triangles, debited from the 25,100-triangle Outdoor detail budget.
No tile owns a draw batch.

The five full-scene transport proofs and the original Santa Apolónia
pose passed. The final Gathering, waiting and Round 13 client checks
passed 13/13, and the targeted plaza checks passed 3/3. Nazaré retains
94 ordinary pedestrians in both control and candidate, with 11 civic
instances in view. The Round 14 Câmara de Lobos quay and guard and Évora
church replays retained their measured figures, geometry and triangle
counts. Browser, rebake, commit, full-suite, and dense or waterfront
benchmark work were outside this round.

## Round 16

Life uses the existing Landmark station and height adapter for bridge
contact. Ordinary lanes continue to use their transferred pavement surface.
On the authored grades of 25 de Abril, Vasco da Gama, Arrábida, Luiz I and
Infante, a layer-zero road or foot lane keeps the decoded bridge profile
when the ordinary surface sampler would return terrain or a lower street.
The lower Luiz I road joins also fit the published wheel positions to the
nearest pavement at the same grade. The fit is local to the two mapped
joins and uses the existing car and bus instance batches.

The approved Ground and Landmark batch already provided the correct main
roadway heights on 25 de Abril, Vasco da Gama, Arrábida and Luiz I. Infante
uses the profiled line from Ground when available, with the original 73.8 m
Landmark deck as a fallback for the approved adapter before the national
profiles. The initial Infante graph read 66.39–71.17 m from the baked ways.
With the national profiles in the current Ground tree, the paired baseline
also reads 73.8 m. The shared Landmark API and the source routes are unchanged.

The rail fit covers Alfa-Sul and Porto-D by service ID and associated bridge
corridor. The existing timetable, consist spacing, plan geometry, and
tunnel masks supply the same positions and departure IDs. At 05:42 Lisbon
time, the five Alfa-Sul carriages in the original rail view had contacts at
46.275–48.356 m in the initial control and at 73.159–73.160 m after the fix.
The Landmark model's 73 m slab has railheads at 73.16 m. The 82 m road deck
continues to carry the road vehicles. At Luiz I, the original Metro D
scene was already within 0.113 m at the upper span, while the booked route
profiles differed from the upper deck and its joins at the edges. At the
tested sightlines the submitted Metro D wheels are within 0.047 m on the
span and 0.227 m on the joins.

The railway scan samples the civil timetable at three-second intervals in
both directions and compares every centre with an available physical track
reference. Maximum centre differences are 0.050 m for Alfa-Sul and
0.156 m for Porto-D. The independent wheel witnesses cover the two exposed
Alcântara directions, the lower rail deck, and both Metro D approaches.
The Almada rail join is tunnel-masked in both baked service paths. Its
absence from the exterior instance list is expected.

The headless replay uses the 12 original W354 Round 15 Camera poses and
the existing W341 `ponte-do-infante-50m` pose with their absolute camera
heights, dates and hours, plus the 05:42 rail repeat. Supplemental witnesses
submit cars, buses and walkers through the normal Life models on the
mounted worker lane graph when a camera has no naturally scheduled subject.
The reference comes from the mounted Ground pavement triangles or the
Landmark deck profile where the Landmark owns the surface. The witnesses
read actual instance transforms and model contact vertices.

| Crossing | Deck witnesses / max error | Approach witnesses / max error | Rail witnesses / max wheel error |
| --- | ---: | ---: | ---: |
| 25 de Abril | 16 / 0.090 m | 8 / 0.047 m | 10 / 0.131 m |
| Vasco da Gama | 8 / 0.090 m | 12 / 0.041 m | |
| Arrábida | 12 / 0.067 m | 10 / 0.046 m | |
| Luiz I | 24 / 0.067 m | 110 / 0.234 m | 18 / 0.227 m |
| Infante | 4 / 0.090 m | 4 / 0.026 m | |

The table counts submitted poses, with four wheel references per supported
vehicle pose and one lowest-foot reference per planted walker. It includes
both Luiz I walkways and both travel directions. At the Almada road join,
source `683823411` had a wheel about 11.06 m below the authored approach in
the initial replay. The final regression requires supported cars and buses
in both directions on that join and its opposite carriageway, as well as
on both lower Luiz I approaches. Vasco da Gama's four audited deck-to-ramp
connections remain continuous. Infante's four cross-layer links retain
the existing nodes and now agree in submitted grade. Infante also gives
73.8 m in the isolated replay with the archived Ground and the Life fallback.

On the lower Luiz I approaches, 385 of 398 wheel or foot probes found
same-level support. The remaining probes were 13 wheels in eight extra
poses, all outside the Landmark's lower-deck surface. A ray check included
the containing tile and the eight mounted neighbours. On the Porto side,
three misses lie at bridge-local stations -81.79 to -80.05 m, past the
graded interval and at the fork to ways `764079429` and `1335691898`.
Nearby fork pavement is at 13.90–14.15 m, compared with the clamped end of
way `31572903` at 12.69 m. The replay has no same-way triangle under those
three wheels. On the Gaia side, ten misses occur at stations 128.37 to
133.48 m, 16.60–19.20 m across the bridge axis as way `98835848` turns into
the junction with ways `1079535361` and `683904567`. The available triangles
there are at 4.44–4.99 m, below the 6.98 m end of the graded way. These
height differences identify the junctions where physical approach support
remains unverified. The numerical maximum uses the measured same-level
contacts. The rigid-body fit minimises the largest wheel error on the
eligible pavement with no change to steering, routes or geometry.

The Carris 15E control under the Alcântara viaduct submitted at 9.813 m
against a 9.988 m route datum. The bridge fitting leaves that service
and its route datum alone.

The parking generator excludes bridge ways and only accepts eligible local
streets. Instances projected under a bridge in plan were checked against
that generator and belong to separate streets at a different level. The
bridge fixes do not alter parked placements, draw-call allocation, traffic
capacity or triangle budgets.

The bridge regression passed all three tests. The targeted Life pavement,
waiting and Nazaré integrated checks passed 11/11. All five Round 15
waiting replays retained the same passenger and civic draw calls and
triangle totals. The original 12 Ground camera poses passed the headless
pose check. The replay is available through
`node test/life/bridge-traffic-client.mjs --witnesses --rail` and the
assertions through `node --test test/life/bridge-traffic.test.js`.

## Round 17

The Alfa-Norte and CP-Porto-Aveiro services now use the São João profile
from Landmark way 14262188. The carriage pitch follows the same profile
as its centre. The slab datum is 64.8 m and the running surface is
64.975 m at the railheads. The existing service directions, times,
composition and tunnel masks supply the same movements. Maria Pia's
historic iron bridge has no mapped active railway or scheduled passage
across its own axis in the two original inspection views.

The 18 W341 Round 22 poses are replayed at their original coordinates,
absolute altitude, dates and times. The headless check uses the real
worker, plugin ordering, Ground and Props meshes and submitted Life
instance matrices. The two São João cameras are supplemented with
timetable witnesses and with two scheduled times at the original near
pose. At 08:15:24 the frame contains five Alfa-Norte carriages. At 06:58:45
it contains four CP-Porto-Aveiro carriages. The timetable scan samples
each service and direction every three seconds. It matches against the
mapped São João ways within the shared
42 m corridor and uses the track tangent to seek a mounted railhead close
to each rendered wheel. Reports distinguish the profile contact from the
Ground railhead sampling. The initially observed maximum centre error
was 2.227 m across the span. With the fit, it is 0.000 m on the span and
0.294 m on the approaches. The 64 carriage witnesses provide 256 wheel
positions. The unbanded vertical search found 254 track references and
254 physical `gnd.rail` contacts, with a maximum lateral search offset of
0.42 m to the nearby steel. The fitted wheels differ by up to 0.130 m
from the interpolated track and 0.174 m from the mounted steel. Two wheels
of an Alfa-Norte witness in the distant view have neither a same-track
reference nor a rail triangle within the search, even without the
vertical band. Across the two views each service and direction has at
least 62 physical checks.

Freixo and Guadiana needed the same Life surface guard as the Round 16
crossings. At the affected Freixo and Guadiana approaches, the old
rendered road contacts missed the actual pavement by up to 1.840 m and
6.520 m respectively. The Ground triangulation there already followed
the approved grade. Life now keeps the shared profile through those
approaches instead of taking the ordinary terrain-backed pavement
fallback for layer-zero roads.

On Edgar Cardoso, the fit reuses the submitted pavement and the existing
rigid-body wheel adjustment on way 278457026. At station -128.77 m, a car
had two supported wheels with a maximum error of 0.364 m. Their error is
now 0.014 m. Eight other wheel positions in the three naturally submitted
poses at stations -128.77 m, -74.13 m and -50.53 m still have no pavement
triangle in the containing or neighbouring tiles. Their lateral distances
from the surveyed centreline are 1.235–2.850 m within the 8 m carriageway.
The positions lie within 0.072 m of the authored grade. These three
positions remain for W354 to investigate in the mounted pavement.

| Crossing | Live vehicles | Additional car and bus samples | Maximum measured pavement error |
| --- | ---: | ---: | ---: |
| Infante D. Henrique | 33 | 40 | 0.041 m |
| Freixo | 75 | 104 | 0.126 m |
| Edgar Cardoso | 45 | 44 | 0.288 m |
| Salgueiro Maia | 96 | 32 | 0.020 m |
| Marechal Carmona | 57 | 16 | 0.060 m |
| Lezíria | 241 | 44 | 0.290 m |
| Guadiana | 93 | 64 | 0.121 m |

At Igreja da Conceição Velha, OSM stop 12858913167, the fit matches the
mounted Props pole to the mapped node. Compact candidate positions still
have to pass the same footprint and road, paving, building, water, and
furniture clearance tests. The original Lisbon view carried five people
at 2.10–3.58 m from the pole, averaging 2.68 m. The revised view carries
the same number at 1.89–2.60 m and averages 2.22 m. The road-clearance band
places the pole approximately 1.02 m inside its boundary. With a 0.34 m
road margin and the existing 0.28 m footprint probes, the first free
position on a 5 mm radial scan is 1.635 m from the pole. The ring search
preserves the existing stop demand and platform logic.

Small groups reserve at most one handheld luggage prop across the
briefcase and shopping bag variants, including groups shortened by
culling or the budget. The paper bag is taller and slimmer at both LODs.
The Lisbon scene uses seven passenger draws and 3,332 passenger
triangles in both replays. The original camera proof is
`test/life/r17/bus-lisbon.png`.

The bridge regression passed on all 18 original poses and both additional
timetable replays. The independent camera pose check passed on all 18
original poses. The three Round 16 bridge tests and the three waiting tests
passed. The archived compatibility run without the optional São João and
Edgar profiles confirmed that Life still loads Lisbon waiting figures and
collects scheduled rail. The distant stop regression moved the camera
55 m from the group, culled one passenger, and checked the four actual
impostor instances and their props. All nine targeted checks passed
across the combined and focused runs. Life uses the existing instance
pools, distance thresholds and triangle ceilings.

## Round 18

Life reads the existing L0 landcover, OSM parcel, way and point records.
Pasture groups in Alentejo and Beira Interior keep a flock together on a
short shared route. Each group consists of six to nine sheep, a shepherd
and a dog. The individual motion follows a date-seeded phase; the planner
leaves clearance from previously placed herds. In the Azores, three cows
and a farmer cross a mapped unpaved track or path with agricultural cover
on both sides. All route footprints are tested as swept discs for dry,
clear ground and safe terrain slope, including clearance from roads,
above-ground rail, parking areas and building outlines.

Cork cutters and haulers appear from June through August at an actual
cork oak in mapped montado. The Life client reads the Landscape or Props
worker payload and keeps the cutter 0.90–1.20 m from the chosen trunk.
From 15 September through 7 October, pickers stand inside one mapped
Douro or Minho vineyard parcel with compatible mounted vine rows on both
sides. A tractor and loaded trailer travel on a nearby mapped unpaved farm
track. The vehicle reverses along its verified stretch without changing
heading at the endpoints. Seasonal work runs in separate morning and
afternoon windows.

Village events use a mounted fountain or churchyard bench, a mapped
pedestrian way, or a small garden or grass parcel near a mapped dwelling.
The woman visits the fountain in the morning. Bench occupancy respects
existing civic sitters. Sites with missing or unsafe input stay empty.
The current tiles lack explicit classes for individual private farmyards
and washing houses. The village proof uses mapped garden parcels and a
mapped fountain.

Rural actors render from shared Life instance batches. The planner skips
dense or ineligible tiles before indexing obstructions. The 250 m cutoff
uses the camera in three dimensions. At 56 m the actors use lower detail,
and the existing livestock cards take over at 148 m. Whole visible groups
can switch to simpler animal geometry earlier to fit the budget. The
High limit is 4,700 rural triangles per frame and 2,800 per tile, debited
from the remaining Outdoor allocation after existing Life submissions.

The 15 street-level poses in `tools/qa/cameras/polish-w358-r18.json`
use absolute elevations and local dates and times. The headless replay
loads a Ground base and the transferred Life, Decor, Landscape and Props
detail, mounts the real Life plug-in and reads its published instance
matrices. It checks the movement footprint against the decoded and
mounted tile, confirms the two mounted vine rows and source tracks, and
checks the church bench and transformed shoe positions. The PNG proofs
in `test/life/r18/` use a software depth buffer with the submitted Life
transforms, mounted furniture, Ground meshes, vineyard rows and cork
trees. GPU materials, shadow passes and engine-wide timings require a
separate client capture.

### Paired instance counts

Round 17 is the scoped Life tree copied before the changes, replayed against
the same Ground, Props, Landmarks, Decor and Landscape code as Round 18.
The local columns count pools touched by the target tile and triangles
submitted from that tile. A shared pool can appear in several tile rows
while contributing a single scene draw in the colour pass. The final
columns count all nonempty Life pools and triangles in the camera replay,
excluding the existing shadow-only pool.

| Camera | Target tile (zone/x/y) | R17 tile pools / triangles | R18 tile pools / triangles | R17 scene draws / triangles | R18 scene draws / triangles |
| --- | --- | ---: | ---: | ---: | ---: |
| evora-flock | 0/25/-251 | 0 / 0 | 5 / 1452 | 0 / 0 | 5 / 1452 |
| sabugal-flock | 0/170/147 | 6 / 21364 | 9 / 22392 | 7 / 58624 | 10 / 59652 |
| montemor-cork | 0/-12/-221 | 0 / 0 | 2 / 640 | 2 / 780 | 4 / 1420 |
| portel-cork | 0/73/-293 | 0 / 0 | 2 / 640 | 6 / 5640 | 8 / 6280 |
| regua-vindima | 0/55/325 | 11 / 45890 | 12 / 46970 | 12 / 109488 | 13 / 110568 |
| moncao-vindima | 0/-56/522 | 10 / 51668 | 11 / 52748 | 13 / 106358 | 14 / 107438 |
| pesqueira-tractor | 0/118/320 | 0 / 0 | 1 / 600 | 6 / 6804 | 7 / 7404 |
| melgaco-tractor | 0/-21/531 | 0 / 0 | 1 / 600 | 7 / 38156 | 8 / 38756 |
| castelo-mendo-fountain | 0/195/201 | 3 / 17330 | 4 / 17682 | 3 / 17520 | 4 / 17872 |
| piodao-adro | 0/51/121 | 10 / 11166 | 12 / 11730 | 11 / 27756 | 13 / 28320 |
| castelo-mendo-dog | 0/195/201 | 8 / 23098 | 9 / 23254 | 8 / 37840 | 9 / 37996 |
| sistelo-dog | 0/-40/499 | 13 / 57677 | 14 / 57833 | 14 / 67887 | 15 / 68043 |
| mourao-chickens | 0/133/-277 | 2 / 3015 | 3 / 3207 | 9 / 6259 | 10 / 6451 |
| sete-cidades-crossing | 4/-69/68 | 5 / 7902 | 8 / 9387 | 7 / 65962 | 10 / 67595 |
| terceira-crossing | 3/118/24 | 2 / 420 | 4 / 1757 | 2 / 420 | 4 / 1757 |

All measured triangle increases equal the new rural instance cost. The
largest increase was 1,485 triangles in a single tile and 1,633 in a
frame. The camera replays added at most five instanced colour draws
and zero tile-local Life meshes.

The 20 targeted Life tests and all 15 camera pose checks passed. The depth
proof shows the shepherd and dog in both flocks and the farmer and all
three cows in each Azorean view. Cab and trailer pixels respectively
measure 1,426 / 2,001 at Pesqueira and 859 / 998 at Melgaço. The four cork
workers each have at least 1,235 visible pixels. The two vineyard views
each show at least two workers with more than 1,100 visible pixels each.

## Round 19

The São João rail audit now reads high-quality L0 `0/0/-76/318` with
Ground's `clientReader` for the distant camera's wheel queries. The
original scene and tile window still determine the timetable and centre
witnesses. The 64 São João carriage witnesses have 256 analytical
references and 256 mounted railhead contacts, with a maximum error of
0.174 m. The current Ground payload also gives Edgar Cardoso 344 of 344
physical wheel contacts, with a maximum error of 0.288 m. The original
18 bridge views and two timetable replays passed the contact regression.

Coastal furniture and swimmers use the June–September civil schedule
from 10:00 to 19:00. Existing headlands, shoreline water checks and the
eight-metre dry-sand buffer keep towels and parasols above the wet line.
The live surface height can retire a wet placement. Previously planned
shore-play strips retain clearance priority. The worker reserves space
for drying racks, haul gear and guard towers before placing towels and
parasols. The Life client queries the mounted Props batches so a mapped
rescue tower or rescue base only receives a seasonal Life flag.

`test/life/coast-use-source.mjs` extracts positive bathing and ice-cream
features from the local Portugal OpenStreetMap PBF (ODbL). A swimmer needs a
public mapped beach at the shoreline and a wet position inside a polygon
explicitly marked `leisure=swimming_area` or `natural=water` with
`sport=swimming`. Access exclusions apply independently. Eight beach
features have positive bathing tags. A positive beach feature by itself
does not supply a swimming zone. The client also checks the zone on each
legacy beach payload to prevent an unmarked swimmer reaching the pool.
Porto Pim and Prainha in Angra supply real positive polygons. The
unclassified resort fixture and the Nazaré/Carcavelos legacy swim cameras
cover the negative case.

The Nazaré fishing scene pairs a fish-drying rack and two seven-skirt
figures with the existing coloured beached xávega hulls. The Caparica crew
works at dawn and pulls a net with a tractor across checked sand. The net
pitch follows the front and rear terrain samples, and the transformed tow
rope ends meet the hitch and net edge. The managed route and dry footprints
stay clear of buildings, road surfaces and cliffs. No actual commercial
marks appear on the models.

The surf update checks the live Ocean service for a wet surface and a
significant height between 0.48 and 2.85 m and a period of 6–20 seconds.
The surveyed Supertubos takeoff is farther south than the original Casal
da Vala scene. Ribeira d'Ilhas keeps its existing wet track. Caparica uses
a validated sandy-break approach. Dry board carriers use mapped pedestrian
ways. Cascais–Estoril, Foz do Douro and Figueira da Foz use mapped promenade
and cycleway lines, with routes sampled at most 0.83 m apart to leave space
at road crossings and walls. A summer ice-cream queue uses a mapped vendor
anchor or an eligible pedestrian concession position. The Foz kiosk is a
generic seasonal concession on a mapped wide promenade.

The new coastal actors share the Life instance pools and the remaining
Outdoor triangle allowance. Their reach is 250 m in three dimensions,
with cheaper land geometry above 74 m and board-rider impostors above
150 m. Beached xávega and legacy beach and surf instances also retire at
250 m. High quality allows 4,500 additional coastal triangles per frame
within a 3,200 per-tile ceiling and submits neighbouring subjects first.

The 16 manifest poses use absolute heights and local dates and times.
The headless replay uses the transferred Ground, Ocean, Props, Landscape
and Life payloads, and the real Life plug-in and model matrices. Its Ocean
adapter uses the camera weather, visual tide, storm energy, atlas exposure
and local swell functions from the client. The software raster shows the
submitted poses with scene depth. GPU shading, the renderer's ocean
reflections and GPU frame time require a client capture.

### Paired instance counts

The saved Round 18 Life tree and Round 19 use the same camera transforms,
date, weather, tide and other owner modules. The tile columns count shared
Life batches touched by the target tile and triangles submitted by that
tile. Each nonempty shared pool contributes one scene colour draw. The
scene columns exclude the existing shadow-only pool. New coastal triangle
counts include the additional activity pools. They exclude legacy beach
furniture, swimmers, existing beached fishing boats and the existing
Ribeira d'Ilhas surf group.

| Camera | Target tile (zone/x/y) | R18 tile pools / triangles | R19 tile pools / triangles | R18 scene draws / triangles | R19 scene draws / triangles | New coastal triangles |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| porto-pim-swimmers | 3/-107/-27 | 6 / 3128 | 6 / 3008 | 12 / 19392 | 11 / 19064 | 0 |
| angra-swimmers | 3/132/1 | 12 / 27671 | 12 / 27671 | 13 / 62355 | 12 / 62331 | 0 |
| nazare-summer | 0/-158/-15 | 6 / 4634 | 5 / 4521 | 23 / 45529 | 22 / 42696 | 276 |
| caparica-summer | 0/-189/-222 | 14 / 13002 | 17 / 13212 | 24 / 55128 | 27 / 55035 | 562 |
| caparica-guard | 0/-189/-222 | 8 / 5771 | 13 / 6285 | 11 / 9628 | 16 / 9888 | 1460 |
| nazare-fish | 0/-158/-15 | 11 / 12894 | 12 / 14851 | 11 / 20362 | 12 / 15099 | 2160 |
| nazare-xavega | 0/-158/-15 | 11 / 17699 | 13 / 18728 | 11 / 17699 | 13 / 18728 | 2124 |
| caparica-hauling | 0/-189/-222 | 2 / 186 | 6 / 1914 | 10 / 26058 | 14 / 27786 | 1728 |
| supertubos-surf | 0/-207/-70 | 2 / 1236 | 4 / 2617 | 2 / 1284 | 4 / 2617 | 1477 |
| ericeira-surf | 0/-218/-147 | 11 / 15286 | 10 / 15226 | 12 / 25104 | 11 / 25044 | 0 |
| caparica-surf | 0/-189/-222 | 0 / 0 | 3 / 1332 | 11 / 11588 | 13 / 12604 | 1332 |
| ericeira-boards | 0/-218/-146 | 1 / 84 | 2 / 480 | 16 / 27614 | 15 / 27818 | 396 |
| cascais-paredao | 0/-216/-208 | 2 / 1746 | 2 / 1914 | 3 / 2126 | 3 / 2294 | 312 |
| foz-paredao | 0/-89/321 | 0 / 0 | 1 / 311 | 1 / 2152 | 1 / 311 | 311 |
| figueira-paredao | 0/-123/106 | 2 / 4810 | 2 / 5444 | 2 / 5190 | 2 / 5824 | 694 |
| foz-ice | 0/-91/323 | 4 / 77362 | 5 / 78526 | 4 / 77374 | 5 / 78526 | 1236 |

Paired net changes ranged from −1 to +5 scene draws, −5,263 to +1,728
scene triangles, and −6,172 to +1,957 triangles per tile. The caps and
modified beach reservations reduce some legacy draws. The views add
zero tile-local meshes. The largest submitted new coastal cost was 2,160
triangles in the Nazaré rack view.

All 16 poses passed the independent camera geometry check. The depth
replay produced 16 PNGs at 1280 × 720, with 75 target instances submitted
across the 16 replays. The surfer poses used the measured significant
height ranges of 1.65–2.20 m at Supertubos, 1.18–1.71 m at Ribeira
d'Ilhas and 1.13–2.52 m at Caparica. Supertubos shows five riders and
waiting surfers, with the standing surfer occupying columns 209–324.
Each of the other views shows six riders or waiting surfers. The
tractor, net, all three haulers and tow rope are visible in the
Caparica dawn capture. The rope spans the measured endpoints in the
submitted matrix.

The focused bridge regression passed. The coastal and outdoor test run
passed 36 of 38, including the six Round 19 tests. The remaining two
assertions are from the original Round 11 depth poses for beach rallies.
The scoped Round 18 control, with the same current Ground and raster,
also shows no bats or ball in `rally-carcavelos` and one bat at 285 pixels
in `rally-inatel`, matching the Round 19 replay. The original poses and
their depth assertions remain in the suite.


### Round 20

Life now plans temporary Portuguese festivals on the L0 tile worker and
mounts them through the Life plugin. Lisbon covers Alfama, Mouraria, Bica
and Madragoa on 12 and 13 June from 18:00. The first night carries into the
13th until 03:30. Arraiais include suspended paper flags, coloured lamps,
sardine grills and smoke, long tables with benches, and manjerico pots.
The client combines the worker's bounded candidate list with the actual
mounted Decor terraces to clear their furniture footprints. The sites
also reserve space from the older Round 9 street festivities.

Porto covers Ribeira, Fontainhas and Miragaia on 23 and 24 June from
19:00, with the first night continuing until 04:30 on the 24th. Hammers
and leeks appear in the crowds, paper balloons rise over them, and
instanced luminous fireworks play on 24 June from 00:00 to 00:08. Burst
centres require a mapped water footprint on the Douro. Viana's floral
carpets and lavradeiras with gold jewellery appear on 19–21 August from
10:00 to 20:30.

Tomar uses the four-year cycle beginning in 2023. The second Sunday
of July approximates the published parade dates in 2023 and 2027. Pairs
gather from 15:30 and advance from 16:00 on surveyed pedestrian traces.
Each white-clad bearer wears a ribbon and carries a crown, flowers and
six canes with five bread rolls each. The 2027 dates and parade time
follow the [VisitPortugal programme](https://www.visitportugal.com/pt-pt/content/festa-dos-tabuleiros)
and the [event schedule](https://welcome-to.pt/festa-dos-tabuleiros/).
The calendar uses Portuguese local civil dates. The simulation depicts
selected mapped pedestrian stretches and small groups.

Grounded figures and fixtures require mapped pedestrian ways or areas.
They are kept outside carriageways, active rails, buildings, water and
mapped parking. Strand ends use a verified pole position or the building
edge alongside the passage. The worker does not infer street closures.
The runtime shares the existing instance system and remaining Outdoor
allocation. High can spend at most 5,100 triangles in a single tile and
7,300 in a frame across all new festival batches. It gives each group a
lower detail option and culls positions beyond 250 m.

The original beach tests were first observed failing when the post-HEAD
working Ground changes were combined with the approved R11 Life. Replays
of R11 at `ed72422` and the archived `291e79b` captured both players and
the ball in both original views. Overlaying the current Ground,
Landmarks and Props on R11 reproduced the two failures, also observed in
the R18 control. The W354 beach waterline changed the directed segments,
their midpoints and the ordering that selected the beach games. Disabling
only swash or the rendered height profile did not restore those groups.

Walk and family slots still come from the rendered shore. Games may use
the stable source edges after the same beach, land cover and clearance
checks. A supplementary game strip is admitted only with enough verified
dry sand on both sides. In Carcavelos the safe strip about 8.72 m from the
original camera can supply an afternoon game while the next main game
is about 123 m away. Small depth deviations at the feet are reconciled
against the mounted Ground triangles. The unchanged original assertions
now pass at Carcavelos (2,891 and 2,073 player pixels and 49 ball pixels)
and INATEL (2,975 and 1,822 player pixels and 53 ball pixels). The
Nazaré walk and the Carcavelos family also passed their original views.

The Round 8 surf depth test now runs the same live swell service as the
coastal proof. Its original cameras and visibility limits passed. The
older civic and crossing isolation tests now include the bridge
adapter's required survey data alongside its other modules. The Nazaré
card scene retained 94 unique ordinary pedestrians in both baseline and
candidate, with 11 civic instances in the candidate.


#### Paired measurements

R19 is the Life tree preserved before Round 20, including its uncommitted
coastal work. Both sides use the same mounted Ground, Decor, Props,
Landmarks and Landscape from the working tree, identical v10 tiles,
civil clock, weather and High camera poses. The worker streams ground
first and then plugin detail. The replay compares published instance
matrices and runs a single depth pass against the streamed scene.
The tile column counts shared Life pools that contain an instance in the
target tile and attributes their triangles by instance position. The
scene column counts actual main-pass Life pool submissions, excluding
shadow-only batches. A mesh spanning more than one tile is one scene
submission. The last column gives the R20 festival triangles in the
whole submitted scene.

| Camera | Tile (zone/x/y) | R19 tile pools / triangles | R20 tile pools / triangles | R19 scene calls / triangles | R20 scene calls / triangles | Festival triangles |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| alfama-arraial | 0/-169/-207 | 2 / 7,398 | 11 / 11,406 | 14 / 81,598 | 32 / 87,366 | 5,768 |
| mouraria-arraial | 0/-170/-206 | 12 / 11,306 | 21 / 15,290 | 13 / 26,674 | 22 / 30,658 | 3,984 |
| bica-arraial | 0/-173/-208 | 11 / 9,728 | 20 / 13,700 | 16 / 43,036 | 25 / 47,008 | 3,972 |
| madragoa-arraial | 0/-175/-208 | 20 / 43,433 | 29 / 47,393 | 20 / 70,909 | 29 / 74,869 | 3,960 |
| alfama-garlands | 0/-169/-207 | 3 / 6,787 | 12 / 10,795 | 12 / 17,123 | 30 / 23,465 | 6,342 |
| ribeira-sao-joao | 0/-79/319 | 6 / 5,353 | 9 / 9,937 | 13 / 19,107 | 16 / 23,691 | 4,584 |
| fontainhas-sao-joao | 0/-77/320 | 0 / 0 | 3 / 4,584 | 11 / 18,570 | 17 / 24,146 | 5,576 |
| miragaia-sao-joao | 0/-81/319 | 0 / 0 | 3 / 4,584 | 13 / 75,651 | 16 / 80,235 | 4,584 |
| ribeira-balloon | 0/-79/319 | 1 / 801 | 2 / 1,049 | 1 / 801 | 2 / 1,049 | 248 |
| douro-ribeira-fireworks | 0/-79/319 | 6 / 5,626 | 7 / 7,426 | 8 / 9,210 | 9 / 11,010 | 1,800 |
| douro-miragaia-fireworks | 0/-80/319 | 4 / 1,328 | 5 / 2,528 | 11 / 6,962 | 12 / 8,162 | 1,200 |
| viana-romaria | 0/-114/439 | 8 / 94,482 | 10 / 98,534 | 9 / 136,126 | 11 / 140,178 | 4,052 |
| viana-carpet | 0/-114/439 | 8 / 84,706 | 10 / 88,758 | 9 / 126,028 | 11 / 130,080 | 4,052 |
| tomar-procession | 0/-48/-15 | 4 / 30,614 | 6 / 33,806 | 8 / 42,684 | 10 / 45,876 | 3,192 |
| tomar-gathering | 0/-48/-14 | 14 / 38,672 | 16 / 41,864 | 14 / 58,682 | 16 / 65,066 | 6,384 |

The peak additional scene submission was 18 main-pass pool draw calls
and 6,384 triangles. The peak festival allocation was 6,384 triangles
per frame and 4,584 in a target tile.

The fifteen absolute-altitude poses passed the independent geometry
check. The software depth proofs are the fifteen 1280 x 720 PNGs in
test/life/r20. Tomar's moving view contains three complete pairs. At
Ribeira the three visible fireworks bursts cover 446, 529 and 523 pixels
and the second riverside view shows two bursts covering 308 and 258
pixels. The closer Ribeira view resolves 768 pixels on the first rising
paper balloon. The proofs validate instancing, placement and depth through the
production worker and Life plugin. They approximate the browser's
lighting and translucency in software.

#### Legacy module regressions

The Douro leisure scene uses the test renderer's translation tuple.
Its stub now exposes the same transform as a column-major Matrix4 for
the existing vehicle contact fit. The original marina cruiser passed
the depth assertion with 4,936 pixels at 34 m using the existing vehicle
and bridge behaviour.

Four Lisbon walker digests in the old High camera suite were from the
previous terrace layout. Comparing the archived `f20b9d3` Decor worker
with current Decor on the same v10 data shows terrace candidates rising
from 9 to 10 on the Comercio tile `-171/-208` and from 45 to 73 across
the four Rossio tiles. On the Augusta tile `-171/-207` there are 20
candidates instead of 4. The Round 12 control counted 14 admitted diners
where the old payload had 4, with civic submission disabled. On the
fixed current tree, the saved R19
Life and R20 produce byte-for-byte identical pose digests for all four
of these views. The table records the paired counts and shared main
plus three shadow-cascade triangles. The references were deliberately
re-recorded for the current terrace placements. The Porto digests,
spacing checks and 151,098-triangle ceiling are unchanged.

| View | Unique walkers, R19 and R20 | Near walkers | Triangles with three shadow cascades |
| --- | ---: | ---: | ---: |
| Comercio eye | 329 | 14 | 119,619 |
| Comercio centre | 399 | 13 | 119,407 |
| Rossio | 238 | 12 | 120,387 |
| Rua Augusta | 384 | 18 | 150,227 |

#### Validation

The 35 Life `*.test.js` files and `index.js` produced 349 passing test
results with zero skips after the historical adapter fixture was rerun.
`wave6.js`, also loaded by `index.js`, passed its nine cases separately.
The R19 coastal worker proof passed all 16 poses, and the original R8,
R9 and R11 depth assertions passed. The R20 proof asserts safe support,
calendar and published instance counts and checks visible subject pixels
after clipping and depth. Its Lisbon garland view contains at least four
distinct saturated emitted lamp colours.


### Round 21

The W354 Round 22 railway handoff contains ten crossings, with seven
numerical candidates in its JSON and three entries awaiting survey.
The prose describes a six/four split. The client replay tested all
seven numerical candidates by appending their records to the archived
Ground repair module in memory. The production worker and Ground
builders generated the mesh in that replay. The test records use a
2.4 m half-width because the handoff does not include that field. Their
zero cut allowance produces no terrain cuts. The working Ground files
and baked tiles were read only.

All 4,344 staged railhead samples across the seven candidates found
steel. The maximum difference from the handoff's track base plus
0.175 m was 0.00177 m. Both shipped directions project onto the surveyed
ways within 0.010 m, with monotonic stations and visible segments.
The six selected corridors include the additional mounted approach
samples below. These samples extend to an unchanged section where the
shipped path and mounted steel converge. The final 18 m blends the
remaining datum difference into the existing route. Handoff validation
used the scheduled route station and the worker's mounted steel.

| OSM way | Service | Extensions from the ordered outer ties | Residuals at the end of the extensions |
| --- | --- | --- | --- |
| 24816802 | CP-Algarve-Oeste | 46 m / 176 m | -0.148 m / -0.059 m |
| 83742488 | Alfa-Sul | 32 m / 62 m | +0.141 m / -0.006 m |
| 88507572 | CP-Douro | 40 m / 46 m | +0.162 m / -0.079 m |
| 88540343 | CP-Douro | 58 m / 42 m | +0.080 m / +0.121 m |
| 97575270 | Alfa-Sul | 32 m / 112 m | +0.079 m / -0.015 m |
| 493318801 | CP-Vouga | 32 m / 32 m | +0.106 m / +0.098 m |

Life mounts an eligible profile when the received L0 railhead triangles
on every tile of the corridor match the surveyed heights on both sides
of the centreline within 0.028 m. A missing tile invalidates the whole
corridor until all of its witnesses return. The railhead test runs on
tile arrival. The existing service, departures, stops, running lengths
and tunnel masks remain in use. The rendered body follows the chord
between its bogies. Its pitch and centre elevation use the same two
rail samples, and the existing 0.067 m submission lift is applied once.

Five profiles activate in the staged mesh replay. They remain a joint
Ground/Life deployment. The stock Ground table does not yet include
these repairs, so all six crossings in the manifest retain their
existing train pose on stock Ground. The sixth profile is prepared in
Life and explicitly held for the shared-deck clearance below.

#### Retained cases

- **88507534, CP-Douro.** The current adjacent track bases are 109.680 m
  on way 88507570 and 109.200 m on 88507557. The best common fit
  reached 3.082 m of span clearance against 4.120 m, a deficit of
  1.038 m. Ground needs a surveyed bank tie or lower-surface datum
  that recovers that clearance at the permitted grade.
- **88507576, CP-Douro.** The current bases are 115.910 m on 127350679
  and 108.130 m on 1179853075. The best fit reached 4.387 m against
  4.500 m. Ground needs verified tie levels or enough additional
  approach run to recover 0.113 m without reducing the aperture.
- **98935720, CP-Douro.** The current bases are 49.320 m on 98935701
  and 51.390 m on 98935737. The best fit reached 3.487 m against
  4.120 m. Ground needs a revised tie survey or independent
  lower-surface survey for the 0.633 m clearance deficit.
- **88508986, CP-Douro.** The candidate matches the staged steel on the
  span. Its outer ties are the adjacent bases 84.841 m on 127670081 and
  82.281 m on 1168608118. The route at those points is already about
  0.999 m and 1.999 m higher. In the first four metres beyond the ties,
  the mounted rails rise 0.853 m and 0.825 m, about 21% on both banks.
  The second bank's running-head discrepancy from the old submitted
  pose reaches 2.159 m at eight metres. Ground needs surveyed outer
  anchors and a clearance envelope for both approaches before adopting
  this short deck-only correction.

#### Shared road deck at 493318801, CP-Vouga

The bridge shares its axis and layer with Rua Principal (OSM road
99511376). At longitude -8.455374885, latitude 40.671461769, the
staged railhead is approximately 16.14 m and the mounted road runs at
19.51 m. The asphalt and the kerb faces cross the submitted diesel
carriage's 3.65 m envelope. The ground beneath the carriage clears its
lower body by at least 0.381 m in the sampled poses. The obstruction
comes from the road mesh. Confirm the shared section's road surface,
running-head offset, longitudinal ties and free vehicle envelope in
both directions before removing Life's explicit `heldBySharedDeck`
guard. Until then Life uses the shipped pose, including when the staged
rails match. The manifest's `-diagnostic` view deliberately displays
the clash in a test-only replay with that guard bypassed.

The first four metres outside one Vouga tie already rise at about 22.4%
on mounted rail and 22.0% on the shipped route. That inherited bank
gradient requires attention in a joint section survey. The staged
span still gives continuous wheel contact to the mounted rails there.

#### Ground shoulders on the Douro

Each measurement below samples the same instance and worker-generated
terrain used for contact. The lower-body result samples the model's
0.53 m local-height lower rectangle at thirteen longitudinal stations.
Coordinates are PT-TM06. The wheel profile remains on the steel.

- **88507572.** The inherited north-side shoulder exceeds the
  running head by 0.351 m at the sampled cross-section four metres
  outside the bank tie (axis 66878.937, 164253.294). At 0.4 m inside
  the tie (axis 66883.330, 164253.039), the slope above one head is
  0.083 m after the profile. Stock terrain at that head was 0.079 m
  below the original steel. At the nearby lower-body sample the
  shoulder intrudes up to 0.140 m (direction 0, route station
  150883.081, carriage centre 66872.926, 164253.646). Ground needs to
  clear the shoulder at this bank for both the rail and swept body.
- **88540343.** The inherited shoulder rises 0.104 m above the staged
  steel four metres outside the west tie (axis 9680.651, 159563.723).
  On the east bank it rises 0.152 m at 0.8 m outside the tie (axis
  9946.897, 159728.651), compared with 0.172 m on stock Ground. The
  lower-body sample reaches 0.186 m of intrusion near this east tie
  (direction 1, station 93567.877, carriage centre 9946.148,
  159728.590). Ground needs to recover the rail and body clearance
  at both outer shoulders.

#### Wheel contact and camera evidence

Each corridor was measured at eleven scheduled carriage poses in each
direction. The five eligible corridors contributed 880 wheel contacts
at 110 carriage samples. The Vouga diagnostic contributed another 176
at 22 carriage samples. Each sample measures eight wheels. The two
outer joins and the bridge interior are represented. Vertical error is
measured at the visible railhead using the submitted carriage matrix.
Lateral margin is the space between the projected head and the
outside of its model tread.
The staged joins remain continuous up to the extrapolated differences
below. Tests also remove and remount a witness tile and compare the
logical train identities, positions, speeds and stop data against the
unchanged timetable.

| OSM way | Max vertical error, directions 0 / 1 (m) | Minimum lateral tread margin (m) | Maximum steel join step (mm) |
| --- | ---: | ---: | ---: |
| 24816802 | 0.05465 / 0.05505 | 0.24529 | 0.27 |
| 83742488 | 0.12585 / 0.12550 | 0.28642 | 1.08 |
| 88507572 | 0.09483 / 0.09304 | 0.20132 | 5.77 |
| 88540343 | 0.13033 / 0.13007 | 0.13357 | 3.87 |
| 97575270 | 0.16279 / 0.15270 | 0.25045 | 1.41 |
| 493318801 (diagnostic) | 0.10779 / 0.10634 | 0.53561 | 4.25 |

The body uses the chord through the two bogies in plan and elevation.
The logical route point, stations and departure sequence are kept
intact. At the ends of the feather zone, the rendered centre and pitch
converge continuously to the original pose. The staged corridors use
the existing train geometry and instance submissions.

The six September 22, 2026 views in
`tools/qa/cameras/polish-w358-r21.json` specify the absolute camera
altitude and the scheduled civil time for each crossing. The depth
proofs in `test/life/r21/` use the worker payloads, the Life plugin
update and the submitted train instances. They are headless mesh
replays. The five active views show the train on the staged bridge.
The separately named Vouga view shows the failed clearance.

To reproduce the proofs with the baked v10 tiles available:

```sh
node --expose-gc test/life/rail-corridor-client.mjs --running --png
node --expose-gc test/life/rail-corridor-client.mjs --running --png --shared-deck-diagnostic 493318801
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w358-r21.json
```

Final targeted tests ran one file at a time with
`node --expose-gc --test test/life/<file>`. All 60 passed:
`rail-corridor.test.js` (5), `bridge-traffic.test.js` (3),
`crossings.test.js` (3), `index.js` (21), `transport.test.js` (2),
`transport-regional.test.js` (15) and `transport-cameras.test.js`
(11). Pose check passed all six cameras.

### Round 22

The W354 Round 24 handoff publishes revised bridge and approach
levels for six railway corridors. Life keeps those railhead contracts
in `rail-corridors-data.js` and applies the Sernada do Vouga profile
on the current shared deck. The five Douro profiles are held by
`heldByClearance` after the moving-body sweep below. Trains at those
crossings keep the shipped schedule and pose. Way 88507576 remains
outside the profile registry pending the adjacent-span survey for
the 0.113 m clearance deficit.

The production Life gate checks the mounted L0 steel before applying
the Vouga fit. Removing its witness tile restores the shipped pose,
and remounting it restores the fitted pose. Timetable identity,
direction, route position, speed and stops are equal to the shipped
service at every replayed instant. Railhead height already includes
the Ground 0.175 m offset. The existing 0.067 m submission lift is
applied once. The existing train instances and materials are reused.

#### Current mesh replay

The test uses the current worker and transferred tile buffers. For
held candidates, a test-only evaluator verifies the published height
against both real railheads on every witness tile before fitting the
scheduled carriage for measurement. There are no candidate terrain,
rail or road patches in this replay. The actual Life registry and its
fallback are checked before the separate diagnostic fit.

The sweep covers both directions, with carriage centres spaced at
nominal intervals of at most 8 m, extra abutment and tie poses, and
samples extending 8 m past the two fitted table ends. It measured
6,336 individual tread contacts at 792 carriage poses. Clearances
use the submitted matrix and the rendered diesel shell's tapered
base at local height 0.53 m. The floor is sampled across its width
at up to 0.48 m longitudinal spacing. Terrains and water are treated
as solid below the sampled surface. A pavement above the roof is
outside the tested body interval. The results are spatial samples
of the mapped shell and mounted surfaces.

| OSM way | Status | Wheel contacts, directions 0 / 1 | Max absolute wheel error, 0 / 1 (m) | Minimum body clearance, 0 / 1 (m) | Max steel join step (mm) |
| --- | --- | ---: | ---: | ---: | ---: |
| 493318801 | Active, CP-Vouga | 440 / 440 | 0.09125 / 0.11095 | +0.26891 / +0.25238 | 0.40 |
| 88507534 | Hold, CP-Douro | 464 / 464 | 0.62406 / 0.62346 | -0.40796 / -0.40885 | 1.84 |
| 88507572 | Hold, CP-Douro | 648 / 648 | 0.34774 / 0.34807 | -0.35277 / -0.32019 | 8.60 |
| 88508986 | Hold, CP-Douro | 560 / 560 | 0.20470 / 0.20351 | -0.30266 / -0.29841 | 0.41 |
| 88540343 | Hold, CP-Douro | 624 / 624 | 0.14647 / 0.14679 | -1.30840 / -1.31150 | 5.82 |
| 98935720 | Hold, CP-Douro | 432 / 432 | 0.25028 / 0.27589 | -0.98610 / -0.97298 | 0.25 |

At the Vouga view the worker mesh puts the shared asphalt at
19.37655 m ASL and the running head at 19.40155 m. The gap is
0.02500 m. The minimum exposed lateral tread margin is 0.48420 m.
The R21 separate-deck clash is reproduced only by the frozen historical
test. That fixture also retains the old proposed 88508986 steel and
the pre-R24 inactive stock 88507572. The corresponding checks on
current Ground use the published levels and the clearance holds.

#### Ground follow-up

Coordinates below are PT-TM06 easting and northing at the surface
sample. The listed intrusions are vertical distances into the
transformed carriage envelope. The handoff's local shoulder fixes
work at both original R21 witnesses. The new moving-shell replay found
0.032–0.037 m of clearance at the former 88507572 witness compared
with about 0.140 m of intrusion in the earlier Life estimate. It found
0.295–0.315 m of clearance at the former 88540343 witness, compared
with about 0.186 m of intrusion. The wider sweep found separate
obstructions on these approaches.

| Way | Blocking sample | Body floor / surface / roof (m ASL) | Required clearance work |
| --- | --- | ---: | --- |
| 88507534 | `gnd.terrain` at 69328.775, 163732.379 | 118.745 / 119.154 / 121.864 | Extend the cut past the outer tie on rail way 88507570. At the opposite tie, extend or rebind the running-head profile over 88507557 before blending to the shipped route. |
| 88507572 | `gnd.terrain` at 67320.686, 164240.953 | 112.774 / 113.126 / 115.885 | Extend the shoulder clearance to the moving shell beyond the far join. Continue the fitted railhead far enough to avoid the measured wheel separation at this end. |
| 88508986 | `gnd.terrain` at 52157.201, 169808.198 | 92.635 / 92.938 / 95.755 | Extend the cut to the outer sweep on 127670081 and check the lesser opposite-bank obstruction on 1168608118. |
| 88540343 | `gnd.kerb` at 9669.136, 159544.251 | 53.291 / 54.603 / 56.401 | Check the approach alongside road 875358634 and rail 127631289. The road axis is 3.47 m from this sample in v10, on layer 0. Provide clearance for the swept shell beside the adjacent road. |
| 98935720 | `gnd.terrain` at 16140.141, 161511.847 | 58.611 / 59.597 / 61.731 | Extend the cut beyond the outer tie on 98935737. Confirm clearance to the lower front corner as it enters the native track. |

The head probes across the joins found continuous steel. At the
88507534 exit the wheel is 117.977 m and the running head 117.353 m
as the pose blends back towards the shipped route. At the 88507572
exit the wheel is 112.667 m and the head 113.015 m. Those two pose
errors concern the outer transitions. Reworking the pose there
would still leave the physical obstructions measured independently
on the same corridors.

#### Scheduled images

All six dated views in `tools/qa/cameras/polish-w358-r22.json` use
absolute altitude and a running train on the bridge. The six headless
depth proofs are in `test/life/r22/`. The five filenames ending in
`-clearance-diagnostic` show their evaluated carriage pose over the
current deck. Their released service still uses the shipped pose.

```sh
node --expose-gc test/life/rail-corridor-r22.mjs --png --clearance-diagnostics
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w358-r22.json
```

The directed regressions ran one file at a time. All 62 Life tests
passed across `rail-corridor-r22.test.js`, `rail-corridor.test.js`,
`bridge-traffic.test.js`, `crossings.test.js`, `index.js`,
`transport.test.js`, `transport-regional.test.js` and
`transport-cameras.test.js`. The W354 integration check
`test/ground/rail-bridge-r24-life.test.js` also passed. It verifies
paired running heads and tile removal for all six raw published
contracts independently of the Life body-clearance gate.

### Lugarinho park traffic

The Ramalde point in the report is the `porto-ramalde-facades-street`
view. Park 1548474824 is next to driveway 1548474822 in L0 tile
`0/0/-82/325`. The PBF records the way as `highway=service` and
`service=driveway`. The v10 road record retains the class and width.
The old graph admitted a car on the 40.2 m spur and tried to turn it
at the lawn end. At 10.267 s, the submitted white hatchback with seed
2836987788 put two wheels inside the park at PT-TM06 coordinates
(-41885.202, 166476.790) and (-41885.834, 166478.170). The mounted
surface under both wheels is dirt at 93.100 m, past the end of the
driveway asphalt. The parked-instance audit found zero cars on the
park in the replay.

Life now excludes grass-surfaced ways from its driving lanes and
checks the car footprint at unconnected ground-level ends of local
roads. A mapped parking area can support the footprint where it
overlaps the park. Connected driving routes retain their lanes, and
pedestrian access still uses the existing walking rules. The
deterministic client replay checks final wheel matrices and the
admission of the adjacent mapped street. The named
`ramalde-exercito-libertador-cafe-street` view, approximately 568 m
from the park, is a separate control for ordinary road traffic.
All 55 targeted Life tests passed, including both park traffic tests
and the lane-surface, road scene, bridge and transport camera tests.

#### Integration regressions

The lawn filter originally removed driving entries from the route
sampler. Its indexed hash then selected different live lanes across
the loaded tiles. Disabling only that filter in the control restored
the three regional transport observations. Restoring only the previous
budget left all three failing. Blocked lanes now keep empty sampling
positions while the driveable graph excludes them. The original
motorway coach and regional bus seeds are visible again, with
18,900/18,900 and 48,513/50,336 visible pixels respectively. The
moving tuk-tuk observation recovered 5,134 pixels.

The separate Luiz I walking failure came from the Norte bridge
collision builder. The bounded station adapter returned the source
way unchanged, and both legacy fixed decks took the source height
plus road lift of 7.05 m. The builder now uses the fixed datum on
a tagged legacy deck when the station grade leaves the entire
fragment unchanged. The reported upper and lower surfaces recover
62.55 m and 10.55 m. The player on the upper surface advances from
northing 11.0 to 15.2 m in the test. The fallback stays out of
profiled ramps and applies only to fixed legacy deck ways. A paired
readback found identical collision strips for all 20 profiled road
fragments in the real Luiz I v10 neighbourhood. A separate crossing
through both profile limits also kept its approach, deck and approach
heights.

All four regressions reproduced individually before the changes.
The final sequential run passed `transport-regional.test.js`
(15), `bridge-decks.test.js` (8) and `park-traffic.test.js` (2).
The park replay still saw zero wheel or parked-car intrusions.

### Close vehicle geometry

The Graça screenshot shows the white parked Life van on tile
`0/0/-170/-206`. The original camera at 74.143 m ASL sees its centre
at 4.243 m. Life uses the same worker instance, paint, pose and scale
with the close colour geometry. The fleet shares the existing batches
between parked and moving vehicles. The three-distance fleet fades
above the close range use the existing meshes.

High and Ultra select the close colour geometry when a supported
batch has a car within 9 m or a transit vehicle within 14 m. A batch
shares one geometry so that the detailed models require the same
draw calls. The other instances of that model in the batch share
its selected geometry. Low and Medium use the original meshes.
The cap uses the common quality policy at twice and four times the
original High colour triangle count per mesh. Round tyre shoulders,
deep rim bands, window gaskets and dark recessed panes, smooth panel
normals and sculpted corners read at street distance. Existing
lights, mirrors and plain plates use the same
opaque instance materials. Near heritage and articulated trams and
the Porto light rail use smooth corners, circular running gear and
cab detail while retaining their destination graphics.

The colour and shadow indices occupy separate ranges of the same
geometry in batches that cast vehicle shadows. The shadow range
copies the original geometry. A renderer hook selects it during
each shadow draw and restores the colour range afterwards. Wheel
contact fitting still uses the original geometry. Service models
retain their previous shadow participation.

| Model | Original / Low / Medium | High close | Ultra close |
| --- | ---: | ---: | ---: |
| Hatchback | 522 | 926 | 1,342 |
| Saloon | 498 | 886 | 1,302 |
| Van | 486 | 866 | 1,282 |
| City bus | 1,024 | 1,402 | 1,818 |
| Motorway coach | 1,014 | 1,382 | 1,798 |
| Tuk-tuk | 612 | 1,042 | 1,458 |
| Lisboa tram | 976 | 1,624 | 2,040 |
| Porto heritage tram | 1,004 | 1,652 | 2,068 |
| Articulated tram cab | 904 | 1,624 | 2,456 |
| Porto light rail cab | 868 | 1,588 | 2,420 |

One close instance of each of the 20 supported shapes submits
14,932 / 24,476 / 34,460 colour triangles at original, High and
Ultra detail, respectively, using 20 colour draws in every tier.

| High view | Distance (m) | Vehicle colour draws | Vehicle colour triangles, original to close | Vehicle shadow draws per cascade | Vehicle shadow tris per cascade |
| --- | ---: | ---: | ---: | ---: | ---: |
| Graça | 4.243 | 20 | 43,078 to 43,458 | 9 | 5,246 |
| Amadora | 4.561 | 14 | 42,352 to 42,740 | 4 | 2,640 |
| Guimarães | 4.519 | 10 | 33,192 to 33,580 | 5 | 3,624 |

Ultra retains those call and shadow counts. Its colour totals
change from 78,422 to 79,218 at Graça, 104,850 to 105,654 at
Amadora and 81,900 to 82,704 at Guimarães.

The paired headless proofs in `test/life/vehicle-near/` use the
actual worker buffers, instance transforms, colours and colour draw
ranges, with CPU directional light on the vehicle normals. The
parked casts cost exactly the baseline triangles across all cascades.
Run `node --expose-gc test/life/vehicle-near-proof.mjs` for High,
with `--ultra` for Ultra and `--before` for the original colour
geometry in the High frame. All three views in `vehicle-near-views.json`
passed `tools/qa/pose-check.mjs`.
The proof measures submissions and visibility. GPU frame time and
final browser shading are outside this run.

The sequential Life run passed 75 of 78 tests. The close-vehicle,
fleet, scene, regional transport, transport camera, bridge traffic
and park traffic test files all passed. A comparison in the same
working tree with close geometry disabled reproduced all three
remaining failures with the same assertions. These are the Infante
wheel-to-deck discrepancy (73.867 m versus a sampled floor of
70.843 m), the Conceição Velha waiting group's pole witness, and
the Wave 6 wardrobe batch count.

#### Close vehicle geometry follow-up

The 25 m colour LOD stays on the existing Life vehicle batches. Cars
and vans now use moulded panels with joined arch, bonnet and roof
edges, bowed dark glazing, bevelled housings and physical handles.
The bumper projects beyond the textless plate recess. Front and rear
lights have separate lenses. Road tyres use 24 and 32 circumference
segments in High and Ultra, with a round shoulder, a dished rim and
spokes in front of the brake disc. Ultra adds tread grooves. Buses and
coaches have larger rounded roof shells, curved front glazing, luggage
or service panels and thicker light clusters. Trams and the Porto
light rail retain their cab layouts, routes and destinations and add
rounded roofs, cab detail, steel wheels and bogie suspension detail.

Low and Medium keep the original geometry. A separate close colour
allowance uses the common 2x/4x quality policy on 3,000 source
triangles for the car/van fleet and 4,500 for service vehicles. These
allowances apply only here. The old 25–35 m and 76–94 m fleet fades,
instance counts, paints, wheel contact fitting and shadow geometry
still use the previous submission paths.

When every member in a batch is near, the existing colour call draws
only the detailed range. For a mixed batch the draw includes both
ranges, and an instance attribute selects the visible range before
the material's vertex lighting stage. WebGL still submits the index
count for both ranges per instance in that call. In the 24.98/25.02 m
test, the three mixed High batches (van, bus and tram) submit 44,868
triangles before clipping, of which 22,434 belong to the selected
ranges before the stock fleet dither. The existing van mid-distance
fade call is separate in both runs. Compared to the base geometry,
the total draw count stays at four. The shadow pass selects the
original range and restores the corresponding colour range after each
draw. Transit shadow participation is unchanged.

| Shape | Base | High close | Ultra close |
| --- | ---: | ---: | ---: |
| Car and van range | 486–542 | 5,790–5,938 | 11,122–11,486 |
| Saloon | 498 | 5,870 | 11,282 |
| Van | 486 | 5,790 | 11,122 |
| Tuk-tuk | 612 | 4,414 | 8,412 |
| City bus | 1,024 | 6,710 | 13,252 |
| Motorway coach | 1,014 | 7,386 | 15,162 |
| Lisboa tram | 976 | 7,448 | 16,552 |
| Porto heritage tram | 1,004 | 7,516 | 16,668 |
| Articulated tram cab | 904 | 7,492 | 13,300 |
| Porto light rail cab | 868 | 7,552 | 13,600 |
| Total, one instance of each of the 20 shapes | 14,932 | 128,096 | 247,744 |

| Camera | High colour triangles, base to close | Ultra colour triangles, base to close | Colour calls | Shadow calls / triangles per cascade |
| --- | ---: | ---: | ---: | ---: |
| Graça | 43,078 to 64,476 | 78,422 to 121,364 | 20 | 9 / 5,246 |
| Amadora | 42,352 to 47,724 | 104,850 to 115,634 | 14 | 4 / 2,640 |
| Guimarães | 33,192 to 49,264 | 81,900 to 114,160 | 10 | 5 / 3,624 |

The `test/life/vehicle-near-v2/` evidence replays the original three
parked cameras and uses the worker payloads, loaded scene geometry,
instance matrices, tints, selected index ranges and depth. The
raster approximates the lighting and applies the same per-instance
range selection as the material. The camera distances are 4.243 m
for the Graça van and 4.561 m / 4.519 m for the two saloons. Run
`node --expose-gc test/life/vehicle-near-proof.mjs` with `--ultra`
for the Ultra comparisons or `--before` for the base colour geometry.
The original review and first-pass proofs remain in `vehicle-near/`.
The before views use this run's base geometry. The differences from
the archived before PNGs are confined to background roof pixels in
Graça (677) and Amadora (1,356). Guimarães is pixel-identical.
All three poses passed `tools/qa/pose-check.mjs`, and all 56 tests
passed in the seven sequential Life files for close models, the road
fleet, traffic scenes, regional transport, transport cameras, bridge
traffic and park traffic.
These are geometry and submission measurements. Browser lighting and
GPU frame times require a live-client capture.

## Chaves spacing at High (2026-12-16)

At High and Ultra, the doubled crowd left up to four free-flowing plaza
walkers per frame closer than 0.60 m at Chaves, so `w259.test.js` failed.
`WalkerSpace#place` takes a `plaza` flag (set for plaza lanes that are not
square lanes). When such a walker already fits the 0.55 m radius but has
less than 0.60 m of room, it steps along the path normal (first of
±0.16, ±0.32, ±0.48, ±0.56 m that gives 0.60 m, passes the walk, building
and queue checks) for that frame only. The step is not stored in the offset
history and nobody is dropped. Low and Medium (`begin(quality)`) are
unchanged. A broader variant (a 0.60 m minimum for every plaza walker, with
dropping) moved one Comércio walker by 9 mm and broke the pinned
`comercio-centre` walker-lod digest, so it was not kept.

`test/life/crossings.test.js` "Conceição Velha" needs Props in the 701b4ee
bundle; while `client/props/faro-street.js` (another worker, untracked)
imports `client/landscape/greenery-clearance.js`, the bundle has no
landscape copy, `props/build.js` fails to import, the tile worker silently
drops all props and no bus pole exists. The same test passes with
`landscape: true` in a scratch copy. This is outside Life.
