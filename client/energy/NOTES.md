# Wave 40 (W333)

## Inventory and integration

Energy is a main-thread plugin (order 35) registered in client/plugins.js.
The only external data source is the local 430,167,304-byte Geofabrik extract,
© OpenStreetMap contributors, ODbL. No tile bake, enrichment, external code,
network lookup or enum change is required.

Run from the repository root with Node 24:

```
node pipeline/osm/wind-turbines.mjs
node --test test/energy/
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
```

The CLI starts a private Node process with the extractor preloaded in its
readPbf workers. Only those workers extend TAG_KEYS. Three ordered passes
collect wind plant relation members, closed ways and referenced outlines,
then generator nodes and required outline coordinates. No national node
cache. Plant parts retain member order, roles and way IDs for context.
Relation IDs are negative. The Larouco relation (-1565635) references two
unavailable ways (111206463 and 1263457920). Their coordinate arrays stay
empty. No geometry is inferred from incomplete outlines.

Measured extraction with four threads on Node 24.19.0 took 30,933.04 ms.
The JSON is 235,236 bytes (44,767 bytes with Node gzipSync), fetched once
at init. It contains 10 wind plant relations and 2,984 tagged wind generators,
including 2,858 mainland, 65 Madeira and 9/39/13 western/central/eastern
Azores by projection zone. The PBF has 169 height:hub, 7 height, 204
rotor:diameter, 927 manufacturer and 1,108 generator:output:electricity
values on those nodes. Raw strings are preserved including "yes".
No additional border filtering is applied.

## Interfaces

- pipeline/osm/wind-turbines.mjs exports async collectWind(blocks) returning
  { turbines, plants }. blocks(pass) returns an iterable or async iterable of
  decoded PBF blocks with energy tags. async generate() is the preloaded CLI
  entry point and writes client/energy/wind-turbines.json.
- turbines.js exports turbine(row), rotorAngle(site, seconds), lod(distance),
  indexSites(rows), tileSites(index, tile), model(level). Positions use
  lon/lat degrees in JSON, projected e/n metres in the index. Angles are
  radians. model returns { positions, parts } as Float32Array columns.
- plugin.js exports default { id, order, async init(ctx), onTileAdded(key,
  group, payload), onTileRemoved(key), update(dt, ctx), dispose() } and
  createFleet({ THREE, scene, uniforms }, rows) returning { add(key, tile),
  remove(key), update({ player, origin }), dispose() }.

A four-level tile index selects only visible tile payloads. sampleTerrain
uses the same triangular interpolation as collision, including distant
grids where world.sampleGround only serves L0. Sea fallback is zero.
The concrete footing spans -3 to +0.55 m relative to the centre sample.
Very steep slopes can intersect the footprint. Hub height prefers height:hub,
then height as a hub proxy, then 80 m, clamped to 40–140 m. Rotor diameter
defaults to 90 m and leaves at least 5 m centreline ground clearance.
All rotors face NW. Seeded phase and 10–16 rpm use shared elapsed seconds.
The night beacon threshold uses maximum tip elevation above the base
(hub + radius > 100 m, 2,918 sites), with a shared 0.36 s pulse every 2 s.

## Rendering and verification

One shared shader, one instanced draw per occupied distance band (maximum
three per colour pass). Near <1.5 km, mid <6.5 km, far through 26 km.
Far cross sections are widened to reduce subpixel loss. Counts refresh on
tile changes, origin changes, zone changes or 10 m movement along either
axis. The GPU rotates blades and switches lights without per-frame uploads.
Buffers contain 510/222/48 vertices per model and seven floats per instance
per band. Measured allocated typed arrays total 263,136 bytes
(91,712/87,104/84,320), excluding JS objects, driver and program overhead.
The same storage is eligible for GPU upload. No browser or GPU measurement.

At x-wind-caramulo (40.563246909, -8.183235763, yaw -0.349066, pitch -0.05,
eye 120 m), 83 sites are within range before frustum clipping, split 7/37/39.
Node test doubles measured 0.064 ms p95 over 1,000 forced CPU rebases.
This excludes Three.js, driver, shader compilation, rasterization and scene
costs. The +0.4 ms High ANGLE p95 requirement remains unverified.
The real v10 tile 0/0/-9/196 gave 971.426365 m at the tested base and agreed
with independent triangle interpolation within 1e-6 m.

