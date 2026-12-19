# Visual QA tools

## Wave 17 (W124)

The national tour has 40 named cameras across the mainland, Madeira and the three Azores
zones. It covers noon, golden hour, blue hour and night, with the Atlantic front in Braga
and low overcast in Sintra using the game's `fog_sintra` preset. The Rossio grazing
views, Alfama golden facades, Espichel, Piedade and Marinha retain the problem views
identified in the integration findings. Existing camera sets, local place data and the
v6 terrain store supplied framing references and elevation checks.

The tour reuses the capture CLI's capture code and launches Chromium exclusively through
`browser.mjs`. Each camera gets a fresh page in the round's isolated headless browser.
The tour uses a fixed random seed, high quality, FOV 67°, a 1280 × 720 viewport and a paused
civil clock. Camera dates and weather are installed before the game starts, and the target
zone's local time is applied after teleport. The default weather for the tour is
`clear_nortada`. Each camera's `wait` bounds the time allowed to stream at least one visible
land L0 and reach an idle stream. The tour then advances a fixed simulation warm-up to
settle weather, renders eight fixed steps and captures with the HUD hidden. A failed
camera gets up to two retries in new isolated browser sessions. If launcher cleanup
reports an error, the tour stops opening sessions and records the error.

The comparison command pairs PNGs by camera filename and produces a full-resolution
baseline, candidate and difference heat map in one PNG per pair. Its offline HTML ranks
pairs by descending mean absolute RGB difference. The report also includes area-weighted
8 × 8 luminance SSIM, baseline and candidate high-frequency energy (normalized mean
squared luminance Laplacian), and the ratio of pixels whose largest absolute RGB channel
difference exceeds 12 out of 255. Metrics composite transparent pixels against black.
The report lists missing, unreadable and differently sized PNGs, including absent
pairs named in a tour's summary. Differences are ranked for review and incomplete
comparisons give the CLI a failing exit status.

### Run

Use the same tour file, bake and graphics backend for both versions. These commands
assume the baseline is served on port 8081 and the candidate on port 8080.

```powershell
node tools/qa/tour.mjs http://localhost:8081 tools/qa/cameras/tour-national.json logs/qa/national-baseline
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/tour-national.json logs/qa/national-candidate
node tools/qa/compare.mjs logs/qa/national-baseline logs/qa/national-candidate logs/qa/national-comparison
```

Use a fresh destination for each tour so earlier captures cannot appear in the report
as frames from the current run. Each batch produces a `summary.json` with elapsed time,
per-round startup and shutdown errors, and every camera attempt, including stream time
for successful captures. Review `index.html` in the comparison directory and read
`metrics.json` for unrounded measurements. The original positional capture command
still writes JPEGs. Append `--png` for a lossless capture with its normal wait and HUD.
For a shorter check with the tour settings, pass a camera subset as the second argument
to `tour.mjs`.

### Interfaces

```js
validateCameras(shots, { complete = false } = {}) // returns shots or throws
captureShots(base, shots, out, { format = 'jpeg', regression = false, onResult, openBrowser } = {})
// Promise<{ results, startupError, cleanupError }>
runTour(base, shots, out, { retries = 2, capture = captureShots, onResult } = {})
// Promise<Summary>, also writes summary.json
compareFrames(baseline, candidate) // { metrics, sheet }, each input is { width, height, rgba }
compareDirectories(baselineDir, candidateDir, outDir)
// Promise<{ pixelThreshold, compared, issues }>, writes index.html, metrics.json and PNG sheets
```

Camera objects use `{ name, lat, lon, h, yaw, pitch, time, wait, mode, date?, weather? }`.
Height is in metres above sea level, time is in local decimal hours, and wait is in seconds.
Yaw and pitch are in radians. A yaw of 0 faces north and π/2 faces west.

### Verification

- Node 24.19.0 passed 38 QA tests in 8.020 s with zero skips. The tests exercise
  camera validation, real terrain sampling, RGB distance and threshold behaviour,
  SSIM, high-frequency energy, PNG and HTML output, CDP commands through a fake
  browser, retry accounting and shutdown error handling.
  Run them with
  `node --test test/qa/ test/qa/national-tour.test.js test/qa/windows-processes.test.js`.
  The nine tour tests passed again in 0.606 s after the camera bearings were refined.
