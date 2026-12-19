# Wave 40 (W334)

## Integration requests

Add `infrastructure: './infrastructure'` to PLUGIN_PATHS in client/plugins.js (W333).
No shared enums, changes to the worker or tile rebake required. No browser was run.
Please capture the seven infrastructure cameras after registration and measure
the incremental p95 frame time with and without the plugin on headless ANGLE.
Target at each pose is at most 0.4 ms. This has not been measured here.

## Scope and API

- Default export of plugin.js is a main-thread plugin. Named factory
  `createInfrastructure() -> {id, order, init(ctx), update(dt, ctx), dispose()}`.
  Uses ctx.THREE, scene, player.{zone,e,n}, origin.{e,n}, settings.date.
  No collision or moving traffic. Vessels follow Ocean's visualTide(date).
- `model(kind, variant, close) -> {positions, colors, indices}` in models.js
  returns local triangle data. Kinds are jet, wide, prop, van, crane, stack,
  ship and tanker. Paint index 0-3. Generic markings only.
- sites.js contains 20 groups. Each record is [kind, east, north, yaw,
  elevation, paint, optional eastward local slope, optional aft slope].
  Yaw is a Three.js rotation about Y. Aircraft noses face local -Z.
- 114 parked aircraft (78 narrow-body, 3 wide-body, 33 turboprop) and 38
  service vehicles at 15 airports. Lisbon has two wide-bodies and Porto one.
  Four container ports have 32 gantries, 407 yard blocks and eight moored
  cargo vessels. Each near yard block has 3 x 5 stacks of 2-5 containers.
  Two additional tankers serve the Sines liquid bulk terminal.
- InstancedMesh batches reuse indexed geometry and one vertex-colour material.
  Refresh membership on zone changes and after 40 m movement. Close LOD
  within 550 m (300 m for yard blocks), cull vehicles beyond 700 m,
  aircraft and blocks beyond 2.3 km, cranes and vessels beyond 3.6 km.
  Positions are relative to a batch anchor to preserve rebase precision.

## Reproduction and data

Run from the repository root with Node 24. No external dependencies.

- `node test/infrastructure/build.mjs` regenerates only sites.js. It needs the
  national features-v4 and tiles-v10 directories. All source features already
  exist in the local OSM extraction so a new PBF reader is unnecessary.
  Source data copyright OpenStreetMap contributors, ODbL. Elevations come
  from the existing Copernicus-derived bake. Preserve the engine credits.
- `node --test test/infrastructure/` imports the plugin directly. The real
  data comparison skips when national data is unavailable.
- `node test/infrastructure/coverage.mjs` reports projected anchor counts
  at 67 degrees vertical FOV, 16:9, assuming eye height above the local
  working surface. This ignores occlusion and object extent.

The survey found 93, 47, 44 and 19 parking_position nodes around Lisbon,
Porto, Faro and Madeira respectively. Gates are not aircraft centres.
Use terminal-facing stands, allowing alignment corrections and up to 32 m
longitudinal displacement to fit the airframe. Use apron edges at airports
without stands. Exclude apron holes, buildings and previous footprints.
Fit the three wheel contacts against decoded L0 terrain triangles.

Quays use measured edges of OSM industrial terminal polygons in layout.mjs.
Prefer mapped cranes projected onto the working strip, then fill open spans.
The nearby Lisbon crane nodes are across the river from Alcantara. The
ship envelope must sample as water and the crane feet and yard footprints
as dry land. Crane foundations and yard plinths compensate for grade.
Positions are a procedural occupancy scenario, not surveyed traffic.

## Camera checks

Node test double, counts before renderer frustum culling. Draws count
instanced submissions for a single colour pass. No GPU timing is inferred.

| tour-w79-infra camera | Draws | Triangles | Anchors in approximate view |
| --- | ---: | ---: | --- |
| x-lisbon-airport | 9 | 21424 | 19 aircraft, 5 vans |
| x-porto-airport | 7 | 6572 | 4 aircraft, 2 vans |
| x-faro-airport | 5 | 7720 | 25 aircraft, 8 vans |
| x-madeira-airport | 6 | 3340 | 10 aircraft, 4 vans |
| x-sines-port | 11 | 20712 | 1 crane, 18 blocks |
| x-leixoes-port | 7 | 6632 | 2 ships, 7 cranes, 97 blocks |
| x-alcantara-containers | 12 | 27272 | 1 ship, 3 cranes, 79 blocks |

The supplied Sines view faces inland. For both ship centres try a second
fly pose at lat 37.9286904, lon -8.8499126, yaw -0.65, pitch -0.32,
eye 200 m. Visibility and visual acceptance remain unverified.

## Limitations

The offline catalogue targets v10 L0. Coarser streaming levels, renderer-only
grade changes, other plugins, tide overrides and individual waves may differ
from sampled ground or mean water level. Sparse perimeter samples cannot
prove continuous contact or exclude every small obstruction. Geometry is
decorative. Repeat the survey after terrain or feature changes.

## Test results

- Node 24.19.0, module tests 4/4 passed in 3678.7191 ms. The generated
  sites.js matched byte for byte on regeneration (SHA-256
  CEAE2DED9C13EC685A53A9C96AAB7A311B73A246FEB224A5249A0576A67A7DF3).
- Isolated node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
  passed 7/7 twice (146996.1323 ms and 141501.6331 ms).
- Full suite invoked once with NODE_OPTIONS=--max-old-space-size=4096 and
  node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs.
  3152 tests in 2008215.8325 ms, 3147 passed, 3 failed, 2 skipped, 0 cancelled.
  The two skips require raw Copernicus TIFFs. The module and waterfront passed.
- The engine loader test ran twice and failed both times at the hard-coded
  PLUGIN_IDS length in test/engine/wave2.js. It expected 15, with 16 registered
  including energy and infrastructure still absent. Update that assertion
  when integrating the new manifest. The third failure was test/qa/index.js:404.
  The simulated hand-off fixture reported an inability to verify the Windows
  UserDataDir policy instead of the expected early exit diagnosis.
  These files are outside W334 ownership.