Additional mainland inventory checks (10 km radius, all directions):

| Ridge | Latitude | Longitude | Count |
| --- | ---: | ---: | ---: |
| Freita | 40.87 | -8.28 | 34 |
| Arga | 41.81 | -8.73 | 28 |
| Montemuro | 41.00 | -7.98 | 153 |
| Marão | 41.25 | -7.90 | 70 |
| Pena | 41.50 | -7.80 | 46 |

For integrated QA the architect can compare the existing tour-w79-infra
Caramulo pose with and without ?plugins=-energy at 15:00 and 23:00, High,
clear weather. Check ridge contact during streaming and rebasing, changing
blade phase, and synchronous red pulses over at least four seconds. Check
the other ridges from the coordinates above at 120 m above ground, rotating
through the full horizon. Inventory counts do not establish visibility.

## Test results under load

- Energy: 5/5 passed in 387.45 ms. Far silhouette widths were subsequently
  increased. The full suite covered the final version (CPU rebase p95 0.0509 ms).
- Isolated v7 waterfront terrain runs: 7/7 in 168,464.28 ms and 7/7 in
  147,092.36 ms. Paired wall p50 ratios against a7d71b8 in order Ribeira,
  Ribeira das Naus, Cais do Sodre, Gaia, Aveiro were 1.005/1.002/1.011/0.988/1.045
  and 1.026/1.025/0.977/0.963/0.999.