- Each camera was sampled at its projected position in `data/terrain-v6`. Clearance
  above the highest of DSM, opened terrain and sea level ranged from 1.81 m
  (Rossio eye height) to 592.98 m (Pico). All 40 positions had a terrain cell.
- The engine's solar calculation puts the evening warm-light cameras between 8.99°
  and 10.88° above the horizon, and the blue-hour cameras between 3.38° and 4.84°
  below it. All 26 camera files present at validation passed the capture schema.
- Five in-memory comparisons decoded two synthetic 1280 × 720 PNGs, computed
  metrics and encoded a 3840 × 720 contact sheet in 62.93–70.03 ms per pair.
  The resulting 560,710-byte PNG decoded successfully.
- Root test discovery was interrupted while scanning the local data tree. The full
  run scoped to the test tree completed with
  `node --test --test-reporter=dot 'test/**/*.js' 'test/**/*.mjs'`. It reported
  five failing leaf checks outside QA, plus the failed waterfront parent.
  The buildings benchmark's isolated run passed at 19.42 ms p95 against the
  40 ms budget. The full-suite reporter recorded its nonzero exit without a
  detailed timing. For the waterfront benchmark, the CPU batch p95 measurements
  in ms/build were:

  | Site | Full suite | Isolated |
  | --- | ---: | ---: |
  | Ribeira | 39.00 | 23.50 |
  | Ribeira das Naus | 67.67 | 34.00 |
  | Cais do Sodré | 47.00 | 28.50 |
  | Gaia | Passed | 7.83 |
  | Aveiro | 33.83 | 20.83 |

  Ribeira das Naus still exceeded the 30 ms limit in isolation. The standalone
  waterfront file had 16 passes and two failures including the parent, in 40.94 s.

### Limitations

The tour's render frames, visual framing and actual streaming durations require a run
on the game host. Terrain sampling covers elevation at the camera location. It gives
no measurement of rooftop or foliage clearances along the line of sight. Small visual
differences can arise from render history and graphics backend changes, especially at
cloud edges and on water.

### Integration requests

Run the baseline and candidate tours on the browser-capable host, then inspect the
contact sheets for the Wave 17 problem views and the highest-ranked other changes.

### Enum requests

None.

## Wave 19 (W136)