## Wave 40 (W356)

### Audit and scope

Ranked by visible shortcomings at normal viewing range, across both catalogues.

1. Crane (32). The truss zigzag had no top chord. Added a continuous chord, alternating webs, portal bracing, corrected stays, machinery windows and a suspended glazed cab.
2. Tanker (2). Bare pipes and box bridge. Added raised bow, contrasting hull strakes, transfer booms, manifolds, banded accommodation and exhaust outlets.
3. Container ship (8). Slab bow and plain tower. Shares the new hull, bridge wings, glazing, signal mast and funnel treatment.
4. Turboprop (33). Disconnected crossed sticks and low tail. Added six-blade propellers with spinners, high tailplane, gear fairings and narrower engines.
5. Wide-body (3). Previously a scaled jet. Increased sweep and engine diameter with deeper intakes.
6. Jet (78). Added a swept tapered fin, colour-blocked aft fuselage and belly, nacelle lips, pylons and paired tyres. Generic colours throughout.
7. Wind turbine (2,984). See client/energy/NOTES.md for housing, spinner and tower changes.
8. Stack (407). Dark doors and lighter roof panels distinguish adjacent faces. Removed internal horizontal faces between stacked boxes.
9. Service van (38). Added tyres, safety belt, lights, grille and windscreen divider.

No railways, stations, pylons, dams, ferries or Funchal port assets are instantiated by these modules. Life owns the Tagus ferry. The Cacilhas camera targets a route waypoint, so vessel presence depends on the timetable. Funchal is a contextual control. The eighth view uses the Sines tanker berth in place of a dam.

### Reproduction

No public interface changes. model(kind, variant, close) returns {positions, colors, indices}. No changes to the site catalogue, instance transforms, plugin, tide, animation timing, ranges, material count or batch keys. No dependencies, enum requests or tile rebake.

Run node test/infrastructure/compare-w356.mjs with d885414 available locally. This renders close geometry twice per distance using a CPU perspective rasterizer with depth, near clipping, face culling, flat albedo, 640 x 360 and 60 degree vertical field of view. Values are percentages of all 230,400 pixels with changed colour or coverage, including the background in the denominator. The target is a fixed detail on each asset (see views), not the bounding centre. Paint index 2, nominal stationary rotor, daylight beacon excluded. The renderer omits lighting, fog, antialiasing and the rest of the scene. Pixel differences establish visibility, not artistic quality.

| Model | Before / after triangles | 10 m % | 50 m % | 200 m % |
|---|---:|---:|---:|---:|
| Jet | 1096 / 1360 | 11.8234 | 1.3377 | 0.0694 |
| Wide | 1096 / 1360 | 13.7548 | 5.6141 | 0.1979 |
| Prop | 1144 / 1336 | 0.6879 | 0.8151 | 0.0464 |
| Van | 60 / 208 | 1.0929 | 0.0417 | 0.0022 |
| Crane | 792 / 864 | 25.8850 | 8.2656 | 0.6280 |
| Stack | 636 / 484 | 75.0226 | 7.6141 | 0.4761 |
| Ship | 1060 / 1288 | 31.5977 | 6.3329 | 1.6202 |
| Tanker | 220 / 592 | 31.5959 | 7.8993 | 1.7357 |
| Turbine | 168 / 324 | 8.9944 | 0.3220 | 0.0269 |

Run node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356.json --fix --out test/infrastructure/fixed-w356.json with a fresh output name. All eight passed against v10 with zero displacement. The generated duplicate was removed. At 15:00 fly towards the targets to check truss continuity, wheel contact and vessel waterlines. The pose validator does not test moving objects or model self-occlusion.

Node 24.19.0 under load, node --test test/infrastructure/index.js test/energy/index.js passed 11/11 in 4035.0287 ms including exact regenerated placement and real terrain. Infrastructure submissions before frustum culling (draws / triangles) were Alcantara 12 / 17192, Leixoes 11 / 16112, Lisbon 10 / 22640, Sines 8 / 13588, oil 4 / 4704, ridge 0 / 0, Cacilhas 7 / 12128, Funchal 0 / 0. Original tour-w79-infra camera batch counts remain identical. Lisbon airport rose from 21424 to 26864 triangles, Alcantara fell from 27272 to 25076.

### Integration requests

No browser run per brief. Compare High ANGLE frame p95 against d885414 at Lisbon apron and Alcantara with the same streaming state, time and viewport. The +0.2 ms ceiling is unverified. Small details such as van lights are only meaningful at close range.

### Shared validation under load

After the module tests, ran node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js twice. First run 7/7 in 294404.096 ms. Second run 5/7 in 217627.5447 ms. Ribeira and its enclosing test failed (paired wall p50 1.087 vs 1.055 limit and CPU 1.098 vs 1.02). Paired wall ratios vs a7d71b8 in order Ribeira, Ribeira das Naus, Cais do Sodre, Gaia, Aveiro were 1.036/1.031/1.026/1.118/0.929 and 1.087/1.013/1.017/0.880/1.046.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs returned tests 3533, pass 3524, fail 7, cancelled 0, skipped 2, duration_ms 5313041.5169. Waterfront and both W356 modules passed in that run. Failures outside these modules were buildings/wave15 (PowerShell timeout), landscape/wave19 (Cabo Girao p95 65.5 ms vs 55), props/build (32.15 ms median vs 10), qa/index (three fake-browser startup tests at lines 374, 400, 460) and render/exposure (Node timeout). No causal attribution from this run.

### Round 2

Crane webs now meet vertical stiffeners. The portal has crossed leg braces, two ground rails, trolley track, cabin corner frames, visor and sill. Yard blocks use 12.192 m and paired 6.058 m units with a 76 mm slot, 2.438 m width and 2.591 m layer pitch. The near mesh omits internal faces using adjacent column heights. Distant blocks still aggregate rows. Aircraft have wraparound windscreens, a centre post, generic side stripes, raked pylons, intake lips, exhaust cones, tapered winglets and braced gear with a second main axle on wide aircraft. Ships retain their bridge profiles and add waterline bands, enclosed lifeboats and supports. Deck stacks use 2.438 m widths up close but still aggregate layers vertically.