- Full suite once with NODE_OPTIONS=--max-old-space-size=4096 and
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`:
  3,152 tests, 3,148 passed, 2 skipped, 2 failed, 0 cancelled, 1,907,629.06 ms.
  Both failures report the same plugin loader test at test/engine/wave2.js:18.

## Integration requests

The engine owner should update test/engine/wave2.js:45. It asserts a fixed
15 plugin IDs. The manifest now has 16 including energy. Prefer checking
the required IDs and uniqueness so future additions can coexist. This test
is outside W333 ownership. No rebake or enum requests.

## Wave 40 (W356)

Ranked seventh in the joint audit in client/infrastructure/NOTES.md. Replaced the box nacelle with chamfered sections, a dark cooling belt, a tapered nose and spinner. Added a foundation collar and upper tower ring. The shader uses part 5 for opaque dark housing sections in hub-relative metres. The existing rotor and beacon paths are unchanged. No new uniforms, programs or instance attributes.

Public model(level) -> {positions: Float32Array, parts: Float32Array} remains unchanged. Three batches with 326 / 98 / 16 triangles per instance, including the two beacon triangles. The national inventory remains 2,984 turbines. No rebake or enum requests.

Node 24.19.0 under load, node --test test/infrastructure/index.js test/energy/index.js passed 11/11 in 4035.0287 ms. The Caramulo terrain sample was 971.426365 m, matched within 1e-6 m. The W79 view retained 7 / 37 / 39 instances and measured 0.0559 ms CPU p95 for forced rebases using test doubles.

Run node test/infrastructure/compare-w356.mjs for the paired d885414 CPU render. Near turbine daylight geometry excluding the beacon changed from 168 to 324 triangles. Changed full-frame pixels at 10 / 50 / 200 m were 8.9944% / 0.3220% / 0.0269% in the fixed housing view. See the infrastructure notes for methodology and shared suite results.

### Integration requests

The w356-ridge pose in tools/qa/cameras/polish-w356.json passed v10 pose-check with zero correction. Inspect at 15:00 for housing contrast, tower contact and blade clearance, then at 23:00 for beacon timing. No browser run. Shader compilation and +0.2 ms High ANGLE p95 remain unverified.

### Shared validation under load

After the module tests, ran node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js twice. First run 7/7 in 294404.096 ms. Second run 5/7 in 217627.5447 ms. Ribeira and its enclosing test failed (paired wall p50 1.087 vs 1.055 limit and CPU 1.098 vs 1.02). Paired wall ratios vs a7d71b8 in order Ribeira, Ribeira das Naus, Cais do Sodre, Gaia, Aveiro were 1.036/1.031/1.026/1.118/0.929 and 1.087/1.013/1.017/0.880/1.046.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs returned tests 3533, pass 3524, fail 7, cancelled 0, skipped 2, duration_ms 5313041.5169. Waterfront and both W356 modules passed in that run. Failures outside these modules were buildings/wave15 (PowerShell timeout), landscape/wave19 (Cabo Girao p95 65.5 ms vs 55), props/build (32.15 ms median vs 10), qa/index (three fake-browser startup tests at lines 374, 400, 460) and render/exposure (Node timeout). No causal attribution from this run.

### Round 2

Reshaped the nacelle with a longer rear taper, a fuller hub and pointed spinner. Added an outboard blade section with progressively decreasing chord after 23% span and swept tips. Near, medium and far geometry costs are 338, 104 and 16 triangles including the beacon. model(level) -> {positions, parts}, the three batches, hub heights, rotation, shader and inventory remain unchanged.

The joint module run passed 15/15 in 7641.115 ms. Caramulo retained 7 / 37 / 39 instances and the forced CPU rebase p95 was 0.0935 ms under load. The paired CPU render against Round 1 changed 5.0751%, 0.3490% and 0.0308% of the frame at 10, 50 and 200 m. See client/infrastructure/NOTES.md for reference hashes and reproduction. The w356-ridge camera in polish-w356-r2.json passed pose-check without adjustment. Check hub contour at 15:00 and blade clearance over a rotation. No browser, rebake or new dependencies. High ANGLE +0.2 ms p95 remains unverified.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs. Of 3584 tests, 3579 passed, 3 failed, 2 skipped and 0 cancelled in 2903080.4743 ms. All failures were in test/ground/waterfront.test.js. Paired wall p50 / CPU ratios exceeded 1.055 / 1.02 at Ribeira (1.119 / 1.070) and Ribeira das Naus (1.076 / 1.053). The enclosing benchmark accounts for the third failure. No ground code was changed by W356.

### Round 3

Ownership audit found no existing transmission renderer. Added the grid to Energy. Solar parks are owned by Ground (W272). See client/infrastructure/NOTES.md for remaining handoffs, extraction commands and joint test results. No changes to the wind inventory, original fleet API, shared tags on disk or tile format.

grid.json (769693 bytes, 303485 gzip) is derived from OpenStreetMap contributors (ODbL). The local PBF had 21440 distinct tagged tower references on lines with a listed voltage of at least 150000 V. The final mainland inventory contains 21322 linked towers and 20479 distinct spans after 60-680 m spacing and endpoint checks. Rows are [e,n,crossarmYaw,outgoingRowIndices]. Geometry is schematic, not an engineering survey. Each tower uses three crossarms, paired hanging insulators and six wires. The unit catenary uses 12 intervals with a linear grade term and sag clamped to 2-11 m. It does not evaluate midspan obstacles or model differing circuit types.

grid.js exports gridModel(kind) -> {positions,colors,indices}, spanMatrix(a,b,side,h) -> number[16] or null, createGrid({THREE,scene}, rows) -> {add(id,tile), remove(id), update({player,origin}), dispose()}. Endpoints contain e, n, base and angle. Kinds tower, distant, wire have 1620, 516 and 100 triangles. Uses loaded terrain, preferring the finest overlapping tile. Both endpoints must be visible. Geometry is instanced in at most three batches with floating-origin translation and a refresh after 60 m, a zone change or relevant tile changes.

Within 2 km, keep nearest supports first, up to eight detailed towers inside 750 m. Each accepted support pays for all newly completed spans within a 30000 triangle grid ceiling. Consequently dense approaches can cut off before 2 km. The dense test at (-55000,-185000) fell from 179484 to 29700 triangles with 8 detailed, 15 distant and 90 wire instances. Across 300 samples after 20 warmups with nine synthetic flat L2 tiles and real rows, CPU p95 was 0.0006 ms stationary and 0.1190 ms alternating by 61 m under load. At w356-insulators the same probe gave 0.0012 and 0.1287 ms. The CPU test doubles exclude renderer and driver costs.

Real v10 grid and insulators cameras used 12756 and 18312 grid triangles. The isolated 10/50/200 m comparison changed 28.4488/3.0855/0.2027 percent for a tower, 6.7756/2.6905/0.5881 percent for the six conductors across a 320 m span. Reproduce with node test/infrastructure/compare-r3.mjs. Joint tests passed 22/22. No browser, rebake or commit. High ANGLE +0.2 ms p95 remains unverified.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs. Of 3690 tests, 3680 passed, 8 failed, 2 skipped and 0 cancelled in 7039746.8694 ms. Both W356 modules passed, including the dense-grid limit and R3 camera checks. The eight failures were two PowerShell timeouts in buildings/wave15, the Cais do Sodre timing case (paired wall p50 1.089 and CPU 1.077) and its enclosing ground/waterfront benchmark, landscape/wave19 Cabo Girao p95 160.7 ms vs 55 ms, ocean/w295 Belem mean below 0.4 assertion and two fake-browser startup diagnostics in qa/index at lines 400 and 460. No cause inferred for unrelated failures.

### Round 4

The 2984 wind sites retain their IDs, placement, animation, speeds and three batches. turbines.js keeps model(level) and turbine(row). Three blades spaced at 120 degrees stay within rotor radius including swept corners. Slimmer chord and tapered silhouettes carry to the distant mesh. Near blades have backs and closed tips. A longer nacelle and opaque cooling belt improve side views. Simplified foot rings keep the three levels at 335 / 104 / 22 triangles including two for the beacon.

Infrastructure supplies short terrain-following connectors from turbine bases towards mapped tracks and service roads. Ground owns those mapped roads. See Infrastructure Round 4 for clearance limits, ownership handoff, survey generation, pixel table and camera checks. No change to grid or wind placement data. No rebake required.

For the isolated turbine row, `node test/infrastructure/compare-w356.mjs client/infrastructure/models.js <saved-round3-turbines.js>` compared against the pre-edit local turbine file (SHA256 ee41cb63eae25e7000dd7e3de83ebfd7c9b922a43bfd2a925e4f764c1ae48b75). Near geometry excluding the beacon fell from 336 to 333 triangles. The 640 x 360 depth-tested CPU raster changed 10.7808 / 0.6250 / 0.0543 percent of the whole frame at 10 / 50 / 200 m. The local reference copy was temporary.

All 12 shots in tools/qa/cameras/polish-w356-r4.json passed pose-check without displacement using absolute h. The real v10 neighbourhood test matched Caramulo and Montemuro hub positions within 0.1 m. Forced turbine rebase CPU p95 was 0.0710 ms for 7 / 37 / 39 instances. `node --test --test-concurrency=1 "test/energy/*.js" "test/infrastructure/*.js"` passed 26/26 in 7431.3957 ms including blade geometry and deterministic corridor tests. No browser, rebake or commit. High ANGLE +0.2 ms p95 and integrated visibility remain for the architect.

Full suite once under load with NODE_OPTIONS=--max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`. Of 3728 tests, 3722 passed, 4 failed, 2 skipped and 0 cancelled in 4602998.1806 ms. Both W356 modules passed. The Guimaraes eaves case failed the index ratio limit of 1.08 (test/buildings/eave-courses.test.js:142). In test/ground/waterfront.test.js the Ribeira wall p50 / CPU ratios were 1.130 / 1.094 and Cais do Sodre 1.080 / 1.070 against 1.055 / 1.02. The enclosing benchmark accounts for the fourth failure. No causal attribution from this run.