The regression capture activates the target and presents its final manual draw
between two animation frames before requesting the composited PNG. It checks the
WebGL2 context before and after the capture. The 13-second simulation warm-up
includes 16 quarter-second renders for the exposure meter, followed by eight
1/30 s renders. These steps keep the weather clock deterministic.
[Chrome DevTools Page domain](https://chromedevtools.github.io/devtools-protocol/tot/Page/)

`screenshotContrast({ width, height, rgba }) → number` in `png.mjs` returns the
p99–p01 range of 8-bit luminance after compositing alpha against black.
`captureShots(base, shots, out, { format: 'png', regression: true, onResult, openBrowser })`
records it as `luminanceRange` and rejects PNGs with a range under 3 before
writing files. `runTour` retries those failures in the existing isolated-browser
rounds. Regression capture defaults to PNG. The regular positional capture
retains its JPEG default.

The CDP fixtures reproduced full white and background teal, both with range 0,
and a near-uniform frame containing a white outlier, with range 1. All three
failed and were absent from the output directory. A dark replacement with
range 13 succeeded. The context-loss test also rejects a non-uniform screenshot
if WebGL reports a lost context. The 95-test focused run passed, including the
actual PNG codec and the fake-browser startup, retry and cleanup cases.
The isolated tour file passed all 11 tests in 0.757 s. The full serial results
and the unrelated waterfront timing failures are in
[Render NOTES](../../client/render/NOTES.md#wave-19-w136).

The timing of the final composite and the historical browser failure require
a live replay to establish the exact cause of the earlier white or teal frames.
The GPU test independently reproduced exposure contamination with a NaN and
verified recovery on the native renderer.

### Integration requests

Run the short tour on the browser-capable host, using a fresh output directory
for each build and the same v8 bake and graphics backend.

```powershell
node tools/qa/tour.mjs http://localhost:8081 tools/qa/cameras/wave19-W136.json logs/qa/w136-before
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave19-W136.json logs/qa/w136-after
node tools/qa/compare.mjs logs/qa/w136-before logs/qa/w136-after logs/qa/w136-comparison
```

The baseline should use the current capture runner. Inspect the two golden
frames and the four control frames, and check retries in `summary.json`.
Then run the same runner on the national tour under load.

### Enum requests

None.

## Wave 20 (W140)

The [W140 camera set](cameras/wave20-W140.json) contains the six W136
reproductions and the other eight national poses in the clear golden window.
`lighting-metrics.mjs` pairs opaque sRGB PNGs by camera name. It selects
p10, p50 and p90 by linear Rec.709 luminance in the lower 60%, reports the
RGB triplet and linear luminance at each rank, and measures the spread
ratio. It also reports the whole-frame mean and peak absolute channel delta
on the 0–255 scale for checking the controls.

`linearLuminance(rgba, offset) → number` decodes one sRGB triplet at a
byte offset.
`lowerFrameLighting({ width, height, rgba }, { bottomUp = false } = {})`
returns `{ p10, p50, p90, spread }` with each pXX containing `{ rgb, luminance }`.
`wallLighting(image, { lit, shade })` returns the two median linear
luminances, their pixel counts and their ratio.
`compareLighting(before, after, wallRects?)` reports both frame measurements,
the channel deltas, the spread ratio and the optional wall measurements.

The optional fourth CLI argument is a JSON object keyed by camera name, with
`lit` and `shade` each specified as `[x, y, width, height]` in image pixels
from the top left. For each Lisbon view choose homogeneous areas on the same
facade material, ideally on opposite sides of a cast shadow on one wall.
Choose rectangles in the lower 60% and clear of windows, roof edges and
penumbra. Use the same coordinates on both builds. A zero denominator yields
a JSON null ratio.

### Verification

The focused unit run checked linear-light ranking, top-down and bottom-up
cropping, full-frame deltas, matched wall ratios and invalid rectangles.
The CLI also passed a paired PNG smoke test with the optional wall file.
The W136 near-uniform-frame rejection, lost-context rejection, retry and
cleanup fixtures passed. [Render NOTES](../../client/render/NOTES.md#wave-20-w140)
list the native replays and their scope.

### Integration requests

Run on the browser-capable host with ports 8081 and 8080 serving the baseline
and candidate respectively from the same v8 bake. Use the same base revision
in both clients with the W140 render and sky edits applied to the candidate.
Use the same capture runner, GPU backend and fresh output directories. The
final optional argument supplies the selected wall patches for both Lisbon views.

```powershell
$w140Cameras = 'tools/qa/cameras/wave20-W140.json'
node tools/qa/tour.mjs http://localhost:8081 $w140Cameras logs/qa/w140-before
node tools/qa/tour.mjs http://localhost:8080 $w140Cameras logs/qa/w140-after
node tools/qa/lighting-metrics.mjs $w140Cameras logs/qa/w140-before logs/qa/w140-after
node tools/qa/lighting-metrics.mjs $w140Cameras logs/qa/w140-before logs/qa/w140-after logs/qa/w140-wall-rectangles.json
```

For each Lisbon view check p90 R ≥ 170, p90 R−B ≥ 50, p50 R ≥ 70, matched wall
ratio ≥ 2.5 and linear spread ratio ≥ 1.3. Compare the four control deltas to
the noise of two runs of the baseline. Retain the nine golden-window tour
rows alongside the two Lisbon checks in the integrated report.

### Enum requests

None.

## Wave 40 (W331)

Node 24 camera preflight, with no server, browser or rebake. From the repository root:

```powershell
node tools/qa/pose-check.mjs tools/qa/cameras/tour-w70.json
node tools/qa/pose-check.mjs tools/qa/cameras/tour-w70.json --tiles data/tiles-v10 --fix --out fixed.json
node --test test/qa/pose-check.test.js
```

The CLI preserves array or {cameras:[...]} shape and unrelated fields. With --fix
the default output is fixed.json. Output must be a new file. The table shows
original flags, horizontal movement in metres and remaining failures. An unresolved
pose stays unchanged and sets exit code 1 in fix mode.

- `tileReader(root) -> (zone,x,y) => tile | null` and `createWorld(read) -> {ground,blocked}`
  in pose/world.mjs read gzipped L0 PTT1 with the shared decoder. Missing cells
  mean open sea, so use a complete bake. The 96-cell cache retains collision
  geometry and terrain. Building tests include holes, elevated parts and baked
  landmark footprints. Neighbouring owners are included. Extremely large
  footprints beyond that neighbourhood, procedural model details, vegetation,
  vehicles, capture-time clearance and runtime terrain alterations are outside
  this offline check.
- `checkPose(world,camera,fix=false) -> {before,after,camera,metres}` in pose-check.mjs.
  Coordinates are degrees, angles radians. Eye is relative to terrain or sea
  level on water. Absolute h is accepted if eye is absent. Terrain uses the
  engine's triangle interpolation. The view ray is 8 m long. Explicit target.h
  is absolute. An endpoint inside a building treats that building as the subject.
  Registry IDs and six tour aliases use deck or roof anchors and ignore the
  subject's mapped building IDs for sight lines. The additional offTarget flag
  uses a 45-degree half-angle for named landmarks only, an approximation of
  framing independent of visibility. Water alone is informational.
- Repairs try re-aiming at the same target or restoring low clearance first.
  Then each one-metre ring starts behind the camera and sweeps outward to
  60 m with at most one metre between samples. Without a target, yaw and pitch
  stay fixed. Search finds the nearest sampled solution, with a round-trip
  coordinate recheck. Very narrow openings can fall between samples.

### National v10 results

All six tours used their original camera settings. Counts overlap. Warm maximum
includes fixing, measured with performance.now on a second pass per tour under
shared machine load. No GPU measurements.

| tour-w | poses | inside | low | wall | occluded | off target | water | bad | remaining | warm max ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 61 | 16 | 2 | 1 | 6 | 0 | 0 | 2 | 6 | 0 | 47.1 |
| 62 | 16 | 6 | 0 | 9 | 0 | 0 | 0 | 9 | 0 | 40.2 |
| 64 | 16 | 2 | 0 | 3 | 0 | 0 | 1 | 3 | 0 | 20.1 |
| 66 | 24 | 0 | 0 | 1 | 0 | 0 | 6 | 1 | 0 | 23.2 |
| 70 | 16 | 2 | 0 | 3 | 0 | 3 | 1 | 6 | 0 | 133.5 |
| 74-islands | 16 | 0 | 0 | 0 | 0 | 1 | 2 | 1 | 0 | 12.7 |

26 of 104 flagged. u-gaia-cais was inside and facing a wall (21 m repair).
u-oceanario looks west while the registry anchor lies east. i-cabo-girao-sky
looks down from about 150 m above sea level towards a rising slope with the
deck at 584.75 m. Both fail framing and pass after re-aiming in place. Neither
is inside a solid or blocked within 8 m in v10. u-jeronimos-front and
u-arrabida-beach pass unchanged. No visual verification.

### Validation

Node 24.19.0. All six pose tests passed in 581 ms. Separate CLI checks on the
16 w70 cameras passed for array and object input, preserving metadata and input
bytes and rechecking the saved poses. Two isolated runs of
`node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
passed the geometry test and all five site checks each time. Run one reported
7/7 in 141.668 s. The second summary was truncated after the five site passes.
Ribeira paired wall ratios were 1.031 and 1.038 under load.

One full run with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
took 2591.157 s. Of 2928 tests, 2904 passed, 22 failed, 2 skipped. The failures
were in bake (4) and buildings (18). Several imports failed because tower-tags.js
was missing during concurrent edits. Once present, targeted reruns passed all
three named bake cases and all 223 tests in the remaining affected files
including the buildings benchmark. No second full run. No changes to those modules.

### Integration requests

None. No tile rebake required.

### Enum requests

None.