model(kind, variant, close) now also accepts ferry and catamaran for fittings alone. createInfrastructure() retains its interface and runs at order 51 after Life (50). It reads the optional ctx.services.life.models.batches map and copies only visible passenger vessel transforms into independent instanced meshes. The hull bands and paired rescue boats cost 200 triangles per visible vessel with one additional draw per active type, at most two. If Life is absent no fittings draw. Life retains sole control of placement, timetable, orientation and movement. Changes to its internal batch names or roof dimensions would require a compatibility check. No edits to Life, catalogue, tiles, enums or dependencies.

#### Camera checks

node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356-r2.json --fix --out test/infrastructure/r2-fixed.json passed all ten views against v10 with zero corrections. The duplicate was removed. The previous Tagus shot was called w356-cacilhas locally. Its replacement w356-cais-do-sodre uses 2026-12-04 15:11 Lisbon time. Keep that date and time fixed. Run node test/infrastructure/ferry-camera.mjs to replay the actual Life draw list. With 11 guide tiles, one ferry was 68.884 m away horizontally, 0.000027 m from the target in plan, with eight infrastructure draws including its fittings. No frustum or GPU rendering in that replay. Without guides the timetable position remains within 5 m. The empty Funchal port view was replaced by w356-madeira-apron at the airport in Santa Cruz, targeting a parked jet. No Funchal port model exists in the catalogue. The two extra Alcantara views target the boom and yard at 15:00.

Pre-cull infrastructure draws / triangles without Life, by R2 view: Alcantara 12 / 18800, Leixoes 11 / 16864, Lisbon 10 / 25248, Sines 8 / 15280, oil 4 / 5252, ridge 0 / 0, Cais do Sodre 7 / 12672, Madeira 7 / 14648, boom 12 / 24728, yard 12 / 28976. The original Lisbon airport tour pose reached 29792 triangles. No browser run. Measure the High ANGLE p95 delta against Round 1 at yard and Lisbon, including the first approach. The +0.2 ms budget is unverified.

#### Paired measurements

node test/infrastructure/compare-w356.mjs <round-one-models.js> <round-one-turbines.js> uses local copies of the approved files. Round 1 was uncommitted at the start of this pass. Source SHA-256 values were 8991ce16d5fc454097c1ac35cb8a5de73916edba785dd73595230a0006801677 and 38e517015fe7afeff3478025f9a3eede3dc3e3194d5e0310b25b56638fcf6df7. Without arguments the script uses the earlier d885414 reference. Same albedo raster method as above, with actual Life passenger meshes in both inputs. Van is the unchanged control. These are full-frame differences, not quality scores.

| Model | R1 / R2 triangles | 10 m % | 50 m % | 200 m % |
|---|---:|---:|---:|---:|
| Jet | 1360 / 1528 | 3.4210 | 0.1962 | 0.0109 |
| Wide | 1360 / 1664 | 2.6545 | 0.6211 | 0.0278 |
| Prop | 1336 / 1416 | 0.1254 | 0.0716 | 0.0035 |
| Van | 208 / 208 | 0 | 0 | 0 |
| Crane | 864 / 1152 | 6.6007 | 2.1545 | 0.1910 |
| Stack | 484 / 256 | 76.8290 | 8.3581 | 0.5486 |
| Ship | 1288 / 1748 | 5.6910 | 11.7739 | 2.9809 |
| Tanker | 592 / 812 | 3.1324 | 0.9640 | 0.2131 |
| Turbine | 324 / 336 | 5.0751 | 0.3490 | 0.0308 |
| Ferry | 472 / 672 | 6.0408 | 0.2804 | 0.0195 |
| Catamaran | 476 / 676 | 6.5760 | 0.3138 | 0.0208 |

Node 24.19.0 under load, node --test test/infrastructure/index.js test/energy/index.js passed 15/15 in 7641.115 ms. Separate geometry checks found no degenerate triangles in 80 combinations of ten infrastructure types, four paints and two detail flags. Over 50 alternating pairs after five warmups, generating the eight original models in both LODs (paint 2) took median 5.058 ms R1 and 5.698 ms R2, paired median ratio 1.128. This is uncached CPU model construction, not a per-frame measurement.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs. Of 3584 tests, 3579 passed, 3 failed, 2 skipped and 0 cancelled in 2903080.4743 ms. All failures were in test/ground/waterfront.test.js. Paired wall p50 / CPU ratios exceeded 1.055 / 1.02 at Ribeira (1.119 / 1.070) and Ribeira das Naus (1.076 / 1.053). The enclosing benchmark accounts for the third failure. No ground code was changed by W356.

### Round 3

#### Ownership audit and architect handoff

- Infrastructure owns the airport and port equipment. Added a separate inventory of minor lateral lights, passenger bridges and industrial tank shells. No changes to the earlier stand or vessel catalogue. Energy now renders high-voltage routes. No existing power transmission renderer or competing owner was found.
- Ground owns Alentejo solar parks (W272, solar-panels.js and solar-material.js). Assign row frames and service tracks there. Ground decks.js and marina-quays.js own pier and mole surfaces. Buildings marine-support.js owns kiosk pontoons. Life owns yacht placement and hulls (W303, marina-boats.js and marina-geometry.js). Assign mooring equipment, sails, rigging and deck work to those owners.
- Props owns PT.LIGHTHOUSE in catalog.js and furniture.js, with individual landmark lighthouses under Landmarks. Leave their towers and lanterns with those owners. Ocean owns marina lighting and reflections. No modifications to those files.
- Buildings retains the underlying generic buildings, terminal and colliders. For future integration consider a shared storage tank classification so generic roofs can be omitted rather than enclosed. No tile rebake, enum changes, new packages or browser launch.

