# Wave 3

W31 adds an integrated shader sweep and a six-location browser smoke test.
The QA pages use the engine's uniform, material registry, clock, player,
world, tile adapter, plugin loader and renderer entry points. The existing
game URL, plugins and tile format require no changes.

## Run

Start the game server with an existing bake. The scene sweep needs L0 data
for Lisbon, Porto, Monsaraz and Funchal.

```powershell
node server/server.mjs --port 8080 --tiles data/tiles-lisbon --tiles data/tiles
node tools/qa/run.mjs --base http://localhost:8080
node --test test/qa/
```

The runner detects an installed Edge or Chrome. Use `--browser <path>` to
choose an executable. Use `--out <directory>` to override `logs/qa` and
`--timeout <seconds>` to change the 120-second default per shader sweep or
scene readiness wait. It starts a private headless profile and connects to
the browser's ephemeral CDP port over loopback. Each run writes a timestamped
`report.json`, a shader page PNG and one PNG per scene the runner reaches.
The report includes the captured browser log, program diagnostics, test
results and screenshot filenames. The runner exits with status 1 when a
shader, scene, console, navigation or capture check fails.

Open either QA page directly in a browser.

- `/client/qa/shaders.html` sweeps low, medium, high and ultra in daylight and
  at night. It uses synthetic input and the game's pinned Three.js r170
  import map.
- `/client/qa/scenes.html` visits Praça Luís de Camões, Rossio, the Terreiro do
  Paço riverside, Ribeira, Monsaraz and Funchal in the real client. It samples
  the live frame statistics and runs the engine's plugin self-tests once
  the destination has a visible land L0 tile and an idle stream.
- `/client/qa/preview.html` opens the shader sweep. Add `?tiles=1` for the
  scene sweep. Add `selftest=1` on either page for a final console verdict.

## Browser interfaces

```js
runShaders(report) // Promise<void>, updates the shader page's window.__qa
runScenes(report)  // Promise<void>, updates the scene page's window.__qa

// Shader page
window.__qa // { status, ok, runs: [{ quality, lighting, probes, programs, keys,
            //   landmarks, night, plugins, failures, ok }], issues, failure? }

// Scene page
window.__qa // { status, ok, current?, capture?, scenes: [{ id, name, lat, lon, yaw,
            //   ok, visibleL0, frame, elapsedMs, consoleErrors, selftest?,
            //   missingPlugins?, failure? }], failure? }
window.__qa.resume(id) // boolean, advances a pending capture in ?capture=1 mode
```

The shader sweep takes mesh data from the actual builders. It mounts the
fixture through the tile adapter and runs the installed plugin hooks. The
probes preserve each source primitive's attribute types, normalization,
instancing, skeleton or sprite path. The probe catalogue includes the
building and ground factories, the registry's active entries, the props and
life catalogues, landscape and decor batches, the three character LODs, the
fallback assets and every model in all six landmark registries.

The production render pipeline also draws a frame in each phase to exercise
its private pass materials. An additional photo frame exercises depth of
field when the HDR pipeline exposes photo mode. Program diagnostics are
recorded when WebGL links a program, before Three.js releases its shader
handles. Validation temporarily assigns separate units to distinct sampler
types, then restores the link defaults and the previously bound program.
The report includes material names, emitted defines, the first relevant log
line and nearby shader source when the driver reports a line number. It
treats `ERROR`, `X4000`, link failures and validation failures as errors.

The scene page checks the destination tile with HEAD and verifies its
visibility through the adapter because the engine's tile counts describe
the cache. In capture mode the CLI takes the PNG before allowing the page to
teleport. The CDP log records ordinary tile 404s as expected open-sea misses.
The explicit destination tile check still fails when that tile is absent.