### Round 5

Outdoor substations were the main missing grid silhouette at 50-200 m. The existing pylon and conductor batches remain unchanged. The new substations.js exports a lookup by zone/x/y for Infrastructure's existing L0 worker. Values are arrays of [absolute east, north, gravel top altitude, yaw, OSM way ID]. This costs 14001 bytes (6307 gzip). Infrastructure shares its opaque instancing material and layer budget across the new bays and rail equipment.

Reproduce offline with `node --import ./test/energy/survey-r5.mjs test/energy/survey-r5.mjs`, then `node test/energy/catalogue-r5.mjs`. Source data/raw/portugal-latest.osm.pbf from OpenStreetMap contributors (ODbL), local v10 terrain and the existing grid.json. Only extraction workers extend the tag whitelist. test/energy/survey-r5.json is a disposable intermediate.

1321 closed candidate ways yielded 227 placements (222 mainland, 5 eastern Azores) in 222 L0 tiles. The search aligns with the longest edge, tests centre containment and edge clearance including concavities, and picks one low-relief 32 x 22 m rectangle inside each suitable polygon. Exclude tile margins, building and road conflicts, nearby mainland grid towers and overlapping pads. Reject sampled elevation ranges above 1.2 m. The gravel top sits 0.15 m above the highest sampled point. This is conservative coverage. Equipment layout is illustrative, with no inference about the actual number or type of transformers or how the grid connects. Indoor sites, incomplete boundaries and many steep, built-up or small sites have no model.