#### Equipment and data

OpenStreetMap contributors (ODbL), local portugal-latest.osm.pbf and v10 L0. To regenerate from the root with Node 24, run these two commands in order.

    node --import ./test/infrastructure/extract-r3.mjs test/infrastructure/extract-r3.mjs
    node test/infrastructure/catalogue-r3.mjs

The preload extends the tag set only in extraction workers. The intermediate test/infrastructure/r3-source.json is disposable after generation. The second command writes client/energy/grid.json and client/infrastructure/equipment.js. Extraction is offline and separate from baking. equipment.js is 20136 bytes (6313 bytes gzip). Each tuple is [kind,e,n,yaw,base,paint,scaleX,scaleY,zone,osmId]. model(kind, variant, close) now also accepts tank, beacon and jetway. The infrastructure plugin interface stays unchanged.

- 171 Sines and 110 Matosinhos/Leixoes area tanks. Require a near-circular storage_tank outline, 9-62 m radius and a matching v10 building when tagged as one. Exclude landmark buildings. Fit shells around the mapped base and roof, limit radius for adjacent lips and use a raised roof, vent, coloured upper course and near ladder. The tank height floor and paint are illustrative. No statement about present industrial activity. Original generic volumes may still show through with another bake or altered settlement heights.
- 32 red or green minor lights within 16 m of a mapped breakwater vertex. Skip lighthouse nodes and nearby tagged lighthouses. Includes 22 mainland, one Madeira and nine Azores. Fixed opaque bands, lantern glazing, lantern frames, dark plinths and buried foundations. No flashing or navigational simulation. Some underlying moles are only represented by the marine mask. A missing visible deck can leave a light looking offshore.
- Four straight Lisbon jet bridges use mapped terminal pivots and swing to existing aircraft doors. Local X runs from door to pivot. The v10 solid building check crossed the terminal at 29-31 m on all four axes. More complex corridors, unoccupied gates and arbitrary terminal extensions are excluded. The 38 existing service vehicles gained contrasting cargo compartments and amber roof bars.
- Distant stacks share one paint layout to free batches. The buried inner sides of passenger window boxes are omitted. Retained instancing, existing vehicle counts, ranges for the original catalogue and one shared material. No transparency.

#### Verification

The two initial Lisbon terminal camera positions were inside a building. Both were moved to the apron. The final nine views in tools/qa/cameras/polish-w356-r3.json passed node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356-r3.json --fix --out test/infrastructure/r3-adjusted.json with no residual issue or displacement. Separate output removed. Inspect at the supplied 16:00 summer setting, especially the bridge collars and tank rims.

Pre-cull static infrastructure draws / triangles: Sines tanks 5 / 12112, Matosinhos tanks 6 / 25692, Sines mole 7 / 9208, Belem mouth 4 / 3028, apron, jetway and service each 10 / 22716, grid 1 / 9164, insulators 2 / 12232. Energy adds 3 / 12756 and 3 / 18312 at the last two views. The R1 and R2 static controls still meet 12 draws and 30000 triangles per view. The camera checks cover selected poses, not every possible national viewpoint.

node test/infrastructure/compare-r3.mjs uses the same 640 x 360 CPU depth and albedo comparison as Round 2. Percentages of all pixels changed are below. The tanks retain their decoded detail-1 Buildings mesh on both sides, with the envelope added after. The service control excludes just the five new boxes. New, previously absent equipment is measured against an empty isolated layer. These values are coverage, not integrated scene captures.

| Item | 10 m % | 50 m % | 200 m % |
|---|---:|---:|---:|
| Sines tank 103079646 | 88.4913 | 17.5234 | 2.1554 |
| Matosinhos tank 99716829 | 94.1406 | 16.1888 | 1.8181 |
| Beacon | 11.7287 | 0.7313 | 0.0443 |
| Jet bridge | 34.5664 | 2.3672 | 0.1441 |
| Service vehicle | 1.9657 | 0.0768 | 0.0052 |
| Lattice tower | 28.4488 | 3.0855 | 0.2027 |
| Six conductors | 6.7756 | 2.6905 | 0.5881 |

node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js" passed 22/22 in 24287.7251 ms under load. Tested deterministic meshes, equipment IDs, non-overlapping tank envelopes, gate endpoints, placements, camera submissions, LODs, real v10 tiles, catenary sag and dense grid budgets. No High ANGLE measurement. Architect to check the +0.2 ms p95 target at Matosinhos, Lisbon and the grid views.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs. Of 3690 tests, 3680 passed, 8 failed, 2 skipped and 0 cancelled in 7039746.8694 ms. Both W356 modules passed, including the dense-grid limit and R3 camera checks. The eight failures were two PowerShell timeouts in buildings/wave15, the Cais do Sodre timing case (paired wall p50 1.089 and CPU 1.077) and its enclosing ground/waterfront benchmark, landscape/wave19 Cabo Girao p95 160.7 ms vs 55 ms, ocean/w295 Belem mean below 0.4 assertion and two fake-browser startup diagnostics in qa/index at lines 400 and 460. No cause inferred for unrelated failures.

### Round 4

Ownership audit and handoff to the architect

- W356 supplies lane equipment, explicit noise screens, rail fittings, uncovered point structures and short wind site connectors. Ground owns road decks, Via Verde pavement, track beds, sleepers and mapped service roads. Props owns PT.FUEL forecourt canopies and pumps (furniture.js). Buildings owns mapped roof footprints, station shells and tower footprints (structureShell in buildings/build.js). Leave service-area roofs to those owners and review gaps between structureShell and point coverage there.
- Landmarks Norte (Douro, W274), Centro (Castelo do Bode and Cabril, W273) and Sul (Alqueva) already model the dams. Route crest roads, gates and powerhouses to those owners with Ground for terrain and water interfaces. Life owns train movement. The new barriers stay open with crossbucks and unlit signal lenses, without train synchronisation or interactive collision.
- No changes to those modules, the tile codec or source whitelist. No rebake required.