The implementation follows [Three.js r170's compile and render lifecycle](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js)
and [its shader and program lifecycle](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLProgram.js).

## Verification

- Node 24.19.0 ran 11 QA tests in 244.12 ms with zero failures or skips.
  Coverage includes masked frames, both extended lengths, split UTF-8,
  interleaved controls, a real loopback upgrade, CDP session routing,
  diagnostics, mixed sampler types, material discovery, scene readiness and
  process exit decisions.
- The combined QA, engine, server, ground, buildings, props and six landmark
  suites passed 475 tests in 4,915.90 ms with zero failures or skips.
- The fixture produced 17 base material keys at every quality and a 65,536
  byte landscape mask. The loader enumerated 234 national and regional
  records across the six registries (27, 50, 45, 39, 36 and 37).
- The local game server returned HTTP 200 for both QA pages, their entry
  modules, the preview and all six required L0 tile URLs.
- Edge returned its browser version through CDP. Edge and Chrome then
  terminated before QA navigation in the managed Windows environment.
  Chromium stderr recorded GPU-process access denied (`0xC0000022`) and
  an unusable GPU process. The CLI returned 1 and recorded the connection
  reset in JSON. No real shader run, rendered scene or PNG was verified.

## Limits

The shader sweep uses bounded geometry and a small render surface. It
checks shader assembly and linkage. The live scene sweep supplies frame
counters and screenshots for game rendering. The exact GLSL warnings depend
on the browser and graphics driver. Missing regional tile bakes fail their
scene checkpoints explicitly.

## Integration requests

Run the harness on the game host with the current Lisbon overlay and
country bake, using the Chromium GPU backend intended for release.

## Enum requests

None.

# Wave 4

W36 checks that Chromium can create a WebGL2 renderer before it runs either QA page.
The startup deadline covers the port file, WebSocket upgrade and first renderer,
with a 20-second budget plus bounded process cleanup. Edge and Chrome use the
same headless flags and receive the private profile path as one argument. An exit
event ends startup even when a descendant still holds the stderr pipe. Startup
failures return exit code 1 and write a JSON report with the startup phase,
Chromium stderr and any profile cleanup error.

The scene sweep creates a fresh game document for each location. The CLI uses a
960 × 540 viewport at device scale 1, high quality, 21 June 2026 at 15:00 local
civil time, zero clock scale, and `clear_nortada` weather. CDP installs a fixed
`Math.random` seed before the game loads. Procedural feature seeds still come
from the game data. Each location uses a fixed bearing and a camera position
resolved against completed terrain and collision. The probe advances streaming
with `step(1, 0)` in manual mode and checks that the destination land L0 is visible
with `stats().pending === 0` and an idle stream. Eight fixed simulation steps
warm the final view. The runner captures before running the stationary benchmark
and hides the game HUD in captures with a resolved camera.

The shader report and each scene's `selftest()`, frame counters, capture name,
console errors, and complete `__game.bench([pose, pose])` result are recorded
when available. CPU time and draw calls use the 61-frame benchmark medians.
GPU time sums the render plugin's active pass timer readings when each pass has
a completed GPU query. It is an estimate of GPU time across measured render
passes. An unavailable timer is reported as null. The report includes host CPU
utilization over the run and stores the most recent comparable metrics in
`<out>/last.json`. CPU and GPU increases over 20% and at least 1 ms are warnings.
Draw count increases over 10% and at least 10 calls are warnings. Benchmark
samples with streaming timeouts are excluded from baseline comparisons.

## Run

```powershell
node server/server.mjs --port 0 --host 127.0.0.1 --tiles data/tiles-v2
node tools/qa/run.mjs --base http://127.0.0.1:<printed-port>
node tools/qa/run.mjs --base http://127.0.0.1:<printed-port> --update-goldens
node --test test/qa/
```

`--browser <path>` selects Edge or Chrome. Reports and captures go to a
timestamped directory under `logs/qa` by default. `--out <path>` changes that
directory and the location of `last.json`. `--timeout <seconds>` sets the shader
deadline and scene progress timeout. It is independent of headless startup.

A passing update writes six `test/qa/goldens/<place>-high.png` images. Normal
runs with a baseline write a `<place>-diff.png` for each comparison. The
comparison weights luma and chroma and measures both the fraction of pixels
whose delta exceeds 12 and the mean delta. A regression fails the run when
that fraction exceeds 0.5% or the mean exceeds 3. Red marks changed pixels in
the diff. A missing golden is a warning and leaves the screenshot available
for review. A failed suite leaves existing baselines in place.

## Interfaces

```js
startBrowser(executable, { startupTimeout = 20_000 } = {})
// Promise<{ client: Cdp, close: () => Promise<void>, diagnostics: () => object }>
run(args) // Promise<number>, CLI exit code
runScenes(report) // Promise<void>, updates the scene page window.__qa
sceneState(game, requiredKey) // { frame, visibleL0, ready }
scenePerformance(scene) // { cpuMs: number | null, gpuMs: number | null, draws: number | null }
performanceWarnings(previous, current) // array of per-scene metric warnings
decodePng(bytes) // { width, height, rgba: Buffer }
encodePng({ width, height, rgba }) // Buffer
compareImages(expected, actual, tolerance = VISUAL_TOLERANCE)
// { ok, mismatchPixels, mismatchRatio, meanDelta, diff: { width, height, rgba } }
```

In capture mode, `window.__qa.capture` names the capture and
`window.__qa.resume(id)` acknowledges it. The scene report also includes
`current`, `phase` and `config`. Each scene records the required tile,
readiness elapsed time, resolved camera, benchmark, and raw render timings.

## Verification

Node v24.19.0 ran **18 QA tests** in **2.099 s**. The combined QA, engine, server,
render and sky run passed **102 tests** in **2.084 s** with no failures or skips.
Fixtures exercised early browser exit, six CDP capture acknowledgements,
post-capture error attribution, all five PNG filters, the golden update guard,
generated diff PNGs and warning-only performance comparisons. The landscape
fixture test follows the exported model catalogue so that it covers all entries
when the catalogue expands.

On 4 December 2026, the W36 loopback server listened on port 63275 with the
`data/tiles-v2` bake. All six destination requests returned HTTP 200 on the final
check and decoded successfully. Ribeira and Monsaraz returned 404 on an earlier
check while the local files were becoming available. The final readings were:

| Location | Tile key | Gzip bytes | Buildings |
|---|---|---:|---:|
| Camões | `0/0/-172/-207` | 103,626 | 759 |
| Rossio | `0/0/-171/-207` | 114,538 | 644 |
| Terreiro do Paço | `0/0/-171/-208` | 54,066 | 177 |
| Ribeira | `0/0/-79/319` | 101,737 | 565 |
| Monsaraz | `0/0/128/-266` | 29,367 | 138 |
| Funchal | `1/0/-20/-44` | 106,092 | 594 |

Before W36, both installed browsers opened CDP and the suite recorded
`ECONNRESET` after the GPU process failed. The final runner stopped in startup,
before page navigation, and reported Windows `0xC0000022`. Edge 158.0.4370.45
exited with status 1 in **7.13 s** at **72.6%** average host CPU utilization,
and Chrome 158.0.8127.108 exited with status 1 in **0.82 s** at **65.9%**.
Both returned their CDP browser version. Startup reports include the stderr
that shows Chromium's fatal GPU message.
[Edge report](../../tools/qa/.verification/final-edge/2026-12-04T15-03-44.396Z/report.json)
· [Chrome report](../../tools/qa/.verification/final-chrome/2026-12-04T15-04-40.385Z/report.json)

## Integration requests

- **QA host.** Run the full suite on Windows where Edge or Chrome can start an
  isolated WebGL2 target. The managed runner observed repeated GPU-process
  exits (signed code `-1073741790`) before it could navigate. The interactive
  Chrome capability was also unavailable to this session. Live shader
  diagnostics, the six screenshots, frame timings and real goldens remain
  unverified. The fixture PNGs are synthetic and live only in test temp
  directories. Generate the final baselines on the intended graphics backend.
- **Landscape.** The standalone landscape suite passed 9 of 10 tests.
  `test/landscape/index.js:126` consistently reports `MINHO/9` because its
  preview tile emits no entries for an expected model ID. Check the Minho
  preview fixture against the worker's current scatter rules.

## Enum requests

None.

## Wave 6

W54 starts Chrome or Edge with `--headless=new` and a fresh `ptqa-*` directory
under the canonical system temp path. On Windows this expands 8.3 aliases
before launch and tries the other local temp locations if the expanded path
would exceed Chromium's Windows limit. A Windows `UserDataDir` policy can
override the switch, so the launcher checks for that value in the machine and
current-user registry before launch using Windows PowerShell. It reads no
policy values. The profile argument is passed as one element without a shell.
Edge disables Startup Boost and its profile import features for this process.

The previous launcher passed this argv after the executable, with a different
random profile for each invocation:

```text
["--headless","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir=<TEMP>\\portugal-qa-<random>","--no-first-run","--no-default-browser-check","--disable-background-networking","--enable-logging=stderr","--mute-audio","about:blank"]
```

The default transport now uses Chromium's two inherited CDP pipes. The
optional `port` transport waits for a complete `DevToolsActivePort` in the
private profile and connects over loopback. The first page used for QA is
created through CDP. An exit code 0 before the first reply reports a probable
hand-off. The runner makes one isolated launch attempt. A single 20-second
startup budget covers preparation, CDP and the WebGL2 probe, with bounded
cleanup afterwards. The launcher drains stderr, stops the process it started
and removes only the verified temporary profile.

`report.json` records the exact executable and argv array, requested renderer,
transport, startup phase and elapsed time, exit status, browser version,
stderr and profile cleanup result. On success it records the user agent and
the actual WebGL2 vendor and renderer. The self-check prints the same argv,
the WebGL2 probe result or the failure reason, and exits 0 on PASS or 1 on FAIL.

### Interfaces and run

```js
findBrowser(explicit?) // Promise<string>
buildBrowserArgs(executable, profile, { transport = 'pipe', software = false, platform = process.platform } = {})
// string[] of browser switches
startBrowser(executable, { startupTimeout = 20_000, transport = 'pipe', software = false } = {})
// Promise<{ client: Cdp, close: () => Promise<void>, diagnostics: () => object }>
```

```powershell
node --test test/qa/
node tools/qa/browser-selfcheck.mjs
node tools/qa/browser-selfcheck.mjs --transport port --software
node tools/qa/run.mjs --base http://localhost:8080
```

Both CLIs accept `--browser <path>`, `--transport pipe|port` and `--software`.
The last switch asks ANGLE to use SwiftShader and is intended for trusted QA
pages. WebGL2 still requires Chromium's GPU process to start, even with a
software backend. `--timeout` on the full runner still controls page checks.

The isolation check follows the actual Windows profile lookup order and Edge
policy. The pipe framing and software switches follow Chromium's published
implementation and documentation.
[Chromium Windows profile lookup](https://chromium.googlesource.com/chromium/src/+/main/chrome/install_static/user_data_dir.cc)
· [Edge UserDataDir](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/userdatadir)
· [Chromium pipe handler](https://chromium.googlesource.com/chromium/src/+/main/content/browser/devtools/devtools_pipe_handler.cc)
· [SwiftShader](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md)

### Verification

- Node 24.19.0 passed **23 QA tests** in **9.17 s** while the broader suite
  was running, with zero failures or skips. The isolated timeout fixture
  returned in **2.74 s** against a **2.5 s** startup budget.
- The full test entry-point run finished in **179.74 s** with **1,087 passes,
  2 failures and 1 skip**. It enumerated the `test/` suite entry points once
  each. `node --test test/` could not resolve a root entry point, and default
  discovery was stopped in favor of explicitly selecting test suites over
  standalone scripts. The two failures were outside W54 ownership. The ground
  build p95 was **41.10 ms** against **30 ms** and the dense tile decode p95 was
  **20.891 ms** against **15 ms**. Both passed on targeted reruns at **18.47 ms**
  and **5.449 ms** respectively. A preliminary run failed the v3 Douro water
  elevation assertion, which passed in the full entry-point run. The skipped
  test requires Copernicus source TIFFs. See the [full test log](../../tools/qa/.verification/wave6-all-tests.txt).
- The fake executable exercised CDP version and target creation, a split UTF-8
  WebGL2 renderer string, graceful close, exit-zero detection in both transports,
  a hanging process, stderr capture and profile removal. The argument tests
  cover spaces, 8.3 aliases, the Windows path limit and the SwiftShader switches.
- The managed environment's native `realpath` expanded `UTILIZ~1` to
  `Utilizador`. On 4 December 2026 the full CLI against port 8080 reached
  Edge `158.0.4370.45` over the pipe in a private profile. It diagnosed
  `0xC0000022` during the WebGL2 phase after **6.98 s** at **48.8%** host CPU
  utilization and removed the profile. See the [startup report](../../tools/qa/.verification/wave6/2026-12-04T19-22-27.171Z/report.json).
- The Edge self-check and full CLI using `--transport port --software` also
  reached CDP and failed during the WebGL2 phase with the same Windows
  GPU-process access error. The CLI returned 1 after **12.90 s** of startup at
  **100.0%** host CPU utilization (rounded) and removed the private profile.
  See the [SwiftShader startup report](../../tools/qa/.verification/wave6-port-software/2026-12-04T19-26-10.664Z/report.json).
  WebGL2 rendering, scene screenshots, shader verdicts and real frame timings
  remain unverified in the browser in this environment.

### Integration requests

Run the browser self-check and full v3 QA run on the Windows game host outside
the Codex sandbox. A PASS should include the browser version, user agent and
WebGL2 renderer. Successful startup on that host and the cause of the original
exit-zero failure remain to be confirmed there.

### Enum requests

None.

## Wave 7

W62 makes the Windows QA browser lifetime follow its private `ptqa-*` profile.
Windows now defaults to CDP over an ephemeral IPv4 loopback port. The other
platforms still default to the CDP pipe. A clean launcher exit in port mode
leaves the bounded startup poll running. The runner accepts a complete
`DevToolsActivePort` from its freshly created profile and requires a CDP
version response and a successful WebGL2 probe. An exit zero without a CDP
reply still produces a probable hand-off diagnostic. Explicit pipe mode
requires the original process to carry the inherited pipe handles.

### Relaunch investigation

The host report shows a clean initial Edge exit from Git Bash and another Edge
process using the same QA profile. PowerShell produced a usable WebGL2 session
and exposed a shutdown failure. Wave 6 tied the CDP connection and profile
removal to the initial child's exit. That explains both the rejected
private-profile relaunch and the missing cleanup path for detached processes.

Chromium on Windows looks up its single-instance window by user-data
directory. It can notify the existing instance and exit. It also has an
explicit WMI relaunch path for legacy Softricity virtualization. Neither that
specific condition nor a Git Bash handle defect has been established on this
host. Edge documents that Startup Boost can restart processes in the
background. That policy description does not identify which internal Edge
branch produced the observation. Windows console inheritance, inherited file
handles and job membership are distinct mechanisms. A detached process or
a `windowsHide` setting alone cannot guarantee either handle inheritance
across a relaunch or job breakaway.

The launcher uses Node's direct process spawn with explicit standard handles,
hidden windows and no shell trampoline. It keeps `--headless=new`, the
separate profile, the preflight against `UserDataDir` policy and the Edge
`--disable-features` list for Startup Boost and first-run import. It adds
`--no-startup-window` so Chromium suppresses ordinary startup windows. QA
opens its first target over CDP. Port mode avoids any dependency on fd 3/4 in
the relaunched process. No job flags or system/browser policies are changed.

- Chromium's [Windows instance selection and relaunch](https://chromium.googlesource.com/chromium/src/+/lkgr/chrome/browser/process_singleton_win.cc), [startup window switch](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/ui/startup/startup_browser_creator.cc), and [DevTools pipe descriptors](https://chromium.googlesource.com/chromium/src/+/e972c575b9a075ab5dcadddf269d60bb23d4af35).
- Microsoft's [Edge Startup Boost policy](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/startupboostenabled), [process inheritance](https://learn.microsoft.com/en-us/windows/win32/procthread/inheritance), [job objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects), and [Win32_Process identity and parent timestamps](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-process).

### Shutdown and orphan cleanup

The Windows launcher checks that it can read Win32_Process before starting
Edge. Shutdown captures the browser tree for the run, attempts `Browser.close`
on the active session and enumerates through Windows PowerShell CIM again.
It selects the exact profile switch or a Crashpad database under that profile.
The tree includes browser children of verified parents with consistent
creation times. It stops parents before their descendants, rechecks identities
on the retained Windows process handles, and rescans to find late stragglers
even after the launcher exits. Two clear tables precede profile removal.
Removal checks the canonical directory and retries transient file locks.
Diagnostics now include the initial PID, whether a relaunch was accepted,
targeted PIDs, startup and cleanup time, and any cleanup failure.

`--cleanup-orphans` previews browser processes with a `ptqa-*` profile
directly under `%TEMP%`. It checks whole switch arguments, resolves the
canonical alias of that directory and skips profiles owned by a live QA
runner. In explicit `--yes` mode it
terminates the selected profiles' matching processes and verifies the result
against fresh process tables. It does not recursively kill descendants
without a matching profile switch or delete old orphan profile folders.
A PID that has been recycled as a live QA owner conservatively protects that
profile. A terminated runner may leave its profile for inspection.

### Interfaces and host verification

```js
findBrowser(explicit?, { edgeOnly = false } = {}) // Promise<string>
buildBrowserArgs(executable, profile, { platform = process.platform, transport, software = false } = {}) // string[]
startBrowser(executable, { startupTimeout = 20_000, transport, software = false } = {})
// Promise<{ client: Cdp, close: () => Promise<void>, diagnostics: () => object }>
findProfileProcesses(rows, profile, tracked = []) // ProcessRow[]
findOrphanCandidates(rows, tempDirs) // Array<ProcessRow & { profile: string }>
cleanupOrphans({ yes = false } = {}) // Promise<{ found, remaining }>
// ProcessRow = { pid, parentPid, name, created, commandLine }
// created is the decimal string of the Windows creation timestamp in ticks.
```

PowerShell on the Windows game host, from the repository root.

```powershell
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
node tools/qa/browser-selfcheck.mjs --transport port
node tools/qa/browser-selfcheck.mjs --transport port --software
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
& .\tools\qa\run-qa.bat
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
```

Git Bash on the same host, from the repository root. Start Node directly from
Bash for the original reproduction.

```bash
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
node tools/qa/browser-selfcheck.mjs --transport port
node tools/qa/browser-selfcheck.mjs --transport port --software
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
node tools/qa/run.mjs --base http://localhost:8080 --transport port --expect-manifest data/tiles-v4/manifest.json
node tools/qa/browser-selfcheck.mjs --cleanup-orphans
```

Each self-check should print PASS, the WebGL2 renderer and confirmation that
the private profile was removed. It prints a separate line when it accepts a
relaunch. The orphan scan should show zero matches on a clean host and no new
matches compared with the first scan when old runs are present. To remove
older processes after reviewing the dry run, rerun it with `--yes`. The BAT
checks Node 24 and Edge and pauses on a failure. The runner reads the v4
manifest and checks the primary server bake on port 8080. It writes
`report.json` and the captured PNG files under `logs/qa/<timestamp>/`.

These are the new opt-in commands for the three moved checks.

```powershell
node tools/qa/browser-checks/audio-native.mjs
node tools/qa/browser-checks/events.mjs data/tiles-v4
node tools/qa/browser-checks/profile-browser.mjs --base http://localhost:8080
```

### Verification

- Node 24.19.0 passed **29 QA tests** with zero skips, in **12.59 s**,
  using `node --test test/qa/ test/qa/windows-processes.test.js`.
  The fake port fixture published a private endpoint after its launcher
  exited and verified CDP shutdown and profile removal. Fake Windows
  tables cover process ancestry, recycled PIDs, late stragglers, exact
  path matching, active sessions, and preview versus confirmed cleanup.
  The manifest fixture verifies that a primary bake mismatch is reported
  before browser discovery.
- `node --test test/` returned `MODULE_NOT_FOUND` for the aggregate
  directory. A serial run with `node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'`
  executed the test tree in **362.48 s** with **1,376 passes, 27 failures
  and 1 skip**. None of the three relocated browser scripts were discovered.
  The failures were outside QA: 2 Centro, 13 Ilhas, 2 Lisboa and 9 Sul
  landmark checks, plus `test/workers/streaming.test.js`, which disappeared
  between discovery and execution. A focused rerun of `test/workers/` passed
  both checks in **0.57 s**. The landmark failures concern registry
  counts, a material test double, model lookup, reference heights or
  material budgets. The skip requires the absent Copernicus source TIFFs.
- `--find-edge` found the installed Edge. The actual loopback status response
  matched the local v4 manifest timestamp. The managed Windows session
  rejected the read-only Win32_Process scan with access denied
  (`0x80041003`). No browser was started. Live Edge relaunch and teardown,
  host process termination, the BAT's browser flow, and real screenshots
  remain host checks.

### Integration requests

- Run the PowerShell and Git Bash verification above on the Windows host
  and record the renderer, shutdown time and orphan scan. The Edge-internal
  trigger for the observed relaunch is unconfirmed.
- Update the examples in `client/audio/NOTES.md`, `client/events/NOTES.md`
  and `client/engine/NOTES.md` to the new commands above. Those module
  notes and the historical Wave 6 findings are outside W62's writable paths.

### Enum requests

None.