test/energy/substations.test.js checks uniqueness, separation, containment, streamed rows and terrain clearance for all 227 pads. Joint tests passed 30/30. See Infrastructure Round 5 for headless comparisons, budgets and camera checks. Lisbon, Porto and Centro changed 7.9106 / 7.9123 / 8.4596 percent of the isolated image at 50 m and 0.4440 / 0.4449 / 0.4870 percent at 200 m. No browser, rebake or commit. High ANGLE frame cost remains unmeasured.

One full run under load with NODE_OPTIONS=--max-old-space-size=4096 and `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` returned 3777 tests, 3757 passed, 18 failed, 2 skipped, 0 cancelled in 6682759.5106 ms. Both W356 modules passed. Failures elsewhere were three PowerShell timeouts in buildings/wave15, Ground dense L0 p95 35.00 ms vs 30, five waterfront cases and their enclosing benchmark, landscape/wave19 Cabo Girao p95 171.98 ms vs 55, Props median 19.81 ms vs 10, four fake-browser diagnostics in qa/index (374, 400, 416, 460), render/exposure Node timeout and Shared dense decode p95 16.833 ms. Waterfront wall p50 / CPU ratios were Ribeira 1.247 / 1.163, Ribeira das Naus 1.210 / 1.162, Cais do Sodre 1.348 / 1.302, Gaia 1.087 / 1.152 and Aveiro 1.169 / 1.111 against 1.055 / 1.02. No causal attribution from this run.

### Round 6

Architect follow-up. The Round 4 w356-access view pointed at a connector at 988.13 m ASL, just above the Ceidao turbine base. The local OSM name survey puts Ceidao roughly 0.7 km away. The decoded Caramulo turbine at 40.5695703, -8.1868229 has a 987.713 m base, 80 m hub and 45 m rotor radius. Moved that camera back to 138 m horizontal range and 1074.71 m ASL with a 1051.71 m target to retain both base and rotor. Added w356-ceidao in polish-w356-r6.json at 108 m slant distance, 1077.713 m ASL, aimed directly at the hub with an oblique view of the nacelle. Both cameras passed pose-check. The regression test bounds the full rotating disc including hub offset inside a 60 degree vertical field of view. The turbine geometry, animation, inventory and shaders are unchanged.

The fleet of 2984 turbines and the 21322 linked grid supports are the most widely visible Energy silhouettes. Blades, towers and conductor spans already received close and distant work in Rounds 1-4. The 227 substation layouts are less frequent and were introduced in Round 5. No unpolished standalone Energy asset outranked the missing railway and airport equipment. See Infrastructure Round 6 for the inventory, limitations and measurements.

The camera comparison is [r6-ceidao-108.png](../../test/infrastructure/r6-ceidao-108.png). The left panel uses the original Round 4 access view, the right uses the new Round 6 view at a fixed rotor phase. Reproduce with `node test/infrastructure/scene-r6.mjs ceidao`. This is a scene-depth CPU replay with simplified materials. No claim about native shading or ANGLE timing. Joint module tests passed 32/32. The architect owns the full suite and timing benchmarks this round.

### Round 7

The [grid](../../test/infrastructure/r7/grid.png) at 133 m showed broken thin conductors against the sky. Increased both transverse dimensions and darkened the wire profile without changing sag centres, support placement or triangle counts. The [Ceidao turbine](../../test/infrastructure/r7/turbine.png) at 108 m retains its full rotor. Also checked the [wind access](../../test/infrastructure/r7/access.png) and [substation](../../test/infrastructure/r7/substation.png) at 19 and 40 m. Infrastructure now models the connector crossfall. See Infrastructure Round 7 for the [camera set](../../tools/qa/cameras/polish-w356-r7.json), CPU scene replay and limitations. Joint tests passed 36/36. No full suite, timing benchmarks, browser, rebake or commit.

### Module state

Wind sites, rotors, transmission towers and conductor spans are complete for the present catalogue. Energy supplies substation evidence. Infrastructure renders the yards and access strips. Ground owns solar farms and mapped tracks. Further work should focus on native wire aliasing and rotor LODs in motion, plus verified gaps in regional coverage.