Evidence and implementation

Recreate from local data/raw/portugal-latest.osm.pbf (OpenStreetMap contributors, ODbL) with `node --import ./test/infrastructure/survey-r4.mjs test/infrastructure/survey-r4.mjs`, then `node test/infrastructure/catalogue-r4.mjs`. The intermediate test/infrastructure/survey-r4.json is disposable. Ten regional modules and rail.js total 514673 bytes (150647 summed gzip). Pre-filter evidence includes 7315 contact_line way IDs, 411 toll, 236 gantry, 92 Via Verde, 107 sections from three explicit noise barrier ways, 247 barriered crossings, 533 platform shelter candidates, 8215 mast and 127 water tower points, and 2984 turbine candidates. These counts do not imply placements. Noise coverage is sparse. The screen control is beside rail south of Porto.

Worker build.js exports async prepare(tile) for regional L0 imports and build(tile) returning {} or {data: rows}. Rows hold kind, absolute east, north, altitude, yaw, three local scales and rise per local X. The plugin passes payload.plugins.infrastructure to createCorridors(T, scene, material, geometry) on tile addition. Removal, origin shifts and disposal use the existing lifecycle. Opaque models include booths, lane roofs, gantries, a contrasting V and VIA VERDE lettering, signs alone at covered lanes, framed screens, platform roofs, crossings, water towers and telecom masts. Point towers avoid nearby buildings and roads. Height defaults are 22 and 34 m respectively.

Electrified track uses decoded grades and curve tolerances, paired masts with insulators, a contact wire, sagging messenger and droppers. Skip bridges, tunnels and unsupported segments. Spans are 7-55 m with endpoints shared to a decimetre. Pole clearance uses 16 m spatial bins. Short access strips follow terrain in steps up to 3 m to a mapped track or service road 5-65 m away. Reject steep steps above 31 percent or detected conflicts. Clearance and route matching are tile-local. Junctions, turns and tile seams can still have gaps or overlaps.

Precompute matrices on insertion. Refresh the nearest groups on tile or zone changes and after 40 m movement. Draw at most 8 active instanced batches and 24000 triangles for this layer, charging complete spans with their supports. Ranges are 540 m for wire spans, 650 m for access, 1250 m for towers and masts and 680 m otherwise, limited by resident L0 tiles and budget.

Headless validation

`node test/infrastructure/compare-r4.mjs` uses the 640 x 360, 60 degree depth-tested CPU albedo raster. Percent of the whole frame changed against an empty isolated layer, with five linked sections for screens and access and one supported span for contact. The last column gives new layer batches and triangles before frustum culling in the corresponding real v10 camera neighbourhood.

| Model | 10 m | 50 m | 200 m | Batches / triangles |
| --- | ---: | ---: | ---: | ---: |
| signvia | 3.7201 | 0.1519 | 0.0069 | 4 / 1928 |
| toll | 12.5213 | 0.4266 | 0.0299 | 4 / 864 |
| gantry | 3.9779 | 0.1740 | 0.0087 | 2 / 1864 |
| screen | 31.5929 | 1.7739 | 0.1059 | 4 / 15000 |
| contact | 3.6150 | 0.5868 | 0.0226 | 5 / 11168 |
| platform | 11.7652 | 0.5339 | 0.0291 | 4 / 18608 |
| crossing | 2.6567 | 0.1480 | 0.0091 | 3 / 10128 |
| waterTower | 40.6259 | 2.1484 | 0.1424 | 1 / 596 |
| mast | 6.1810 | 0.8832 | 0.0577 | 2 / 1088 |
| access | 22.7891 | 0.4123 | 0.0239 | 1 / 972 |

Caramulo used 2 / 1844 and Montemuro 2 / 1232 in this layer. See Energy for rotor measurements. All 12 absolute altitude shots in tools/qa/cameras/polish-w356-r4.json passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356-r4.json --fix --out test/infrastructure/r4-fixed.json` without displacement. corridors.test.js decodes a 3 x 3 neighbourhood per shot, checks deterministic output, target selection within 0.1 m and pitch alignment. This does not test scene occlusion or sign readability. At 200 m the Via Verde change is only about 16 pixels.

Same-process CPU timings under load on decoded tiles, 20 warmup pairs then 100 alternating pairs. Baseline is the first Round 4 implementation before binning and precomputation. Outputs and submitted matrices matched on all four controls. Refresh uses 45 m moves and renderer doubles. Times in ms.

| Tile | Worker median before / after | Paired median ratio | Worker p95 after | Refresh p50 / p95 |
| --- | ---: | ---: | ---: | ---: |
| Platform -165/-189 | .4675 / .1337 | .2693 | .3520 | .0190 / .0418 |
| Lisbon -176/-202 | 12.8600 / .6209 | .0517 | 3.4796 | .0644 / .2621 |
| Screen -86/300 | .2384 / .1040 | .4349 | .3739 | .0342 / .0758 |
| Access -9/195 | .0047 / .0075 | 1.5814 | .0487 | .0012 / .0016 |

`node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js"` passed 26/26 in 7431.3957 ms. No browser, rebake or commit. High ANGLE +0.2 ms p95 remains unverified. Please check the dense rail approach and platform on the integrated renderer.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`. Of 3728 tests, 3722 passed, 4 failed, 2 skipped and 0 cancelled in 4602998.1806 ms. Both W356 modules passed. The Guimaraes eaves case failed the index ratio limit of 1.08 (test/buildings/eave-courses.test.js:142). In test/ground/waterfront.test.js the Ribeira wall p50 / CPU ratios were 1.130 / 1.094 and Cais do Sodre 1.080 / 1.070 against 1.055 / 1.02. The enclosing benchmark accounts for the fourth failure. No causal attribution from this run.

### Round 5

Ownership and priorities at 50-200 m

- First priority was the missing transformer mass at mapped substations. See Energy Round 5 for survey generation and conservative exclusions. The existing L0 worker now reads that catalogue. Each substation instance contains a gravel base, two transformer bays with cooling banks, upper tanks, porcelain bushings, leads, braced portals and a perimeter fence with a service opening. Cost is 1908 triangles in a shared batch within the 8 draw / 24000 triangle corridor limit. The layout is schematic.
- Next were discontinuous thin catenary silhouettes and small crossing signals. Enlarged contact and messenger profiles, droppers, insulators and braces, with dark posts and amber bands. These profiles deliberately exaggerate wire width. Crossings have larger bordered signal heads, hoods, two-tone crossbucks and wider striped arms. They remain static and open. Mesh costs are 96 triangles per span, 108 per shared support and 504 per crossing. Existing placement rules and distances remain unchanged.
- The 32 red and green harbour beacons keep their surveyed locations and colours. Broader striped shafts, dark gallery soffits, overhanging galleries and roofs, framed amber lantern rooms and railings improve silhouette. Each uses 548 triangles in the existing static batches. The underlying breakwater may still lack a visible deck.
- Architect handoff. Full lighthouses and keeper buildings belong to Props (PT.LIGHTHOUSE), Buildings and regional Landmarks. No houses were inferred at minor lights. Props owns PT.FUEL canopies and pumps (props/catalog.js and furniture.js), car park lamps (PT.STREET_LAMP) and parking furniture. Route neutral fascia, shop and price totem work there with Buildings for mapped roofs, shops and logistics or port warehouses. Ground owns service roads, forecourt surfaces and markings. No additional W356 service-area inventory was identified. No edits to these modules.

Camera and pixel evidence

`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356-r5.json --fix --out test/infrastructure/r5-fixed.json` passed all 11 absolute altitude shots with zero displacement. All ranges are 50 m except yard-centro at 200 m. The initial Sintra view intersected a building. The final one looks from the opposite side. Both crossing views use oblique angles so raised arms separate from signal posts. Local rail way names confirmed Linha de Cascais (-186/-210, -213/-209), Linha de Sintra (-191/-197) and Linha do Norte (-85/296, -81/317, -83/283). The barrier controls are on Cascais and Norte. No barrier was inferred on Sintra.

test/infrastructure/round5.test.js checks actual matrices after streaming a 3 x 3 v10 neighbourhood and isolates each target, including both span supports. The depth-tested 640 x 360 CPU raster uses each camera's yaw and pitch. Default output reports coverage. For the before/after comparison set W356_R4_MODEL to a saved Round 4 models.js module (local pre-edit SHA256 8ea6ff3386ad81509dfc543445df1277bfb1de9877dadab958efd0b45ed97665) and run `node --test test/infrastructure/round5.test.js`. The table gives percent of all pixels changed at each range. New substations use an empty baseline. Draws and triangles include active static Infrastructure batches before frustum culling. Last column is absolute CPU update p95 in ms from 300 alternating 45 m moves after 20 warmups with renderer doubles under load.

| Camera | 10 m | 50 m | 200 m | Draws / triangles | CPU p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| cascais | 2.0252 | 0.4484 | 0.0282 | 4 / 16476 | .3715 |
| sintra | 2.8086 | 0.3646 | 0.0200 | 2 / 21684 | .1077 |
| norte | 1.9423 | 0.4063 | 0.0256 | 4 / 13412 | .0892 |
| devesas | 1.9996 | 0.3824 | 0.0200 | 3 / 23868 | .1170 |
| cross-estoril | 15.8390 | 0.2131 | 0.0135 | 3 / 8916 | .0179 |
| cross-espinho | 15.5451 | 0.2062 | 0.0117 | 4 / 13968 | .0260 |
| yard-lisboa | 70.6207 | 7.9106 | 0.4440 | 2 / 4524 | .0075 |
| yard-porto | 70.6246 | 7.9123 | 0.4449 | 2 / 2780 | .0043 |
| yard-centro | 70.1359 | 8.4596 | 0.4870 | 1 / 1908 | .0028 |
| light-portimao | 8.6111 | 0.6780 | 0.0456 | 2 / 1096 | .0057 |
| light-aveiro | 8.6111 | 0.6780 | 0.0456 | 2 / 1096 | .0043 |

The 10 m crops can fill the image. At 200 m the two crossing deltas cover only 31 and 27 pixels. Integrated occlusion, lighting, driver costs and High ANGLE +0.2 ms p95 remain unverified. Prioritise Cascais and Devesas in capture. `node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js"` passed 30/30 in 11559.5079 ms after the final angle changes. No browser, rebake or commit.

One full run under load with NODE_OPTIONS=--max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` returned 3777 tests, 3757 passed, 18 failed, 2 skipped, 0 cancelled in 6682759.5106 ms. Both W356 modules passed. Failures elsewhere were three PowerShell timeouts in buildings/wave15, Ground dense L0 p95 35.00 ms vs 30, five waterfront cases and their enclosing benchmark, landscape/wave19 Cabo Girao p95 171.98 ms vs 55, Props median 19.81 ms vs 10, four fake-browser diagnostics in qa/index (374, 400, 416, 460), render/exposure Node timeout and Shared dense decode p95 16.833 ms. Waterfront wall p50 / CPU ratios were Ribeira 1.247 / 1.163, Ribeira das Naus 1.210 / 1.162, Cais do Sodre 1.348 / 1.302, Gaia 1.087 / 1.152 and Aveiro 1.169 / 1.111 against 1.055 / 1.02. No causal attribution from this run.

### Round 6

Architect follow-up. Reframed w356-access in polish-w356-r4.json to include the rotor above the connector. Added an oblique hub view, w356-ceidao, in [polish-w356-r6.json](../../tools/qa/cameras/polish-w356-r6.json). See [Energy](../energy/NOTES.md) for the rotation and field-of-view check. All camera and target heights are absolute. Both files passed pose-check with --fix --out to separate temporary files and zero displacement on the final poses.

#### Visibility audit

The ordering estimates encounter frequency from geographic coverage, proximity to public routes and repetition, multiplied by how incomplete the silhouette looked at 10-50 m. It is an engineering judgement without player telemetry. Previously polished groups, in descending expected exposure, were checked before selecting missing equipment.

1. National corridors. Grid towers and sagging spans, telecom masts, water towers, rail supports and contact spans, crossing barriers, platform roofs, noise screens, toll booths and roofs, gantries, standalone signs and Via Verde equipment. These already have legible profiles or intentional low-cost repetition. The empty space between platform columns, bare track ends and switch margins remained apparent in station views.
2. Ridge turbines, connector strips and substations. Rotor, nacelle, housing and base are visible in the corrected camera. Access strips remain deliberately simple at the ground surface. Substations already include transformer and portal silhouettes.
3. Harbour and industrial equipment. 407 container stacks, 32 cranes, 8 cargo ships, 2 tankers, 281 tanks, 32 lateral beacons and the timetable-dependent ferry and catamaran fittings. Previously covered in Rounds 1-5. Vessel presence still depends on Life.
4. Airport stands. 78 jets, 3 wide bodies, 33 propeller aircraft, 38 vans and 4 jet bridges. Equipment gaps were most apparent towards the runway and at the edge of the taxiway.

Ground owns quay, mole, pier and marina decks, pavement, rails and road markings. Buildings owns marine kiosk pontoons and station shells. Life owns moored yachts, cruisers and tenders. Ocean handles the water and reflected lights. Refer quay edges, fenders, bollards and breakwater armour to Ground and Props alongside the relevant Landmarks owners. River weirs, locks and their water levels have no existing W356 inventory. Route these to Ground and regional Landmarks. The elevated Madeira runway remains excluded from the new light survey.

#### Seven additions in priority order

| Rank | Equipment | Instances | Triangles each | Placement and form |
| --- | --- | ---: | ---: | --- |
| 1 | Relay cabinets | 1123 | 120 | Paired pale doors, dark weather cap, vents and warning panels near mapped switches |
| 2 | Buffer stops | 568 | 144 | Paired inclined frames, rubber pads and a striped crossbar at tagged track ends |
| 3 | Waiting areas | 63 | 216 | Back-to-back orange benches, armrests and a framed opaque screen under accepted station roofs |
| 4 | Approach light supports | 52 | 228 | Braced red and white frames and banks of five lamps at selected approach points |
| 5 | Windsocks | 28 | 200 | Striped posts, suspended tapered sleeves and curved outlets |
| 6 | White edge lamps | 501 | 120 | Faceted lenses and yellow stems on dark bases along mapped runway and white taxiway edges |
| 7 | Blue edge lamps | 203 | 120 | Blue lens variant at mapped taxiway edges |

The two edge colours share a housing. The 2538 placements occupy 961 L0 keys in survey/fittings.js (128447 bytes, 44781 gzip). Load through the existing Infrastructure worker and reuse opaque instanced geometry, origin handling, nearest-first admission and disposal. Ranges are 250 m for small rail equipment, 320 m for edge lamps and 680 m for the taller airport fixtures, subject to L0 residency and the existing 8 draws / 24000 triangles limit. The densest new control was buffer at 4 draws / 23880 triangles for this layer. Dense areas can drop farther items.

Rebuild the catalogue from local data/raw/portugal-latest.osm.pbf (OpenStreetMap contributors, ODbL) with `node --import ./test/infrastructure/survey-r6.mjs test/infrastructure/survey-r6.mjs`, then `node test/infrastructure/catalogue-r6.mjs`. The intermediate survey-r6.json is disposable. Only extraction workers extend their tag set. No tile or shared data format changes.

Cabinets and benches are illustrative, inferred from switch and canopy geometry. Matches to buffer stops require a decoded rail endpoint. Windsocks use mapped anchors near existing airports and a fixed pose. Approach frames use selected ALS points away from thresholds. Edge fixtures require RWE or TXE evidence and agreement with decoded pavement proximity. Flush centreline points remain clear. Housing sizes, support heights and spacing are visual approximations. No operational signalling, live wind tracking, emissive lighting or collision changes. Tile-local checks can miss adjacent obstructions. Ground and scenery alignment may vary with rendered LOD.

#### Full-scene CPU captures

Run `node test/infrastructure/scene-r6.mjs` to reproduce the paired PNG files here in test/infrastructure. Each panel is 640 x 360 at 60 degrees vertical FoV. The left panel omits the tested family, the right adds its submitted instances to the same depth buffer. The Ceidao pair instead compares the old and new viewpoints. The replay uses v10 terrain, roads, areas, water, building and prop geometry, Infrastructure batches, grid and fixed-phase wind turbines. It uses simplified daylight colours and a local context crop. The camera submission set is held fixed across the distance sweep. It excludes live traffic, weather, native shadows, shader textures and GPU effects. These are scene comparisons, not native screenshots.

| Family and sample | 10 m changed % | 50 m changed % | 200 m changed % | Corridor draws / triangles |
| --- | ---: | ---: | ---: | ---: |
| [Relay](../../test/infrastructure/r6-relay-50.png) | 2.6923 | .1050 | .0069 | 4 / 10604 |
| [Buffer](../../test/infrastructure/r6-buffer-10.png) | 1.7569 | .0812 | .0043 | 4 / 23880 |
| [Seating](../../test/infrastructure/r6-seating-50.png) | 4.8893 | .1962 | .0139 | 5 / 20204 |
| [Approach](../../test/infrastructure/r6-approach-50.png) | 3.9718 | .8268 | .0464 | 3 / 4760 |
| [Windsock](../../test/infrastructure/r6-sock-50.png) | 1.9657 | .1146 | .0035 | 3 / 4464 |
| [White](../../test/infrastructure/r6-runlight-15.png) | .1910 | .0143 | .0061 | 3 / 2992 |
| [Blue](../../test/infrastructure/r6-taxilight-15.png) | .3607 | .2587 | .0113 | 3 / 6904 |

The two lamp cameras use 15 m (199 and 401 changed pixels). At 200 m, the windsock, buffer and relay groups register only 8, 10 and 16 changed pixels. The blue row includes other lamps close to the camera. Counts measure whole-family coverage and cannot establish individual readability. Early controls had a blocked relay and a buffer under a bridge. Changed the views and verified the final nonzero differences. Ceidao at 108 m shows the full rotor and nacelle with 4129 turbine pixels.

`node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js"` passed 32/32 in 49537.6994 ms. Deterministic solids, placement keys, camera alignment, actual submissions, rotor bounds and batch ceilings passed. No browser, rebake, commit, full suite, waterfront or dense timing benchmark. The architect retains integrated captures and High ANGLE timing.

### Round 7

Replayed [36 normal-distance views](../../tools/qa/cameras/polish-w356-r7.json) on local v10. [Contact sheet](../../test/infrastructure/r7/contact-sheet.png) in row order below. Each name links to the full 640 x 360 capture. Distances are slant metres.

- [relay 19 m](../../test/infrastructure/r7/relay.png), [buffer 14 m](../../test/infrastructure/r7/buffer.png), [seating 12 m](../../test/infrastructure/r7/seating.png), [platform 24 m](../../test/infrastructure/r7/platform.png), [contact 21 m](../../test/infrastructure/r7/contact.png), [crossing 24 m](../../test/infrastructure/r7/crossing.png)
- [toll 19 m](../../test/infrastructure/r7/toll.png), [signvia 34 m](../../test/infrastructure/r7/signvia.png), [gantry 32 m](../../test/infrastructure/r7/gantry.png), [via 22 m](../../test/infrastructure/r7/via.png), [signtoll 30 m](../../test/infrastructure/r7/signtoll.png), [signgantry 30 m](../../test/infrastructure/r7/signgantry.png)
- [screen 26 m](../../test/infrastructure/r7/screen.png), [waterTower 42 m](../../test/infrastructure/r7/waterTower.png), [mast 48 m](../../test/infrastructure/r7/mast.png), [substation 40 m](../../test/infrastructure/r7/substation.png), [access 19 m](../../test/infrastructure/r7/access.png), [grid 133 m](../../test/infrastructure/r7/grid.png)
- [turbine 108 m](../../test/infrastructure/r7/turbine.png), [sock 29 m](../../test/infrastructure/r7/sock.png), [approach 44 m](../../test/infrastructure/r7/approach.png), [runlight 8 m](../../test/infrastructure/r7/runlight.png), [taxilight 9 m](../../test/infrastructure/r7/taxilight.png), [van 18 m](../../test/infrastructure/r7/van.png)
- [jetway 29 m](../../test/infrastructure/r7/jetway.png), [jet 57 m](../../test/infrastructure/r7/jet.png), [wide 101 m](../../test/infrastructure/r7/wide.png), [prop 49 m](../../test/infrastructure/r7/prop.png), [stack 119 m](../../test/infrastructure/r7/stack.png), [crane 163 m](../../test/infrastructure/r7/crane.png)
- [ship 198 m](../../test/infrastructure/r7/ship.png), [tanker 185 m](../../test/infrastructure/r7/tanker.png), [tank 286 m](../../test/infrastructure/r7/tank.png), [beacon 52 m](../../test/infrastructure/r7/beacon.png), [ferry 71 m](../../test/infrastructure/r7/ferry.png), [catamaran 73 m](../../test/infrastructure/r7/catamaran.png)

Reproduce with `node test/infrastructure/scene-r7.mjs` or append names for a subset. The CPU depth pass uses local terrain, roads, areas, water, buildings, props, Infrastructure and Energy geometry. Passenger fittings use Life hulls at service positions for the given clock and local ferry guides. The camera check used `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w356-r7.json --fix --out test/infrastructure/r7-poses.json` with zero displacement. All families changed visible pixels. The two passenger fittings alone changed 210 and 385 pixels. Captures use simplified daylight, terrain colours, a flat tidal surface and a fixed rotor phase. Airport terrain can look grassy in the replay. Native shader appearance, live occlusion, depth precision, motion and ANGLE timing still require engine review.

- Stack pads follow the highest sampled perimeter point. 335 of 407 had a sampled corner gap above 0.5 m. Added a 2.8 m retaining edge instead of hidden bottoms. Crane footings already extend 3.6 m down. Tank bases deliberately overlap terrain. The distant yard now preserves the exact stepped profile and roof palette through two shared profiles. Matched storage tank bands, ship cargo colours and distant aircraft tips. The wind connector uses one transverse terrain slope per strip, carried as an optional final number on internal access rows.
- 22 pairs of raw mast candidates were under 1 m apart. Resolve close masts and crossings within 12 m across loaded tile boundaries. Reject overlapping parallel gantries and platform roofs with stable world-space priority. Keep close but separate tracks and toll lanes. The 1123 inferred cabinets already have minimum / median nearest-neighbour gaps of 110.13 / 213.78 m. Retain the mapped light spacing including tighter taxiway turns. No blanket reduction in surveyed equipment.
- A 20 m LOD retention margin reduces repeated swaps. Account for actual geometry costs and demote distant detail first, with farthest removal only as a last resort. Static controls included previously over-budget Setubal stacks, Faro stands and Matosinhos tanks. The 2754 sampled catalogue positions and offsets reached at most 29996 triangles and 12 active draws. Across the 36 views the separate corridor layer peaked at 20000 triangles and 5 draws, below 24000 and 8. The control test checks placement counts as well as geometry cost.

`node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js"` passed 36/36. No full suite, waterfront or dense timing benchmark, browser, rebake or commit.

### Module state

Port, airport, transport and industrial equipment now share bounded instancing and reproducible scene views. Ground owns civil surfaces, Buildings the shells, Props street furniture and stations selling fuel, Life vessel movement and marina boats, Ocean water, and Landmarks the bespoke dams and lighthouses. Remaining high-value checks are native apron and quay contact, moving LOD transitions at busy terminals, and night lighting if supported by the renderer.
