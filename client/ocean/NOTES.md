# W11 — Atlantic ocean

The ocean plugin ports the web-suitable parts of the owner's water renderer from an earlier private project into three.js r170. One camera-following WebGL2 surface covers the shore and the horizon. Streamed tile data controls where it draws, how quickly the seabed drops away, and how the waves break. The default Atlantic spectrum travels from the northwest and has four dominant periods between 10.8 and 13.8 seconds. The wind drives cap coverage, cap drift and short surface normals. Regional weights calm and tint the Tagus and Douro, strengthen the swell offshore of Praia do Norte, and deepen the blue palette in Madeira and all three Azores zones.

## Run

```powershell
node --test test/ocean/
node --test --test-concurrency=1 test/engine/ test/ground/ test/ocean/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

- Open `http://localhost:8080/ocean/preview.html` for the synthetic cliff, beach and harbour wall. Drag to orbit and scroll to zoom. The controls set swell, wind, palette and quality, and can dive or inject a ripple.
- Add `?tiles=1` for the Tagus preview using up to 25 baked L0 tiles. A missing slice falls back to the synthetic coast. The scene uses the pinned three.js import map.
- Add `?selftest=1` (or `?tiles=1&selftest=1`) to render one frame at each quality and two underwater frames, then report `SELFTEST OK` or the error in the browser console and status line.

## Public interfaces

```js
// client/ocean/plugin.js
export default {
  id: 'ocean', order: 20,
  async init(ctx),                  // Promise<void>
  onTileAdded(key, group, payload), // void
  onTileRemoved(key),              // void
  update(dt, ctx),                 // void, dt in seconds
  selftest(),                      // boolean
  dispose(),                       // void
}
createOcean(ctx, skyChunks = null)
// -> { addTile(key, group, payload), removeTile(key), update(dt, ctx), check(), dispose() }

// ctx.services.ocean
sampleSurface(east, north)                          // number | null, current zone, absolute height
isUnderwater()                                      // boolean, current view camera
setSwell(metres = null)                              // void, nominal offshore Hs in [0,13], null uses wind
setPreset(name = 'auto')                             // void, auto | atlantic | estuary | nazare | islands
setTide(metres = 0)                                  // void, visual offset in [-3,3] metres from mean sea level
addRipple(east, north, strength = 0.17, radius = 0.60) // boolean, current zone, metres

// client/ocean/build.js, worker-safe
build(tile, opts = {}) // {} for unavailable landcover, otherwise { data: {kind, n?, cells?, marine?} }
filterLegacyWater(meshes, data, size) // MeshBuffers[], filters triangles, preserves source buffers
lowerSeaFloor(positions, data, size)  // Float32Array, original array if no lowering was necessary
```

W26 sends `build().data` as `payload.plugins.ocean`. The plugin also accepts W26's `sea: true` payload. Tile `kind` is 1 (dry), 2 (all marine) or 3 (field). The packed RGBA8 cells run west to east and south to north. R marks marine occupancy, G encodes the square root of the magnitude of the signed shore distance divided by 512 m, B encodes adjacent shore slope divided by two, and A marks beach. R determines the sign of G. The worker uses separable Euclidean distance transforms and subtracts half a cell to approximate the land/water boundary. It identifies beaches from `LC.SAND` or a rasterized `AREA.BEACH`, including holes. Local OSM estuary extents and an elevation gate admit low-lying `LC.WATER` cells in the Tagus and Douro. Tagged L0 pools are excluded.

The atlas keeps up to 256 RGBA8 pages and 32×32 tile lookup slots per level. It prioritizes mixed marine fields and uploads only changed pages after initialization. The renderer selects the finest available covering level, recovers shore distance across neighbouring tile edges, and uses the same surface on each side of a tile boundary. Completely dry low tiles and all-sea tiles use lookup entries only. Missing coverage defaults to open sea.

The depth proxy uses `clamp(shore × grade + 36 × smoothstep(62,340,shore), 0.04,65)` in metres. Grade is `clamp((0.055 + 0.55 × landSlope) × (1 − 0.66 × beach), 0.028,0.65)`. The slope comes from finite changes on the land side of the nearest shoreline. This gives gentle sand bars and faster drop-offs beside cliffs. It drives Beer–Lambert tint, shoaling, breaking and the submerged terrain rendering. Negative terrain already deeper than the proxy is kept. Wetland edges, harbour basins and submarine canyons have no measured bottoms in this model.

## Source mapping

| Earlier private project source | Port |
|---|---|
| `water.gdshader` | `shaders.js` combines band-limited Gerstner displacement, analytic normal detail, Fresnel reflection, depth tint, sun glitter and foam in a single surface material. `waves.js` holds the deterministic CPU spectrum and vertical sampler. `capture.js` supplies the scene reflection. |
| `surf_spectrum.gdshaderinc` | `waves.js` and the surface vertex shader use the gravity dispersion relationship offshore and a depth-limited, shore-following analytic carrier in the surf zone. |
| `surf_beach.gdshaderinc` | `build.js` derives a beach weight from landcover and vector areas. `atlas.js` supplies it across tile edges. |
| `common.gdshaderinc` | The coast atlas replaces the near height/distance map. The surface shader uses shoaling, a shallow crest limit, a moving wash band, procedural detail and the shared Portuguese sky uniforms and shader chunks. |
| `foam_pattern.gdshaderinc` | `pattern.js` bakes a seamless cellular priority map from seeded points. `foamMask` turns coverage into lace and uses the average for undersampled footprints. High and ultra use two rotated scales. |
| `surf_foam_process.gdshader` and `surf_foam_draw.gdshader` | The fragment shader drives density by breaking phase, coast, wash and wind. Patterns drift and blend into the ocean material. |
| `surf_foam_volume_process.gdshader` and `surf_foam_volume_draw.gdshader` | The near crest's lift and denser lit foam provide an analytic approximation of whitewater volume in the surface pass. |
| `surf_spray_process.gdshader`, `surf_spray_draw.gdshader`, and `surf_particles.gdshaderinc` | GPU points release from the same analytic breaking phase. They rise, travel shoreward, drift with wind and fade as grainy droplets. The high and ultra presets enable this pass. |
| `surf_lip_ribbon.gdshader` | Near vertices lean toward land along the shore-distance gradient and get a foam boost. This approximates the silhouette and thrown lip with the connected grid. |
| `ripple_sim.gdshader` | A fixed-size set of up to 12 analytic impulses adds radial displacement, normals and fading foam. |
| `splash_crown.gdshader` | Strong impulses add a transient bright crown around the expanding crest using the same foam palette. |
| `underwater.gdshader` | `capture.js` gathers a depth texture. The overlay reconstructs the eye ray and scene distance, splits the lens around the sampled waterline, and adds underwater scattering and light shafts. |
| `scripts/world/water.gd` | `plugin.js`, `grid.js`, `waves.js` and `capture.js` own grid following, phase anchoring, surface probes, in-water detection, ripple injection and reflected camera state. |
| `scripts/world/ocean_fft.gd` and `scripts/world/surf_sim.gd` | The browser uses the analytic spectrum and shore carrier in place of compute dispatch, FFT textures, shallow-water grids and compute readbacks. |
| `scripts/world/surf_foam.gd` and `scripts/world/surf_lip.gd` | The surface and spray shaders replace emission pools and CPU ribbon updates with fixed render populations and coast-aligned displacement. |
| `scripts/game/tides.gd` and `scripts/game/underwater.gd` | The plugin exposes an optional tide offset and toggles the underwater pass from the camera's sampled waterline. The port contains no tide prediction calendar. |

| Godot built-in | Three.js r170 equivalent |
|---|---|
| `TIME` / `g_time`, `DELTA` | Engine `ctx.uniforms.uTime` in seconds and plugin `update(dt, ctx)`; the CPU also supplies phase-reduced offsets. |
| `VERTEX`, `MODEL_MATRIX`, `VIEW_MATRIX`, `POSITION` | `position`, `modelMatrix`, `viewMatrix`, `projectionMatrix` and `gl_Position`. Three.js world axes are east/up/south. |
| `NORMAL`, `CAMERA_POSITION_WORLD`, `VIEW` | Analytic world normal with interpolated slopes, built-in `cameraPosition`, and an explicit normalized eye vector. |
| `SCREEN_TEXTURE` / `hint_screen_texture`, `SCREEN_UV` | Explicit reflected scene texture and mirror-projected UVs for planar reflections. Shallow transmission uses procedural attenuation. The underwater overlay takes fullscreen UVs from its quad. |
| `DEPTH_TEXTURE` / `hint_depth_texture`, `INV_PROJECTION_MATRIX`, `INV_VIEW_MATRIX` | `DepthTexture`, projection inverse and camera world matrix. Both regular and logarithmic depth paths reconstruct view distances. |
| `ALBEDO`, `ALPHA`, `ROUGHNESS`, `EMISSION`, `LIGHT` | The shader combines linear radiance, coverage, Fresnel roughness and shared sunlight explicitly. r170's tone mapping and colour-space chunks handle output. |
| `GLOBAL uniform`, `source_color`, `SubViewport` | Shared `ctx.uniforms` values, explicit linear colour values and `WebGLRenderTarget` passes. |
| `TRANSFORM`, `CUSTOM`, `COLOR`, `VELOCITY`, `INDEX` for particles | Static `THREE.Points` positions, procedural seeds, varyings, analytic velocity, point size and sprite coordinates. |

## Validation and cost

- Node v24.19.0 passed all 12 W11 tests. The serial integration suite passed 53/53 on one run with a W06 p95 of 23.91 ms. A later serial run passed 52/53, with the existing W06 30 ms timing assertion at 33.77 ms p95. The isolated W06 timing rerun measured 31.82 ms p95. The first parallel run measured 36.52 ms p95. The W06 timing test exercises its own synthetic tile builders, independently of W11.
- Tests cover signed distance magnitude against a brute-force reference, mask priority, negative coordinates, tile boundaries, pool exclusion, synthetic depth, legacy mesh restoration, phase stability, all four grids, plugin disposal and an actual Lisbon worker payload and transferable.
- Isolated Node measurements used 30 warm-ups and 100 timed builds. Terrain-backed Lisbon tile `(0,0,-178,-210)` had 12,560 marine cells and produced a 65,536-byte field in 2.852 ms median, 3.873 ms p95 and 4.446 ms maximum. A mixed 4 m synthetic tile with 8,888 marine cells took 2.648 ms median, 3.403 ms p95 and 3.730 ms maximum. The timings cover worker computation only.
- An EGL harness compiled and linked 20 GLSL ES 3.00 programs in native ANGLE on an RTX 5080. It covered the four quality presets with both depth modes and with/without the W12 chunks, plus both depth modes for spray and the underwater overlay. The harness emulated the r170 shader prefix and log-depth chunks and used identity tone and display transforms. W09 served the preview, its checked modules and the Lisbon tile over loopback with HTTP 200.
- Browser rendering and the visual self-test remain unexecuted in this workspace. The 1440p frame-time target, reflection refresh appearance and the transition at the animated waterline still need browser measurement and inspection.

| Quality | Vertices | Triangles | Grid bytes | Planar refresh | Spray points |
|---|---:|---:|---:|---|---:|
| Low | 5,641 | 11,184 | 224,464 | Sky reflection | 0 |
| Medium | 10,689 | 21,248 | 426,000 | Sky reflection | 0 |
| High | 16,561 | 32,960 | 660,496 | 34% resolution every third update | 729 |
| Ultra | 23,713 | 47,232 | 946,192 | 50% resolution every second update | 1,521 |

The planar target is capped at 960×600 and is drawn near the coast from above the datum. The underwater pass uses a separate reduced-size depth capture when the eye nears or passes the waterline. These passes skip shadow-map updates and restore renderer state after nested draws. The atlas allocates 16 MiB for the page texture and 16 KiB for tile lookup, plus matching CPU backing.

## Limits and integration

- Depth, tide, shore refraction and Nazaré focusing are rendering approximations. The Nazaré focus is a smooth regional multiplier offshore of the OSM beach and does not solve wave propagation through the canyon. Tide changes the visual datum within the fixed wet mask. The surf normally breaks on the wet side of the mapped shoreline.
- Detail depends on the loaded landcover level and weather inputs. Coarse shorelines inherit the baked raster resolution, and cross-tile distance uses neighbouring edge samples as an approximation. Nearshore position can shift when a finer classification replaces a parent. Unknown regions default to sea until tiles arrive. Low pools near tidal channels rely on the L0 area exclusion.
- The surface probe evaluates analytic vertical waves. Horizontal Gerstner offsets, sub-grid ripples and the spray crest are visual details. Swimming, boat buoyancy, tide calendars and hydrodynamic wakes need gameplay callers. The optional service is ready for calls.
- The checked W26 worker splits W06 sea and inland water and hides only the legacy sea batch while this plugin is active. W11 matches the visible W06 mesh to its payload buffer to lower sea-floor render vertices and filter tidal triangles. Collision and terrain sampling retain the original elevations. No engine or ground patch is required with that adapter.

## Research sources

- Portuguese mainland buoy observations informed the Atlantic regime. The brief's 10–14 s band specifies the long swell used here. [Long-term significant wave heights](https://doi.org/10.1016/j.apor.2025.104546), [deep-water wave steepness and direction](https://doi.org/10.1016/j.oceaneng.2021.109548)
- Instituto Hidrográfico research informed the location and amplification of the Nazaré focus. Local OSM relation 6150268, Praia do Norte, in `data/features/0/-10_-1.ndjson.gz` anchors it. Its representative boundary point is `(-81742.76, -4995.00)` in PT-TM06. [How the Nazaré wave forms](https://www.hidrografico.pt/infoteca/areas-tecnico-cientificas/oceanografia/onda-da-nazare-como-se-forma1/), [MONICAN wave observations](https://monican.hidrografico.pt/index/en)
- Tagus research informed the artistic sheltered and turbid presets. Local OSM records `-1416436` (Gargalo do Tejo) and `-21295642` (Estuário do Rio Douro) place the tidal areas. [Tagus mouth wave and current interactions](https://doi.org/10.1016/j.ocemod.2022.102035), [cohesive-sediment measurements and modelling](https://researchportal.ulisboa.pt/en/publications/modelling-of-cohesive-sediment-dynamics-in-tidal-estuarine-system/)
- The distance field uses a separable lower envelope of parabolas. [Felzenszwalb and Huttenlocher, Distance Transforms of Sampled Functions](https://cs.brown.edu/people/pfelzens/papers/dt-final.pdf)
- The offshore Gerstner waves use bounded steepness and analytic slopes. [Finch, Effective Water Simulation from Physical Models](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models)
- Oblique clipping and the r170 renderer interfaces inform the planar pass and shader integration. [Lengyel, Oblique View Frustum Depth Projection and Clipping](https://terathon.com/lengyel/Lengyel-Oblique.pdf), [r170 planar reflection example](https://github.com/mrdoob/three.js/blob/r170/examples/jsm/objects/Reflector.js), [r170 shader preamble](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLProgram.js)

## Enum requests

None.

## Wave 5

The offshore spectrum continues to propagate from the northwest. Near the coast, the
carrier follows contours of the streamed signed shore distance. Its wavelength shortens
in shallow water, with a steep crest, a depth limit and a band of breaking foam that
trails the crest. The dry-side sand shader uses the same phase to advance and drain a
thin sheet of whitewater. The preceding run-up limit controls a darker, smoother wet-sand
band. The plugin attaches the shader to L0 sand and terrain materials through their
existing compile hooks. The shader runs in the existing ground draws. On rocky shores,
terrain slope and mapped rock influence the density of toe foam and the height of
breaker spray. High and ultra reuse the existing fixed GPU point grids.

The national bake's landcover and terrain supply the marine mask, shoreline and slope.
The existing atlas size and RGBA8 layout are preserved. In the red channel, 0 is dry,
255 is exposed water, 248 is mapped estuarine water and 240 is sheltered water. Blue
retains the slope with a floor for mapped rock, and alpha retains the beach mask. Old
0/255 ocean fields and missing open-sea tiles remain valid. The worker publishes
`data.beach` for FIELD tiles containing sand. The original tile codec is used throughout.

The south Algarve fades to greener water with 34% of the exposed swell. The Tejo,
Douro, Sado and Ria Formosa combine mapped tidal polygons and geographic fallbacks,
with sediment-coloured water, stronger attenuation and weaker wave detail. Baked
`AREA.MARINA` footprints and hand-traced commercial harbour interiors at Leixões,
Sines, Funchal and Ponta Delgada attenuate swell to 2.5% and largely suppress
short-wave detail and whitecaps. Madeira and the Azores use deeper blue water, with
dark substrate and a high-contrast wash at rocky shores. The existing sun, fog, cloud
shadow and sky-reflection inputs remain the light sources.

The ocean reads W12's interpolated wind, rain and storm intensity from
`services.weather.getState()`. A seasonal envelope enables up to 8.5 m of additional
nominal offshore swell near Praia do Norte in winter storm conditions. The focus is
local to the north side of the São Miguel headland. The default visual tide uses a
12.4206-hour cycle with an artistic amplitude of 0.9 m, advanced by the simulation date.
These changes affect the rendering and the visual surface probe.

### Interfaces

```js
// plugin.js keeps the Wave 2 plugin interface and existing services.
ctx.services.ocean.setSwell(metres = null) // void, manual base swell in [0, 13] or weather
ctx.services.ocean.setPreset(name = 'auto') // void, also accepts 'algarve'
ctx.services.ocean.setTide(metres = 0) // void, [-3, 3]; null resumes the visual tide
ctx.services.ocean.sampleSurface(east, north) // number | null, absolute metres

// waves.js
seaWeather(state, wind, date, swellOverride) // { swell, focus }
visualTide(date) // number, absolute offset in metres
localSwell(swell, focus, nazare, algarve, shelter) // number, nominal offshore metres
shorePhase(east, south, shore, time, period = SURF_PERIOD) // number, radians

// regions.js
seaWeights(zone, east, north, preset = -1) // { estuary, nazare, islands, algarve }

// build.js
build(tile, opts = {}) // {} or { data: {kind, n?, cells?, marine?, beach?} }
```

### Run

```powershell
node --test test/ocean/
node --test --test-concurrency=1 test/ocean/ test/ground/ test/engine/ test/sky/ test/render/ test/server/
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --benchmark
node client/ocean/tools/browser.mjs
```

The browser runner starts a loopback server on an ephemeral port with `data/tiles-v2`.
It launches through `tools/qa/browser.mjs`, compares the workspace with commit
`0b8c4abc78445b2b65a7b7050c2a8d4e6605a23f`, and writes PNGs and a JSON report below
`client/ocean/tools/.wave5-captures-*` after browser startup. It closes the browser and
its isolated profile on exit. Use `--browser <absolute executable path>` to select
an installed browser. With a separately running national game server, the preview
supports `/client/ocean/preview.html?site=cascais|nazare|piedade|tagus`, with one site
value at a time. Add `&selftest=1` for the four-quality draw and underwater checks.
The URL without a site uses the synthetic preview.

### Verification

- Node 24.19.0 passed 23 ocean tests in 0.359 s and 130 serial ocean, ground, engine,
  sky, render and server tests in 3.415 s. Both runs had zero failures and zero skips.
  The national probes cover Cascais marina and bay, Leixões, Funchal, the Douro, the
  Sado and Ria Formosa. The tests also check weather transitions, the seasonal focus,
  shoreward propagation, bounded breaker height, tide, material restoration and
  compatibility with the worker's geometry restoration.
- The game server returned HTTP 200 for the preview and four checked modules. The
  25-tile requests found 13 baked L0 tiles at Cascais, 10 at Nazaré and 14 at Piedade.
  The corresponding 12, 15 and 11 HTTP 404 responses supplied open sea.
- Native ANGLE compiled and linked 21 GLSL ES 3.00 program variants. This covered all
  four surface qualities with and without W12 chunks and logarithmic depth, both depth
  modes for spray and the underwater overlay, and the composed terrain, sky and swash
  shader. The harness emulates the r170 shader prefix and log-depth interface.
- Both Edge and Chrome reached DevTools in their isolated profiles. Windows rejected
  GPU process startup with `0xC0000022`. Profile cleanup completed. The integrated
  browser shader run, visual inspection, PNGs and full-scene WebGL GPU timings remain
  unverified.

The offscreen ANGLE/D3D11 test measured the **ocean surface and active spray** against
the baseline commit using the real tile atlases, the preview's fixed cameras, a depth
buffer and the high preset at 2560×1440. Each case used 48 warm-up draws and 90
non-disjoint GPU timer queries on the RTX 5080. Readback confirmed that water drew in
each case. The native test uses the same ocean GLSL with a reduced r170 preamble and
identity colour output. Terrain and swash draws, scene reflections, sky passes and
browser overhead are outside this timing. The CPU column measures the warmed
`createOcean().update()` call in Node with Three.js interface stand-ins, pre-admitted
tiles and a stationary camera. It is the median of 15 batches of 10,000 calls.

| Site and preview time (UTC) | W12 regime | GPU median before → after | GPU p95 before → after | Node update median before → after |
|---|---|---:|---:|---:|
| Cascais, 2026-06-14 13:30 | Clear nortada | 0.106 → 0.101 ms | 0.129 → 0.106 ms | 2.122 → 1.383 µs |
| Praia do Norte, 2026-01-16 13:30 | Storm | 0.094 → 0.081 ms | 0.095 → 0.087 ms | 1.989 → 1.238 µs |
| Ponta da Piedade, 2026-06-14 13:30 | Clear nortada | 0.087 → 0.078 ms | 0.090 → 0.079 ms | 2.136 → 1.417 µs |

### Sources and limits

- Buoy observations and simulations informed the energetic west coast and calmer
  Algarve multiplier. The palette is an artistic choice. [Portuguese mainland buoy
  series](https://doi.org/10.1016/j.apor.2025.104546),
  [southern Iberian wave model](https://www.mdpi.com/2077-1312/13/12/2246).
- The Praia do Norte focus approximates canyon refraction during west and northwest
  swell. Its gain is artistic and its geographic anchor is OSM Praia do Norte relation
  6150268. [Instituto Hidrográfico](https://www.hidrografico.pt/infoteca/areas-tecnico-cientificas/oceanografia/onda-da-nazare-como-se-forma1/),
  [Norte beach monitoring](https://researchportal.ulisboa.pt/en/publications/understanding-the-coastal-variability-at-norte-beach-portugal/).
- Water class and attenuation take their cues from tidal circulation and sediment
  studies. The Tejo, Douro, Sado and Ria Formosa use local OSM relations 1416436,
  21295642, 17739670 and 17744685 when present in L0. [Tejo](https://doi.org/10.1016/j.ecss.2014.09.017),
  [Douro](https://www.mdpi.com/2673-964X/1/1/4), [Sado](https://www.nature.com/articles/s41598-021-02603-6),
  [Ria Formosa](https://arxiv.org/abs/2204.03486).
- Breakwater geometry informs the shelter treatment and the island substrate follows
  field descriptions of volcanic cliffs and their shelves. [Leixões wave diffraction
  study](https://doi.org/10.1080/23249676.2013.831590),
  [Madeira shelf survey](https://www.hidrografico.pt/documents/2313/Actas_7JEH_2022.pdf#page=202),
  [Terceira shelf survey](https://doi.org/10.1002/2014GC005248).
- The depth that limits breaking is a shoreline-and-terrain proxy. The low-tide
  shoreline is constrained by the baked mask, and the fixed tidal phase serves as
  animation. [Depth-limited shoaling and breaking](https://www.txdot.gov/manuals/des/hyd/chapter-15--coastal-hydraulic-design/section-4--waves---currents/waves.html),
  [NOAA M2 constituent](https://tidesandcurrents.noaa.gov/publications/Tidal_Analysis_and_Predictions.pdf#page=103).
- Harbour coverage depends on mapped marina areas or the four hand-traced port
  masks. Outside these areas the atlas uses its ordinary coastal classification.
  Inlets and beaches inherit the resolution of the loaded tile.

Map data © OpenStreetMap contributors, ODbL. Terrain uses Copernicus DEM GLO-30.

### Integration requests

Run the isolated browser capture on the game host with working Chromium WebGL2
to verify the visual result and full-scene GPU cost at the three reference cameras.

### Enum requests

None.

## Wave 6

The tidal portions of the Douro and Tagus now use the same pigment, Fresnel,
normal, reflection, glitter and aerial-perspective calculation as inland
water. The optical Douro plume fades seaward of the estuary mouth. A geographic
region covers the north bank of the Tagus by Cais do Sodré. The ocean supplies
its occupancy uniforms to the ground material. Ground water yields to marine
coverage per fragment, so the 2.849 m baked Douro polygon can no longer cover
the marine cells underneath it. Terrain lowering and swash material restoration
keep their existing tile lifecycle.

`ctx.services.ocean.getSwell(zone, e, n) → { height, period }` returns
significant wave height in metres and the strongest period in seconds (12.4 s).
It takes combined variance from the eight-component spectrum and shallow-water
carrier, with the current weather, regional exposure, shelter and shoaling.
Height is zero on known dry cells. A query outside the active atlas gets the
regional offshore estimate from current weather. Tide, ripples and renderer
quality do not influence this snapshot. Audio already calls the service.

The atmosphere helper initializes identity transport and fallback fog, updates
them only when the injected LUT path is active, then computes and returns a
single colour. Both W12 and standalone shader variants remain available. Native
ANGLE linked all 23 variants in the smoke harness. Chromium GPU startup was
blocked by `0xC0000022`, so the integrated driver's X4000 log and visible seams
still need the browser check. The numerical and camera details are in
[ground Wave 6](../ground/NOTES.md#wave-6).

```powershell
node --test --test-concurrency=1 test/ground/ test/ocean/
node client/ground/water-probe.mjs
node client/ocean/tools/shader-smoke.mjs
```

### Integration requests

Use the High manual cameras in the ground notes for the Douro and Tagus shoreline
check and watch the integrated shader log. Outside the geographic tidal models,
the existing sea palette and planar near-shore reflection still apply.

### Enum requests

None.

## Wave 7

The Atlantic surface uses a single indexed mesh from the near coast to the
horizontal sightline. The outer ring shares every finite grid edge and projects
its outer vertices with homogeneous `w = 0`. It retains the plane's perspective
interpolation and samples the same Fresnel, sky-view LUT, regional pigments and
aerial transport as the regular rings. The mesh remains flat in the project
coordinate system. Local marine fog now derives its colour from the reflected
sky direction and ambient light. Planar capture blends in over the close scene
reflection, with smooth distance, texture-edge and grazing-angle weights.

Breaking waves require a clear path along the wetward shore normal, or within
45° of it. Five samples test 24–750 m of fetch across the streamed atlas. Sand
swash also checks the first 8 m on the wet side. Tidal or harbour occupancy
blocks the crest, lip, whitewater, beach swash and spray. The ocean continues
to render subdued wave motion in tidal reaches. A calm wave's audio snapshot
and sampled surface use the same exposure gate as the breaking carrier.
Deliberate splash impulses still produce short-lived local foam.

The W49 coastline extraction provides the directed mouth and barrier geometry
used to check the regional masks. Its W49 ways are source features, while
PTT1 v3/v4 supplies the raster `LC.SEA`/`LC.WATER` distinction and clipped
`AREA.WATER`/`AREA.MARINA` polygons. Exact tidal area IDs take precedence over
the geographic fallbacks. For example, the Douro estuary `-21295642` is bounded
by the mouth ways `1330390367`–`1330390369`. The two Ria de Aveiro relations
`-4008240` and `-3970961` complement the inlet ways `1329936129` and
`560811824`. `-17744685` covers the mapped Ria Formosa channels. The Tagus
fallback starts at Belém. Reservoir polygons and pools retain their ground
water materials. Optical plumes use their existing separate blend bounds, so
water can carry the Douro tint outside the area where breaking waves are blocked.

### Interfaces and commands

```js
makeGrid({ cells, step }, reach = 8192) // { positions: Float32Array, spacing: Float32Array, indices: Uint32Array }
atlas.sample(east, north, crossEdges = true) // { wet, shore, slope, beach, shelter, tidal, size, local }
surfExposure(east, north, coast, sample) // 0 | 1, atlas.sample-compatible sampler
swellSnapshot(swell, estuary, shore = 512, slope = 0.12, beach = 0, exposure = 1) // { height, period }
verticalWave(east, north, time, options = {}) // options.exposure defaults to 1
ctx.services.ocean.getSwell(zone, east, north) // { height, period }, existing signature
```

```powershell
node --test --test-concurrency=1 test/ocean/ test/ground/
node client/ocean/tools/foz-probe.mjs
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --wave7
```

### Foz diagnosis

The High camera was at `(41.1490, -8.6760)`, 40 m above mean sea level,
looking west with pitch −0.07 rad. The 4 December 2026 run used Clear Nortada
and a 67° vertical FOV. The due-west v4 sample starts on L0 `SAND` at 3.05 m
and reaches `SEA` in the same tile at 50 m. The existing submerged terrain
adjustment takes the High L0 terrain to −1.03 m there, −10.80 m at 100 m and
−65 m at 500 m. The offshore edge of the last present tile on that ray is
507 m for L0, 1,531 m for L1, 3,579 m for L2 and 19,963 m for L3. Selected
levels beyond those edges supply open-sea occupancy. The legacy `gnd.water`
SEA batches and `fallback.sea` planes are hidden in the integrated adapter.
The due-west tiles sampled have no separate water polygons.

The old High grid's connected rings reached 204.8 km on each axis. There was
no separate skirt and the 125 km camera far plane truncated the central ray.
Thus the old near and far water on that ray both used `ocean.surface`. The
old distant surface mixed towards the constant terrain fog colour. At
17:30, past the 2.4 km planar reflection fade, the reflection also approached
that colour at grazing incidence. This accounts for a bright offshore base
colour in the numerical probe. The abrupt boundary of the reported dark
rectangle remains unlocated in browser pixels. The finite clip and the
change from scene reflection to a constant horizon colour were the relevant
rendering boundaries on the measured ray.

The new High finite grid ends at 12.8 km, with the projective ring continuing
along the same sea plane. The following values come from the repeatable CPU
reference using flat normals, a directional single-scattering sky, terrain
weather inputs and pre-tone-map linear HDR. They exclude dynamic planar
captures, clouds and exposure. Reflection is already Fresnel-weighted. The
logged air term and final colour in the script use a single-scattering
column over the ray distance.

| Time | Offshore range | Fresnel | Reflection Y before → after | Fog weight | Output Y before → after |
|---|---:|---:|---:|---:|---:|
| 15:00 | 400 m | 0.60508 | 0.39820 → 0.26184 | 0.00691 | 0.42114 → 0.28455 |
| 15:00 | 12,799 m | 0.98501 | 0.64260 → 0.54037 | 0.19821 | 0.66404 → 0.55535 |
| 15:00 | 125 km | 0.99846 | 0.65136 → 0.54707 | 0.88438 | 0.66486 → 0.47753 |
| 17:30 | 400 m | 0.60704 | 0.12646 → 0.01208 | 0.00691 | 0.13339 → 0.01924 |
| 17:30 | 12,799 m | 0.98510 | 0.20885 → 0.02269 | 0.19816 | 0.17980 → 0.02115 |
| 17:30 | 125 km | 0.99847 | 0.21169 → 0.02264 | 0.88432 | 0.19246 → 0.02716 |

### GPU measurement and limits

At 2560×1440, native ANGLE/D3D11 on an RTX 5080 drew two calls in both versions
at the Foz (water and potential spray). The four quality presets still use one
water draw. High went from 32,960 to 23,360 surface triangles. The fixture
loaded 16 v4 L0 tiles around the camera, with nine sea fallbacks. It used the
matching r170 standard-depth convention, active sky and aerial shader paths
with constant representative LUT samples, and 90 non-disjoint GPU timer
queries per case after 48 warm-up draws. Timings cover surface and spray.
Scene captures, terrain, sky rendering and browser overhead are outside
the fixture. The machine was running other wave workers.

| Time | Median before → after | p95 before → after |
|---|---:|---:|
| 15:00 | 0.103 → 0.197 ms | 0.108 → 0.204 ms |
| 17:30 | 0.103 → 0.197 ms | 0.105 → 0.451 ms |

At both hours the matching pixels just inside and outside the ring were
within one 8-bit RGB count of the same shader on a finite continuation.
The native readback also detected sea in the pixel immediately below the
horizon. At noon and dusk, the Node test compares the finite and homogeneous
forms at the same positions and samples two metres across the ring.

The final focused Node 24.19.0 run passed 67/67 tests in 1.72 s, including the
synthetic open coast, river, estuary, lagoon and reservoir cases and seven
v4 coastal fetch probes. Native ANGLE linked all 23 shader variants. The
full Node run used the 57 `node:test` entry points under `test/` because
`node --test test/` could not resolve the directory on this Windows host.
It took 521.94 s and yielded 1,277 passes, 16 failures in the Centro,
Ilhas, Lisboa and Sul landmark suites, and one skip for absent source
Copernicus TIFFs. The landmark failures concern registry counts and 12
missing Ilhas model entries in the in-progress workspace. All W60 tests
passed in the full run.

Fetch is a local exposure approximation. Its absolute distances and hard
area veto are tuned for coastal breakers, and the landcover resolution
limits the visibility of narrow barriers. Unknown offshore tiles retain
the open-sea default. The atlas layout and PTT1 bytes are unchanged.
The Windows sandbox ended the Edge browser process with `0xC0000022`. Its
process scan got `Access denied` and the isolated temporary profile
`ptqa-KkWlpa` remained on disk after the sandbox rejected its cleanup.
Integrated screenshots and the exact appearance of the transition still
need visual validation.

### Integration requests

Replay in the integrated v4 client at `/client/?manual=1` on a host with
working Chromium WebGL2. Select High, Clear Nortada, FOV 67°, date
`2026-12-04` and time scale 0. Use `__game.teleport(lat, lon)`. Advance
`__game.step(6, 1/60)` with a brief wall-clock pause between batches until the
destination's L0 loads and `player.spawning` is false. Use fly mode at the
camera height listed below. If terrain snapping moved the player, set
`player.e` and `player.n` from `project(player.zone, lon, lat)` in
`/shared/geo.js`. Set `player.yaw` and `player.pitch` in radians,
then call `__game.setTime(hour)` and `__game.step(1, 0)`. For the two coast
views, step a further 120 frames at 1/60 s to watch the motion.

| View | `teleport(lat, lon)` | Time | h (m) | Yaw | Pitch | Check |
|---|---|---:|---:|---:|---:|---|
| Foz, Porto | `(41.1490, -8.6760)` | 17:30 and 13:00 | 40 | 1.570796 | −0.070000 | Pan over the Atlantic to see a continuous horizon and coastal breakers. |
| Ribeira, by the Cubo | `(41.14046, -8.61319)` | 15:00 | 6 | 2.555141 | −0.108517 | Look at the bank and the olive-brown Douro towards `(41.14008, -8.61352)`. |
| Cascais, Boca do Inferno coast | `(38.69190, -9.42960)` | 15:00 | 35 | −2.675798 | −0.143831 | Watch breakers against the open rocky shore towards `(38.6899693, -9.4283177)`. |
| Faro, Ria Formosa | `(37.01365, -7.93430)` | 15:00 | 58 | 2.987327 | −0.098204 | Look south over the lagoon towards `(37.00841, -7.93533)` and check for calm banks. |

### Enum requests

None.

## Wave 7 — W69

The Atlantic shader filters the coastal distance, slope and beach weight on a
single 8 m lattice in zone coordinates. Its bilinear anchors can sample on
either side of a tile or LOD boundary. The cross-edge search reaches 240 m,
beyond the distance at which the optical depth saturates. Occupancy still
follows the finest available tile. The optical depth follows the existing bed
proxy near shore and eases towards 65 m between 72 and 230 m from shore.
Substrate transmission and near-water planar reflection fall off with that
depth. The existing sky reflection supplies the deep water and horizon.
The submerged render mesh also uses the deeper shelf in classified ocean
cells. The DEM and the collision grid retain their baked heights.

Foam samples use the same coastal field as the surface shading plus a
zone-anchored, repeating texture with explicit screen gradients. Offshore
caps use two phases from the same analytic swell spectrum throughout the
visible surface. Breakers keep the coast carrier and W60 exposure gate.
The sand swash and the outer vertices of the spray grid fade before their
camera-dependent extent. W69 uses the baked L0 terrain to restore small
cliff-foot pockets to ocean occupancy when they are connected to exposed sea.
Only `ROCK` and `DEFAULT` cells with all four terrain corners at or below
−0.5 m qualify. At the Ponta da Piedade camera in the table below, v3 and v4
agree on the cell directly under the eye. Both builds now mark it wet.
A comparison of L0 `0/0/-94/-562` against W60 counted 120 restored cells in
each bake, 86 of them classified as rock.

### Interfaces and commands

```js
syntheticDepth(shore, slope, beach) // number, metres, still exported by waves.js
opticalDepth(shore, slope, beach) // number, metres of effective optical water column
seaTransmission(depth, estuary = 0) // [r, g, b] of substrate transmittance in linear light
atlas.sampleSurface(east, north) // { shore: signedMetres, slope, beach }, continuous optical field
isReservoirFeature({ id, name }) // boolean, independent of the pigment
```

```powershell
node --test --test-concurrency=1 test/ocean/index.js test/ocean/depth.test.js test/ground/index.js
node client/ocean/tools/depth-probe.mjs data/tiles-v4
node client/ocean/tools/depth-probe.mjs data/tiles-v3
node client/ocean/tools/shader-smoke.mjs --depth-benchmark
node client/ocean/tools/shader-smoke.mjs
```

### Foz diagnosis

`oSceneDepth` is sampled by the underwater overlay. The surface fragment
evaluates Beer–Lambert transmission using the atlas shelf. The v4 CPU pixel
probe below intersects the actual selected and decimated terrain triangles
with the render-side seabed adjustment, then encodes and inverts 24-bit
standard perspective depth. It hides the legacy SEA water batch as the
engine does. The pixel line uses x = 1280 in a 2560×1440 High viewport,
67° FOV, pitch −0.12 rad and a flat tide plane with no wave displacement.
The column labelled Bed is reconstructed terrain height. Proxy is synthetic
bed thickness from the filtered coast, and Optical is the effective shader
thickness. A cleared depth of 1 means no terrain or ground-water hit on
that ray. The v3 replay returned the same values.

| Time | y from top | Range (m) | Scene depth, W60 → W69 | Bed (m), W60 → W69 | Mesh | Proxy (m) | Optical (m), W60 → W69 |
|---|---:|---:|---|---|---|---:|---|
| 13:00 | 1399 | 50.0 | 0.99844092 → 0.99844092 | −7.432 → −7.432 | `gnd.terrain`, L0 SEA | 3.067 | 2.591 → 3.067 |
| 13:00 | 1012 | 100.0 | 0.99941349 → 0.99963170 | −25.837 → −64.761 | `gnd.terrain`, L0 SEA | 11.493 | 11.510 → 11.493 |
| 13:00 | 875 | 150.2 | 0.99965930 → 0.99975163 | −36.613 → −65.001 | `gnd.terrain`, L0 SEA | 22.800 | 22.934 → 24.389 |
| 13:00 | 805 | 200.3 | 1 | — | none | 39.805 | 39.849 → 49.331 |
| 13:00 | 734 | 300.3 | 1 | — | none | 30.271 | 29.996 → 64.993 |
| 13:00 | 698 | 400.4 | 1 | — | none | 45.616 | 42.022 → 65.000 |
| 13:00 | 590 | 26666.4 | 1 | — | none | 65.000 | 65.000 → 65.000 |
| 17:30 | 1378 | 50.0 | 0.99848133 → 0.99848133 | −7.432 → −7.432 | `gnd.terrain`, L0 SEA | 3.089 | 2.666 → 3.089 |
| 17:30 | 1001 | 100.0 | 0.99964213 → 0.99964213 | −65.009 → −65.009 | `gnd.terrain`, L0 SEA | 11.491 | 11.507 → 11.491 |
| 17:30 | 868 | 149.9 | 0.99965924 → 0.99975771 | −34.729 → −64.999 | `gnd.terrain`, L0 SEA | 22.703 | 22.847 → 24.244 |
| 17:30 | 799 | 200.5 | 1 | — | none | 39.891 | 39.936 → 49.435 |
| 17:30 | 730 | 300.4 | 1 | — | none | 30.281 | 30.022 → 64.994 |
| 17:30 | 695 | 400.6 | 1 | — | none | 45.729 | 42.037 → 65.000 |
| 17:30 | 590 | 25937.8 | 1 | — | none | 65.000 | 65.000 → 65.000 |

The terrain rises to around 0 m before render-side lowering. The ray no
longer hits any seabed near the 200 m surface sample even in W60. The v4
probe did show the old proxy shoaling again between the 200 and 300 m
pixels, with no change in scene depth. W69 suppresses that optical
shallower patch. Blue-channel substrate transmission there drops from
about 2.7% to 0.041%. W60 already returns 65 m at 500 m and beyond on this
line. The whole-scene cause of any patch beyond that point remains
unconfirmed. The CPU probe excludes real scene reflections, sky, clouds,
tone mapping and wave slopes.

### Measurements and limits

Native ANGLE D3D11 on an RTX 5080 drew the 1440p High surface and potential
spray, with 23,360 surface triangles and two draws in both revisions.
The fixture included 16 v4 L0 tiles and nine open-sea fallbacks, using
representative sky and aerial LUT values. Reflection captures, terrain
draws, browser overhead and post-processing are outside the timing.
Each native case used 90 non-disjoint samples after 48 warm-up draws.
The horizon ring matched the finite reference within 1 RGB count at
both hours. The loaded machine was running other workers and tests.

| Foz | GPU p50, W60 → W69 | GPU p95, W60 → W69 |
|---|---:|---:|
| 13:00 | 0.211 → 0.297 ms | 0.415 → 0.674 ms |
| 17:30 | 0.211 → 0.297 ms | 0.254 → 0.304 ms |

The worker's coast build took 5.272 → 5.842 ms at p50 and
6.012 → 6.821 ms at p95 across four predecoded v4 L0 tiles (Foz and
Piedade). The Node 24.19.0 comparison alternated 25 batches of 20 builds
per revision after eight warm-up batches each. Atlas texture dimensions,
transfer formats and PTT1 bytes are unchanged.

All 76 focused Node tests passed in 3.50 s. The focused run measured
22.61 ms p95 on the existing dense Ground fixture. That fixture had
exceeded 30 ms in earlier runs during concurrent compilation and testing
(30.69 and 31.78 ms p95). Native ANGLE linked all 23 shader variants.
`node --test test/` gives `MODULE_NOT_FOUND` on this checkout. Running
`node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'`
completed in 695.68 s with 1,425 passes, one skip for missing source
Copernicus TIFFs and one failure outside W69. The Buildings synthetic
benchmark recorded 53.15 ms at p95. All Ocean and Ground tests passed
in the repository run.

The shelf approximates bathymetry, and the atlas can still change as tiles
stream in. The coastal wet-cell repair is local to each L0 tile and keeps
land whose DEM or class lacks submerged evidence. The submerged mesh uses
tile-local bed estimates, while the optical field spans tile boundaries.
Playable appearance, animation and post-processing still need the host
replay. The isolated browser launcher stopped before startup because the
sandbox denied `Win32_Process` queries.

### Integration requests

Replay using the v4 server at `/?manual=1`, High, Clear Nortada, FOV 67°,
date 2026-12-04, time scale 0. Call `__game.teleport(lat, lon, {exact: true})`
and step the game while it loads. Apply the camera once the teleport
resolves and the destination has streamed. Set `player.mode = 'fly'`,
`player.h`, `player.yaw` and `player.pitch`, then call
`__game.setTime(hour)` and `__game.step(1, 0)`. For Piedade subtract
260 from `player.n` once after teleport, across all three views.
Advance 120 steps at 1/60 s to check the moving foam as well.

| View | Teleport latitude, longitude | Local time | h (m) | Yaw (rad) | Pitch (rad) | Check |
|---|---|---|---:|---:|---:|---|
| Foz, Porto | 41.1490, −8.6760 | 13:00 and 17:30 | 40 | π/2 | −0.12 | Pan west along the shelf and horizon. |
| Ponta da Piedade, down | 37.0815, −8.6690 | 15:00 | 25 | 0 | −1.54 | Check the cliff-foot water, foam and atlas boundary. |
| Ponta da Piedade, offshore | 37.0815, −8.6690 | 15:00 | 25 | π | −0.12 | Look out to the south over the Atlantic. |
| Ponta da Piedade, cliffs | 37.0815, −8.6690 | 15:00 | 25 | 0 | −0.12 | Look back north at the reef edge and stacks. |
| Ponta Delgada | 37.7396, −25.6698 | 15:00 | 45 | π | −0.12 | Check the southward sea beyond the harbour. |
| Pinhão | 41.1906, −7.5466 | 15:00 | 98 | 2.7750 | −0.0701 | Check the green Douro towards 41.1879, −7.5480. |

### Enum requests

None.

## Wave 7 — W71

The Ocean worker builds marine occupancy from the same legacy offshore
classification as Ground. `marineLandcover(tile) → {n, cls} | undefined`
also exposes the existing below-water, sea-connected cliff-foot repair
for terrain underpainting. PTT1 and the atlas upload representation retain
their existing layouts.

The Atlantic surface already wrote alpha 1. It now explicitly selects
opaque rendering and depth writes. Above 48 m of effective optical
depth, the synthetic substrate term fades smoothly to zero at 65 m.
At 65 m the former blue-channel transmission was approximately 0.041%.
The new RGB transmission is `[0, 0, 0]` in the CPU reference and GLSL
expression. The planar-reflection contribution already ended at 28 m of
optical depth. These pixel terms limit seabed influence where occupancy
selects the Atlantic surface. A hole in occupancy can still expose what
is behind the surface.

`node client/ocean/tools/shader-smoke.mjs` linked all 23 variants on native
ANGLE/D3D11 on an RTX 5080, including both depth paths and all four quality
presets. The isolated browser self-check stopped before launch when the
sandbox denied `Win32_Process` discovery. Native shader linking and the
Node references cover compilation and the numerical transition. The host
replay is needed to verify the reported screenshot under the full renderer.

### Integration requests

Use the v4 server at `/?manual=1`, High, Clear Nortada, FOV 67°, date
2026-12-04 and time scale 0. Start `__game.teleport(lat, lon, { exact: true })`
and step the game while it loads. After the teleport resolves, set the
listed `__game.player` fields with `mode: 'fly'` and call
`__game.setTime(hour)`. Step until pending requests are zero. Heights
are absolute metres, and yaw and pitch are in radians.

| View | Teleport latitude, longitude | Local time | h | Yaw | Pitch | Move once after teleport |
|---|---|---|---:|---:|---:|---|
| Foz, down towards offshore tiles | 41.1490, −8.6760 | 15:00 | 2,500 | π/2 | −1.50 | |
| Foz, offshore shelf and horizon | 41.1490, −8.6760 | 13:00 and 17:30 | 40 | π/2 | −0.12 | |
| Ponta da Piedade, down at the cliff foot | 37.0815, −8.6690 | 15:00 | 25 | 0 | −1.54 | Subtract 260 m from player.n |
| Ponta da Piedade, facing the cliffs | 37.0815, −8.6690 | 15:00 | 25 | 0 | −0.12 | Subtract 260 m from player.n |
| Ponta Delgada, offshore beyond the harbour | 37.7396, −25.6698 | 15:00 | 45 | π | −0.12 | |

For the first view, capture at the same camera pose with the Atlantic
surface hidden and visible.

```js
const scene = __game.world.cache.values().find(({ node }) => node?.parent?.isScene).node.parent;
const atlantic = scene.getObjectByName('Atlantic surface');
atlantic.visible = false;
__game.step(1, 0);
// Capture the hidden-surface view here.
atlantic.visible = true;
__game.step(1, 0);
```

Check the blue submerged terrain where the surface is hidden, the
continuous offshore pigment with the surface visible, and the dry
beaches and stacks in the coastal views. Step another 120 frames at
1/60 s in the low coastal views to check the moving foam.

### Enum requests

None.

## Wave 7 — W73

The Foz's stepped beige regions with the wave surface hidden are
uncovered pixels of the full-screen sky mesh. The lower hemisphere of
its sky-view LUT includes warm ground bounce. The worker produces
`fallback.sea` for an absent file and the tile adapter hides that mesh
while the Ocean plugin is active. At the reported High camera, the
visible L0 and L1 children replace the coarser parent. There is then no
terrain or skirt to occlude the sky over the missing children. For
example, 72 of 1,705 sight lines end over missing L1 `0/1/-24/80`
without hitting the ground. The neighbouring drawn L1
`0/1/-23/79` uses `gnd.terrain` with a bitmap. It accounts for 319
marine hits and the first reference texel reads RGB `[39,89,99]`.
The coarse-only replay finds 410 submerged SEA hits on L3
`0/3/-2/5` with first reference RGB `[38,88,98]`. See
[the sky-view shader](../sky/atmosphere.js) and
[tile adapter](../engine/render.js).

Ocean now supplies an independent `Atlantic seabed` mesh at −66 m.
Its 64 triangles use the same projective horizon construction and
marine atlas as the wave surface and cover absent tiles across all
LODs. From above water, the shader looks up the atlas at the ray's
intersection with the tide plane. The fill has a strict depth test,
so existing ground and the opaque wave surface win where they cover
a pixel. It stays out of planar reflections. Ocean also tints submerged
exposed-sea terrain and skirts after the ground shaders have applied
their land colours. On L1–L3 it lowers above-water DEM samples in
exposed marine interiors at least one raster cell from shore. A beach,
tidal channel or a vertex next to a dry cell retains its existing height
protection. These changes apply at render time and leave the baked
format and the collision surfaces intact.

```js
marineFloorGrid() // {positions: Float32Array, spacing: Float32Array, indices: Uint32Array}
MARINE_FLOOR_Z    // -66, absolute metres
lowerSeaFloor(positions, data, size) // Float32Array, copy on first change
createSwashMaterial(base, uniforms, { swash = true, seabed = false } = {}) // THREE.Material
```

### Measurements

The Node probe traces a 55×31 sight-line grid at 67° vertical FOV and
16:9. It uses the engine's LOD planner, decoded national tiles, worker
buffers for ground and buildings, skirt triangles and the coast atlas.
The probe disables the legacy sea batches as the integrated adapter
does and reports tile key, level, mesh key, material and raw ground
bitmap RGB. It uses a flat tide plane and CPU ray intersections.
The bitmap sample excludes native canvas vector overpainting,
material lighting, animated waves and post-processing.

| v5 camera, 4 December 2026 | Wet sight lines | Sky without marine fill | Seabed fill hits | Sky after fill | Land/objects in front of flat water |
|---|---:|---:|---:|---:|---:|
| Foz 13:00, 2,500 m, settled | 955 | 273 | 273 | 0 | 13 |
| Foz 13:00, L2 parents | 943 | 0 | 0 | 0 | 22 |
| Foz 13:00, L3 roots | 947 | 0 | 0 | 0 | 21 |
| Foz 17:30, 40 m | 917 | — | 138 | 0 | 2 |
| Ponta da Piedade 15:00, 25 m | 1,415 | — | 0 | 0 | 0 |
| Ponta Delgada 15:00, 45 m | 207 | — | 55 | 0 | 39 |

The remaining Foz intersections are local foreshore or estuary terrain
and sand. Ponta Delgada also includes city and harbour foreground.
On v3 and v4 the 2,500 m Foz probe likewise puts all 273 uncovered
marine rays onto the seabed. The new synthetic test keeps the 2.5 m
height guard at L0 and lowers an interior sample and a skirt top from
12 m to −65 m at each coarse LOD. The adjacent-404 worker-to-plugin
regression was run against the original code and failed on the missing
seabed mesh.

The native ANGLE/D3D11 fixture on the RTX 5080 draws at 2560×1440 with
standard depth and identity tone and display transforms. At the 850 m
probe row, the fill covers the deliberately warm clear RGB
`[170,145,113]` with `[4,18,23]` at 13:00 and `[1,6,8]` at 17:30.
With the opaque wave surface visible, adding the fill leaves the
measured RGB identical at each hour (`[99,126,138]` and `[6,3,5]`).
The deep substrate transmission remains zero at 65 m optical depth.
The native comparison adds one draw and 64 triangles. In 90 warmed
queries with other workspace activity, median GPU times for water,
potential spray and the optional fill were 0.302 → 0.302 ms at 13:00
and 0.298 → 0.301 ms at 17:30. The p95s were 0.490 → 0.848 ms and
0.304 → 0.367 ms. The fixture excludes terrain and planar reflection
captures. The native smoke run linked all 25 GLSL variants. The
isolated browser launcher stopped at the Windows
`Win32_Process` permission check before a browser started.

Node 24.19.0 passed all 186 focused tests in 6.19 s. The aggregate
`node --test test/` invocation returned `MODULE_NOT_FOUND` on this
checkout. The serial glob invocation ran 1,440 tests in 272.39 s.
It reported 1,438 passes, one skip for missing Copernicus source TIFFs
and one failure in the existing dense Ground timing test. That test
took 30.97 ms p95 against its 30 ms limit during the aggregate run.
It passed at 22.65 ms p95 in the final focused run. No functional
test failed.

```powershell
node --test --test-concurrency=1 'test/engine/*.js' 'test/workers/*.js' 'test/ground/*.js' 'test/ocean/*.js'
node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-down --hide-underlay
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-down
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-down high parents
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-down high roots
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-dusk
node client/ocean/tools/scene-probe.mjs data/tiles-v5 piedade
node client/ocean/tools/scene-probe.mjs data/tiles-v5 delgada
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --marine-floor-benchmark
```

### Integration requests

Replay v5 in High with Clear Nortada, FOV 67°, date 2026-12-04 and
time scale 0. Open the client in manual mode, call
`__game.teleport(lat, lon, { exact: true })` and step until
`__game.stats().pending === 0`. Set `player.mode = 'fly'`, apply the
pose below, call `__game.setTime(hour)` and then `__game.step(1, 0)`.

| View | Teleport latitude, longitude | Local time | Height (m) | Yaw | Pitch | Offset after teleport |
|---|---|---:|---:|---:|---:|---|
| Foz, down towards offshore tiles | 41.1490, −8.6760 | 13:00 | 2,500 | π/2 | −1.50 | |
| Foz, west to the horizon | 41.1490, −8.6760 | 17:30 | 40 | π/2 | −0.12 | |
| Ponta da Piedade, down at the cliff foot | 37.0815, −8.6690 | 15:00 | 25 | 0 | −1.54 | Subtract 260 m from player.n |
| Ponta Delgada, south of the harbour | 37.7396, −25.6698 | 15:00 | 45 | π | −0.12 | |

Inspect the Foz from 2,500 m with `Atlantic surface` hidden and then
visible. Hiding `Atlantic seabed` as well reproduces the exposed sky
patches. The [engine notes](../engine/NOTES.md#wave-7--w73) show how to
record actual submitted meshes for a frame. Browser screenshots and
the appearance under live waves and post-processing still need this
host replay.

### Enum requests

None.

## Wave 7 — W74

The Atlantic surface now filters the atlas water profile together with
shore distance, slope and beach weight on the existing 8 m grid. The
explicit all-sea case and the missing-page case use the same deep
profile. The optical profile fades to that default between 750 m and
1,200 m from the eye. The geometric varying carries only geographic
regional weights, so a tidal vertex cannot extend its atlas tint into a
fragment with no tidal samples. The wet mask and the exposure veto for
breakers and swash still use the discrete occupancy code. Offshore cap
coverage follows the filtered weight. The shore profile calculation,
atlas layout, terrain and PTT1 bytes retain their existing formats.

`atlas.sampleSurface(east, north)` adds `profile` to
`{ shore, slope, beach }`. The interpolated signed weight is positive
for a harbour, negative for tidal water and zero for open sea.

### Measurements

The native ANGLE/D3D11 probe replays the settled High tile selection
from `data/tiles-v5`, with the 67° camera, a 2560×1440 target and Clear
Nortada on 4 December 2026. It renders the production transmittance,
multiple-scattering, sky-view and aerial GLSL into half-float LUTs and
uses the production ocean shader. RGB is linear light quantised to
8 bits. The probe traces the mean-tide intersection to label each
centre pixel by range and atlas source. Water still uses the animated
surface vertices. The probe can override occupancy, shore optics,
region, depth, foam, roughness, reflection, absorption and atmospheric
transport independently. Planar capture, live cloud shadows, ground
draws and display post-processing are outside the native fixture.

The Foz baseline did not reproduce the reported tile-shaped beige
patches. For the offshore strip between 1.5 and 12 km, occupancy,
shore sampling, depth and absorption each changed covered pixels by
0 RGB counts when overridden. The geographic and atlas regional
override changed the strip by at most 0 counts at 13:00 and 4 at
17:30. Replacing sky reflection changed it by up to 111 and 170
counts respectively. Bypassing atmospheric transport changed it by
up to 53 and 41. The largest adjacent centre-row changes were 13
counts at 13:00 and 27 at 17:30. With air transport bypassed, both
fell to 2. At 17:30 the 27-count step lies between samples at 26.7
and 66.7 km in the same L3 resolution, where the grazing view covers
a long distance per pixel. The real-tile probe still measures that
variation after the patch. The integrated pattern remains unconfirmed.

| Foz centre-line target | 13:00 RGB | 17:30 RGB |
|---|---|---|
| 50 m | 30, 58, 59 | 13, 23, 21 |
| 100 m | 10, 32, 57 | 2, 9, 13 |
| 200 m | 17, 37, 74 | 2, 5, 9 |
| 400 m | 50, 88, 134 | 5, 5, 8 |
| 1 km | 91, 134, 161 | 9, 5, 7 |
| 1.5 km | 109, 148, 167 | 10, 5, 7 |
| 2.5 km | 120, 156, 173 | 11, 5, 7 |
| 5 km | 130, 163, 187 | 10, 5, 6 |
| Nearest visible row to the horizon | 120, 148, 171 at 66.7 km | 10, 6, 8 at 64.9 km |

The L0-to-L1 change on this line was over two 404 sea fallbacks
at both times. The adjacent pixels at 13:00 were `[106,146,167]`
and `[109,148,167]`. At 17:30 both were `[10,5,7]`.

The synthetic readback forces a tidal atlas page over deep water and
leaves the adjacent page absent. The baseline jumps from
`[20,29,25]` to `[6,17,36]` at the boundary. The new pixels read
`[20,29,25]` to `[20,29,26]`. The largest adjacent step within
12 rows of the boundary drops from 14 to 2 counts, below the
4-count regression threshold. Open water farther out retains
`[6,18,38]`, and the classified side keeps its tint. The Node
test also checks continuity for a sheltered page and verifies that
both sides retain a 65 m optical column.

The probe uses one surface draw with 23,360 triangles at High. The
opt-in spray pass runs where available. On the RTX 5080, 90 timed
draws per case after 48 warm-ups measured these surface and spray
costs. The timing excludes generation of the atmosphere LUTs.

| High view | Median ms before → after | p95 ms before → after |
|---|---:|---:|
| Foz 13:00 | 0.307 → 0.322 | 0.483 → 0.344 |
| Foz 17:30 | 0.308 → 0.322 | 0.504 → 0.345 |
| Cascais 15:00 | 0.092 → 0.095 | 0.116 → 0.115 |
| Ponta da Piedade 15:00 | 0.352 → 0.370 | 0.377 → 0.578 |
| Ponta Delgada 15:00 | 0.089 → 0.091 | 0.101 → 0.095 |

The standalone ANGLE smoke run linked all 25 variants. Node 24.19.0
passed all 48 Ocean tests with no skips. The full serial glob run
found 1,441 tests in 571.42 s, with 1,439 passes, one skip for
missing Copernicus source TIFFs and one Buildings benchmark failure
outside W74. Focused repeats of that 40 ms budget measured 34.24
and 58.99 ms p95. All 95 Ocean and Ground tests passed in the last
combined run, with the dense Ground benchmark at 20.79 ms p95.
The literal aggregate directory command
`node --test test/` gives `MODULE_NOT_FOUND` in this checkout.

```powershell
node --test --test-concurrency=1 'test/ocean/*.js'
node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --surface-probe
node client/ocean/tools/scene-probe.mjs data/tiles-v5 foz-dusk
```

The atlas probe uses bounded integer texel addresses. Three.js r170
supports partial uploads for this texture-array type. The native
fixture uploads the completed atlas snapshot in one call.
[OpenGL ES 3.0 specification](https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.withchanges.pdf)
· [Three.js r170 texture uploader](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLTextures.js#L940-L969)

### Integration requests

The Wave 5 browser launcher stopped at the Windows `Win32_Process`
permission check before starting a browser. Replay the following
poses in the integrated v5 client at `/?manual=1`, High, FOV 67°,
Clear Nortada, time scale 0 and date 2026-12-04. Call
`__game.teleport(lat, lon, { exact: true })`, step until
`__game.stats().pending === 0`, then set the listed fields on
`__game.player` with `mode: 'fly'`. Call `__game.setTime(hour)`
and `__game.step(1, 0)`.

| View | Latitude, longitude | Local time | h (m) | Yaw | Pitch | Offset |
|---|---|---|---:|---:|---:|---|
| Foz west to the horizon | 41.1490, −8.6760 | 13:00 and 17:30 | 40 | π/2 | −0.12 | |
| Cascais rocky shore | 38.69190, −9.42960 | 15:00 | 35 | −2.675798 | −0.143831 | |
| Ponta da Piedade looking out | 37.0815, −8.6690 | 15:00 | 25 | π | −0.12 | Subtract 260 m from player.n |
| Ponta Delgada looking south | 37.7396, −25.6698 | 15:00 | 45 | π | −0.12 | |

At the Foz, compare the pre-display HDR scene and the final image at
the same camera to locate any remaining browser-only patch. Capture
with `Atlantic surface` visible and hidden, and hold the weather
fixed between frames. The native isolation does not establish a
cause for the reported full-client patches.

### Enum requests

None.

## Wave 8

The optical profile now covers the Tagus throat west of Belém. The former
centre rays landed outside the named Tagus profile while the atlas reported
tidal water. The Atlantic shader then used its olive deep-water pigment.
The new estuary surface uses an attenuated shallow pigment, a slate deep
column, Fresnel-weighted directional sky, and a separate glitter term. The
sunset aureole uses the reflected sky's colour and fades as the sun drops.
Daylight on narrow rivers retains the bank reflection approximation. Wind
caps and shore foam fade out through the tidal profile. Ripples can still
produce local foam.

The Douro outflow uses cross sections from the OSM breakwater gap into the
Atlantic, with a centreline that bends and broadens downstream. The widths
and concentrations outside the gap are artistic estimates for an ebb flow.
The transmittance in both materials simulates the view into shallow water
using an optical-depth proxy and regional substrate colours. The W50
source palette for the Mondego is green-dominant and supplies its existing
regional tint. The atlas, tile codec, sea mesh and grid geometry
use their existing formats. The change works on the v5 and v6 bakes.
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
· [Mendes et al., Douro plume observations](https://doi.org/10.1016/j.rse.2014.08.003)
· [Cox and Munk, sun glitter and surface slopes](https://doi.org/10.1364/JOSA.44.000838)

The plugin and worker entry points retain their signatures. The optical
exports used by the numeric tests are below. RGB values are linear.

```js
tidalWaterAt(zone, e, n) // { profile: number, weight: number }, E/N metres
riverSkyReflection(sky) // [r, g, b] for a linear RGB sky sample
riverTransmission(depth) // [r, g, b] remaining through the optical column in metres
riverGlitterTerms(normal, view, sun, light, wind, footprint) // {direct, aureole}, CPU reference
```

### Measurements

The v6 geometry probe cast 17 water-facing centre-column rays from the
reported Belém view. All 17 reached the Atlantic surface first. The probe
found zero competing `gnd.water` surfaces. At the Ribeira it found 13 wet
rays. Granite paving occluded three near-bank rays and the ocean surface
covered the other ten. The isolated material run removes foreground
occluders and uses the real v6 coast atlas.

The native ANGLE/D3D11 probe ran on the RTX 5080 with High, Clear Nortada
and a 2560×1440 viewport on 4 December 2026. It used the real water shaders
and generated the atmosphere LUTs. Measurements compare 8102335 with this
change. The table gives linear luminance before the display pass. Scatter
and reflection include their respective Fresnel weights. Transmission is
the surviving substrate contribution before it mixes with the deep
pigment. Zeroes are rounded to the term readback's precision.

| Belém at 17:15, looking west | Scatter Y before → after | Reflection Y before → after | Glitter Y | Fresnel before → after | Transmission before → after | Final Y before → after |
|---|---:|---:|---:|---:|---:|---:|
| 31 m | 0.06580 → 0.00468 | 0.00095 → 0.00095 | 0 | 0.027 → 0.027 | 0 → 0 | 0.06774 → 0.00554 |
| 100 m | 0.05033 → 0.00346 | 0.02243 → 0.01995 | 0 | 0.255 → 0.278 | 0 → 0 | 0.07385 → 0.02329 |
| 400 m | 0.00891 → 0.00129 | 0.13541 → 0.08750 | 0 | 0.761 → 0.722 | 0.012 → 0 | 0.18108 → 0.08998 |
| 1,026 m | 0.00386 → 0.00063 | 0.15879 → 0.11522 | 0 | 0.886 → 0.890 | 0 → 0 | 0.22293 → 0.11522 |
| 5,607 m | 0.00063 → 0.00031 | 0.15879 → 0.12162 | 0 | 0.980 → 0.980 | 0 → 0 | 0.15061 → 0.11522 |

At 100 m the new reflection accounts for roughly 85% of the pre-air
luminance. At 1,026 m the water is 57% as luminous as the raw reflected sky
sample and brighter than the near water. At 718 m, the legacy foam pass
raised luminance above its body and reflection sum. The new water
luminance was 0.11213 there, down from 0.23473.

At 17:15 the apparent solar centre was 0.36° below the horizon at Belém,
roughly 28° south of the west-facing centre line. The sun-facing camera
read 0.01552 of glitter Y at 200 m in the twilight aureole, up from zero.
At 17:03 the same ray read 1.26088 after the change and 0.46610 before.
This is the direct-sun view for comparing the warm path. At 21:30 the
Belém west view drew 805 of 805 wet rows, with no measured direct glitter.

The elevated Foz run sampled the tidal blend along the outflow at projected
eastings −45,150, −45,580, −46,050 and −46,700 m. The centre weights
from the inner channel to the sea were 1.000, 0.671, 0.180 and 0.000.
The twelve-sample transect read zero on both sides of each section. The
old shader read 0.349 and 0.961 at the southerly offshore controls at
−46,050 and −45,580 m, while its corresponding channel-centre readings
were zero.

The tested centre-line RGB samples at Foz and Cascais were identical at
all four tested times per site. The Ponta Delgada RGB samples were
identical and the probe drew all 33 far wet rows at 13:00 and all 32 at
17:30. It found one occluded near-harbour ray in the geometry check and
no exposed sky below the far sea. The Ribeira's recorded linear RGB
shifted by at most two counts per channel at 10:00, 13:00 and 15:00,
and by zero counts at 21:30. Pinhão's ground-water samples were identical
at 10:00, 13:00, 15:00 and 21:30.

| High probe | Median GPU ms before → after | P95 GPU ms before → after |
|---|---:|---:|
| Belém west, 17:15 | 0.250 → 0.319 | 0.263 → 0.330 |
| Ribeira, 15:00 | 0.177 → 0.198 | 0.180 → 0.388 |
| Foz west, 13:00 | 0.324 → 0.378 | 0.345 → 0.389 |
| Cascais, 13:00 | 0.098 → 0.112 | 0.100 → 0.146 |
| Ponta Delgada, 17:30 | 0.137 → 0.152 | 0.140 → 0.164 |
| Pinhão ground water, 15:00 | 0.012 → 0.013 | 0.012 → 0.013 |

GPU timings use 90 draws after 48 warm-ups with probe mode set to normal.
The 23,360 High ocean triangles and the 2,655 isolated Pinhão water
triangles match before and after. The fixture excludes planar reflection,
live cloud shadows, scene lighting from other geometry, auto-exposure and
tone mapping. Timings cover isolated material draws while other Wave 8
workers were active.

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' 'test/ground/*.js'
node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --wave8
node client/ocean/tools/shader-smoke.mjs --wave8=belem-1725 --line
node client/ocean/tools/shader-smoke.mjs --wave8=foz-down
node client/ocean/tools/scene-probe.mjs data/tiles-v6 belem high settled --column
```

Node 24.19.0 passed all 103 focused test entries, including the dense
ground budget and the v5 and v6 Pinhão compatibility cases. Native ANGLE
linked all 25 shader variants in the smoke run. The separate comparison
completed all 25 camera and time cases before and after. The
Belém `--line` run emitted 806 wet pixel rows per revision. The full
serial run took 298.06 s, with 1,606 passes, one skip for missing
Copernicus TIFFs and one failure outside W75. The national landmark
placement audit had 547 survey controls for 627 registry entries while
the other Wave 8 workers were editing the registries.

### Integration requests

The managed Windows launcher stopped at the `Win32_Process` preflight
before opening a browser. Replay these poses in the integrated v6 client
at `/?manual=1`, with High, FOV 67°, Clear Nortada, time scale 0 and
date 2026-12-04. Call `__game.teleport(lat, lon, { exact: true })`
and step during streaming. After landing, assign `mode: 'fly'` and
the listed `h`, `yaw` and `pitch` to `__game.player`. Set local civil
time with `__game.setTime(hour)`, then call `__game.step(1, 0)`.

| View | Latitude, longitude | Local time | h (m) | Yaw | Pitch |
|---|---|---|---:|---:|---:|
| Belém west | 38.6905, −9.2125 | 10:00, 13:00, 17:15, 21:30 | 25 | π/2 | −0.08 |
| Belém into the sunset | 38.6905, −9.2125 | 17:03, 17:15 | 25 | 2.08 | −0.08 |
| Ribeira south | 41.1405, −8.6125 | 10:00, 13:00, 15:00, 21:30 | 14 | π | −0.12 |
| Foz outflow from above | 41.1490, −8.6760 | 13:00 | 2,500 | π/2 | −1.5 |
| Foz west | 41.1490, −8.6760 | 10:00, 13:00, 17:30, 21:30 | 40 | π/2 | −0.12 |
| Cascais coast | 38.69190, −9.42960 | 10:00, 13:00, 17:15, 21:30 | 35 | −2.675798 | −0.143831 |
| Ponta Delgada south | 37.7395, −25.6687 | 13:00, 17:30 | 45 | π | −0.12 |
| Pinhão | 41.1906, −7.5466 | 10:00, 13:00, 15:00, 21:30 | 98 | 2.775 | −0.0701 |

### Enum requests

None.

## Wave 9

The Belém view uses the Wave 8 tidal optics almost across its full near and
middle range. Those optics previously sampled two normal waves of 19.36 and
17.33 m plus a finer ripple. The strongest component carried 50.1% of the
slope variance at full resolution and 59.6% once the fine ripple faded. The
separate geometric swell could still contribute near the edge of the tidal
profile.

The ocean and tidal ground materials now share eight wind-wave components
from 0.94 to 11.9 m (0.78 to 2.76 s in the model). Four headings per band
fade together as the projected footprint grows. The conservative maximum
contribution of one component is 32.7% in the longer band and 34.6% in the
shorter band, including the wind-alignment weights. The geometric Atlantic
swell keeps its offshore spectrum and carries 3% of its offshore amplitude
at full estuary weight before depth and shelter attenuation. The short
wind sea is applied as surface normals. The CPU surface probe and swell
snapshot continue to represent geometric displacement and shore breakers.
The tuned spectrum is a rendering approximation informed by the observed
local wind waves inside the basin.
[Fortunato et al., Tagus storm modelling and observations](https://repositorio.lnec.pt/bitstream/123456789/1009978/2/2016csr_fetal_postprint.pdf#page=4)

The sky reflection samples a wider cone with distance and the pixel
footprint. The planar capture uses the same roughness to select progressively
coarser mip levels. The direct and twilight glitter keep their respective
Wave 8 lobes and unfiltered sky colour. The Wave 7 atlas filtering and
horizon mesh retain their existing formats. The sky-view LUT represents
atmospheric sky and the planar capture also contains scene detail and visible
clouds. The native harness measures the first path.
[Bruneton et al., Real-time Realistic Ocean Lighting](https://anato-data.inrialpes.fr/Publications/2010/BNH10/article.pdf#page=7)
· [Three.js r170 render-target mip generation](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/WebGLRenderer.js)

### Interfaces and validation

```js
// wind-waves.js
WIND_WAVE_BANDS // readonly [{ footprint: [startM, endM], waves: [[headingDeg, wavelengthM, peakSlope, phaseRad], ...] }, ...]
windWaveAlignment(cosine) // number, amplitude weight for wind alignment
windWaveBandWeight(band, pixelMetres) // number in [0, 1]
windWavesGLSL // GLSL source declaring vec2 waterWindSlopes(vec2 p, float time, float footprint, float wind, vec2 heading)
// p and heading use east/south axes, time is in seconds, and wind is normalized.

// water-optics.js
reflectionRoughness(distance, footprint) // angular filter radius in radians, inputs in metres
// Existing plugin, worker and service signatures remain available.
```

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' 'test/ground/*.js'
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --wave9
node client/ocean/tools/shader-smoke.mjs --wave9=belem-1725 --line
node client/ocean/tools/scene-probe.mjs data/tiles-v6 delgada high settled --column
```

Node 24.19.0 passed all 106 focused test entries in 3.70 s. This includes
the variance, directional spread, distance and footprint regressions and
the existing atlas seam and v5/v6 compatibility checks. The dense ground
fixture measured 17.25 ms p95 over 35 warmed runs.
At a 1 m pixel footprint the filter radius is 0.00053 rad at 20 m,
0.02335 rad at 1 km and 0.07553 rad at 2.6 km.
The default whole-repository Node run took 1,214.61 s and reported
1,686 passes, one skip and one failure. The dense ground geometry
benchmark measured 46.12 ms p95 against its 30 ms budget. An isolated
rerun passed at 22.93 ms p95. This benchmark calls terrain, road and
area mesh builders. It does not construct or draw the water material.

The native ANGLE/D3D11 run on an RTX 5080 linked 25 smoke variants and
compared the Wave 8 baseline (`daff808`) with Wave 9 at High, 2560×1440,
Clear Nortada on 4 December 2026. V6 supplied the tiles because the v7
manifest was unavailable. The table covers the isolated surface and
potential spray, or just ground water at Pinhão, and 90 draws per case
after 48 warm-ups. It excludes live scene captures, mip generation,
live cloud shadows, the rest of the scene and display post-processing.
Other Wave 9 work was running on the same machine.

| Camera and time | GPU median before → after (ms) | GPU p95 before → after (ms) |
|---|---:|---:|
| Belém west, 17:15 | 0.319 → 0.328 | 0.384 → 0.579 |
| Belém sun, 17:03 | 0.351 → 0.368 | 0.367 → 0.570 |
| Belém sun, 17:15 | 0.356 → 0.365 | 0.377 → 0.590 |
| Foz west, 13:00 | 0.374 → 0.390 | 0.413 → 0.399 |
| Ponta Delgada south, 13:00 | 0.153 → 0.160 | 0.160 → 0.168 |
| Ponta Delgada south, 17:30 | 0.152 → 0.160 | 0.156 → 0.167 |
| Pinhão ground water, 15:00 | 0.013 → 0.013 | 0.013 → 0.014 |

At 200 m in the sun-facing Belém view, the isolated glitter luminance
was 1.261 → 1.114 at 17:03 and 0.0155 → 0.0111 at 17:15. In the
west-facing control it was 0.0000 at the same range at 17:15. At the Foz,
the reflected-sky contribution at the last wet row (66.7 km) fell from
0.614 to 0.556. Both are linear HDR diagnostic readbacks. Ponta Delgada
drew all 33 far wet rows at 13:00 and all 32 at 17:30. The farthest wet
samples were about 74 km away, and the 17:30 scene geometry probe found
zero sky rays showing below the sea plane and one near-shore occlusion.
The noon native horizon-water sample was linear RGB `175/214/246` on
the 8-bit readback. The dusk sample was `20/11/12`. Pinhão retained
its 174 wet rows and the same sampled RGB values.

### Integration requests

The prescribed isolated launcher stopped at the Windows `Win32_Process`
permission check before it launched a browser. The integrated appearance
of the bands, cloud reflections and planar-mip frame cost remain host
checks. Replay at `/?manual=1` with date 2026-12-04, High, Clear Nortada,
FOV 67° and time scale 0. Call `__game.teleport(lat, lon, { exact: true })`
and step until L0 settles. Assign `player.mode = 'fly'` and the listed
pose, call `__game.setTime(hour)`, then step 120 frames at 1/60 s.

| View | Latitude, longitude | Local time | h (m) | yaw | pitch |
|---|---|---|---:|---:|---:|
| Belém west, short facets | 38.6905, −9.2125 | 17:15 | 25 | π/2 | −0.08 |
| Belém towards the sun, glitter | 38.6905, −9.2125 | 17:03 and 17:15 | 25 | 2.08 | −0.08 |
| Foz west, softer distant reflection | 41.1490, −8.6760 | 13:00 | 40 | π/2 | −0.12 |
| Ponta Delgada south, sea to the horizon | 37.7395, −25.6687 | 13:00 and 17:30 | 45 | π | −0.12 |

### Enum requests

None.

## Wave 11

The v7 geometry probe used the briefing's exact Ribeira position and ran a
31-sample centre column with the actual High tile meshes. At 15:00, all 14
wet north-facing samples and all 18 south-facing samples reach the Atlantic
surface. Zero ground-water fragments compete with it on either column.
The Douro tidal weight is 1.0 at the urban samples. The previous shader
composited a planar-capable marine result first, then replaced it with
`waterRadiance` at that weight. That function used the narrow-channel bank
approximation with a compressed sky and no scene texture. The air–water
Fresnel term was already active.

The four urban reaches now use shared linear-light river shading. The bank
and sky contributions sit on the reflected side of the Fresnel mix. Fine
wind-normal slopes break up the reflection. The diffuse term keeps the
regional near-shore pigment and blends towards deeper green-grey water.
Current streaks advect at an artistic 0.65 m/s in downstream metres and
fade with pixel footprint. The directed polylines are simplified from the
existing v7 river lines, and the coast atlas and water mesh determine the
actual footprint. The optional Life transit snapshot supplies a bounded
pair of wake slopes behind each moving rabelo. The boats, buildings and
bridge enter the existing mirror through the normal scene render.

| Reach | OSM river way | Baked water area |
|---|---:|---:|
| Ribeira | 253600456 | −3688750 |
| Régua | 322885512 | −3688774 |
| Coimbra | 23252421 | −19605559 |
| Santarém | 23512564 | −19797460 |

Ribeira uses the tidal mirror height. The inland reaches select the
closest streamed L0 water tile for the named area and use its baked level.
Capture weight fades when another fragment's elevation differs from the
mirror plane. The renderer reuses one target between ocean and ground
water, with the existing High and Ultra strides (three and two updates)
and the 960 × 600 cap. A teleport, a large view change or a new plane
refreshes the mirror. Water surfaces are hidden during the river capture
and restored after it. Low and Medium use the directional sky path.
The new optics are bounded to the four reaches and the corresponding
pigment. Belém and the lower estuary still use the Wave 8 and 9 optics.
Water mesh attributes and PTT1 remain compatible with older bakes.

```js
riverReachForView(zone, east, north) // -> RiverReach | null
sampleRiverLine(line, east, north) // -> { distance, east, north } | null
// line is a downstream-ordered array of [easting, northing]. The returned heading is unit length.
riverPlanes(tile) // -> Record<string, number> | undefined, keyed by reach name
build(tile, opts = {}) // existing ocean payload with optional data.riverPlanes
ctx.services.ocean.groundRiverUniforms(renderer, scene, camera) // -> uniforms | null, main-view render hook only
createWaterMaterial(ctx) // -> THREE.ShaderMaterial, same material key and aWater layout
```

[OpenStreetMap river direction convention](https://wiki.openstreetmap.org/wiki/Tag:waterway%3Driver) ·
[Three.js r170 Reflector](https://github.com/mrdoob/three.js/blob/r170/examples/jsm/objects/Reflector.js)

### Measurements

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/scene-probe.mjs data/tiles-v7 ribeira-north high settled --column
node client/ocean/tools/scene-probe.mjs data/tiles-v7 ribeira-south high settled --column
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --wave11
node client/ocean/tools/shader-smoke.mjs --wave11=ribeira-north-15 --line
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The native ANGLE D3D11 test on the RTX 5080 uses the actual v7 atlas and
production surface shaders with the generated atmosphere LUTs. It compares
`2d93eae` and Wave 11 at 2560 × 1440, with High and Clear Nortada, on
4 December 2026. A synthetic linear-light mirror texture isolates the
planar sample. Pixel readback excludes foreground occlusion and display
post-processing. The default probe prints selected samples from the centre
column, and `--line` prints every wet row.

| 15:00 camera | Range (m) | Fresnel before → after | Body Y before → after | Sky reflection Y before → after | Planar Y before → after | Water Y before → after |
|---|---:|---:|---:|---:|---:|---:|
| North | 18 | 0.027 → 0.027 | 0.04309 → 0.02602 | 0.00163 → 0.00031 | 0 → 0.01054 | 0.04588 → 0.03669 |
| North | 30 | 0.082 → 0.071 | 0.04447 → 0.03321 | 0.00692 → 0.00129 | 0 → 0.02418 | 0.05188 → 0.05850 |
| North | 45 | 0.184 → 0.176 | 0.04447 → 0.04175 | 0.01622 → 0.00427 | 0 → 0.06391 | 0.06026 → 0.10912 |
| North | 50 | 0.275 → 0.267 | 0.04175 → 0.04175 | 0.02243 → 0.00789 | 0 → 0.09512 | 0.06580 → 0.14667 |
| South | 45 | 0.227 → 0.196 | 0.03103 → 0.01840 | 0.02076 → 0.00554 | 0 → 0.07176 | 0.05188 → 0.09512 |
| South | 121 | 0.537 → 0.545 | 0.01917 → 0.00999 | 0.04044 → 0.02329 | 0 → 0.20098 | 0.05850 → 0.23473 |

At 15:00, mean water luminance over the 20–25 m and 43–50 m bands was
0.04786 and 0.12673 north-facing, and 0.03977 and 0.09998 south-facing.
The measured planar term exceeded 0.02 in both directions at 10:00,
15:00 and 17:00. Native timing samples include the water and scheduled
spray draw, two submissions in each version with 23,360 water triangles.
Each value uses 90 GPU timer samples after 48 warm-ups. The timings exclude
the scene capture, mip generation, the rest of the scene and post-processing.

| Camera at 15:00 | Median GPU ms before → after | p95 GPU ms before → after |
|---|---:|---:|
| Ribeira north | 0.189 → 0.245 | 0.206 → 0.247 |
| Ribeira south | 0.260 → 0.332 | 0.517 → 0.560 |

The 74 focused Node tests passed on Node 24.19.0, including alignment
against all four v7 river ways, plane selection and material lifetime.
The native smoke runner linked 25 shader pairs. The Belém controls at
17:15 looking west and 17:03 looking towards the sun matched the sampled
RGB before and after. The sun-facing glitter was 1.11427 at 200 m in
both revisions. The Pinhão control drew 174 wet rows in both revisions
with matching sampled RGB. Its isolated median GPU time was 0.013 →
0.014 ms on the rerun.

Root `node --test` was interrupted after about five minutes in discovery
with no test output and roughly 1.1 GiB resident. The explicit test-file
run with two processes completed in 153.89 s. It reported 1,730 passes,
three failures and one skip for absent Copernicus TIFFs. Two failures were
the same legacy calçada test, run directly and through its index. The test
double exposed new Three.js constructor dependencies in the inactive water
uniforms. Flat float-array defaults remove those dependencies. The final
focused run passed and the legacy test reached a separate assertion for
`islandPavingStyle`, which is outside the W90 paths. The current
`test/ground/paving-patterns.test.js` passed all six checks. The remaining
broad-run failure was the Ribeira das Naus geometry budget at 41.83 ms p95
against 30 ms. That benchmark exercises terrain, roads and areas. An
isolated rerun on the later shared checkout measured 28.67 ms and passed
all five waterfront sites.

The browser launcher stopped at `Win32_Process: Access denied` before
launch. The whole-scene draw count, capture GPU cost and reflected
scene appearance therefore require an integrated replay.

### Integration requests

Use the v7 client at `/?manual=1&profile=1`, 2560 × 1440, High, Clear
Nortada, FOV 67°, date 4 December 2026 and time scale 0. Call
`__game.teleport(lat, lon, { exact: true, mode: 'fly', h })`, let L0
settle, and set the listed yaw and pitch on `__game.player`. Set the
local hour with `__game.setTime(hour)` and step at 1/60 s. Compare the
same poses on `2d93eae` and Wave 11. Record `__game.stats().draws` and
`__game.stats().renderTimings` over at least 120 settled frames. Inspect
the bank and bridge silhouettes, rabelos, the westward streaks and the
shoreline colour. At Régua and Coimbra the centre ray can meet foreground
geometry, so check the water to either side as well.

| View | Latitude, longitude | WET | h (m) | Yaw | Pitch |
|---|---|---|---:|---:|---:|
| Ribeira towards Porto | 41.1398, −8.6130 | 10:00, 15:00, 17:00 | 14 | 0 | −0.20 |
| Ribeira towards Gaia | 41.1398, −8.6130 | 10:00, 15:00, 17:00 | 14 | π | −0.20 |
| Ribeira towards Ponte Luís I | 41.1398, −8.6130 | 15:00 | 18 | −1.76 | −0.16 |
| Régua, across the Douro | 41.1620, −7.7880 | 15:00 | 115 | 3.02 | −0.14 |
| Coimbra, across the Mondego | 40.2070, −8.4290 | 15:00 | 47 | π/2 | −0.13 |
| Santarém, across the Tagus | 39.2388, −8.6717 | 15:00 | 35 | −2.57 | −0.09 |
| Belém, sunset control | 38.6905, −9.2125 | 17:15 | 25 | π/2 | −0.08 |

### Enum requests

None.

## Wave 12

The v7 `AREA.WATER` polygons carry the signed OSM ID, name and height. Both
Sete Cidades polygons previously fell back to the same fresh-water pigment
in `gnd.water`. The island zone bypasses the mainland tidal tint and all four
Wave 11 river reaches. The Sete Cidades landmark also supplies a pair of
full-footprint water meshes above the streamed polygons. Those meshes now use
the same water shader through the ocean plugin. The adapter assigns each its
projected metre UVs and keeps the original meshes and materials available for
tile removal. The bridge and rails stay with the landmark.

The table first matches OSM IDs, then exact names with case and accents folded.
It carries separate linear-light deep and shallow palettes. High and Ultra
share one 960 × 600 maximum reflection target with the sea and urban rivers.
The visible lake fragment nearest the view supplies the mirror height. The
two Sete Cidades lakes share one elevation and one mirror, with individual
pigments. One capture can run per update, with the existing three-update High
and two-update Ultra refresh intervals. A camera move or plane change may
refresh it earlier. The planar contribution fades over 580–1,600 m and with
height differences across fragments. Low and Medium use the directional sky
and a bank-colour approximation. Wind slopes use the existing two antialiased
wave bands at 62% amplitude. The ocean mask, wakes and tidal currents still
follow their existing paths.

| Water body | Baked OSM ID | Deep pigment character |
|---|---:|---|
| Lagoa Azul | −15927834 | Blue |
| Lagoa Verde | −15927833 | Green |
| Lagoa do Fogo | 26794042, 183631998 | Turquoise |
| Lagoa das Furnas | 26794074 | Olive brown |
| Lagoa do Capitão | 129385566 | Muted green |
| Albufeira de Alqueva | −8988700 | Slate blue-green |
| Albufeira de Castelo do Bode | −12244426 | Deep blue-green |
| Alto Lindoso / Encoro do Lindoso | −16196443 | Dark blue-green |

Class defaults cover typed lakes, known reservoirs and rivers. Legacy PTT1
areas lack OSM water subtypes. For those areas, the classifier uses reservoir
and river names and recognises elevated Azorean polygons as crater lakes.
Unnamed mainland areas with no class evidence fall back to fresh water.
The main-stem Douro impoundments keep the existing Douro pigment.

Fogo uses lighter wet-side shading next to the two mapped pumice beaches.
On L0 tiles containing OSM beaches 1320771591 or 1370682936, the sand batch
uses the pale pumice colour. Alqueva places sparse deterministic bare trunks
on the wet side of mapped OSM banks, where the baked raster and grade identify
a shallow margin. The geometry is procedural. A qualifying L0 tile contributes
at most one small mesh of eight trees and 192 triangles.

### Interfaces

```js
waterProfileForFeature({ id, name?, tags?, zone?, z? }, pool = false) // -> number
isLakeProfile(profile) // -> boolean
lakePlanes(tile) // -> Array<[height, profile, west, south, east, north]> | undefined
lakePlaneForView(tiles, zone, east, north, h, cameraMatrixElements) // -> one of those records or undefined
lakeReflectionProfile(profile) // -> number, Verde uses Azul's capture family
build(tile, opts = {}) // existing ocean result, optional data.lakePlanes, data.pumice and meshes
ctx.services.ocean.groundLakeUniforms(renderer, scene, camera)
  // -> { uLakePlane, uRiverTexture, uRiverMatrix } | null, only for the primary view
```

`uLakePlane.value` holds `[height, captureFamily, enabled]` in a `Vector3`.
The `aWater` attribute remains three floats and the worker still reads PTT1.

### Measurements

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs --wave12
node client/ocean/tools/scene-probe.mjs data/tiles-v7 fogo high settled --column
```

The focused Node 24.19.0 run passed 86 tests in 2.45 s, with no skips. It
checks signed IDs and names, class defaults, the 70° minimum Azul/Verde hue
difference at both palette depths, real v7 tile profiles and mirror planes,
the shared capture and its refresh interval, landmark restoration, both
pumice IDs, and deterministic wet-side Alqueva geometry. The standalone
ANGLE smoke test linked 25 shader pairs including both ground-water depth
modes. The QA browser launcher stopped before startup with `Win32_Process:
Access denied`.

The native ANGLE D3D11 A/B probe uses the real v7 water geometry and production
shader on an RTX 5080, at 2560 × 1440, High, Clear Nortada, 4 December 2026
at 13:00 local time. Each case takes 90 GPU timer samples after 48 warm-ups.
The mirror texture is a synthetic shore sample used to isolate the capture
weight. Timings cover one water submission, including the reflection sample.
They exclude scene capture, mip generation, terrain occlusion, landmark
geometry and post-processing.

| Camera | Water triangles | Median GPU ms before → after | p95 GPU ms before → after |
|---|---:|---:|---:|
| Sete Cidades brief pose | 4,297 | 0.006 → 0.009 | 0.012 → 0.013 |
| Sete Cidades overview | 2,345 | 0.023 → 0.035 | 0.024 → 0.036 |
| Fogo | 3,377 | 0.048 → 0.069 | 0.048 → 0.069 |
| Furnas | 3,748 | 0.058 → 0.085 | 0.058 → 0.086 |
| Alqueva | 4,035 | 0.032 → 0.044 | 0.032 → 0.044 |
| Castelo do Bode | 7,242 | 0.018 → 0.024 | 0.018 → 0.025 |

At the overview's sampled pixels, Azul was RGB `[19,28,46]` and Verde was
`[25,38,20]`, with a hue separation of 116.7° versus 5.5° before. Switching
off the planar term produced `[9,22,46]` and `[15,32,20]`. At the other
sampled lake pixels, planar on/off also changed the result. For example,
Fogo produced `[75,79,62]` versus `[38,58,63]` and Castelo do Bode
`[28,34,35]` versus `[12,25,39]`. The Alqueva centre sample is in sun
glitter. Capture and full-scene timing remain integration measurements.

A paired Node benchmark alternated the worker builder from 7607d24 with
Wave 12 on already decoded v7 tiles. The first 32 runs per version warmed
up the same tile, followed by 200 timed runs per version. Times include
the marine field and any optional lake metadata and geometry.

| v7 L0 tile | Median worker ms before → after | p95 worker ms before → after |
|---|---:|---:|
| Sete Cidades bridge `4/0/-67/66` | 1.344 → 1.350 | 1.437 → 1.451 |
| Fogo `4/0/-14/46` | 1.517 → 1.519 | 1.574 → 1.579 |
| Alqueva bank `0/0/114/-310`, four trees | 1.675 → 1.705 | 1.769 → 1.818 |
| Ribeira `0/0/-79/319` | 3.038 → 3.050 | 3.174 → 3.183 |

The existing 30 ms ground checks exclude water and compare terrain, roads
and areas. All seven assertions passed in isolation. The dense synthetic
fixture ran at 11.02 ms elapsed p95 in isolation and 12.59 ms in the full
suite. The five waterfront controls measured the following median batch
CPU p95 in ms per build.

| v7 waterfront control | Isolated | Full suite |
|---|---:|---:|
| Ribeira | 26.00 | 26.00 |
| Ribeira das Naus | 28.67 | 33.83 |
| Cais do Sodré | 20.83 | 21.00 |
| Gaia | 7.83 | 7.83 |
| Aveiro | 20.83 | 20.83 |

The repository-wide run completed in 149.08 s with 1,771 passes, two failure
entries and one skip. Both entries refer to the same Ribeira das Naus timing
assertion and its parent. The skip requires the absent Copernicus TIFFs.
The test paths are explicit so discovery can avoid the national `data/` tree.

```powershell
node --test --test-concurrency=1 --test-name-pattern '30 ms' test/ground/index.js test/ground/waterfront.test.js
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Known limitations

The probe and capture keep the fragmented v7 water elevations, including
local differences in Furnas and the reservoirs. Only the Sete Cidades landmark
uses the common 259.50 m datum with a small 2 cm draw offset. Coarse streamed
tiles retain the baked landcover outside the L0 vector footprint. The Sete
Cidades landmark extends both surfaces across the full lake outlines while
the bridge tile is visible. The Alqueva trunk positions are an approximation
generated from a procedural seed and shoreline geometry.

### Research sources

- [São Miguel Natural Park, Sete Cidades](https://parquesnaturais.azores.gov.pt/en/parques/9/areasprotegidas/122)
- [Azores Geopark, the Sete Cidades caldera and its two lakes](https://www.azoresgeopark.com/media/docs/Local_Stories_of_Our_Volcanoes.pdf#page=14)
- [São Miguel Natural Park, the Lagoa do Fogo pumice beach](https://parquesnaturais.azores.gov.pt/en/parques/9/areasprotegidas/105)
- [Azores water management plan, classified lakes](https://servicos-sraa.azores.gov.pt/grastore/DRA/PGRHA_2022-2027/PGRH-A_2022-2027_RS.pdf#page=68)
- [APA, classified reservoirs](https://apambiente.pt/agua/lista-de-albufeiras-lagos-e-lagoas-classificados)
- [EDIA, preparation of the Alqueva reservoir](https://biblioteca.edia.pt/BiblioNET/Upload/PDFS/M03739.pdf#page=148)

### Integration requests

Replay in `/?manual=1&profile=1` on v7. Use 2560 × 1440, 67° FOV, High,
Clear Nortada and 4 December 2026. Set time scale to zero, call
`__game.setTime(13)` and `__game.teleport(lat, lon, { exact: true, mode: 'fly', h })`.
Set `__game.player.yaw` and `.pitch` after teleport. Step at 1/60 s until the
L0 tiles settle. Record `__game.stats().draws` and `.renderTimings` for 120
settled frames, including a comparison with 7607d24.

| View | Latitude, longitude | Fly h (m) | Yaw | Pitch |
|---|---|---:|---:|---:|
| Sete Cidades brief pose | 37.8590, −25.7920 | 350 | π | −0.35 |
| Sete Cidades, both colours across the bridge | 37.8550, −25.7940 | 525 | −1.44 | −0.42 |
| Lagoa do Fogo towards the northwest pumice beach | 37.7640, −25.4730 | 690 | 1.23 | −0.18 |
| Furnas across the lake from the east | 37.7570, −25.3270 | 430 | 1.24 | −0.26 |
| Alqueva towards the southern shore | 38.2500, −7.4500 | 240 | 3.09 | −0.51 |
| Castelo do Bode towards the reservoir | 39.5500, −8.3200 | 280 | −2.22 | −0.35 |

The exact Sete Cidades brief pose looks south of the bridge and samples
Verde in the ANGLE water draw. The overview samples both lakes in a single
frame. The bridge landmark tile is in the High L0 set for both poses. Check
for bank silhouettes and wind ripples at Fogo, Furnas and the reservoirs.
For a closer Alqueva check, use `38.24924, -7.45022`, fly h 163 m,
yaw π and pitch −0.25. One snag in the wet margin is at
`38.2487311, -7.4502168`.

### Enum requests

None.

## Wave 14 (W104)

### Implementation

W102's complete OSM outlines replace tile-local water fragments at the managed lakes.
The Fogo polygons share one plane, with their common interior edges cancelled. Azul
and Verde share a 259.70 m plane and keep their blue and green optical profiles.
The Sete Cidades landmark keeps the bridge while the streamed surfaces provide the
water. The ocean plugin uses the same planes for mirror captures and clips channel
ribbons at managed reservoirs. Existing PTT1 tiles remain compatible.

Each managed plane sits 0.20 m above its reference DEM datum. The ocean plugin lowers
the flat render bed inside the vector outline to 1.25 m below the water plane over
the first four metres of shore distance. It preserves elevated banks and the original
collision heightfield. Opaque depth testing lets those banks meet and occlude the water.
All shared tile edges sample the same 4 m lattice. Interior sample spacing is 4, 16,
32 and 64 m at L0 through L3, with adaptive quads over deep water. The shoreline shader
filters the bank colour over one pixel. The ground bitmap clears managed lake pixels
and their two-cell raster spill to the dry palette.

The coastal staircase came from the marine raster occupancy test and its derived
optical depth. The open-coast surface, seabed and swash use signed distances to the
directed OSM shoreline at L0 and L1. The ocean atlas carries those distances in a
separate R8 channel with one ghost cell on each side. Its backing allocation is
4,326,400 bytes. Interpolation shares the same samples across equal LOD tile edges.
The optical field blends back into the raster depth proxy from 30 to 46 m. The
classified estuary and harbour paths retain their existing extents. Above-water
terrain can still occlude the vector coast in shallow or steep locations.

The old horizon strip projected to a flat plane's horizontal vanishing line. The
projective outer ring now supplies viewport coverage for an analytic ray intersection
with the same Earth radius as the sky shaders. It drops sea and seabed fragments
beyond tangency, writes the projected surface depth and converges to the directional
sky-view LUT and its local fog at tangency. At 1,250 m the tangent lies 126.10 km away.
It remains covered by the projective ring with the regular camera far plane at 125 km.

The prior offshore foam gate sampled the distance-to-cell-centre channel of the
Voronoi foam texture. That channel introduced rounded cells into the broad whitecap
pattern. Offshore caps now use elongated gusts and wave crests. The Voronoi texture
continues to supply the lace at breaking surf and splash fronts. The ocean also uses
smooth, zone-anchored wind-wave phase variation and filters the grazing sky lookup.

### Interfaces and commands

```js
buildWater(tile, opts = {}) // -> MeshBuffers[], including ocean.lake for managed basins
createWaterMaterial(ctx, { strictDepth = false } = {}) // -> THREE.ShaderMaterial
lakesForTile(tile, margin = 0) // -> Lake[]
lakeShoreDistance(lake, easting, northing, limit = Infinity) // -> signed metres, positive inside
buildLakeMeshes(tile, candidates = lakesForTile(tile)) // -> MeshBuffers[]
lowerLakeFloor(positions, tile, candidates = lakesForTile(tile)) // -> Float32Array
lakeLandcover(tile, landcover) // -> render-only landcover, original object if unchanged
vectorShore(tile, size, n) // -> Uint8Array((n + 2) ** 2) | undefined
sampleVectorShore(field, n, u, v) // -> signed metres, positive at sea, or undefined
seaHorizon(height) // -> { distance, sinDip }
seaHorizonDistance(height, rayY) // -> metres along a unit ray, or Infinity
```

The `ocean.lake` batch uses `aWater` fields for signed shore distance, marker 3
and optical profile. The optional marine worker field is `data.shore`. Both use
the existing tile transport. The lake snapshot can be regenerated from
`data/features-v4` with `node client/ocean/tools/lake-snapshot.mjs data/features-v4`.

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs --wave14
node client/ocean/tools/scene-probe.mjs data/tiles-v8 fogo high settled --column
node client/ocean/tools/scene-probe.mjs data/tiles-v8 alqueva high parents --column
node client/ocean/tools/scene-probe.mjs data/tiles-v8 sete-cidades-overview high settled --column
```

### Measurements

The final focused Node 24.19.0 run passed 110 tests in 4.90 s. Across seven
baked L0 lake controls, 134,723 interior flat-bed triangles had a minimum
render separation of 1.250 m. A test of 512 positions on a shared Alqueva
edge found identical wet intervals, elevations and optical distances at equal
and mixed levels. The v7 L0 Alqueva shallow-mask zero crossing deviated by
at most 1.770 m over 3,192 samples. Fogo measured 0.642 m, Azul 0.814 m and
Verde 0.658 m. The v8 coastal probe measured maximum deviations of 0.142 m
at Praia da Marinha (17 segment centres) and 0.144 m at Cape St Vincent
(18 centres) from the respective bundled vector segments. The coastal
snapshot carries metre-rounded coordinates.

The production-worker mesh replay on v8 returned 16 centre-column water
hits at Fogo, all at 574.70 m. The parent-only Alqueva replay returned five
L2 water hits at 145.70 m. The Sete Cidades centre column had three lake hits
at 259.70 m. The palette test keeps the wet- and deep-water hue differences
between Azul and Verde above 70 degrees.

The standalone ANGLE Sete Cidades overview on 4 December 2026 at 13:00 local
sampled Azul at RGB [19,30,47] and Verde at [33,44,22], with the synthetic
planar target enabled. It linked 37 shader pairs. Water-only draw median
and p95 were 0.045 and 0.047 ms, compared with 0.024 and 0.024 ms for the
pre-W96 geometry and shader. This check excludes the terrain and landmark.

Native ANGLE on the RTX 5080 linked 35 shader pairs. The ocean horizon
colour and the production sky display shader agreed to 0/255 across 32
sample rays at each of 0, 100 and 1,250 m with the same directional test LUT
and daytime fog. The camera benchmark used v8, High, Clear Nortada, 21 June
2026 at 13:00 local, 2560 × 1440 and 90 samples after 48 warm-ups. It timed
the water draw alone against 03da837.

| Camera | GPU median before → after | GPU p95 before → after |
|---|---:|---:|
| Off Cape St Vincent | 0.259 → 0.269 ms | 1.691 → 0.314 ms |
| Fanal | 0.091 → 0.280 ms | 0.095 → 0.675 ms |

A Cape ablation compared the horizontal two-pixel second difference of the
green channel over 286,608 samples in the 100–420 m view strip. On the old
shader, the RMS was 2.213 code values. It fell to 1.873 with foam disabled,
1.746 with a constant sky reflection, and 1.987 with short wind normals
disabled. Disabling cloud shading measured 2.253. The new draw measured
2.778, with 2.068 when foam was disabled. The fixture isolates surface
terms with a generated clear-sky LUT and average cloud shading. It shows
that multiple surface terms contribute to small-scale contrast. The pixel
statistic does not assess the shape or realism of the wave pattern in the
integrated scene.

Paired, warmed worker-side runs measured marine field generation, landcover
selection and water geometry on already decoded v8 tiles. Each number is
median / p95 milliseconds, with 36 samples at L0 and 16 at L2 and L3.
Render bed adjustment, transfer and bitmap paint are outside this timing.

| Tile | Baseline | W104 | Water triangles before → after |
|---|---:|---:|---:|
| Marinha `0/0/-49/-560` | 5.05 / 5.58 | 5.40 / 6.03 | 1,304 → 1,304 |
| Cape `0/0/-150/-573` | 4.24 / 4.55 | 4.62 / 5.43 | 2,732 → 2,732 |
| Fogo `4/0/-14/46` | 1.46 / 1.65 | 3.19 / 3.60 | 20 → 2,208 |
| Alqueva L0 `0/0/116/-308` | 2.51 / 4.23 | 9.53 / 11.27 | 49 → 6,391 |
| Alqueva L2 `0/2/7/-20` | 2.31 / 3.43 | 55.74 / 71.81 | 0 → 35,517 |
| Alqueva L3 `0/3/1/-5` | 1.46 / 3.88 | 103.09 / 133.03 | 0 → 69,859 |

The repository suite reported 1,834 passes, two raw Copernicus TIFF skips
and five failure entries in 223.15 s. Four waterfront cases exceeded
30 ms and their parent also failed. All seven assertions passed in the
isolated ground run. Its elapsed time was 38.02 s.

| Ground control | Isolated p95 (ms) | Full-suite p95 (ms) |
|---|---:|---:|
| Dense L0 elapsed | 17.88 | 15.52 |
| Ribeira CPU | 28.67 | 31.33 |
| Ribeira das Naus CPU | 28.67 | 41.83 |
| Cais do Sodré CPU | 23.50 | 33.83 |
| Gaia CPU | 7.83 | 13.00 |
| Aveiro CPU | 20.83 | 36.50 |

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test --test-concurrency=1 --test-name-pattern '30 ms' test/ground/index.js test/ground/waterfront.test.js
```

### Limits

The lake snapshot covers the W102 basins. Other lakes use their original
baked surfaces. High terrain inside an outline can still move a reservoir's
visible shore inward relative to its mapped maximum extent. Coarse Alqueva
geometry is the largest new worker cost. The horizon comparison uses the
shared sky LUT and fog. Composited clouds, city glow and browser pixels
were outside that test.

### Integration requests

Replay the seven cameras in `tools/qa/cameras/wave14-W104.json` on v8 in
High, Clear Nortada, on 21 June 2026. Compare the three lakes with the Wave
12 and Wave 13 captures. Inspect the Alqueva parent-to-child transition,
the exposed headlands, and the sky line at the Fanal and the cape. The Cape
reflection camera is the visual check for crest shape and cloud reflections.
The QA browser capture runs on the architect's host.

A future national bake can supply a stable water-body ID, shoreline and
water level at each LOD to extend the lake path beyond the snapshot.

### Enum requests

None.

## Wave 15 (W110)

The Atlantic surface and seabed now form their eye rays from homogeneous
world points and evaluate the same sea-sphere intersection, tide, and
horizon fade. The underlay stops at the start of the surface's sky fade.
This keeps an opaque floor fragment out of the tangent region even when
the two grids interpolate or quantise depth differently. The above-water
floor samples the marine mask at the sea intersection along the ray.
Immersed views keep the existing seabed sampling.

The Fogo shore uses a one-metre lattice in cells where the wet boundary can
cross the square. A 0.70721 m inward margin bounds the error of linear
distance interpolation there. The rule applies across levels, with the
previous sampling in the interior and a common 574.70 m water plane.
In the Wave 14 v8 replay the visible lake projection extended 0.812 m
outside the mapped bank at the worst sampled point. The new mask passes
933 dry and 409 interior probes across three of those exposed patches.
The Fogo control `4/0/-14/46` has 5,738 triangles, up from 2,208.

The reservoir audit found no above-plane vertex changed by
`lowerLakeFloor`. For example, on the baseline v8 camera tile
`0/0/116/-308`, all 5,254 changes were at or below 145.70 m.
`gnd.bank` already contained 590 triangles before the ocean pass. A
height-only edit leaves the planar triangle area unchanged, and the
probe found no changed vertical terrain triangle crossing the water
plane. The lower bed supplies the 1.25 m interior depth clearance. W111
owns the shore geometry and colour changes for the reported slivers.

The ocean scene hook uses `userData.meshKey` within the tile group and edits
the live position attribute. Its undo keeps the geometry that it edited,
so a later replacement geometry does not receive another mesh's old
positions. Inland water is distinguished from the legacy sea batch by its
water kind when collecting reflection objects.

### Interfaces and repeatability

```js
buildWater(tile, opts = {}) // MeshBuffers[], including the aligned L3 Alqueva snapshot
buildLakeMeshes(tile, candidates = lakesForTile(tile)) // MeshBuffers[] built from vectors
alquevaRootMesh(tile, lake) // MeshBuffers | undefined, worker-side decoded snapshot
lowerLakeFloor(positions, tile, candidates = lakesForTile(tile)) // Float32Array
seaViewGLSL // GLSL chunk defining seaViewVector, seaViewHit, seaCurvature and seaHorizonAir
```

> **Architect, integration:** the Alqueva L3 snapshot below was **not integrated**.
> It added 1.36 MB (593 kB gzipped) to the tile worker's static imports for every
> player, to save about 100 ms once, off the main thread, on one L3 tile. Defect 49
> stays open for a general fix (a faster mesher or bake-time lake meshes). The
> snapshot files, its generator and its test are not in the repository, and
> `buildWater` builds every lake procedurally.

The Alqueva L3 snapshot is generated from the existing vector mesher for all
four intersecting L3 tiles. It packs coordinate deltas, the exact Float32
shore values and the same index order. The worker reconstructs fresh
transferable buffers on each build. Tests compare all attributes and
indices with the procedural output and exercise a real transfer.
The generated module adds 1,359,882 source bytes (593,374 bytes with
Node's default gzip) through the worker's ground builder. Updating the
bundled Alqueva outline or the L3 mesher requires regenerating the
snapshot. The v5 through v8 Alqueva controls build the same
69,859-triangle water surface from the existing PTT1 tiles.

```powershell
node client/ocean/tools/alqueva-roots.mjs
node client/ocean/tools/alqueva-roots.mjs --check
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs
```

### Measurements

The isolated Node 24.19.0 comparison uses the decoded v8 Alqueva
`0/3/1/-5` tile, the ocean field build and the worker's inland water
geometry call. After 12 warm-ups, 36 timed builds measured 106.93 ms
median and 119.80 ms p95 on Wave 14. The final isolated result was
6.28 ms median and 9.24 ms p95, with a 9.69 ms first timed build.
These times exclude module loading, decoding the tile, ground texture
painting, transfer and GPU rendering.

The focused Ocean and water run passed 119 tests. The full run measured
8.24 ms median and 11.61 ms p95 on the Alqueva L3 case. It finished in
251.02 s with 1,867 passes, two missing-Copernicus-TIFF skips and five
failure entries from four L0 ground timing controls and their parent.

| Ground control | Isolated CPU p95 | Full-suite CPU p95 |
|---|---:|---:|
| Ribeira | 36.50 ms | 39.17 ms |
| Ribeira das Naus | 39.17 ms | 44.33 ms |
| Cais do Sodré | 28.67 ms | 33.83 ms |
| Gaia | 10.33 ms | 10.33 ms |
| Aveiro | 28.67 ms | 31.17 ms |

The Ribeira and Ribeira das Naus cases also exceeded 30 ms in the
47.52 s isolated run of the Ground test. That benchmark measures terrain,
roads and areas, before Ocean's scene hook and inland water construction.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test --test-concurrency=1 --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

The homogeneous geometry test evaluated 570,105 downward view rays from
2 to 3,000 m, over pitches from -0.6 to 0.1 and three tide levels. No
seabed hit survived above the sea horizon. Native ANGLE/D3D11 on an
RTX 5080 linked 27 shader pairs. The limiting sea and sky colours agreed
to 0/255 on 32 test rays each at 0, 100 and 1,250 m. The integrated frame's
luminance step remains a capture check on the host.

### Integration requests

Run [the four Wave 15 cameras](../../tools/qa/cameras/wave15-W110.json)
on the Wave 14 and Wave 15 clients with v8 tiles, High, Clear Nortada, and
21 June 2026 at 13:00 local. The JSON is suitable for the repository's
isolated headless capture tool on the host. Compare the Fanal luminance
step at x = 600 and rows 110–180 with the earlier 123/255 capture and
16/255 seabed-hidden control. Compare the cape fade, the Fogo right bank,
and Alqueva's natural shore after W111's terrain changes. Integrated
images are pending the host replay.

### Enum requests

None.

## Wave 16 (W115)

### Horizon and depth

The Fanal surface was rasterized over the band in the 1280 × 720 ANGLE
replay. The seabed passed the depth test in front of it. The surface
wrote depth at the curved sea intersection while the seabed used the
hardware depth of the flat proxy grid. Both draws now project the
curved intersection with the same depth function. Above water, the
seabed adds its vertical separation along the view ray before projecting
depth. The existing tangent fade, marine occupancy and immersed
depth path still apply.

`node client/ocean/tools/shader-smoke.mjs --coverage` compiles the shaders
and draws the actual surface and seabed grids separately and together in
native ANGLE. It uses production clipping, occupancy, horizon and depth
logic, with flat marker colours for pixel counting. The fixture
sweeps nine heights from 2 to 3,000 m, eight pitches from −0.6 to 0.1,
and conventional and logarithmic depth. Each mode checks the 67° FOV
Fanal camera at 1280 × 720. The surface mask is also compared against
the analytic tangent with a `1e-5` tolerance in the vertical component
of a unit ray to account for subpixel raster precision.

On ANGLE/D3D11 and the RTX 5080, the pre-fix conventional depth draw had
106,106 bed-over-surface pixels across the sweep, including 35,528 at
Fanal. The patched draw has zero in both depth modes. The surface mask
covers all 2,549,804 seabed pixels per mode. The same harness compiles
and links 31 shader pairs.

### Exposed surf

The R8 vector shore page now covers 160 m. Its inner 32 m retain
0.38 m quantization and the rest use about 3.05 m steps. Surf,
shallow colour, spray and sand swash use the vector distance across
the full breaker envelope. The previous blend to the landcover
distance at 30–46 m compressed crest contours into straight-sided
lines when the raster moved the coast inland. The same 130² page
layout and 256-layer atlas allocation support both field tiles and
nearshore sea tiles absent from the bake. The sea path constructs its
small vector pages from the same directed shoreline on admission.
The existing 46 m vector occupancy limit and classified harbour and
estuary masks remain in effect.

The v8 tests estimate the old shader's distance from its raster blend
and compare both versions to the nearest mapped shore segment.

| Site | Probes | Maximum old → new error |
|---|---:|---:|
| Cabo Espichel | 206, including 17 in absent sea tiles | 66.74 → 1.45 m |
| North of Espichel | 27 | 5.89 → 1.20 m |
| Arrábida | 27 | 23.22 → 1.05 m |

### Lake meshing

The mesher uses in-place spatial partitions and evaluates short
distance queries against local edge bins. Segment directions and
reciprocals are computed once when the outline index is built. The
L3 interior uses 128 m samples, with the same 4 m refinement along
tile edges that cross the optical fringe. L0–L2 retain their previous
interior spacing. This reduces triangle count and can simplify narrow
inlets while the L3 parent is visible. The runtime index stores
outline segments, with all tile geometry generated on demand.

`node client/ocean/tools/lake-benchmark.mjs data/tiles-v8 [baseline-revision]`
measures the ocean worker field and `buildWater` together on decoded
tiles. The timing excludes tile decoding, texture painting, transfer
and rendering. It uses 12 warm-ups and 36 timed builds. The isolated
workspace L3 p50/p95 were 21.73/25.52 ms. The first call took 103.86 ms,
including the one-time shoreline index construction.

The comparison during the repository run on Node 24.19.0 used
`44d32fc`. This puts both baselines under the same concurrent load.

| v8 tile | Baseline p50/p95 | Workspace p50/p95 | Lake triangles |
|---|---:|---:|---:|
| Alqueva L3 `0/3/1/-5` | 68.29 / 116.35 ms | 31.88 / 59.35 ms | 69,859 → 28,145 |
| Alqueva L2 `0/2/7/-20` | 24.99 / 29.00 ms | 26.06 / 32.37 ms | 35,517 |
| Alqueva L0 `0/0/116/-308` | 6.54 / 9.87 ms | 6.32 / 9.11 ms | 6,391 |

The first L3 call under the same load took 326.02 ms on the
baseline and 110.94 ms in the workspace.

All four v5–v8 bakes produce 28,145 L3 Alqueva triangles at
145.70 m and a 16,900-byte Espichel shore page from the same baked
format. The coarse regression test checks 81 wet and 110 dry samples
against the mapped Alqueva outline beyond the interior grid's
diagonal error bound. Existing Fogo and mixed-LOD seam tests also pass.
The focused Node suite passed 117 tests in 5.02 s.

The repository suite passed 1,892 tests with zero failures and two
skips for missing raw Copernicus TIFFs in 173.50 s. The bare test
runner's discovery was stopped after more than eight minutes in the
national data tree. The explicit discovery below covers the 118
scripts in `test/` and both landmark tests outside that tree.

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs --coverage
node client/ocean/tools/lake-benchmark.mjs data/tiles-v8
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Interfaces

```js
vectorShore(tile, size, n) // Uint8Array((n + 2) ** 2) | undefined
sampleVectorShore(field, n, u, v) // number | undefined, signed metres, positive offshore
createCoastAtlas(THREE) // existing atlas with sampleSurface(east, north) for the filtered optical field
buildLakeMeshes(tile, candidates = lakesForTile(tile)) // MeshBuffers[]
seaDepthProjectionGLSL // GLSL chunk defining seaProjectedDepth(ray, distanceToHit)
```

### Integration requests

Replay [the seven Wave 16 cameras](../../tools/qa/cameras/wave16-W115.json)
in the integrated client on v8, High, Clear Nortada, 21 June 2026.
Use 1280 × 720 and a vertical FOV of 67° for Fanal. Check the horizon
at Fanal, Cape St Vincent, Cabo Girão and 2 m above the sea. At Espichel
and Arrábida, check the crest and shallow fringe as tiles stream in.
At Alqueva, compare the L3 parent and finer tiles as they replace it.
Integrated browser frames are pending host capture.

### Enum requests

None.

## Wave 17 (W121)

The exposed ocean, its marine underlay and the CPU surface query share the vector occupancy rule. A valid dry sign overrides the exposed raster even beyond 46 m. The existing 46 m seaward override, vector-distance foam controls and tidal and marina priorities remain in use. The sea-bed adjustment skips the vector land side at every signed distance. Ground restores a wet rock or sand surface within the directed coastline. No additional atlas texture or tile format field is used.

Implicit L0 and L1 sea admissions reconstruct low land slivers if a vector coast crosses the tile. The Ocean scene hook owns and disposes that geometry on removal and shares a single platform material across these admissions. Omitted tiles away from the mapped coast continue to use the ordinary sea fallback. The usual Ground worker supplies platforms for decoded tiles. See [the Ground audit and measurements](../ground/NOTES.md#wave-17-w121).

```js
vectorOccupancy(raster, distance) // numeric byte occupancy, raster when distance is undefined
createCoastAtlas(THREE).sample(east, north, crossEdges = true) // wet now includes valid exposed vector occupancy
lowerSeaFloor(positions, data, size) // Float32Array, preserves all vector-land render vertices
```

Native ANGLE/D3D11 on an RTX 5080 linked 33 shader pairs, including the platform with sky and with sky plus swash. The horizon sweep reported zero surface gaps, depth wins or horizon errors on 2,549,804 seabed pixels in each of the conventional and logarithmic depth runs. The Foz and Cascais open-water probes were moved offshore after the previous coordinates were measured 7.42 m and 10.79 m inside the vector coast. The tidal, harbour and reservoir probes stayed in place. The Espichel optical fringe still reaches the vector line with the previous maximum measured error of 1.45 m across 206 probes.

```powershell
node client/ocean/tools/shader-smoke.mjs --coverage
node --test --test-concurrency=1 'test/ocean/*.js' 'test/ground/*.js'
```

### Integration requests

Replay the paired Espichel cameras on v8. At High with Clear Nortada, check foam on the seaward side of dry rock under the 79 m and 18 m views. Inspect the Piedade and Arrábida rock-to-sand transitions, then compare the Ribeira quay and tidal water. Integrated browser frames are pending host capture. [Wave 17 camera file](../../tools/qa/cameras/wave17-W121.json)

### Enum requests

None.

## Wave 18 (W125)

The tile worker awaits optional `prepare(tile, signal)` builder exports before
constructing ground or plugin payloads. The Coast and Lakes indexes are lazy.
Coast uses directed centimetre chains in 4,096 m cells with a 176 m halo and
west-edge winding. Ground classification, rock platforms and surf use that
same geometry. The compact legacy snapshot has the original coordinate
values. A missing regional asset leaves the coarse coast available.

The ten managed lake outlines retain their original water levels, feature IDs
and geometry. Each lake loads only when its bounds meet a tile query.
Alqueva spans five storage parts. Ground uses the prepared outlines for
meshes and shore pigment. The worker applies render-bed lowering before
transfer and keeps collision terrain unchanged. With an unavailable lake
shard, baked water features and landcover remain usable. A coarse tile without
baked polygons cannot supply the managed lake surface in that case.

```js
prepare(tile, signal?) // Promise or undefined, Ocean worker builder
prepareTileBuilders(tile, preparers, signal?, timings?) // Promise<void>
coastForTile(tile) // { index, ox, oy, precise? } | undefined, synchronous
prepareLakes(tile, signal?) // Promise<boolean> | undefined
lakesForTile(tile, margin = 0) // Lake[], browser callers must prepare first
```

The loader, format, Node compatibility path, offline rebuild and future
waterfront/landscape migration are documented in
[Regional assets](../../shared/REGIONAL.md). The exporter replaces the
historical `lake-snapshot.mjs` workflow.

```powershell
node pipeline/regional/export.mjs data/features-v4
node --test --test-concurrency=1 'test/regional/*.js' 'test/ocean/*.js' 'test/workers/*.js'
node pipeline/regional/measure.mjs a346537 data/tiles-v8
```

### Measurements

The national export produced 655 files including two indexes. Coast took
2,478,118 raw bytes and Lakes took 780,536 raw bytes, for 3,258,654 bytes
total. The largest file is 124,013 bytes. A second export produced identical
SHA-256 digests for the assets. Each worker's LRU is bounded by
96 entries and 8 MiB of raw assets. With both performance tiles visited, the
loader held four entries totalling 29,232 raw bytes.

In a separate Node process with explicit garbage collection, visiting and
indexing every coast cell left 339,150 raw bytes and about 9.82 MB of extra
heap over the warmed coarse snapshot. Adding lake queries at Sete Cidades,
Alqueva and Castelo do Bode brought the retained values to 1,033,032 raw
bytes and about 73.99 MB of extra heap. Most of the latter comes from the
existing whole-lake distance indexes.

The local source comparison sampled OSM at intervals of at most 4 m within
450 m of each camera. Espichel measured a maximum offset of 1.975 m across
610 samples and a longest edge of 24.920 m. Piedade measured 1.955 m across
762 samples and a longest edge of 24.784 m. On the cross-cell seam at
Espichel, all 128 side queries and interpolated signed distances agreed.

The startup benchmark sums distinct JavaScript assets in the static import
closure of the main/worker roots and dynamically selected builder and plugin
entry points. Gzip is measured separately for each file, as on HTTP.
Fetched JSON sits outside that startup graph. The W125-only measurement keeps
unowned modules at `a346537` so concurrent changes in other workstreams do
not affect the comparison.

| Startup graph | Raw bytes | Gzip bytes |
|---|---:|---:|
| Before (`a346537`) | 7,191,368 | 2,528,636 |
| W125 with unowned code pinned | 6,356,654 | 2,229,343 |
| W125 reduction | 834,714 | 299,293 |
| Lake module removed | 772,315 | 296,468 |

The concurrent worktree snapshot measured 6,414,538 raw and 2,249,444 gzip
bytes. Its aggregate gzip reduction was 279,192 bytes at the time of the
measurement.

The High L0 benchmark alternates the same decoded v8 tile under the two
builders, with 20 warm-ups and 60 measured runs per version. It measures the
tile worker's base payload and, separately, adds the 512² colour raster.
Browser canvas overlays, transfers and GPU work are outside the interval.
The first-visit preparation numbers are from Node filesystem reads.

| v8 L0 site | First prepare | Cached prepare p50 / p95 | Isolated payload p95 before → after | Isolated with raster p95 before → after |
|---|---:|---:|---:|---:|
| Espichel `0/0/-186/-271` | 3.343 ms | 0.019 / 0.032 ms | 18.775 → 16.554 ms | 29.507 → 24.667 ms |
| Piedade `0/0/-93/-562` | 0.926 ms | 0.019 / 0.042 ms | 15.143 → 14.672 ms | 28.955 → 29.615 ms |

During the initial concurrent suite, before the final nearest-segment
optimisation, payload p95 was 36.037 → 35.829 ms at Espichel and
12.637 → 14.577 ms at Piedade. Including the raster gave 58.714 → 52.258 ms
and 29.647 → 31.817 ms respectively. The concurrent Piedade payload exceeded
the 10% allowance in that run. The final isolated comparison passed the
allowance at both sites.

The final focused run passed 116 tests. Direct comparison with `a346537`
confirmed identical coarse ocean output at Peniche and Arrábida, and identical
lake-water meshes at Sete Cidades L0, Alqueva L0 and Alqueva L3. The meshes had
2,489, 6,391 and 28,145 triangles respectively.

The concurrent repository run stopped with an operating-system resource
error. The serial retry finished in 316.86 s with 1,945 passes, nine failure
entries and two missing-Copernicus-TIFF skips. Regional, Ocean and Workers
passed. The failure entries covered four Ground platform vertex-count
assertions and one drawdown shader assertion in concurrently modified Ground
files, the Ribeira das Naus timing check and its parent, a Wave 7 Landmarks
registry assertion, and a Wave 8 Landmarks test that ran out of array-buffer
space. The real Lisbon PBF slice passed in the serial run.

### Integration requests

Deploy `client/regional/` as static assets alongside the client. Replay the
[five Wave 18 views](../../tools/qa/cameras/wave18-W125.json) on v8 at High.
Check the rock and surf contact at Espichel, Piedade, Peniche and Porto Moniz.
Check the water planes and drawdown margin at Sete Cidades. All five camera
records passed the schema validator. Integrated frames remain pending on the
host under the Wave 5 browser rule.

### Enum requests

None.

## Wave 19 (W131)

### Exposed surf

The shore foam follows the existing wet mask and fetch test. It now uses the
smoothed seaward normal to weight the incoming swell. Two seeded value-noise
fields in zone metres (19 m and 3.4 m), plus the travelling wave phase, vary crest
timing, foam coverage and cross-shore width. The finer field reduces the opacity
of individual bubbles between foam sets. A soft fade at the exact waterline
diminishes the outline at sharp coastal junctions. The foam gate and spectrum
still account for swell, shelter and tidal water. The shoreline bitmap, vertex
waves, offshore whitecaps and sandy runup keep their respective paths.

The Arrábida High v8 replay at 19:57 WEST resolves the reported foreground patch
on the Atlantic surface. The isolated ocean draw sampled 40,417 foreground
pixels at roughly 1.3–6.1 m optical depth. Removing the synthetic shelf pigment
reduced mean cyan excess from 31.02 to 17.16 on the linear RGB8 readback. Removing
foam or replacing sky reflection left excess above 30. The CPU visibility trace
also found 125 of 148 wet rays unobstructed, with zero ground-water draws. The
marine shelf now attenuates green and blue more strongly, using coefficients
0.27/0.22/0.20. Red attenuation, optical depth, the exact water mask, and the
dedicated river and lake pigments keep their existing values.
On the same pixel set, the revised spectrum brought mean RGB from
27.43/54.82/62.09 to 26.73/46.92/55.39. Mean cyan excess fell to 24.43/255,
a 21% reduction. The isolated surface comparison uses linear readback before
the integrated tone mapping and postprocessing.

### Interfaces

```glsl
vec2 exposedSurfNormal(vec2 localXZ, vec4 coast);
vec2 shoreFoam(vec2 localXZ, vec4 coast, float swell, float calm, float islands,
    vec2 seaNormal, vec2 swellHeading, float footprint);
```

`exposedSurfNormal` returns a unit seaward vector in the east/south frame or zero
for a sheltered location. `shoreFoam` returns bubble coverage and an opacity
multiplier. Measurements use metres and the same floating origin as the atlas.
The JavaScript `seaTransmission(depth, estuary = 0)` still returns linear RGB
transmission as a three-element array.

### Verification

ANGLE/D3D11 on an RTX 5080 sampled three straight 300 m coasts at 0.25 m intervals,
across five shore distances and twelve wave phases. The coefficient of variation
uses the pooled variance within the alongshore transects, divided by the overall
mean. A floating-origin shift produced identical RGB8 readback. At low swell
(0.20 m), mean intensity stayed under 0.021 for each profile.

| Profile | Probes | Mean foam before → after | Alongshore CV before → after | Longest above 0.5 before → after |
|---|---:|---:|---:|---:|
| West-facing rock | 72,000 | 0.3193 → 0.2860 | 0.048 → 0.712 | 300 → 22.00 m |
| Northwest-facing rock | 72,000 | 0.3180 → 0.2963 | 0.082 → 0.700 | 300 → 18.00 m |
| West-facing sand | 72,000 | 0.1778 → 0.1900 | 0.032 → 0.900 | 300 → 16.75 m |

The final ANGLE run linked 38 vertex/fragment pairs. Three horizon checks gave
zero RGB difference across 32 samples at each of 0, 100 and 1,250 m. The High v8
ocean-only timing compares `2380aea` with the workspace at 2560 × 1440, with 90
GPU samples per run and the serial repository tests active in parallel.

| Pose | Median GPU ms before → after | p95 GPU ms before → after |
|---|---:|---:|
| Arrábida, 21 June at 19:57 WEST | 0.115 → 0.118 | 0.134 → 1.403 |
| Espichel, 21 June at 13:00 WEST | 0.271 → 0.282 | 3.032 → 2.952 |

The earlier isolated foam-only run measured 0.115 → 0.119 ms median at Arrábida
and 0.271 → 0.280 ms at Espichel. Its p95 changed from 1.765 to 0.152 ms and from
2.779 to 2.696 ms respectively. The p95 varies with the run. The GPU timing
covers the ocean draws and excludes the integrated scene and postprocessing.

The 121 isolated Ocean and ground-water tests passed in 6.89 s. The regression
test invokes a native shader readback and skips when the local ANGLE DLLs are
unavailable. The synthetic readback measures area-averaged foam at an unresolved
bubble footprint. The integrated scene still needs inspection for the resolved
texture, wet rock and platform contacts, and lighting after postprocessing.

The serial repository run finished in 488.93 s with 1,995 passes, four failure
entries and two skips for missing raw Copernicus TIFFs. The Ocean tests passed,
including the ANGLE regression. The failure entries were three v7 Ground
waterfront timing checks and their parent. The timed Ground operation builds
terrain, roads and areas before ocean shading. Test discovery used the repository
test scripts and the two standalone landmark suites to avoid traversing the
national data directory.

| Ground waterfront v7 control | Full-suite CPU p95 | Isolated CPU p95 |
|---|---:|---:|
| Ribeira | 33.83 ms | 31.33 ms |
| Ribeira das Naus | 33.83 ms | 33.83 ms |
| Cais do Sodré | 28.67 ms | 26.17 ms |
| Gaia | 10.33 ms | 10.33 ms |
| Aveiro | 31.17 ms | 28.67 ms |

The isolated retry took 45.45 s. Ribeira and Ribeira das Naus still exceeded
the 30 ms Ground budget.

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs --surf --wave19
node client/ocean/tools/scene-probe.mjs data/tiles-v8 arrabida high settled
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test --test-concurrency=1 --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

### Integration requests

Replay the [six W131 camera poses](../../tools/qa/cameras/wave19-W131.json) on v8
at High. Compare crest separation and the shelf edge at Espichel, Peniche and
Piedade, beach breakers at Nazaré, volcanic headland foam at Porto Moniz, and the
colour gradient in the Arrábida foreground. All six poses pass the camera schema
and have at least 42 m of clearance above the v6 DSM or mean sea level.
The integrated browser capture runs on the architect's host.

### Enum requests

None.

## Wave 20 (W141)

### Sea artefacts and cliff impact

The native replay reproduced the Cabo Girão parallelograms and the pale
Arrábida bands on the Atlantic surface. The same draw with the offshore
whitecap contribution disabled removed both patterns. It used the real
v8 coastal atlas and the production atmosphere LUTs. The old whitecaps
multiplied two long, coherent swell phases by broad synthetic gusts.
Their intersections made large, uniformly pale regions. The Arrábida
substrate gradient, coastal breakers, and atmosphere remain visible in
the diagnostic draw.

Offshore whitecaps now follow short wind-driven crests with metre-scale
variation in phase and coverage. The resolved contribution is blended
into fractional coverage over the pixel footprint. The 1.6% unresolved
value approximates resolved means of 1.67–1.84% over three grids of
262,144 points before wind and swell scaling. Resolved crests advect in
zone metres with wind direction. Wind, swell, shelter and
shore distance still control the amount of whitewater. The change uses
the existing texture bindings and surface draw.

The perspective replay places the visible Cabo Girão shore over 1.2 km
away. The optical shelf had already faded to the deep-water profile,
which took its shoreline distance out of the breaker range. Cliff
impact uses the wet side of the directed coast and a slope sample from
the backing ground. A distant sample reaches farther inland to resolve
the slope beyond the flattened DEM at the cliff foot. The exposed-fetch
test rejects sheltered water, and mapped beach weight reduces the
impact. Wet rock uses the existing broken packets and bubble texture.
Impact extends up to 24 m offshore and tapers out within 2.1 km of the
camera, using the existing coastline atlas and no new tile data.

### Interfaces

```glsl
float windWhitecaps(vec2 zoneXZ, vec2 heading, float time, float footprint);
vec2 shoreFoam(vec2 localXZ, vec4 coast, float swell, float calm, float islands,
    vec2 seaNormal, vec2 swellHeading, float footprint, float cliff);
```

`windWhitecaps` returns the unscaled fractional coverage. Positions
and footprints use metres in the east/south frame. Time is simulation
seconds. `shoreFoam` takes a steep-rock weight from zero to one and
returns coverage and opacity. The plugin and worker entry points retain
their signatures and baked-data interfaces.

### Verification

```powershell
node --test --test-concurrency=1 'test/ocean/*.js' test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/shader-smoke.mjs --wave20 --surf --coverage --smoke
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The ANGLE replay compares the working shader with Wave 19 integration
(`880206c`). It measures 1280 × 720 linear readbacks at High, Clear Nortada,
21 June 2026, 67° vertical FOV and 13 s of simulated water time. The
open-water mask includes shore distances of at least 70 m and a view
distance below 1.8 km. The connected-component test counts groups of more
than six pixels lifted by at least 12/255 of linear luminance by the
whitecaps. The column test compares the whitecap lift to flanking strips
in the lower 90 rows, using four widths and 18 consecutive wet rows. The
cliff test counts pixels above 0.10 foam strength in the wet strip 1–22 m
from the vector coast within 2.1 km of the camera.

| High v8 pose | Open-water pixels | White components over 6 px, before → after | Coastal-strip foam, before → after |
|---|---:|---:|---:|
| Cabo Girão, 12:30 WEST | 276,629 | 40 → 0 | 0.00% → 10.70% |
| Cabo Girão, 20:18 WEST | 275,891 | 36 → 0 | 0.00% → 11.07% |
| Arrábida, 19:57 WEST | 6,537 | 2 → 0 | 18.51% → 18.51% |
| Flores, 12:30 AZOST | 319,944 | 35 → 0 | — |
| Sete Cidades, 20:18 AZOST | 333,402 | 37 → 0 | — |
| Foz, 13:00 WEST | 325,307 | 40 → 0 | 17.05% → 24.46% |
| Foz, 20:15 WEST | 324,711 | 35 → 0 | 16.74% → 24.41% |

The Cabo Girão daylight strip spans 3,597 wet coastal pixels. Its 10.70%
coverage meets the 8–35% acceptance range. Porto Moniz measured 26.86%
→ 28.05% across 9,981 strip pixels. At Arrábida, the maximum
column-aligned excess due to offshore foam fell from 65.46% to 2.31%
over 199,542 supported foreground windows, below the 15% bound. The
separate substrate and coastal foam contrast is included in the raw
draw and is outside this offshore-cap metric. In the lower Porto Moniz
and Espichel views, individual resolved whitecaps remain visible.

The ANGLE/D3D11 run on an RTX 5080 linked 42 shader pairs. The horizon
sweep returned zero missing surface pixels, seabed depth wins or horizon
errors on 2,549,804 seabed pixels in each of two depth modes. The four
straight-coast fixtures measured 22.00, 18.00, 16.75 and 22.00 m as the
longest continuous runs above 0.5 foam intensity, across 72,000 samples
per fixture. The fourth fixture represents steep rock with full impact.
All four stayed below 25 m and matched the rebased readback byte for
byte. The focused run passed 121 tests in 7.97 s.

The isolated GPU run times the ocean draws at 2560 × 1440 across 90
samples per pose. It excludes streaming, terrain draw and postprocessing.
Samples are sensitive to host load, including the differing baseline and
candidate p95s within the same process. Surface geometry stays at 23,360
triangles in High and the draw counts are unchanged.

| Pose | Isolated median / p95 GPU ms, before → after | During serial suite median / p95 GPU ms, before → after |
|---|---:|---:|
| Cabo Girão | 0.239 / 2.421 → 0.212 / 0.575 | 0.240 / 3.385 → 0.252 / 3.778 |
| Arrábida | 0.158 / 0.214 → 0.138 / 0.187 | 0.158 / 0.180 → 0.162 / 1.825 |
| Porto Moniz | 0.425 / 3.524 → 0.376 / 0.842 | 0.500 / 4.344 → 0.446 / 4.214 |
| Cabo Espichel | 0.353 / 4.790 → 0.308 / 0.747 | 0.375 / 4.526 → 0.288 / 3.499 |

Both runs returned the same component, contrast and coverage measurements.

The full serial run finished in 497.43 s with 2,019 passes, two skips
for missing raw Copernicus TIFFs and eight failure entries outside Ocean.
Ground's 30 ms L0 budget failed at Ribeira (33.83 ms CPU p95 per build)
and Ribeira das Naus (31.33 ms), which also failed the parent test.
Props failed three checks covering Azores parcel vegetation, Pico
currais density and the `island-field-strip` far mesh. Sky failed two
golden-hour facade checks covering daylight intensity and display colour.
The full run passed the Ocean suite, including the native straight-coast
test with the same four run lengths as the isolated draw.

### References

- Dupuy and Bruneton, per-pixel whitecap coverage and filtering.
  https://liris.cnrs.fr/Documents/Liris-5812.pdf
- Callaghan et al., North Atlantic whitecap observations and wind dependence.
  https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2008GL036165

### Integration requests

Replay [the six W141 poses](../../tools/qa/cameras/wave20-W141.json) on v8
with the Wave 5 isolated browser launcher. The normal PNG capture mode
supports the open-sea cameras and uses the game's auto-selected quality.
Compare both revisions at the same preset. Inspect the water at the cliff
foot and the Arrábida foreground after planar reflections, scene occlusion
and tone mapping. Those compositing steps and the full browser frame are
outside the native replay.

```powershell
node tools/qa/capture.mjs http://localhost:8080 tools/qa/cameras/wave20-W141.json logs/qa/wave20-W141 --png
```

### Enum requests

None.

## Wave 22 (W147)

Swash and marine tint use uniform switches. The standalone shore shader omits Ocean functions that only the waves and water surface use.
See [Render NOTES](../render/NOTES.md#wave-22-w147) for interfaces and validation.

### Integration requests

See Render NOTES.

### Enum requests

None.

## Wave 30 (W190)

### Diagnosis and implementation

The 13 s weather warm-up delivered 22 m/s of wind, 6.784 m offshore significant
swell and an 8.5 m focus increment. The old focus ellipse was centred near
39.620° N and had zero weight at 39.607° N from 9.086° to 9.098° W, just
beyond the fort. A numeric probe of the peak of that ellipse could report
15.284 m while the view from the fort saw mainly the unfocused swell.

The vertex table normalises the offshore spectrum to significant wave height
(four standard deviations). It then removes up to 94% of that spectrum as
the shoal carrier takes over. The carrier itself is limited to 0.42 × proxy
depth before its envelope, and to grid spacings below 15 m. High reaches
20 m spacing in its 200–400 m ring. With the old shader, those vertices used
the deep-water fallback and never drew the shoaling wave. Surf foam ends at
145 m offshore. The existing spray grid covers about 108 × 108 m around
the camera at High and stops drawing above 110 m ASL. Farther away, whitecaps
blend toward a fixed 1.6% coverage before applying their strength and fade.
The planar reflection also retained the calm-water weight during a gale.

The focus is now centred off Praia do Norte (39.6090° N, 9.0908° W). A
144 m, 12.4 s storm carrier uses second and third harmonics to form a steep
forward face with a modulated crest. It displaces the existing grid. The
shorter harmonics fade as the grid coarsens. The allowance is bounded by
0.76 × proxy depth, available swell and a 19 m ceiling. Outside the regional
focus it fades beyond the continental nearshore envelope. Within the focus it
continues across the last coast-atlas page using the deep-water proxy where
necessary. The atlas still controls marine occupancy and water shelter. The
geometry, crest foam, spray and CPU surface samples use the same carrier.
A v10 atlas sample at 39.608° N, 9.088° W was 239 m off the mapped coast
and allowed 15.3 m of carrier height. At the same latitude near the beach
(9.086° W, 72 m offshore) the proxy depth limited the carrier to 1.6 m.

The storm uniform is driven by interpolated wind, rain, storm and swell.
Whitecaps use a wind-dependent fraction. At 22 m/s the target coverage is
14.5% in exposed water, before local and distance attenuation. The shader
resolves dispersed caps and wind streaks near the camera and filters back
towards the target at distance. Heavy cloud desaturates and darkens the
body and reflected sky. Roughness rises and the scene mirror contribution
falls by up to 98%. Estuaries and mapped harbour basins retain the old
optics and shelter rules. At High and Ultra, a camera-following, world-seeded
spray draw releases particles from the crests. High uses 3,969 vertices in
one draw during a gale and keeps the existing 729 legacy breakers at short
range. Clear Nortada selects the original surface and shoreline effects.

### Overcast follow-up with W189

The ocean already copies Sky's attenuated `uSunIntensity` and `uSkyAmbient`.
They reached direct glitter and ambient fill, but body illumination retained
a fixed daylight term, `tSkyView` supplied unattenuated atmosphere to both
the sky reflection and the curved horizon, and local sea fog inherited the
clear reflection. W189 attenuates `tAerialPerspective` in-scatter while
preserving transmission. The custom ocean shader gets sky radiance from
`tSkyView` and bypasses `scene.environment`.
The planar capture uses Sky's reflection approximation with the screen-space
clouds disabled. The previous tint also multiplied cloud cover by breaker
energy, leaving much of the clear-sky contribution in an Atlantic front.

The exposed open-sea deck now blends in with live `uCloudCover` from 0.52
to 0.71. The storm body uses the shared sky fill and solar beam over a
grey-green pigment. At full deck the water samples a directional overcast
approximation derived from the attenuated fill and fog radiance. The
clear-sky LUT and planar mirror have zero weight there. The marine horizon
and local fog converge on the same grey haze. Aerial transport retains
Sky's transmission, with a neutral in-scatter cap derived from that haze.
Wind adds optical roughness from 6 to 16 m/s under the deck and lowers the
grazing specular peak. The same response applies at eye level and in aerial
views. After 13 s the Atlantic front reaches deck 1 and chop 0.784, and the
storm reaches 1 and 1. Clear Nortada reaches 0 and 0. The shoreline carrier,
foam coverage and lighting, and spray use the previous inputs.

The directional deck is an approximation for off-camera reflections.
The integrated winter captures at Praia do Norte, over the Nazaré bay
and off Flores remain for the architect.

The follow-up passed all 109 ocean tests. Native ANGLE linked 31 shader
pairs and matched the reference clear horizon at 0, 100 and 1,250 m. The
single full run covered 170 entry points and recorded 2,163 passes, two
skips for missing Copernicus TIFFs and one buildings benchmark failure.
The buildings p95 was 43.81 ms against a 40 ms budget, then 24.51 ms on
an isolated retry. W191 was committed separately during validation.

```js
stormSeaState(air, wind, swell) // { energy, caps, spray }, fractions
stormSeaOptics(cloudCover, wind) // { deck, chop }, fractions
breakerHeight(swell, depth, shore, energy, calm, focus = 0) // metres
breakerWave(east, north, time, height, spacing = 0) // absolute phase in zone metres; vertical displacement in metres
verticalWave(east, north, time, opts) // opts also accepts energy, shelter and focus, all defaulting to zero
swellSnapshot(swell, estuary, shore = 512, slope = 0.12, beach = 0, exposure = 1,
  energy = 0, shelter = 0, focus = 0) // { height, period }
```

### References

- Monahan and Ó Muircheartaigh, wind-speed fit for whitecap fraction.
  https://doi.org/10.1175/1520-0485%281980%29010%3C2094%3Aopldoo%3E2.0.co%3B2
- Hope et al., *Focusing of Swell at the Nazaré Submarine Canyon* (preprint).
  https://doi.org/10.5194/egusphere-2026-2778

### Validation and cost

```powershell
node --test --test-concurrency=1 test/ocean/ 'test/ocean/*.test.js'
node client/ocean/tools/shader-smoke.mjs --wave30
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The focused suite passed 107 tests (8.03 s). The native fixture replays
High on tiles v10, baseline `4147fd7` and the working tree in the same
processes, after settling the weather for 13 s. Node update times use 24
alternating batches of 5,000 updates per version. GPU times are native
ANGLE/D3D11 timer queries on an RTX 5080, 2560 × 1440, with 90 samples per
pose and alternating baseline-first order. The draw count and GPU timings
cover the water surface and spray. The surface has 23,360 triangles in each
case. The seabed, scene reflection captures, streamed world draws and
post-processing are outside the timed interval. The 14 shader pairs linked
successfully. Measurements were taken under desktop load.

The full serial suite ran 170 entry points in 669.53 s. It passed 2,161
tests with zero failures and two skips for unavailable raw Copernicus
TIFFs. The final patch passed `git diff --check` in the owned paths.

| High view | Draws before → after | CPU update median / p95 in µs | GPU median / p95 in ms |
|---|---:|---:|---:|
| Praia do Norte, storm | 2 → 3 | 4.19 / 4.77 → 4.48 / 5.19 | 0.216 / 0.386 → 0.276 / 0.637 |
| Praia do Norte, clear | 2 → 2 | 4.45 / 5.06 → 4.46 / 5.48 | 0.213 / 0.242 → 0.220 / 0.377 |
| Nazaré bay, storm, 180 m ASL | 1 → 2 | 5.25 / 5.94 → 5.59 / 6.47 | 0.187 / 0.197 → 0.202 / 0.506 |
| Flores, Atlantic front | 1 → 1 | 2.84 / 3.13 → 3.03 / 3.61 | 0.187 / 0.368 → 0.201 / 0.523 |
| Ponta Delgada, Atlantic front | 2 → 2 | 2.97 / 3.35 → 3.11 / 4.10 | 0.041 / 0.045 → 0.043 / 0.048 |
| Praia da Marinha | 2 → 2 | 3.72 / 3.90 → 3.94 / 5.08 | 0.445 / 1.081 → 0.457 / 1.030 |
| Ria Formosa | 1 → 1 | 3.86 / 4.46 → 4.00 / 4.86 | 0.411 / 0.871 → 0.423 / 0.874 |
| Benagil | 2 → 2 | 3.33 / 3.67 → 3.31 / 4.18 | 0.336 / 0.676 → 0.348 / 0.696 |

The median of paired CPU ratios was 1.067 at Praia do Norte (storm) and
1.086 over Nazaré bay (storm). The median added GPU cost there was 0.060 ms
and 0.015 ms respectively.

| High view | Mean absolute RGB difference, 8-bit values | Mean RGB on common water pixels, before → after | Pixels brightened by gale spray |
|---|---:|---:|---:|
| Praia do Norte, storm | 7.115 | 93.46 → 65.24 | 22,877 |
| Praia do Norte, clear | 0 | 96.44 → 96.44 | 0 |
| Nazaré bay, storm, 180 m ASL | 8.872 | 105.09 → 85.76 | 405 |
| Flores, Atlantic front | 4.075 | 64.03 → 58.03 | 0 |
| Ponta Delgada, Atlantic front | 0.274 | 125.60 → 119.33 | 0 |
| Ponta Delgada, seaward Atlantic front | 1.592 | 112.57 → 104.20 | 0 |
| Praia da Marinha | < 0.000001 | 51.43 → 51.43 | 0 |
| Ria Formosa | < 0.000001 | 45.11 → 45.11 | 0 |
| Benagil | 0 | 41.40 → 41.40 | 0 |

Mean absolute difference uses the whole ocean-only framebuffer. The
water-only means exclude the background and changed coverage edges. A spray
pixel brightens by more than three mean RGB levels with the new draw
enabled. The original Ponta Delgada view sees 34,590 common water pixels.
The seaward control uses the same position, yaw π, pitch −0.16 and
h 24 m ASL, and sees 423,543. No atmospheric or coastal data was rebaked.

### Limitations

The canyon and shoaling are procedural approximations with a synthetic
depth proxy. The connected water mesh steepens the forward face. It does
not simulate overturning water or use measured bathymetry. Native ANGLE
readbacks use the coarse coast fallback with real baked tiles, an isolated
ocean framebuffer and reference sky lighting. The integrated browser
composition with the precise coastline, live sky, scene reflections and
exposure remains to be checked.

### Integration requests

Use the isolated headless launcher required by Wave 5. Replay the three
Nazaré and two island winter poses from
[wave30-winter.json](../../tools/qa/cameras/wave30-winter.json) at High after
13 s of weather warm-up, and compare the clear controls in
[tour-national.json](../../tools/qa/cameras/tour-national.json) (Marinha and
Ria Formosa) and [wave19-W133.json](../../tools/qa/cameras/wave19-W133.json)
(Benagil). For capture tools that take absolute altitude only, the native
replay uses h 20.67 m for the two Praia do Norte poses and h 10.89 m for the
original Ponta Delgada pose. Both are sampled from terrain v7 plus the
specified camera clearance. Check the moving breaker face and spray from
the fort, the loss of the mirror from 180 m and the transition between open
water and the sheltered harbour.

```powershell
New-Item -ItemType Directory -Force logs/qa | Out-Null
node client/ocean/tools/shader-smoke.mjs --wave30-cameras | Set-Content -Encoding ascii logs/qa/w190-cameras.json
node tools/qa/tour.mjs http://localhost:8081 logs/qa/w190-cameras.json logs/qa/w190-before
node tools/qa/tour.mjs http://localhost:8080 logs/qa/w190-cameras.json logs/qa/w190-after
node tools/qa/compare.mjs logs/qa/w190-before logs/qa/w190-after logs/qa/w190-compare
```

The exporter produced nine poses accepted by the QA camera validator.
Ports 8081 and 8080 must serve the same v10 bake and the same Sky version.

### Enum requests

None.

## Wave 30 (W194)

Defect 124 came from two parts of the W190 shaders. Spray used normal alpha
blending, with depth testing and no depth writes. Its radiance included a
constant fill and a daytime term tinted by the sun. That term ignored the
live attenuated beam. The point sprite also used hard raster noise over a
radial profile. Storm foam had a 5.28 m streak period and a separate
8.23 m oblique whitecap period. The streak change removed the first
period. The architect still saw the second period in the swell from
Praia do Norte, where the pixel footprint had already filtered the streaks.

Both spray draws derive their radiance from the live Sky fill and beam.
The resume adds neutral diffuse lift on downward sightlines over the
breakers. The lift fades towards the horizon, where spray fill stays below
the ocean's cloudy sky reference. The solar term uses the attenuated
intensity and colour with bounded forward scattering. The opacity profile
combines a soft envelope with an off-centre ridge and falls smoothly to zero
at the sprite edge. The existing alpha blend, point counts, depth tests,
spray emission and advection still supply the draw.

The streak field follows elongated noise contours in absolute wind-aligned
metres. Independent foam packets interrupt the contours, which change
spacing, narrow and join as the noise gradient varies. The streak contrast
fades as the pixel footprint grows from 0.48 to 2.8 m. Wind-aligned value
noise selects whitecap patches of varying lengths and widths. The coarse
packets bend and break up the patches. The thresholds preserve fractional
area and the 6.5 m footprint still converges to the input coverage. The
W190 breaker geometry, lip foam and shore foam paths are unchanged. The
change needs no new texture, vertices or draws.

### Interfaces

The ocean plugin, builder and services keep their existing signatures.
`updateSprayLight(uniforms, deck)` in `spray-light.js` updates
`oSprayFill.value`, `oSprayBeam.value` and `oSprayDeckLift.value` in place.
It expects Three.js uniform wrappers, with RGB or XYZ components for the
light inputs and `Vector3.set` for the colour outputs. `deck` is the ocean's
normalised overcast weight. Both spray vertex shaders apply the colours and
the scalar lift through `sprayLightGLSL`.

### Verification

```powershell
node --test --test-concurrency=1 test/ocean/ 'test/ocean/*.test.js'
node client/ocean/tools/shader-smoke.mjs --wave30-w194
node client/ocean/tools/shader-smoke.mjs
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The ocean suite passed all 112 tests in 7.81 s on Node 24.19.0. The full
serial suite ran once across 174 entry points in 557.82 s. It recorded
2,177 passes, zero failures and two skips for unavailable raw Copernicus
TIFFs. The separate smoke run linked all 31 shader pairs, including the
quality and logarithmic-depth variants, and passed the horizon checks.

The GPU readbacks sample each mask on a 256 × 256 m field at four samples
per metre. The existing streak test still measures a crosswind correlation
of 0.3760 before and 0.0245 after at W190's 5.28 m period. At a 2 m lag
the current field measures 0.8353 along the wind and 0.1882 across it.
Mean resolved streak weight stays at 0.0410 → 0.0399. A 2.8 m footprint
removes the streaks and a 6.5 m footprint returns the input whitecap
coverage in every sample. The four straight-coast foam controls pass.

| Input coverage | Mean whitecap mask before → after | Area with mask > 0.10 before → after |
|---:|---:|---:|
| 0.070 | 0.04129 → 0.04144 | 7.739% → 7.797% |
| 0.100 | 0.09264 → 0.09289 | 15.277% → 15.658% |
| 0.145 | 0.18654 → 0.18946 | 27.384% → 28.578% |
| 0.180 | 0.24010 → 0.24719 | 32.795% → 34.631% |

| Whitecap autocorrelation at coverage 0.145 | Lag | Before → after |
|---|---:|---:|
| Along wind | 2 m | −0.050 → 0.914 |
| Along wind, old projected peak | 9 m | 0.703 → 0.358 |
| Across wind | 2 m | 0.625 → 0.581 |
| Across wind, old projected peak | 22 m | 0.417 → 0.021 |
| Normal to the old crests | 4.0 m | −0.304 → 0.569 |
| Normal to the old crests | 8.3 m | 0.639 → 0.169 |
| Normal to the old crests | 12.3 m | −0.298 → 0.025 |

The old oblique repeat peaked 0.940 above its flanking samples. The new
correlation decays through that lag, with a prominence of −0.128. The
along-wind and crosswind scan covers 2–28 m and shows no repeated peak
after the change. Mean mask and thresholded area both stay within 10%
of the former selection at all four inputs.

The paired High fixture runs the current and W190 (`0af2406`) ocean
draws in one native ANGLE/D3D11 process on an RTX 5080. The baseline ocean
sources also match `51fe8c5`. It uses tiles v10,
the real Sky/W189 light equations, 13 s of weather settling plus eight
1/30 s steps, and a 2560 × 1440 framebuffer. Each of two rounds collects
90 GPU samples per version, with the order reversed in the second round.
It times the surface and spray draws. The update measurement uses 24
alternating batches of 5,000 calls per version. The figures are under
desktop load. Counts stayed at 23,360 water triangles per pose and one
to three draws, as before. ANGLE linked 20 shader pairs in the paired run.

| High camera | GPU draw median before → after, two rounds (ms) | Mean paired GPU delta (ms) | Whole-frame RGB absolute mean delta (out of 255) |
|---|---:|---:|---:|
| Praia do Norte, storm | 0.278 / 0.277 → 0.285 / 0.283 | +0.006 | 0.994 |
| Nazaré bay, storm, 180 m ASL | 0.207 / 0.208 → 0.211 / 0.211 | +0.004 | 0.973 |
| Flores, Atlantic front, 670 m ASL | 0.196 / 0.196 → 0.199 / 0.199 | +0.003 | 0.0181 |
| Praia do Norte, clear | 0.238 / 0.238 → 0.239 / 0.239 | +0.001 | 0 |
| Sagres, Levante, sun | 0.509 / 0.510 → 0.514 / 0.512 | +0.003 | 0.0119 |
| Sagres, Levante, dusk | 0.517 / 0.518 → 0.519 / 0.518 | +0.002 | 0.0064 |
| Ria Formosa | 0.467 / 0.466 → 0.466 / 0.469 | < 0.001 | 0 |
| Marinha | 0.500 / 0.498 → 0.501 / 0.499 | +0.001 | 0 |
| Piedade | 0.410 / 0.410 → 0.411 / 0.413 | +0.002 | 0 |

At Praia do Norte, the CPU update p50/p95 was 3.43/4.21 → 3.49/4.33 µs.
At 180 m over the bay it was 5.25/5.60 → 5.34/7.10 µs. The median GPU
delta stays within 0.05 ms at all nine poses. Sky-facing spray in the fort
frame keeps peak red minus blue at zero in the eight-bit linear readback.
Its peak luma contribution against the grey clear colour was 55.84 → 8.00
levels. Spray brightens 4,576 pixels by over three mean RGB levels in the
1440p frame, compared with 333 with the previous W194 fill and the current
whitecaps.

The separate 1280 × 720 spray probe keeps the ocean depth test and
accumulates spray alpha from zero. It reads water before and after the
spray and uses the ocean's closed-deck horizon colour for the uncovered
background. Linear luma uses Rec. 709 coefficients. The horizon
measurement uses a ±5 px band around the projected horizon on that
background. Source luma is inferred from the alpha-composited colour.

| Praia do Norte spray | W190 | W194 before fill correction | W194 resume |
|---|---:|---:|---:|
| Pixels with spray alpha > 0.02 | 7,090 | 7,838 | 7,838 |
| Fraction of frame | 0.769% | 0.850% | 0.850% |
| Covered pixels over water | 5,079 | 5,765 | 5,765 |
| Mean water luma behind spray | 0.13449 | 0.13382 | 0.13382 |
| Mean composite luma over water | 0.17962 | 0.12510 | 0.13702 |
| Inferred source luma over water | 0.46864 | 0.07275 | 0.15545 |

The previous fill reading uses the current whitecap field and the
previous spray lighting. The final horizon band has 1,614 qualifying
pixels and inferred spray luma 0.09338 against sky reference luma
0.09357. The closed-deck solar beam is zero. Spray gains contrast against
the water on downward sightlines, and the lift fades at the horizon.

### Integration requests

The resume used the native fixture. The architect owns game capture. The
fixture uses the coarse coastline fallback, linear readback and a flat sky
reference for the spray probe. Integrated composition with the cloud
deck, precise coast, streamed scene occluders, post-processing and
exposure remains to be checked. Prior integrated differences against
`51fe8c5` apply to the build before the whitecap and fill corrections.
Replay the two Nazaré storm poses first. The breaker source and its
straight-coast tests are intact, and the native 180 m frame includes the
whitecap mask change. The exporter also supplies Flores, Sagres at 16:00
and 20:49 in Levante on 21 June, and the calm controls.

```powershell
node client/ocean/tools/shader-smoke.mjs --wave30-w194-cameras | Set-Content -Encoding ascii logs/qa/w194-cameras.json
node tools/qa/tour.mjs http://localhost:8081 logs/qa/w194-cameras.json logs/qa/w194-before
node tools/qa/tour.mjs http://localhost:8080 logs/qa/w194-cameras.json logs/qa/w194-after
node tools/qa/compare.mjs logs/qa/w194-before logs/qa/w194-after logs/qa/w194-comparison
```

The tour uses the same isolated launcher and capture implementation as
`tools/qa/capture.mjs`, with explicit High quality and deterministic warm-up.

### Enum requests

None.

## Wave 30 (W199)

### Defect 129

The Foz shallows retained the daytime fill on their seabed pigment and surf
foam after sunset. The surface shader now blends toward the existing sky
ambient and cloud-filtered solar light as the sun drops from about 7° above
the horizon to 4° below it. The sky ambient already includes lunar fill.
The low-light blend leaves the underlying deep-water term in place and
smoothly fades the seabed contribution over 24 m of effective optical
depth. The optical depth follows the coast field and beach grade, so the
fade is anchored to the seabed within the near-camera shelf.

The foam compositor retains the existing coverage and applies this light
to the surf contribution above the underlying wind and breaker foam. The
impulse share keeps its previous lighting. The twilight weight fades out
as the storm state or the tidal river profile takes over. The daytime path
uses the original fill and attenuation, and the change adds no uniforms,
textures, mesh work or draw calls.

### Verification

```powershell
node --test --test-concurrency=1 test/ocean/ 'test/ocean/*.test.js'
node client/ocean/tools/shader-smoke.mjs --wave30-w199
node client/ocean/tools/shader-smoke.mjs
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 --test-reporter=tap @suite
```

The fixture uses the prescribed camera poses and local civil times, tiles
v10, settled weather and the existing sky light model. It compares with
`733b5d3` at High quality. Readback uses a 1280 × 720 linear RGBA8 ocean
surface buffer and Rec. 709 luma. A separate shader reports depth and foam
coverage. Within 600 m, the shallows are up to 5 m deep and the nearby deep
sample starts at 20 m. The clear-water samples allow up to 4% foam coverage.
The foam sample uses shallow pixels with at least 18% coverage. Fully deep
pixels and tidal river pixels are checked separately.

All 115 ocean tests passed. The separate native smoke run linked all 31
shader pairs and passed the horizon checks.

The full serial suite ran once across 181 entry points in 1,937.38 s. It
reported 2,207 passes, five failures and two skips for unavailable raw
Copernicus TIFFs. The failures were outside the ocean tests. Three Wave 15
façade readbacks timed out in the `FacadeCapture.cs` PowerShell invocation.
The dense L0 ground build measured p95 35.25 ms against a 30 ms limit.
The Cabo Girão High L0 cliff preparation measured p95 57.6 ms against a
55 ms limit.

| Camera and civil time | Shallow luma before → after | Nearby deep luma before → after | Foam luma before → after |
|---|---:|---:|---:|
| Foz, 4 Dec, 13:00 | 0.25297 → 0.25297 | 0.22287 → 0.22287 | 0.56637 → 0.56637 |
| Foz, 4 Dec, 17:30 | 0.08308 → 0.02904 | 0.01906 → 0.01906 | 0.16647 → 0.03639 |
| Foz, 4 Dec, 21:00 | 0.04501 → 0.01065 | 0.00767 → 0.00758 | 0.08218 → 0.00957 |
| Marinha, 21 Jun, 13:00 | 0.24491 → 0.24491 | 0.14060 → 0.14060 | 0.46535 → 0.46535 |

At 17:30 the shallow/deep ratio is 1.52 and the foam/shallow ratio is
1.25. Mean foam blue exceeds red by 0.0284 on the linear scale. The full
midday surface readbacks match byte for byte, as do the three Nazaré
controls, including settled storm weather at dusk. All coverage, depth
and foam mask readbacks match. The fully deep samples at Foz and the
286,168 tidal pixels at Belém also match byte for byte. The largest
non-tidal deep-water difference at Belém is one RGBA8 level. The nearby
deep category can include the last metres of the optical shelf, where the
night luma moves by less than 0.00010.

### Shader cost

Native ANGLE/D3D11 timed the production shader in the High water and spray
draws at 2560 × 1440 on an RTX 5080. Each run used two 90-sample batches per
version and camera, with the order reversed for the second batch. The
triangle count stayed at 23,360 and each camera kept its original draw
count. Luma readback reproduced the same results in both runs.

| Camera | Run 1 mean paired median delta (ms) | Run 2 mean paired median delta (ms) |
|---|---:|---:|
| Foz, 13:00 | −0.044 | +0.027 |
| Foz, 17:30 | −0.011 | −0.026 |
| Foz, 21:00 | +0.123 | +0.012 |
| Marinha, 13:00 | −0.005 | +0.034 |
| Nazaré, clear | −0.003 | −0.002 |
| Nazaré, storm | +0.003 | <0.001 |
| Nazaré, storm at dusk | +0.015 | +0.001 |
| Belém, sunset | +0.007 | +0.035 |

The paired medians varied under desktop load, with several p95 readings
above 4 ms and an isolated 8 ms result. The Foz dusk median did not increase
in either run. At night the paired increase was +0.012 to +0.123 ms. A
stable estimate of the night cost requires quieter GPU conditions.

### Integration

The architect owns the integrated capture. The fixture samples the ocean
surface without the streamed terrain, live reflections or post-processing.
A moving-camera game capture would exercise the coast reconstruction and
the final composition together.

## Wave 30 (W203)

### Far sea and cliff foam

The Sagres sea already used the curved intersection and aerial transport.
Its local fog converged towards the compressed water reflection, and its
sky-colour transition was confined to half the angular dip of the horizon.
The longer, low-altitude rays at low sun now converge on the shared Sky
view LUT just above tangency, at the same azimuth. Those rays sample the
air side of the LUT and use the same fair-air fog scale as the Sky display.
The extra convergence fades from 1.8 to 6.2 km, tapers below the horizon,
and yields at altitude, outside low-sun daylight, and under a storm deck.
The original horizon geometry, depth writes and Fanal fade remain in use.

The Espichel readback isolates the straight offshore band to the rock and
cliff-impact terms. Removing the depth-limited breaker leaves the line
intact, and removing the rock and impact terms removes it. Wind caps
form no comparable line. The measured run lies about 15 m off the mapped
rock edge. It does not coincide with a tile boundary.

The rock and impact foam now follow a smooth, footprint-filtered packet
field in zone metres. It warps the effective offshore distance by up to
4 m, with a larger displacement over shallower shelves, and varies the
coverage between packets. The field only affects the tail of those two
foam terms. It fades in beyond 8 m, and the storm and focused-breaker
weights retain their existing response. The carrier, bathymetry proxy,
wet mask, spray, and lighting of both foam and seabed use their previous
inputs. There is no rebake or per-site runtime data.

### Interfaces and reproduction

The ocean plugin, builder and services keep their existing signatures.
`seaLowSunHazeWeight(distance, belowDip, height, sunY, storm)` returns
a weight in [0, 1] from distance and height in metres, vertical components
of unit rays, and the normalised storm weight. It shares the transition
constants with the GLSL implementation. The internal `shoreFoam` GLSL
function takes a final `float brokenCliffSurf` argument to weight the
offshore packet field.

```powershell
node --test --test-concurrency=1 --test-reporter=tap test/ocean/ 'test/ocean/*.test.js'
node client/ocean/tools/shader-smoke.mjs --wave30-w203
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 --test-reporter=tap @suite
```

### Measurements

The focused suite passed 116 of 116 tests in 12.70 s on Node 24.19.0.
The synthetic straight-coast test changed zero of 28,800 cliff-foot
samples and 32,402 of 43,200 offshore samples. It also checked the same
foam through a floating-origin rebase.

The High native ANGLE/D3D11 replay on an RTX 5080 linked 18 shader pairs.
It compared against `897acdc` on tiles v10 after settling the weather.
Sagres, Fanal and Espichel use the prepared regional coast for L0/L1.
The horizon readback uses the centre half of a 2560 × 1440 framebuffer
and 29 rows on each side of the curved horizon, per column. Both passes
use a common luminance compression before RGB8 readback. Luma uses
Rec. 709 and saturation is (max channel − min channel) / max channel.
Sagres sampled 37,088 water and 37,120 sky pixels. Fanal sampled 37,120
on each side.

| Camera | Sea luma before → after | Sky luma | Sea saturation before → after | Sky saturation |
|---|---:|---:|---:|---:|
| Sagres, 20:03 | 0.29374 → 0.37289 | 0.38977 | 0.25549 → 0.29275 | 0.30895 |
| Fanal, 13:00 | 0.46251 → 0.46251 | 0.56185 | 0.59045 → 0.59045 | 0.29387 |

Across the nearest three rows in Sagres, the absolute luma step falls
from 0.03244 to 0.00008 and the saturation step from 0.14653 to 0.00021.
The water stays darker than the sky over the broader band. The full
Fanal ocean buffer is byte-identical.

At Espichel the metric traces lines parallel to mapped coastal segments
at least 20 m long, with 0.5 m samples and offsets of 12–100 m. Samples
are projected at the visual tide to a 1280 × 720 foam-term readback.
It measures the longest contiguous run above 31/255 coverage. The shore
run falls from 20.5 to 14.5 m; the wind run stays at 1.0 m. Before the
change the shore run was 20.5 m with the breaker removed and zero with
rock and impact removed. The average foam coverage at 1–9.4 m from
the shore was 0.29570 → 0.29389 over 19,953 pixels.

The Foz noon and dusk, Marinha and Nazaré clear controls changed by mean
absolute RGB 0.05126, 0.00198, 0.01565 and less than 0.00001 on an
8-bit scale. Foz noon's differences include individual rocky-shore foam
pixels. The Nazaré storm buffer is byte-identical.

The timed draws include the water surface and spray. Each of two rounds
used 90 GPU query samples per version, with the order reversed for the
second round. The measurements were taken under desktop load. Each pose
kept its draw count and 23,360 water triangles.

| Camera | Baseline median, rounds 1 / 2 (ms) | Candidate median, rounds 1 / 2 (ms) | Mean paired median increase (ms) |
|---|---:|---:|---:|
| Sagres | 0.335 / 0.337 | 0.342 / 0.345 | 0.007 |
| Fanal | 0.123 / 0.122 | 0.126 / 0.126 | 0.004 |
| Espichel | 0.326 / 0.327 | 0.332 / 0.332 | 0.005 |
| Foz noon | 0.493 / 0.494 | 0.508 / 0.503 | 0.012 |
| Foz dusk | 0.487 / 0.488 | 0.495 / 0.501 | 0.010 |
| Marinha | 0.510 / 0.510 | 0.513 / 0.514 | 0.004 |
| Nazaré clear | 0.243 / 0.243 | 0.245 / 0.245 | 0.002 |
| Nazaré storm | 0.291 / 0.295 | 0.296 / 0.295 | 0.003 |

The full serial suite ran once across 184 entry points in 871.12 s on the
shared working tree. It passed 2,214 of 2,225 tests with two skips for
unavailable Copernicus TIFFs and nine failure entries outside Ocean.
`test/buildings/wave10.test.js` could not read a paving attribute.
`test/props/island-fields.test.js` had three Pico currais failures
(placement, wall junctions and the L0 budget). The paired waterfront
budget failed at four controls plus their parent test. These are the
reported wall p50 and CPU ratios against W181, measured under load.

| Waterfront control | Wall p50 ratio | CPU ratio |
|---|---:|---:|
| Ribeira | 1.082 | 1.077 |
| Cais do Sodré | 1.058 | 1.053 |
| Gaia | 1.105 | 1.046 |
| Aveiro | 1.116 | 1.118 |

### Integration requests

Replay `d26-d32-sagres`, `d32-fanal` and `d52-espichel` from
[wave30-old-defects.json](../../tools/qa/cameras/wave30-old-defects.json)
on tiles v10, at High and vertical FOV 67°, with 13 s of weather warm-up.
Use Clear Nortada, 21 June 2026: Sagres at 20:03 civil time and the other
two at 13:00. Inspect the first rows across the Sagres horizon and advance
through a wave cycle at Espichel to check that the streaks stay broken
while the cliff toe still washes. The native fixture excludes the streamed
scene, clouds, reflections and final exposure. The integrated browser
capture belongs to the architect. No change to Sky is indicated by the
readback.

### Enum requests

None.

## Wave 30 (W212)

### Water lighting at dusk

Sea, lake and river body light now takes its neutral fill from the available
sky irradiance and its direct fill from the horizontal solar beam. The
calibration retains the clear noon pigments. Sky and Fresnel supply the
twilight colour in sheltered water. A grazing sky screen accounts for
the surrounding banks, and the residual diffuse fill loses chroma there.
The W199 shelf depth and shore-foam masks are retained. The wind and storm
foam use the diffuse sky and direct beam, with a whitewater response to the
overcast deck. The glitter lobes keep their existing direct and aureole
terms. No new runtime uniforms, passes, tile fields or textures are needed.

`waterDiffuseFill(ambient)` and `waterSolarFill(light, sunHeight)` in
`water-optics.js` return normalised diffuse and direct fill weights.
`seaBodyLight(ambient, light, sunHeight, sunReach = 1)` in `shore-light.js`
returns the three water-column irradiance multipliers before pigment and
Fresnel. The CPU and GLSL share the fill constants. The 23-step CPU sweep
from +10° to −12° drops monotonically from 0.06603 to 0.00070 linear luma
for the Faro deep pigment. The direct fill reaches zero at the horizon.

### Ground integration note

`lakeShoreRegime(featureOrLake)` in `lake-shores.js` returns
`undefined | { kind: 'storage' | 'run-of-river', soil: 'earth' | 'schist',
fullSupply?: number, maxFreeboard?: number }`. Named natural profiles
and lake/pond-tagged features have no operating shore band. A Douro profile
on a baked feature needs reservoir evidence, so tidal and undammed Douro
areas keep their existing rendering. Main-stem reservoirs allow 1.5 m of
freeboard and require water or bare sediment, with a terrain-step buffer
from cells with other cover. Alqueva uses the managed 145.70 m plane where
available and a 152 m full-supply limit. Other storage reservoirs use the
mapped polygon and an 8 m fallback ceiling when no operating datum is
available. No natural wet-margin overlay is installed.

Ground changes are confined to `inland-shore.js`, `drawdown-material.js`
and their designated test. `isInlandLake(area)` retains its existing
classification for the ground bitmap and waterfront. The existing
`drawdownShore(tile, size, spacing)` sampler writes weight, weighted plane
and weighted signed freeboard into the three existing `aGroundShore`
components. The sign selects the soil palette. The geographical fade
starts inside the mapped storage outline and is 0.30 m at L0. The shader
feathers the vertical window at the water plane and immediately below
full supply, with a screen-space derivative at grazing views. The
triangle resolution limits interpolation precision at coarse LODs.
Pumice beach data, the deadwood builder, the render-bed lowering,
lake surface geometry, collision and bitmap inpainting use their existing
paths.

Alqueva schist uses sRGB [149, 130, 109], with HSV saturation 0.268,
hue 31.5° and Rec. 709 sRGB luma 132.5 against 129.5 previously (+2.3%).
Linear Rec. 709 luma is 0.23459 against 0.22961 (+2.2%).
No georeferenced Sentinel-2 or DGT orthophoto samples were available for
this calibration. The colour uses the range specified in the brief.
The other soil entry is [142, 128, 112].

### Tile and shader verification

```powershell
node --test --test-concurrency=1 test/ocean/ 'test/ocean/*.test.js' test/ground/inland-shore.test.js test/ground/water-colours.js test/ground/water-shader.js
node client/ocean/tools/lake-shore-probe.mjs
node client/ocean/tools/shader-smoke.mjs --wave30-w212 --smoke
```

The lake probe pairs v10 tiles with revision `49e3ad7`, using the full L0
tiles intersecting each specified window. Band area counts samples with
weight above 0.5. The 2 m and 4 m grids use the same heightfield. Managed
and tile-local outlines use their vector ring and hole tests.

| Site | 4 m band area before → after (m²) | 2 m band area before → after (m²) | Candidate L0 tiles with shore payload |
|---|---:|---:|---:|
| Corvo | 72,432 → 0 | 72,772 → 0 | 0 / 16 |
| Sete Cidades | 270,944 → 0 | 270,424 → 0 | 0 / 16 |
| Fogo | 147,664 → 0 | 146,720 → 0 | 0 / 9 |
| Alqueva | 714,464 → 325,808 | 711,376 → 324,572 | 16 / 16 |
| Pinhão | 176,128 → 26,448 | 174,608 → 25,964 | 8 / 9 |

The Corvo, Sete Cidades and Fogo weighted shore widths were respectively
33.05, 38.40 and 29.01 m on the 4 m baseline, and 32.98, 38.37 and
28.98 m on the 2 m baseline. All six are now zero. Alqueva keeps 80.01%
of the previous mapped-interior area at 4 m and 80.36% at 2 m. The
outside area goes from 307,264 and 307,464 m² to zero. The 4 m baseline
marked 72,976 m² below the water plane and 4,464 m² above 152 m inside
the mapped outline. The candidate marks zero in both categories.
Pinhão retains 15.0% and 14.9% of the previous band. The residential,
road-surface and industrial area falls from 25,232 and 25,388 m² to
zero. These are CPU mask samples. The browser test remains necessary
for the final colour and the triangle-scale fringe.

The native ANGLE/D3D11 test on the RTX 5080 linked 45 shader pairs,
including the production Ground terrain program with a neutral and with
an active Landscape mask, and Ground water with both depth modes. The
water-only A/B holds the v10 atlas, poses, weather and waves fixed. At
1280 × 720, term 0 reads linear RGBA8 before exposure and tone mapping.
Term 19 samples the diffuse body before Fresnel using square-root
encoding for the 8-bit readback. Term 20 marks the separate water
regions and identifies the atlas class. At 21:15 all 5,247 lagoon
samples use atlas code 248. The marina has 13,779 samples at code 240
and 1,398 at code 248.

| Site and civil time | Body luma before → after | Total luma before → after |
|---|---:|---:|
| Faro lagoon, 13:00 | 0.09185 → 0.09185 | 0.38442 → 0.38442 |
| Faro lagoon, 20:50 | 0.06786 → 0.01448 | 0.15324 → 0.10701 |
| Faro lagoon, 21:15 | 0.03811 → 0.00478 | 0.03043 → 0.00921 |
| Faro lagoon, 22:00 | 0.02061 → 0.00130 | 0.01141 → 0.00205 |
| Faro marina, 13:00 | 0.10994 → 0.10994 | 0.19266 → 0.19266 |
| Faro marina, 20:50 | 0.07531 → 0.01754 | 0.08594 → 0.03889 |
| Faro marina, 21:15 | 0.04025 → 0.00575 | 0.03494 → 0.00781 |
| Faro marina, 22:00 | 0.02110 → 0.00148 | 0.01656 → 0.00053 |
| Horta harbour, 13:00 | 0.09300 → 0.09300 | 0.15295 → 0.15295 |
| Horta harbour, 21:42 | 0.02125 → 0.00779 | 0.02167 → 0.00992 |

Faro's body is 5.2% of noon at 21:15 and 1.4% at 22:00. Lagoon and
marina total light at 21:15 fall by factors of 3.30 and 4.47. The new
green-minus-red over luma is −0.508 for the lagoon and +0.021 for the
marina. Horta's harbour falls by a factor of 2.19. The Faro, Ria Formosa,
Marinha and Foz noon frames are byte-identical. Coverage, depth and
foam diagnostic masks are byte-identical at every pose.

| 4 December Foz pose | Shore luma before → after | Deep luma before → after | Foam luma before → after | Candidate shore/deep |
|---|---:|---:|---:|---:|
| 17:30 | 0.02901 → 0.01438 | 0.01906 → 0.00937 | 0.03640 → 0.02731 | 1.53 |
| 21:00 | 0.01065 → 0.00079 | 0.00758 → 0.00046 | 0.00957 → 0.00345 | 1.72 |

The two Nazaré storm controls differ by at most one RGB code. Storm
foam luma is 0.16586 → 0.16583 at the daytime pose and 0.11776 → 0.11764
at dusk. The Belém sunset tidal control changes by up to 12 RGB codes as
the diffuse fill recedes. The direct and twilight glitter expressions
are unchanged. The integrated fixture still needs to verify the result
against live reflections, scene exposure and sky.

The High GPU replay at 2560 × 1440 held the surface at 23,360 triangles.
Two alternating batches of 90 samples per version measured a mean
paired median draw-time delta of +0.002 ms at Faro dusk, +0.005 ms at
Horta dusk and +0.004/+0.010 ms at the two low-light Foz controls
under desktop load. The isolated ocean and ground-water tests passed
154 of 154 on Node 24.19.0.

The full serial suite ran once across 194 test entry points in 600.51 s,
including the building benchmark. It returned 2,287 passes, 5 failures
and 2 skips for unavailable raw Copernicus TIFFs. The failures were the
Ribeira waterfront budget and its parent test, and three Life checks:
legacy Rossio rain turnout, the crowd shader assertion for joint
rotation, and v10 Rossio rain turnout. Life had concurrent edits in
the working tree.

Ribeira reported a wall p50 ratio of 1.057 and CPU ratio of 1.076 against
the W181 baseline. A follow-up paired run held all working-tree code
constant except the W212 shore sampler, replacing it in memory with
the `49e3ad7` sampler for the reference. The terrain, road and area
payloads matched byte for byte, and both omitted `aGroundShore`.
Across 120 first builds per variant, wall p50/p95 were 23.67/31.76 ms
before and 23.24/29.64 ms after. CPU batch p50/p95 were 23.33/28.67 ms
before and 21.00/26.00 ms after. The paired wall p50 and CPU ratios were
0.982 and 0.945 under desktop load. That run does not reproduce a
slowdown due to the W212 shore sampler.

### Integration requests

Use the `corvo`, `sete-cidades`, `lagoa-do-fogo`, `alqueva`, `faro`,
`horta`, `marinha`, and `ria-formosa` poses in
[the national tour](../../tools/qa/cameras/tour-national.json) on v10 at High
with Clear Nortada, 21 June 2026 and 13 s of weather settling. For Faro run
13:00, 20:50, 21:15 and 22:00 civil time. For Horta run 13:00 and 21:42.
Use `d07-foz-dusk` at 17:30 and 21:00 on 4 December and
`d18-belem-sunset` from [the old-defect controls](../../tools/qa/cameras/wave30-old-defects.json).
The architect owns the integrated browser readback, including the
orange-pixel fractions and the comparison of the lagoon against the
horizon sky band.

### Enum requests

None.

## Wave 30 (W227)

### Cubo da Ribeira

The local v4 OpenStreetMap extraction includes the fountain as way
`223780519`. Its four corners enclose 14.12 m². Its v10 L0 fragment
is in `0/0/-79/319`, with baked height 4.66 m ASL. The ordinary water
batch put a flat polygon at that height and the ground bitmap painted a
blue shape over the raised portions. The surrounding raster also had
two default-cover cells in the square at the basin.

Ground's existing managed-water hook now replaces basin polygons with
a flat surface and a granite coping. The coping is up to 22 cm wide and
its top is 15 cm above the water. In the Ribeira tile the surface is at
5.331 m ASL and the coping top is at 5.481 m. The surface clears the
rendered grade and the named-plaza lift. Inset rings preserve islands,
and shared v10 clearance datums keep split fragments level without a
coping across the cut. The default and water cells touched by the basin
take their neighbouring ground cover, and the water polygon drops out
of Ground's vector painting and drawdown paths. The original plaza
paving supplies the finish beneath and beside the stonework. A vertical
mesh query at the artwork point hit the water at 5.331 m and the drawn
terrain at 4.599 m in both v8 and v10.

Baseline and candidate used the existing Ground water and kerb
materials. In the isolated linear RGB8 ANGLE optical probe at normal
incidence, the Cubo proxy changed from (18, 29, 20) to (8, 8, 8).
At 7° the RGB8 readback moved from (16, 24, 20) to (26, 32, 36) as
the sky reflection became visible. These figures measure the optical
terms before tone mapping, atmospheric transport and occlusion by
the real paving or buildings.

### National basin audit

The audit de-duplicates signed OSM IDs across the 1,995 v4 feature
buckets. The matching local OpenStreetMap PBF (ODbL) supplied basin
subtypes and material tags for 181 WATER features. The two sources
have the same replication sequence. PTT1 still uses the generated
ID catalogue for source classifications that depend on geographic context.

Fountains, reflecting pools and explicitly decorative water qualify
regardless of area, as do features with concrete or masonry tags.
Natural water exclusions and the `retention`, `infiltration`,
`detention`, `evaporation` and wastewater exclusions take precedence.
Other tagged basins qualify at up to 2,000 m² if they intersect or lie
within 5 m of mapped residential, commercial or retail land, a plaza,
a park or a garden. The distance uses polygon boundaries and accounts
for holes. The original 500 m² strict containment rule applies to
untagged water in plazas, parks and gardens. Multipart features use the
sum of their net areas and each part must meet the context criterion.

Of the 229 candidates eligible on urban context alone, 205 are at or
below 500 m², 214 at or below 1,500 m², 217 at or below 2,000 m², and
220 at or below either 2,500 or 3,000 m². The 2,000 m² cap includes
94.8% of these candidates, including the two Lagoa circular pools.
These are tag and geometry counts. They do not measure bank materials.

| Metric | Count |
|---|---:|
| Explicit decoration | 492 |
| Explicit concrete or masonry | 30 |
| Tagged basins in or near urban land or public space | 217 |
| Untagged water contained in plazas, parks or gardens | 678 |
| Total | 1,417 |
| Previous catalogue IDs excluded | 1,701 |
| IDs added to the catalogue | 41 |
| Features with shared v10 L0 seam clearance datums | 67 |
| Basin or decorative source tags on areas outside baked WATER | 957 |

| OSM ID | Name where available | Area (m²) | Reason |
|---:|---|---:|---|
| 60650932 | | 10,392.59 | Reflecting pool |
| 19648010 | Espelho de Água | 10,276.12 | Reflecting pool |
| 328933286 | Tanques de Congelação | 3,865.47 | `material=stone` |
| 536214159 | | 2,803.17 | Reflecting pool |
| 663940088 | Espelho de Água | 2,291.63 | Fountain |
| 536074822 | Espelho de Água | 2,011.95 | Reflecting pool |
| 842235230 | Lagoa circular sul | 1,902.55 | Urban tagged basin |
| 842235231 | Lagoa circular norte | 1,838.20 | Urban tagged basin |
| -11330918 | | 1,832.15 | Reflecting pool |
| -3084516 | | 1,719.97 | Reflecting pool |

Fire water pond (`291917297`) and Lagoa norte nascente (`151729511`)
return to ordinary water rendering. The seeded rural sample (`227`)
draws from 193 excluded `water=basin` features within 5 m of mapped
farmland, orchards or vineyards and more than 50 m from mapped urban
context. The five sampled IDs were in the previous catalogue.

| OSM ID | Area (m²) |
|---:|---:|
| 1328153916 | 235.50 |
| 1245311826 | 29.29 |
| 513156921 | 20.65 |
| 358958567 | 19.93 |
| 1322956841 | 5.13 |

For older tiles with different relief, local terrain clearance takes
precedence over the shared v10 datum. Low-altitude basin appearance
uses procedural sky reflection.

### Mondego and harbour optics

Coimbra already selected the inland planar-reflection path. The
urban reach at Coimbra now has a brown-green, lower-radiance body and
retains a narrower reflected lobe. The planar contribution follows the
streamed elevation for up to 1,400 m and fades across height differences
between clipped v10 water fragments. The full-strength centreline
envelope is 170 m wide on either side. The Douro and Tagus reach
profiles and extents retain their existing settings.

At 7° and 225 m range the ANGLE probe of the production optics measured
Coimbra body luminance at 12 → 6 codes of 255 and reflected luma at
39 → 39. The reflected share of body, reflections and glitter increased
from 76.5% to 85.5%, above the 30% target. The planar capture was disabled
for this test so the share can also be met with analytic sky alone.
Ribeira (tidal Douro), Régua (impounded Douro), Santarém (inland Tagus)
and the open-sky and inland Tagus controls retained their measured
outputs byte for byte across four inclination angles. The integrated reflected tree line depends on the real scene
capture and is covered by the replay poses below.

The existing atlas shelter class now includes 27 mapped
`water=harbour` areas and the existing `AREA.MARINA` footprints.
Small survey contours support harbour coverage at coarse LOD in
Horta, Angra, Cascais, Nazaré and Ponta Delgada. They follow the
OSM port outlines and the landward side of harbour arms. Shore
breakers, wind caps and spray already use the exposed-water test.
The open basin mouth still joins exposed water.

The final native ANGLE replay used the streamed v10 atlas, the High
surface shader and a 1,280 × 720 readback against HEAD `a8e1a79`.
The count measures pixels above 31/255 shoreline-foam coverage in
the candidate's sheltered-water mask, where both versions draw water.
For unprotected controls the readback compares all pixels, including
wind foam and coverage.

| Camera | Sheltered pixels in common water | Sheltered foam pixels, HEAD → W227 | Exposed foam pixels after |
|---|---:|---:|---:|
| Horta marina | 245,875 | 5,130 → 0 | 1,129 |
| Angra harbour | 143,766 | 4,728 → 0 | 69 |
| Nazaré harbour | 106,176 | 396 → 0 | 1,261 |
| Funchal harbour | 140,199 | 0 → 0 | 9,055 |
| Ponta Delgada harbour | 222,707 | 0 → 0 | 778 |
| Cascais harbour | 93,867 | 1 → 1 | 5,199 |
| Sines harbour | 3,694 | 0 → 0 | 1,054 |
| Nazaré, Praia do Norte in storm | 0 | 0 → 0 | 52,571 |
| Guincho | 0 | 0 → 0 | 906 |

Both exposed control frames were byte-identical. The Horta surface
GPU p95 ranged from 0.377–0.380 ms before to 0.273–0.274 ms after
in two alternating pairs of 90 samples with shared desktop load.
The nine fixtures each submitted 23,360 water triangles per version.
The replay linked 19 shader pairs. The horizon smoke comparison at
0, 100 and 1,250 m reported a maximum difference of zero RGB codes
per altitude.

### Interfaces and verification

```js
isBasinFeature({ cls, id, tags }) // boolean
basinClassification(rings, tags, urbanAreas = [], area = basinArea(rings))
// 'decorative' | 'masonry' | 'urban-tagged' | 'urban-untagged' | undefined
buildBasins(tile) // MeshBuffers[] using gnd.water and gnd.kerb
basinLandcover(tile, landcover) // landcover object with copy-on-write cells
buildLakeMeshes(tile, candidates = lakesForTile(tile)) // MeshBuffers[] for managed lakes and L0 basins
```

```powershell
node client/ocean/tools/basin-audit.mjs data/features-v4 client/ocean/basin-ids.js data/tiles-v10 data/raw/portugal-latest.osm.pbf
node --test --test-concurrency=1 "test/ocean/**/*.js"
node client/ocean/tools/shader-smoke.mjs --wave30-w227 --smoke
node client/sky/tools/material-budget.mjs <local-three-r170-module>
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

W224's material-budget check used the real r170 shader generation and
native ANGLE D3D11 on an RTX 5080. It linked the production materials
with the following active fragment sampler counts.

| Program | HEAD | W227 |
|---|---:|---:|
| Unpainted terrain | 15 | 15 |
| Painted terrain | 16 | 16 |
| Ground water and strict-depth ocean lake | 6 | 6 |
| Ocean surface | 9 | 9 |
| Swash sand and platform | 11 | 11 |
| Granite coping | 7 | 7 |

Round 2 passed all 126 Ocean tests. The native ANGLE replay linked 47
shader pairs and reproduced the round 1 results for the Cubo, the
Mondego, the Horta shelter mask, and the exposed Nazaré and Guincho
controls. Comparing the old and new catalogues in the v10 tiles also
gave identical Cubo meshes, Coimbra reaches and water fields at the
review sites.

The single round 2 serial repository run recorded 2,503 tests, with
2,499 passes, two failures and two skips. The Landmarks placement
audit found 630 survey controls for 642 registry entries. Regenerating
its fixture reported 12 missing controls. The skipped tests require
local Copernicus TIFFs.

The round 1 isolated Ocean suite passed 125 of 125 tests on Node v24.19.0 in
8.53 s. This includes six W227 tests for source classification, stonework
and texture exclusion, split fragments, both Coimbra views, the v10
harbour atlas and the actual Ribeira replacement. The serial full sweep
found that `Buffer.slice()` shared the decoded raster at Velas. The
basin overlay now copies the raster into an independent `Uint8Array`,
and the fixture exercises Buffer-backed input. The final targeted replay
of Ocean and `test/ground/settled-surface.test.js` passed 143 of 143 in
11.65 s.

The requested serial repository run took 798.35 s on the shared tree.
It recorded 2,461 passes, three failures and two skips. The Velas test
at `test/ground/settled-surface.test.js:205` reported
`Expected values to be strictly deep-equal` before the copy fix.
The targeted replay above verified the correction. The other failures were

- `test/landscape/snow-render.test.js:133` reported
  `RangeError: Array buffer allocation failed`.
- `test/landscape/tor-detail.test.js:149` reported
  `AssertionError: a detailed tor is framed by the eye camera`.
  The same assertion failed in a targeted replay that loaded HEAD Ocean
  files while retaining the other working-tree modules.

### Integrated replay

Use the High preset on v10 and allow at least 13 seconds for weather
settling. The harbour harness includes Funchal, Ponta Delgada, Angra,
Cascais, Sines, Nazaré, Praia do Norte and Guincho. The browser replay is
for the architect.

```json
[
  {"name":"ribeira-quay","lat":41.1398,"lon":-8.613,"h":14,"yaw":0,"pitch":-0.10,"time":12.5,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"coimbra","lat":40.2050,"lon":-8.4310,"h":110,"yaw":-0.97,"pitch":-0.12,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"coimbra-mondego-grazing","lat":40.2035,"lon":-8.4335,"h":45,"yaw":-0.97,"pitch":-0.06,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"horta-marina-13h","lat":38.529,"lon":-28.628,"h":150,"yaw":-1.45,"pitch":-0.25,"time":13,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"ribeira-bridge","lat":41.1385,"lon":-8.6094,"h":90,"yaw":0.66,"pitch":-0.22,"time":20.2,"wait":40,"mode":"fly","date":"2026-06-21"},
  {"name":"nazare","lat":39.6063,"lon":-9.0759,"h":180,"yaw":2.87,"pitch":-0.28,"time":12.5,"wait":35,"mode":"fly","date":"2026-06-21"},
  {"name":"funchal-harbour","lat":32.6398,"lon":-16.9100,"h":145,"yaw":-0.18,"pitch":-0.24,"time":13,"wait":35,"mode":"fly","date":"2026-06-21"}
]
```

### Integration requests

- Decor or Landmarks can add José Rodrigues's bronze cube at OSM node
  `6661619703` (zone 0, E −40290.11, N 163621.59). The source artwork node
  has `tourism=artwork`, and the point mapper at
  `pipeline/bake/mappings.js:295` needs a more specific tag to emit a statue.
- A future bake could retain explicit basin semantics for water
  footprints, including fountain-only areas without
  `natural=water`. The current `mapArea` at
  `pipeline/bake/mappings.js:186` only encodes fountains with a water
  classification. The client audit catalogue bridges the existing
  PTT1 format for the polygons already present.

### Enum requests

None.

## Wave 30 (W254)

Marine harbour water reflects the directional sky through the existing
air–water Fresnel term. The shelter class narrows the reflection filter
and gradually releases the twilight bank screen as shelter increases.
The twilight Fresnel mix gives up to 30% more weight to the sky return
at full marine shelter and caps the reflected share at unity.
The existing tidal optics retain precedence in the strong river and
lagoon cores. The bathymetry, wave, foam and swash passes still use their
existing shelter tests.

The Ocean plugin extracts emissive glass positions from streamed L0
street-lamp instances with Sky's `streetRainLamps` helper. A finite,
antialiased lobe runs along the camera-to-lamp bearing through the mirror
point, where the camera ray to the virtual lamp crosses the tide plane.
The radial footprint accounts for foreshortening. As in Props, lamps fade
in from `uNight` 0.52 to 0.97. Only visible sheltered-water fragments
receive the direct glitter. The pass uses up to 24 real lamp instances
and adds no draws, textures, or shader variants. The planar scene
reflection remains available on High and Ultra.

The Lagos marina polygon has both `natural=water` and `leisure=marina`
in local OSM features-v4 (way 460497045). The v10 tile stores the polygon
as `AREA.WATER`. The existing harbour ID catalogue now admits it as
sheltered water directly from the baked footprint.

### Interfaces

```js
marinaLightFootprint(lamp, east, south, height, tide)
// { e, s, x, z, width, length, strength, range } | undefined
createMarinaLights(atlas)
// { uniforms, set(key, payload), remove(key), update(zone, originE, originN, camera, tide, night), clear() }
```

The lamp argument carries `{e, s, h}` in zone east, south and absolute
height. The lobe centre uses the same axes and its width and half-length
are in metres. The Ocean worker sets `data.sheltered = true` when its
field contains a sheltered texel. The render-side selector uses that hint
to avoid searching for lights away from loaded basins. It keeps stable
global positions through origin rebases, refreshes the projection on
camera and tile changes and clears it on a zone change or tile removal.

### Verification

```powershell
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
node client/ocean/tools/shader-smoke.mjs --wave30-w254
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The Ocean run passed 129 of 129 tests on Node v24.19.0 in 14.87 s.
The three new tests cover the mirror intercept and lobe bounds,
streamed admission and rebasing, and the Lagos classification.

The two isolated waterfront runs passed all seven tests in 166.75 s
and 173.92 s. Each run paired 396 first builds per variant and site
against W181 (`a7d71b8`). The machine was under shared desktop load.

| Site | Wall p50 ratio, runs 1 / 2 | CPU ratio, runs 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 0.988 / 1.028 | 0.996 / 1.002 | 46.83 / 44.17 |
| Ribeira das Naus | 1.011 / 0.996 | 1.043 / 1.017 | 33.83 / 36.33 |
| Cais do Sodré | 1.025 / 1.028 | 1.001 / 1.025 | 44.17 / 46.83 |
| Gaia | 0.925 / 0.977 | 0.977 / 0.964 | 18.33 / 20.83 |
| Aveiro | 1.015 / 1.023 | 0.991 / 1.032 | 39.00 / 41.50 |

The final native ANGLE/D3D11 run on an RTX 5080 linked 17 shader pairs
and passed 21 paired readbacks against `eef27dc` with the High surface
and v10 tiles. At Horta, within x 300–999 and y 430–699 of the 1280 × 720
frame, water samples were paired in 8 m camera-range bins. The matched
mean linear Rec.709 luma on the 0–255 readback scale was
**1.851 → 3.854** across 7,520 weighted pairs, against **3.614** on
exposed water. The candidate is 6.65% above the exposed-water reference.
The isolated glitter term showed 23 connected streaks at dusk. The
strongest was 5 × 15 pixels and another measured 3 × 13 pixels. At
13:00, none of 249,277 sheltered Horta pixels exceeded the W227
shoreline-foam threshold of 31/255.

The four complete water readbacks for `belem-night`, `ribeira-quay`,
`nazare` and `faro` were byte-identical. The calibrated Tagus outlet
transition and the strong tidal and lagoon profiles keep their original
optics. Across all 21 captures there were zero changed pixels outside
the sheltered-water mask.

The table gives common sheltered-pixel luma at 13:00 and 23:00 and
the count of connected lamp components at 23:00. Lagos also gained
8,360 water pixels at noon and 8,417 at night where the old ocean pass
had no surface. These additions are inside its mapped basin.

| Basin | Noon luma, before → after | Night luma, before → after | Night streaks |
|---|---:|---:|---:|
| Horta | 34.426 → 34.415 | 0.042 → 0.653 | 24 |
| Angra | 39.271 → 39.269 | 0.069 → 0.762 | 17 |
| Funchal | 31.737 → 31.729 | 0.047 → 0.518 | 20 |
| Ponta Delgada | 29.447 → 29.446 | 0.042 → 0.582 | 18 |
| Cascais | 46.692 → 46.668 | 0.098 → 0.894 | 9 |
| Lagos | 81.956 → 81.747 | 0.560 → 1.071 | 14 |
| Vilamoura | 88.461 → 88.100 | 0.466 → 2.351 | 18 |
| Alcântara | 63.864 → 64.138 | 0.285 → 0.997 | 17 |

Two alternating pairs of 90 GPU samples at Horta dusk measured
baseline medians of 0.261–0.262 ms against 0.298 ms in the candidate.
The mean paired delta was +0.036 ms. GPU p95 ranged from 2.584–2.919 ms
before and 3.249–3.748 ms after under shared desktop load. The Horta
surface submitted one draw and 23,360 triangles in each variant.

The serial repository run finished in 1,173.16 s with **2,648 passed,
3 failed and 2 skipped** out of 2,653 tests. The waterfront gate passed
in the suite as well. Both skips require raw Copernicus TIFFs. The
three failures are in Landmarks.

- `test/landmarks-ilhas/w248.test.js:166` expected an empty claim list
  for the Machico source tile and read the fort and chapel claims.
- `test/landmarks/placement-audit.test.js:13` expected 655 controls
  and found 650.
- `test/landmarks/survey-generation.test.js:15` found a difference
  between the regenerated placement survey and the checked-in fixture.

### Integrated replay

Use High, clear Nortada, 21 June 2026, fly mode, exact teleport and a
35-second settle. Height is in metres above sea level. The Horta tour
pose uses its existing time and the other night replays use 23:00.
Repeat the marina poses at 13:00 to check the sharper sky reflection and
the shelter boundary. The separate Horta noon pose has more of the
basin in frame for checking surf.

| Pose | Latitude | Longitude | Height | Yaw | Pitch | Civil time |
|---|---:|---:|---:|---:|---:|---:|
| Horta | 38.5290 | −28.6280 | 150 | −1.45 | −0.10 | 21:42 and 23:00 |
| Horta, noon | 38.5290 | −28.6280 | 150 | −1.45 | −0.25 | 13:00 |
| Angra | 38.6515 | −27.2150 | 95 | 0.58 | −0.16 | 13:00 and 23:00 |
| Funchal | 32.6398 | −16.9100 | 145 | −0.18 | −0.24 | 13:00 and 23:00 |
| Ponta Delgada | 37.7356 | −25.6635 | 145 | −0.56 | −0.24 | 13:00 and 23:00 |
| Cascais | 38.6884 | −9.4190 | 95 | −0.49 | −0.28 | 13:00 and 23:00 |
| Lagos | 37.1062 | −8.6801 | 115 | −0.66 | −0.24 | 13:00 and 23:00 |
| Vilamoura | 37.0748 | −8.1309 | 105 | −1.57 | −0.18 | 13:00 and 23:00 |
| Alcântara | 38.7040 | −9.1790 | 125 | −2.05 | −0.19 | 13:00 and 23:00 |

Use the four original control poses from `tools/qa/cameras/tour-national.json`.
The native probe uses the v10 atlas and the actual lamp matrices. It
samples the water shader before the game's exposure, tone mapping and
planar scene capture. Lamp lobes do not ray-test intervening quay
furniture or buildings, and their range is limited to streamed L0 sources
within 1.2 km. The architect's browser replay covers the full composition.

### Integration requests

None.

### Enum requests

None.

## Wave 30 (W280)

### Diagnosis

The three 1280 × 720 survey frames are in `logs/cities-w38`. The QA
camera file uses the coordinates and absolute heights shown in those
frames. The original targets were (38.6916, −9.216), 1.7 m and 250 m
above ground, and (38.768, −9.094), 40 m above ground with 150 m clearance
search and 25 m margin. The fixed poses avoid a second ground snap.
The CPU probe uses a 67° vertical FOV, High settled LOD, and the flat
visual tide at +0.889 m ASL on 21 June 2026 at 15:00 WEST.

| Camera and pixel | Tile | Baseline first relevant intersection (m ASL) | Candidate |
|---|---|---|---|
| Belém eye (900, 545) | `0/0/-185/-211` | `gnd.terrain` with Ground bitmap at +0.023, over `gnd.water` at 0.000 | Ocean surface at +0.889, first bed at −3.000 |
| Belém eye (1130, 435) | `0/0/-185/-211` | `gnd.terrain` and `gnd.water` both at 0.000 | Ocean surface at +0.889, first bed at −65.000 |
| Belém air (87, 377) | `0/0/-186/-211` | `gnd.water` at 0.000 over `gnd.terrain` at −2.000 | Ocean surface at +0.889, first bed at −3.000 |
| Belém air (205, 426) | `0/0/-185/-211` | `gnd.water` at 0.000 over `gnd.terrain` at −2.000 | Ocean surface at +0.889, first bed at −3.000 |
| Olivais low (420, 487) | `0/0/-164/-195` | `gnd.terrain` at +2.653, over `gnd.water` at +1.772 | Ocean surface at +0.889, first bed at −3.000 |
| Olivais low (421, 469) | `0/0/-164/-195` | `gnd.terrain` at +3.084 in front of a wet atlas cell | Ocean surface at +0.889, first bed at −3.000 |

The light-teal terrain uses the Ground bitmap's water pigment
(`client/ground/texture.js:19`, `PALETTE[LC.WATER]`). The aerial slabs
are the uncovered legacy polygons from `flatWaterArea` in
`client/ground/areas.js:286`. The marine plane discards dry atlas cells,
and `WATER_FRAGMENT` in `client/ground/water-material.js:73` cedes only
wet atlas pixels to Ocean. The v10 Tagus water relation `-22661194`
was missing from the explicit tidal IDs. The Olivais polygon `40216017`
was admitted only by a geographic fallback with a 2.5 m DSM guard.
That left holes in the marine pass and exposed the dock polygon's
clipped mean elevation. The straight edges trace the OSM polygon
triangulation and the stepped edges trace 4 m terrain and atlas cells.
The continuous Atlantic floor at −66 m does not produce either slab.

### Rendering changes

Mapped marine docks take precedence over the DSM height guard inside
baked water cells. The height guard stays in place for other tidal
water. The local OSM v4 extract supplies the mapped Tagus and Olivais
identities. Ground's fallback water material cedes the wet pixels to
Ocean. The Mondego (`-4016948`), Mira (`-17744552`) and Guadiana
(`-12502400`, `592055657`) retain their Ground water. Those reaches had
no competing Ocean surface in the baseline, so their Ground polygons
fall outside the slab audit. The four v10 regression tiles reproduce
the `b07b753` Ocean payload and Ground water mesh exactly.

| Ground water control | v10 L0 key | Classified Ocean cells, baseline → candidate |
|---|---|---:|
| Mondego mouth | `0/0/-120/104` | 0 → 0 |
| Mira mouth | `0/0/-112/-422` | 0 → 0 |
| Guadiana mouth | `0/0/125/-531` | 0 → 0 |
| Guadiana lower reach | `0/0/124/-529` | 0 → 0 |

`build(tile, opts = {})` marks its classified coastal field with
`data.enclosed`. `lowerSeaFloor(positions, data, size)` keeps its
copy-on-write contract. Interior vertices supported by four wet
cells are lowered to at most −3 m in turbid tidal water and dock
interiors. On a mixed wet/dry triangle the existing `oSeabedEnabled`
uniform selects an atlas mask that clips raised fragments on the wet
side. In Ria Formosa the `data.clearLagoon` flag preserves the
`b07b753` terrain bed and optical depth on natural tidal cells.
An optional `data.lagoonSlabs` L0 field marks just the raised wet
cells affected by a terrain step. It reuses the already allocated
shoreline texture layer and map-mode byte. A cell seeds the mask at
+0.75 m ASL or higher if the rendered bed falls at least 1 m into a
wet neighbour and the cut added at least half a metre to the source
DEM step. The mask extends across the connected raised, wet portion
and clips those fragments above mean sea level. The ordinary lagoon
bed keeps its original slope and colour.

The three existing Formosa ellipses and the mapped lagoon relation
`-17744685` select the clear regime. Mapped docks inside it still use
the port regime. The inspected v10 neighbourhoods of Ria de Alvor and
Lagoa de Óbidos contain zero classified tidal cells, so they keep
their existing water paths. The only v10 Formosa polygon fragment
above the Ground water material's +2.5 m ceding limit was tile
`0/0/34/-575` at +2.603 m. Ground's existing `faroMarina` path
normalises that fragment to 0 m.

The audit also found mapped tidal and harbour fallback polygons in
Aveiro, the Sado and some marinas above the ceding limit. The local
`WATER_PROFILE.ELEVATED_MARINE` marker distinguishes those polygons
in the shared Ground batch. `seatLegacyMarineWater(positions,
attributes)` returns the input or a copy with just the marked planes
seated at 0 m ASL. The existing Ground shader then cedes them to the
wet atlas. The marker is confined to known marine polygon IDs and to
the render geometry, so unrelated ponds and ordinary lagoon surfaces
keep their existing levels.

`enclosedOpticalDepth(depth, enclosure, tidalWeight)` blends the
existing optical shelf towards an effective attenuation depth of 24 m.
At full coverage the most transmissive open-water channel returns at
most 0.823% of the substrate, and the low-light shelf term is zero.
This is the extinction of an optically thick water column in the
existing clear-water units. `atlas.sampleSurface(east, north)` adds
the interpolated nonnegative `enclosure` weight alongside its signed
wave profile. Each corner contributes its turbid or sheltered fraction,
so extinction stays continuous at the entrance to a turbid dock.
Clear lagoon corners contribute zero extinction and retain their wave
profile. The continuous Tagus and Douro tidal weights also feather the
term offshore. Depth and fetch
for waves, Fresnel sky reflections, lamp glitter, and the marine
floor plane use their existing paths. The Cubo keeps its basin material.

The surface accumulates enclosure alongside its four existing atlas
lookups and applies two smoothsteps and a few arithmetic operations
per fragment. The terrain clip uses the existing atlas
samplers and uses a coast lookup and one occupancy fetch on raised
fragments of classified terrain. There are no added sampler slots,
draws or shader program variants. The near-field occupancy contour
has the resolution of the baked 4 m mask at L0 and inherits the
streamed quay geometry.

### Evidence and verification

`node client/ocean/tools/enclosed-water-audit.mjs` compared both
variants against `b07b753` in the same process, on v10 tiles. It
enumerated every present L0 tile intersecting a possible regional
mask, harbour bound, or OSM marine feature. The decode and evaluation
stage took 166.84 s for 12,499 candidates in five zones. Of those,
3,187 carried a classified atlas field in at least one version.

The hard bed column counts the raised side of a step using the decoded
4 m grid, the render diagonal, the floor adjustment and the material
clip. The polygon column counts the footprint of a competing legacy
plane in the union of the two marine masks. It requires a plane at
least 0.25 m off the replay tide, above the bed at that point, and
visible under the Ground ceding rule. The slab total is the union of
the two tests. Smooth shallow bed counts classified cells at at most
2 m optical depth with neither defect. Visible pigment means at least
1% synthetic bed transmission before screen filtering. These are
cell-centre model counts.

| Region | Regime | Classified cells | Hard bed | Polygon step | Slab total | Smooth shallow bed | Visible pigment |
|---|---|---:|---:|---:|---:|---:|---:|
| Tagus | Turbid | 14,916,047 → 16,475,637 | 12,907 → 0 | 999,830 → 0 | 1,012,675 → 0 | 324,479 → 0 | 1,227,005 → 0 |
| Douro | Turbid | 273,139 → 273,139 | 1,262 → 0 | 0 → 0 | 1,262 → 0 | 34,751 → 0 | 143,054 → 0 |
| Sado | Turbid | 9,390,399 → 9,390,399 | 4,404 → 0 | 1,728 → 0 | 6,053 → 0 | 219,830 → 0 | 993,252 → 0 |
| Aveiro | Turbid | 2,505,046 → 2,505,046 | 3,299 → 0 | 3,341 → 0 | 6,540 → 0 | 289,194 → 0 | 1,192,558 → 0 |
| **Turbid total** | | **27,084,631 → 28,644,221** | **21,872 → 0** | **1,004,899 → 0** | **1,026,530 → 0** | **868,254 → 0** | **3,555,869 → 0** |
| Ria Formosa | Clear lagoon | 5,018,523 → 5,018,523 | 11,899 → 0 | 0 → 0 | 11,899 → 0 | 615,378 → 627,277 | 1,806,199 → 1,806,085 |
| Marinas and ports | Dock | 557,018 → 574,994 | 2,144 → 0 | 47 → 0 | 2,189 → 0 | 86,999 → 0 | 374,633 → 0 |

The three Belém and Olivais tests use live Ground render vertices and
sample paired points 8 m apart. Both sides measure 24 m effective
depth within the 0.25 m tolerance. The mixed-profile entrance
fixture keeps full extinction through a cancelling signed wave
profile. The lagoon step fixture clips its raised wet rim and keeps
a sub-metre bed. Portinho exposed sand samples keep their reference
RGB transmission.

```powershell
node client/ocean/tools/scene-probe.mjs data/tiles-v10 lisboa-belem-torre-eye --baseline=b07b753
node client/ocean/tools/scene-probe.mjs data/tiles-v10 lisboa-belem-torre-air
node client/ocean/tools/scene-probe.mjs data/tiles-v10 lisboa-parque-nacoes-low
node client/ocean/tools/scene-probe.mjs data/tiles-v10 culatra-village-low
node client/ocean/tools/enclosed-water-audit.mjs
node client/ocean/tools/shader-smoke.mjs --wave30-w280 --smoke
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern 'v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The final isolated Ocean run passed 141/141 in 10.99 s on Node 24.19.0.
The round 2 ANGLE/D3D11 smoke run on the RTX 5080 linked 45 shader pairs,
including the general checks. The round 3 paired run linked 17 pairs and
rendered all 15 poses against `b07b753`. Every recorded readback metric
matches round 2 exactly. The horizon smoke controls
at 0, 100 and 1,250 m matched exactly across 32 RGB8 samples each.
The table gives the full-frame mean absolute RGB8 difference. The
marina changes include the intended attenuation of the daytime
substrate. The renderer measures the isolated water pass. The
integrated replay checks terrain, reflections and postprocessing.

| Native v10 pose | Mean absolute difference, RGB8 |
|---|---:|
| Belém eye | 10.805 |
| Belém air | 1.675 |
| Olivais low | 1.114 |
| Foz dusk | 0.000 |
| Belém sunset | 0.305 |
| Ribeira quay | 1.559 |
| Horta 13:00 | 3.414 |
| Horta 23:00 | 0.063 |
| Funchal 13:00 | 1.312 |
| Funchal 23:00 | 0.027 |
| Lagos 13:00 | 0.165 |
| Lagos 23:00 | 0.005 |
| Nazaré | 0.000 |
| Culatra low | 0.000 |
| Portinho low | 0.000 |

At Culatra, five wet ray probes retain their reference optical depths
between 0.054 and 1.570 m. The regression test allows two millionths of
linear RGB transmission, well below an RGB8 code value. The native
replay is byte-identical across the whole frame, with 1,253,207 common
water pixels. The rectangular pale strip at pixels (625, 500),
(651, 522) and (688, 543) is dry in the atlas. Those rays hit Ground
terrain at +0.216, +0.293 and +0.425 m ASL. The cut mask leaves that
strip on the land side.

The native GPU timings use two alternating rounds of 90 samples per
variant at High. They cover the ocean draw, with 23,360 water
triangles in each variant, and the same configured spray draws.
They exclude the Ground terrain pass and postprocessing.

| Camera | Baseline median, ms | Candidate median, ms | Mean paired median delta, ms |
|---|---:|---:|---:|
| Belém eye | 0.134–0.135 | 0.275–0.278 | +0.142 |
| Belém air | 0.263–0.265 | 0.185 | −0.079 |
| Olivais low | 0.139 | 0.150–0.151 | +0.011 |

The three unchanged open-water controls are within +0.002 ms.
Night marina and Culatra controls are within +0.004 ms. At Belém
eye level the render includes the newly admitted water surface.

The isolated waterfront run passed all seven tests in 141.33 s
under shared desktop load. Each site paired 396 first builds per
variant against W181 (`a7d71b8`).

| Site | Wall p50 ratio | CPU ratio | Reference CPU batch p95, ms/build | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|---:|
| Ribeira | 1.017 | 1.011 | 39.17 | 41.67 |
| Ribeira das Naus | 0.992 | 1.010 | 31.33 | 33.67 |
| Cais do Sodré | 1.021 | 0.999 | 36.50 | 33.83 |
| Gaia | 0.950 | 0.962 | 18.33 | 18.33 |
| Aveiro | 0.976 | 1.025 | 31.33 | 33.83 |

Round 3 changes the production region table and adds the four
classification regressions. The full suite was last run in round 2.
That run finished in 1,000.13 s with 2,906 passes, two
failures, and two skips out of 2,910 tests. The Ocean tests and the
waterfront and buildings benchmarks passed in that run. Both skips
require raw Copernicus TIFFs. The suite used the shared tree. Its HEAD
was `94210f0` at round 2 start and `f9a1d1d` at completion. The two
failures are in Landmarks.
`test/landmarks/placement-audit.test.js:13` found 680 controls for
691 entries. `test/landmarks/survey-generation.test.js:15` reported
missing survey controls for `elevador-do-bom-jesus`, `ponte-516-arouca`,
`mosteiro-de-arouca`, `torre-de-centum-cellas`, `castelo-de-pinhel`,
`torre-de-dornes`, `castelo-mendo`, `capela-de-nossa-senhora-da-rocha`,
`loios-e-palacio-cadaval`, `mosteiro-de-flor-da-rosa`, and
`ponte-romana-de-vila-formosa`.

The 15 poses in [wave29-W280.json](../../tools/qa/cameras/wave29-W280.json)
pass the complete QA schema. Integrated browser verification is
for the architect.

### Integration requests

The work uses the existing bake. Replay the camera file on High against
v10 for the complete reflection, terrain, and landmark composition.

### Enum requests

None.

## Wave 30 (W282)

### Open-sea shading

The São Jorge screenshot HUD confirms 38.63600° N, 27.94000° W, 40 m ASL,
15:00 on 21 June 2026. Yaw 2.6 and pitch −0.25 reproduce the intended
offshore framing from the brief. The HUD has no exact yaw or pitch readout.
The mainland companion camera is at 5 m ASL off Ericeira. Both look at
exposed water in clear Nortada, with a wind speed of 10.5 m/s.

The old `windWhitecaps` cosine had a 5.77 m wavelength normal to its
crests. Its 0.86–0.99 mask cut narrow bands out of a changing 5.5 × 3.8 m
packet field. Packet noise bent and interrupted the bands, and every band
still had the same steep width profile. The new field covers each steep
group with jittered, wind-advected breakers. The lit front has a ragged
crosswind shape. The weaker mottled wake extends downwind as each event
fades over a 3.8–6.7 s cycle. Spatial scales and ages vary between events.
Their mean is calibrated to the existing gain and unresolved fraction.

The short wind-wave carriers in `wind-waves.js` were 0.94–2.38 m and
the longer carriers were 6.1–11.9 m. The existing smooth phase warp
varies on much longer scales (about 79 and 111 m), so it leaves nearly
parallel carriers within the foreground crop. At 40 m the lower-right
pixel footprint was 0.110–0.212 m across the measured crop. The finest
carriers remain several pixels wide there, then approach the filtering
range on the grazing view into the distance. The angular intersections
of these bands produce regularly spaced specular peaks when the narrow
GGX lobe selects matching slopes. The v10 geometry spectrum represents
roughly 30–297 m swell wavelengths (64–297 m at High). The diagnostic
readbacks separate this geometry and sky response from the ripple and
lobe response. They exit before the 8 m shore-foam texture lookup.

The exposed open-sea shader now derives the wind slope from randomly
oriented gradients at 9.0 and 2.2 m scales. The bands fade over
1.15–3.30 m and 0.19–0.62 m pixel footprints respectively. A third
independently advected 0.86 m gradient perturbs the glint's facet angle
over the resolved 0.12–0.52 m footprint transition. The broad lobe
supplies the unresolved glint. The phase and foam coordinates use
absolute zone metres. There are no new production program variants,
draw calls, texture bindings or tile payload fields.

The exposure gate starts 90 m offshore and reaches full weight at
155 m. The tide-atlas profile preserves sheltered fetch, and the storm
gate yields to W190/W194. The existing cliff-foot surf, swash, shallow
optics and W203 horizon remain on their established paths. Clear caps
return the existing 0.016 mask at 2.4 m and above, before wind and swell
gain. W194 storm caps return their wind-dependent coverage at 6.5 m.

### Interfaces and repeatability

`openSeaDetailGLSL` is a shader chunk composed after `surfFoamGLSL`.
The fragment functions are
`exposedSeaSlopes(p, time, footprint, wind, heading) → vec2`,
`exposedSeaWhitecaps(p, heading, time, footprint) → float` and
`seaFacetGlitter(normal, halfVector, nh, roughness, p, heading, time, footprint, exposed) → float`.
`p` is absolute east/south in zone metres. `time` is in seconds.
`footprint` is the maximum pixel derivative in metres. `wind` and
`exposed` are normalised weights. The builder, plugin and service APIs
are unchanged.

```powershell
node client/ocean/tools/shader-smoke.mjs --wave30-w282
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The native probe isolates W282 by restoring the three pre-change
fragment blocks from `c57965a` into the current surface. Both versions
use the same W280-era wet mask, optics, v10 tiles, fixture lighting
and geometry. `--wave30-w282=<camera>,<camera>` selects individual cases.
The baseline and candidate are paired in one ANGLE/D3D11 process.
The 1280 × 720 diagnostic reads isolated fields in linear light.
The dedicated foam mask reads 1,048,576 positions at 0.25 m spacing.

| Clear whitecap metric | HEAD | W282 |
|---|---:|---:|
| Mean resolved mask | 0.01516 | 0.01360 |
| Share of mask above 0.10 | 2.840% | 3.741% |
| Complete patches of at least four texels | 534 | 361 |
| Area Q1 / median / Q3 (m²) | 1.750 / 2.750 / 4.188 | 2.313 / 4.125 / 9.188 |
| Area Q3 / Q1 | 2.39 | 3.97 |
| Minor diameter Q1 / median / Q3 (m) | 0.86 / 1.08 / 1.28 | 1.27 / 1.65 / 2.47 |
| Mean clear cap blend at 10.5 m/s | 0.002674 | 0.002399 |

The mean clear mask is 10.3% below HEAD. The isolated 22 m/s clear
background term has the same relative difference (0.009024 → 0.008096).
These two wind-scaled measurements hold the swell and fetch gains at
one. The actual 22 m/s storm selects the original W194 surface.

The São Jorge shading crop spans x 760–887 and y 560–687. Its 2-D
Hann-windowed FFT measures the largest 3 × 3 frequency neighbourhood
as a fraction of power from 4 to 56 cycles per crop. The ceiling is
8%, which allows broadband variation and requires a strong repeat
to disperse. HEAD concentrates 11.77% in one neighbourhood and W282
concentrates 4.03%. The peak at (−3, 10) is diagonal and measures
12.26 px. Projecting the 149° / 1.88 m wind component at the same
crop centre gives (3.27, −10.03) cycles per crop, or 12.13 px.
These signs represent the conjugate FFT peaks of the same wave.
Filtering out the fine band takes HEAD's high-frequency RMS from
3.614 to 0.127 on the probe scale. The high-pass difference against
that ablation has −0.031 correlation with the replacement, against
1.00 for the legacy fine field against itself.

For glitter, a second 128 × 128 crop starts at (605, 540). The probe
removes the broad lobe using a 9 × 9 local mean and tests secondary
autocorrelation peaks from 4 to 35 px of lag against a ceiling of
0.25. Its peak falls from 0.606 at (17, −4) to 0.144 at (−7, −1).
Removing HEAD's fine band drops the high-pass highlight RMS from
2.127 to 0.422, and removes that (17, −4) peak. Removing both wind
bands reduces its strongest remaining peak to 0.209. The resolved
replacement keeps spark contrast (RMS 7.896), with São Jorge's
whole-water mean RGB at 43.77 → 43.52 in the linear native readback.

The final native run linked 18 shader pairs and rendered 25 paired
views. Across the guarded views, zero pixels changed by more than
one 8-bit RGB level among 3,634,170 samples within 90 m of the shore,
1,976,527 samples with protected fetch of at least 0.30, and 243,666
samples beyond 6.2 km. These categories overlap. This includes the
Marinha and Espichel cliff feet, Foz at dusk, the Sagres and Fanal
horizons, and the W254 harbour and dock poses. Both 22 m/s Nazaré
storm frames, including spray, have mean absolute RGB difference
0. The whole-frame changes at the other coast controls can include
the exposed water outside the guard regions.

| High view, 2560 × 1440 | Draws / water triangles | GPU median before → after, two rounds (ms) | Mean paired median delta |
|---|---:|---:|---:|
| São Jorge, 40 m | 1 / 23,360 | 0.461 / 0.463 → 0.539 / 0.540 | +0.078 ms |
| Ericeira, 5 m | 1 / 23,360 | 0.392 / 0.392 → 0.475 / 0.477 | +0.084 ms |
| Praia do Norte, storm | 3 / 23,360 | 0.300 / 0.299 → 0.309 / 0.308 | +0.009 ms |
| Nazaré bay, storm, 180 m | 2 / 23,360 | 0.226 / 0.225 → 0.233 / 0.232 | +0.007 ms |

These are 90 GPU timer samples per version per round on an RTX 5080,
with render order reversed between rounds, measured under desktop
load. São Jorge p95 was 0.466–0.467 → 0.543–0.545 ms.
The timing covers native water and spray draws. The complete scene
render, reflection capture and post-processing have separate costs.

The round-two Ocean suite passed 149 of 149 tests in 126.89 s, including
the four new native regression tests and four new CPU gate tests. The
São Jorge native group took 116.44 s. The W194 native winds and W203
coastal tests also passed.

The round-one full serial suite took 1,089.39 s on Node 24.19.0. It recorded
2,934 passes, 11 failures and 2 skips among 2,947 tests. The buildings
benchmark passed. The failures were outside the W282 shader path in
the shared working tree. The two isolated waterfront runs each passed
7 of 7 tests in 152.60 and 144.94 s. Their paired wall p50 ratios were
0.951–1.029 and 0.955–1.021 under desktop load. All four W282 poses
passed the complete QA schema.

- Four `coastal-platforms.test.js` cases had v8 platform height
  mismatches. A focused rerun on the later shared tree passed all
  13 cases and asserted that it never imported the W282 shader.
- The Ribeira waterfront ratio was 1.058 wall and 1.065 CPU in
  the full suite. That counts as two failures including its parent
  benchmark. The two prescribed isolated runs both passed.
- Three Landscape tests failed on cliff toe or platform geometry
  at Roca and Espichel, or on the worker geometry hash at Roca.
  Two Landmarks tests failed because there were 680 survey controls
  for 695 registered entries. The five failures reproduced in a
  focused 25.38 s rerun with W282 shader imports blocked.

### Automated regression tests

`test/ocean/open-sea-detail.test.js` runs the São Jorge case of
`shader-smoke.mjs --wave30-w282` once for all four native tests. It
parses the JSON whitecap and surface readbacks. The restored HEAD
shader must fail the patch-area, FFT and glitter thresholds. The GPU
suite skips if the Windows ANGLE DLLs or v10 bake are unavailable.

- `whitecap patch area spans at least threefold across its quartiles`
- `the largest shading FFT neighbourhood holds at most 8% of the power`
- `secondary glitter autocorrelation stays at or below 0.25`
- `the mean clear whitecap mask stays within 20% of HEAD`

The CPU tests read the three smoothstep ranges from
`openSeaDetailWeight` and assert that the GLSL expression matches the
evaluated product. They run independently of the GPU and tile bake.

- `open-sea detail is zero through 90 m from the shore`
- `open-sea detail is zero at or above 0.40 storm weight`
- `open-sea detail is zero at or above 0.30 protected or calm weight`
- `offshore clear water receives full open-sea detail`

### Sources

- Wind-dependent coverage and wind history.
  [Callaghan et al. 2008](https://doi.org/10.1029/2008GL036165)
- Foam decay after the breaking front.
  [Callaghan, Deane and Stokes 2013](https://doi.org/10.1175/JPO-D-12-0148.1)
- Filtered transition from resolved slopes to unresolved reflectance.
  [Bruneton, Neyret and Holzschuch 2010](https://doi.org/10.1111/j.1467-8659.2009.01618.x)

### Integration requests

Replay [wave29-W282.json](../../tools/qa/cameras/wave29-W282.json) at High
against v10 for the complete scene, including the sky and display
pipeline. The native fixtures exercise the isolated rendering paths.
The Porto Moniz secondary frame shows the reported artefacts at
258 m ASL in its HUD and remains available as a higher replay
control. The existing tile bake supports the change.

### Enum requests

None.

## Wave 30 (W281)

### Diagnosis

The Portas da Cidade capture's HUD places the eye at 37.73870° N,
25.66823° W and 6 m ASL. The camera request in `night-w39.json` starts
at 37.7385° N, 25.668° W and uses a 1.7 m ground-relative eye. The low
comparison capture uses the adjusted horizontal coordinates at 44 m ASL
with a different heading and pitch, and shows smaller lobes by the quay.
The eye replay fixes the HUD position, 4.0 rad yaw, −0.03 rad pitch, 67°
vertical FOV, High, clear Nortada and 22:30 local on 21 June 2026.
The corresponding simulated tide is −0.231 m ASL.

The v10 probe ran the actual Props builder and reproduced Render's
three-dimensional batch cull with the union of each fixture's near and
far model bounds. The table contains every W254 admission at that pose.
The headings use top-left screen coordinates at 1280 × 720, and the
projected width is twice the nominal transverse width at the centre.
The length is the radial half-support. All rows use `lamp-modern` at
near LOD, and all their batches pass the High pole-range cull.

| East (m) | North (m) | Head ASL (m) | Range (m) | Half-width × half-length (m) | Lens px | Mirror px | Projected width (px) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| −23488.62 | 20988.00 | 6.54 | 154.4 | 0.63 × 28.3 | 102, 341 | 104, 408 | 18.2 |
| −23486.70 | 21060.38 | 9.16 | 176.6 | 0.67 × 30.3 | −762, 317 | −750, 476 | 78.3 |
| −23466.79 | 20955.58 | 7.19 | 177.3 | 0.67 × 30.4 | 277, 339 | 279, 394 | 13.1 |
| −23461.75 | 20996.97 | 6.42 | 181.9 | 0.68 × 30.8 | 58, 342 | 60, 400 | 18.0 |
| −23441.18 | 20964.05 | 6.49 | 201.9 | 0.72 × 32.6 | 231, 342 | 232, 387 | 12.7 |
| −23459.86 | 21068.24 | 9.68 | 204.0 | 0.73 × 32.8 | −655, 318 | −645, 454 | 66.1 |
| −23441.97 | 20907.57 | 7.28 | 212.6 | 0.75 × 33.5 | 425, 340 | 425, 381 | 9.7 |
| −23428.17 | 21004.84 | 6.20 | 216.2 | 0.75 × 33.9 | 35, 343 | 36, 391 | 17.2 |
| −23414.84 | 20969.85 | 6.58 | 228.0 | 0.78 × 34.9 | 202, 342 | 203, 384 | 12.7 |
| −23433.06 | 21076.71 | 9.68 | 231.8 | 0.78 × 35.3 | −590, 322 | −582, 437 | 57.6 |
| −23414.28 | 20915.11 | 7.40 | 236.8 | 0.79 × 35.7 | 380, 340 | 381, 379 | 9.9 |
| −23416.99 | 21075.48 | 9.68 | 246.0 | 0.81 × 36.5 | −490, 325 | −483, 426 | 48.9 |
| −23394.15 | 21010.49 | 6.18 | 250.7 | 0.82 × 37.0 | 28, 343 | 30, 385 | 16.3 |
| −23388.15 | 20973.67 | 6.32 | 254.6 | 0.83 × 37.3 | 185, 343 | 186, 379 | 12.3 |
| −23386.05 | 20920.38 | 6.49 | 262.9 | 0.85 × 38.1 | 348, 343 | 348, 374 | 9.4 |
| −23376.78 | 21010.66 | 6.16 | 267.9 | 0.86 × 38.5 | 38, 343 | 39, 382 | 15.6 |
| −23372.64 | 20939.09 | 6.18 | 272.8 | 0.87 × 38.9 | 291, 343 | 291, 374 | 9.9 |
| −23392.96 | 21089.15 | 9.68 | 273.5 | 0.87 × 39.0 | −522, 326 | −516, 419 | 49.2 |
| −23358.76 | 20984.41 | 6.71 | 284.0 | 0.89 × 40.0 | 147, 342 | 148, 378 | 13.1 |
| −23354.86 | 20922.25 | 6.18 | 293.1 | 0.91 × 40.8 | 327, 343 | 327, 371 | 9.1 |
| −23364.78 | 21086.68 | 9.68 | 298.5 | 0.92 × 41.3 | −395, 329 | −390, 407 | 39.7 |
| −23325.76 | 20985.34 | 6.77 | 317.0 | 0.95 × 42.9 | 146, 342 | 147, 374 | 12.6 |
| −23343.18 | 21101.30 | 9.68 | 324.0 | 0.97 × 43.6 | −441, 330 | −436, 404 | 41.3 |
| −23321.11 | 20921.21 | 6.63 | 326.5 | 0.97 × 43.8 | 315, 342 | 315, 369 | 9.2 |

Seventeen of the 24 old mirror centres are in frame and the terrain
and extruded-building probe finds clear direct, viewing and incident
paths for these 17. Their heads project to y 339–343 and their mirror
centres to y 369–408, matching the band in the screenshot. The 8 cm
thick modern lens has an edge only about 0.15–0.40 px high at these
view depths. This accounts for a head that is hard to distinguish from
the horizon while its artificial reflection is conspicuous. The
captured frame alone cannot distinguish housing occlusion from subpixel
coverage. Horta supplies a different failure mode. Its old list includes
three in-frame lamps whose actual High batches cull.

The brightest old cores can be over a metre wide at a mirror point
roughly halfway to the lamp. The shader support extends to 2.3 times
the nominal half-width, and the closer end of a 28–44 m half-length
projects even wider. The shader shifted the lateral centre by a sine
of horizontal position and time, making the visible ridge bend. With
full night and grazing Fresnel, overlapping cores could approach 1.31
linear red units before the display pass. The lamp material emits up to
3.6 units from its much smaller lens.

### Implementation and interfaces

The near view uses an angular column centred on the mirror intercept
and follows the active camera's field of view. A 3.4 px ceiling bounds
the 720p support. The vertical envelope grows from 4.5 to 11 times the
transverse width with wind. Two independently phased crest terms create
short horizontal glints. At the Ponta Delgada pose all 24 admitted
columns measure 1.99–3.40 px wide and 18.30–31.29 px tall at 10.5 m/s.
The warm return uses the same lamp tint and night ramp as Props with a
cap of 0.12 before Fresnel and other attenuation. There are no new draws,
textures or shader variants.

The render hook reads the actual mounted fixture after the engine has
selected its geometry and Render has culled its batch. Low views require
the current visible instance batch, an emissive-glass attribute, a
projected head in frame and a sheltered mirror point. The game checks
the source-to-eye, source-to-water and eye-to-water segments against
dry terrain and loaded solid architecture. Visible water fragments
also need the sheltered classification and pass the existing depth test.
The sight cache is scoped to the current tile membership, eye position
and camera layer mask. A 32 m spatial grid clips each ray against
height-bounded terrain sections and the existing building collision
extrusions, including courtyards and lifted portions. Terrain sections
that overlap the ray in height retain the 2 m dry-ground tests. The
remaining opaque landmarks, coastal platforms, heritage walls and
geometry-only fallbacks use exact Three.js rays after their world
bounding boxes pass the same segment clip. Small furniture and moving
props do not enter the sight cache.

The eye-level model is full to 45 m above the tide and transitions to
the W254 lobe by 92 m, below the 95–150 m comparison band. The familiar
W254 aerial selection and shader expression apply at and beyond that
boundary. W280 water classification and W282 open-sea calculations
are shared with the baseline in the A/B probe.

```js
marinaLightFootprint(lamp, east, south, height, tide)
// { e, s, x, z, width, length, strength, range } | undefined
marinaLightColumn(lamp, footprint, east, south, height, tide, camera, windSpeed)
// { lens, mirror, width, halfHeight, peak } | undefined
createMarinaLights(atlas, THREE?, world?)
// { uniforms, set(key, payload, group?), remove(key),
//   update(zone, originE, originN, camera, tide, night, windSpeed?, quality?), clear() }
```

`lens` and `mirror` are perspective view slopes and depth. The returned
column dimensions are half-extents in the same slope units and peak is
an upper bound in linear radiance. The atlas and active-v10 payloads
require no new fields.

### Verification

```powershell
node client/ocean/tools/marina-eye-probe.mjs
node client/ocean/tools/shader-smoke.mjs --wave30-w281
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The four verification poses in
[wave29-W281.json](../../tools/qa/cameras/wave29-W281.json) pass the
complete QA schema. The CPU checks use the local v10 bake and the
native readbacks isolate the water surface before the game's exposure,
post-processing, planar scene reflection and terrain depth composition.
The CPU occlusion audit uses sampled baked terrain and building
extrusions. The shipped path also checks the remaining live landmark,
platform, wall and fallback meshes.

The paired ANGLE/D3D11 run on an RTX 5080 linked 17 shader pairs. It
rendered 10 positions with the same v10 fixtures and the W280/W282
water stack. The before variant restores the W254 lamp shader and
old eye-level admission. At 1280 × 720, the isolated lamp buffer
uses a 4× display gain. Its red peak is 119/255 at Ponta Delgada and
117/255 at Horta. The old radiance cap allowed this readback to saturate.
At Ponta Delgada, 11 connected blobs become 28 ripple fragments above
the probe threshold. Most of the strongest are 2–3 px wide. The
5 px component crosses two adjacent columns. The individual supports
are bounded by the CPU measurement above. At Horta, the count is
20 → 6, including the removal of culled sources. The remaining small
glints can be below the five-pixel area threshold for counting a component.

| Aerial basin | W254 historical streaks | Paired before and after | GPU median delta (ms) |
|---|---:|---:|---:|
| Horta | 24 | 24 | +0.040 |
| Angra | 17 | 17 | +0.027 |
| Funchal | 20 | 20 | +0.027 |
| Ponta Delgada | 18 | 18 | +0.037 |
| Cascais | 9 | 15 | +0.011 |
| Lagos | 14 | 14 | +0.007 |
| Vilamoura | 18 | 16 | +0.005 |
| Alcântara | 17 | 17 | +0.001 |

The aerial lamp buffers are byte-identical between the two variants.
Cascais already exceeds the historical ±30% band in the shared
pre-W281 tree. Vilamoura's difference is within the band. The table
uses two rounds of 90 native GPU samples per variant at 2560 × 1440,
with alternate render order. At eye height, Ponta Delgada's median
is 0.309–0.312 → 0.433–0.434 ms (+0.123 ms paired) and Horta's is
0.313–0.314 → 0.396–0.398 ms (+0.083 ms). The eye fixtures each
submit two draws and 23,360 water triangles in both variants. These
measurements cover the water and scheduled spray draw under desktop
load. The two Ponta Delgada p95 readings were 0.312–0.314 ms before
and 1.810–1.935 ms after. At Horta the p95 ranges were 0.956–1.365 ms
before and 0.400–0.407 ms after.

The module run passed all 152 tests in 196.71 s on Node 24.19.0.
The three new tests use actual v10 Ponta Delgada matrices for lobe
dimensions and radiance, verify the Render range and active geometry
requirements, and check a dry quay across the lamp-to-water path.
The W282 native São Jorge checks and exposure gates also passed.

The two isolated waterfront runs alternated 396 first builds per
variant and site against W181. Run 1 passed 7/7 in 161.48 s. Run 2
passed 5/7 in 146.62 s. The Ribeira das Naus subtest and its parent
failed on run 2. That benchmark builds Ground terrain, roads and areas
directly without invoking Ocean rendering.

| Site | Wall p50 ratio, runs 1 / 2 | CPU ratio, runs 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.074 / 1.022 | 0.992 / 1.047 | 41.67 / 41.67 |
| Ribeira das Naus | 1.036 / 1.088 | 1.029 / 1.054 | 36.50 / 36.33 |
| Cais do Sodré | 0.988 / 0.994 | 1.008 / 1.059 | 36.50 / 39.00 |
| Gaia | 1.007 / 0.973 | 0.971 / 1.009 | 18.33 / 20.83 |
| Aveiro | 0.988 / 0.993 | 1.019 / 1.020 | 39.17 / 33.83 |

The full serial run with a 4,096 MB Node heap completed in 1,289.56 s.
Of 2,972 tests, 2,963 passed, seven failed and two were skipped. The
waterfront gate and the buildings benchmark both passed in this run.
The buildings benchmark recorded a 30.95 ms p95 with 1,500 buildings,
31,616 triangles and four groups. The six targeted marina checks also
passed in 0.85 s after the tile-removal cache cleanup.

The full-suite failures were in the shared Landmarks and Landscape work:

- `test/landmarks-centro/w288.test.js`: the activated Centum Cellas claim
  did not suppress the generic building mesh.
- `test/landmarks-norte/w286.test.js`: the round-trip replacement-claim
  suppression check failed.
- `test/landmarks/placement-audit.test.js` and
  `test/landmarks/survey-generation.test.js`: the registry origin and
  byte-for-byte survey fixture checks failed.
- `test/landscape/headlands.test.js`,
  `test/landscape/island-artefacts-round2.test.js` and
  `test/landscape/w257-cliffs.test.js`: the coastal toe, Espichel ramp
  and Roca worker geometry checks failed.

### Round 2 main-thread sight budget

The repeatable CPU harness mounts live r170 Three.js meshes from v10
L0 payloads built through the worker's Ground and Buildings entry points.
It also mounts the built Heritage walls and the local landmark meshes.
Each camera starts at promenade height in High at 22:30 on 21 June
2026, then takes 200 steps at 1.5 m promenade stations. The heading
tracks a fixed point along the original view direction. Both routes
stayed on dry baked cells. Ponta Delgada starts at the HUD position
above and follows the waterfront cycleway (OSM 184624028). Funchal
starts at 32.6467346° N, 16.909304° W, at 7.19 m ASL, yaw 2.3 and
pitch −0.035. It follows Promenade do Funchal (OSM 117194818,
117194819 and 28692652) with short links between the three ways.
The fixtures mounted 18 and 49 v10 L0 tiles respectively, with
707,860 and 1,991,787 combined terrain and built-occluder triangles,
plus 109 and 121 landmark meshes.

The timed pass warms each selector and alternates pre-W281
(`b3a9cf3`), round 1 and round 2 on the same poses in one Node 24.19.0
process under desktop load. Only `marinaLights.update()` is timed.
Scene mounting, fixture LOD and culling and atlas movement are outside
the timer. A separate pass instruments r170's `Ray.intersectTriangle`
and `Raycaster.intersectObject`, keeping the counters out of timed
triangle calls. The ratios in the table compare each paired run's
mean and p95 against pre-W281.

| Route and selector | Update ms mean / p95 / max | Mean / p95 ratio | Triangles mean / p95 / max | Mesh casts mean / p95 / max |
|---|---:|---:|---:|---:|
| Ponta Delgada, pre-W281 | 0.099 / 0.145 / 0.399 | 1.00 / 1.00 | 0 / 0 / 0 | 0 / 0 / 0 |
| Ponta Delgada, round 1 | 10.782 / 17.059 / 31.338 | 109.17 / 118.06 | 154,212 / 212,742 / 215,746 | 4,813.74 / 5,632 / 5,797 |
| Ponta Delgada, round 2 | 0.221 / 0.329 / 0.739 | 2.24 / 2.27 | 0 / 0 / 0 | 0 / 0 / 0 |
| Funchal, pre-W281 | 0.144 / 0.199 / 0.316 | 1.00 / 1.00 | 0 / 0 / 0 | 0 / 0 / 0 |
| Funchal, round 1 | 1.393 / 3.239 / 7.387 | 9.70 / 16.25 | 19,264 / 59,014 / 93,849 | 338.79 / 877 / 1,131 |
| Funchal, round 2 | 0.102 / 0.172 / 0.255 | 0.71 / 0.86 | 334 / 924 / 1,386 | 2.51 / 8 / 10 |

Both round-two routes are within the 0.30 ms mean and 1.00 ms p95
limits. Their median per-step time ratios to pre-W281 are 2.25× and
0.67× respectively. The W254 selector admitted 24 aerial-style lobes per
step, while both W281 revisions averaged 24 columns at Ponta Delgada
and 0.81 at Funchal. Round two reproduced the selected column buffers
from round one on all 200 steps of each route. Populating the round-two
index during tile attachment took 15.17 ms across the 18 Ponta Delgada
tiles and 21.83 ms across the 49 Funchal tiles in this run.

A stationary sight verdict retains the existing cache rules. A moving
eye recomputes visibility immediately by walking the intersected 32 m
cells. The height range culls terrain cells before their local height
queries. Building tests clip against the existing footprint and
vertical collider range, with a solid boundary around holes. The
rendered roof detail is approximated by the collision extrusion.
Exact Three.js tests for special meshes are limited to candidates
whose indexed bounding boxes intersect the segment. Zone coordinates
keep the index stable across floating-origin rebases.

The v10 work regression requires zero merged-building ray casts
and zero per-point world terrain lookups across the Ponta Delgada
route, with active columns. Redirecting it to the round-one module
made it fail with 105,290 merged-mesh calls in the counting fixture.
The synthetic checks cover courtyard holes, lifted building volumes
and a dry quay blocking the incident path.

```powershell
node client/ocean/tools/marina-cpu.mjs $threeR170Module
node --test --test-concurrency=1 'test/ocean/**/*.js'
node client/ocean/tools/shader-smoke.mjs --wave30-w281
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
```

The CPU harness takes a local Three.js r170 module path. Its optional
second argument accepts a copy of the round-one selector beside the
live selector for the three-way comparison above.

The round-two Ocean run passed 154/154 in 114.46 s. The eight focused
checks passed again in 1.42 s with the exact 200-step route. The native
column check linked 17 shader pairs. All eight aerial lamp buffers
were again byte-identical and the two eye views reproduced the
round-one component counts and peak readings. The paired median GPU
deltas to pre-W281 were +0.118 ms at the Ponta Delgada eye and +0.086 ms
at the Horta eye. The isolated waterfront rerun passed 7/7 in 100.56 s.
Ribeira das Naus measured wall and CPU ratios of 1.003 and 1.008
against W181, respectively, and its CPU batch p95 was 28.67 ms/build.

### Integration requests

Replay the four cameras against v10 on High to verify the complete scene.
The geometry and water classification are already available in the
current bake. The distant modern lamp lenses remain subpixel at the
Portas da Cidade eye pose.

### Enum requests

None.

## Wave 30 (W295)

### Belém quay

The v10 render tile `0/0/-185/-211` has a dry raster cell spanning
local E 468–472 m and N 184–188 m. The surveyed quay crosses that cell,
and the Ground cut already exposes the water-side bed. At pixel
(830, 631) of the supplied 1280 × 720 pose the ray meets the tide at
local (471.73, 184.50), on the wet side of the vector coast. The 4 m
mask discarded the ocean there and exposed a bed at −3 m ASL. The
triangle is the resulting view of the bed through the mismatched masks.
The evidence crop is `logs/w27-evidence/o3-belem-zoom.png`.

Detailed mixed tiles carrying the mapped Tagus mouth area now publish
the precise shore in `build(tile, opts = {}).data.quayShore`, an optional
`Uint8Array` of 130 × 130 centred signed-distance samples. The worker
uses the coast already prepared for Ground. The atlas reuses its R8
shore texture layer and map mode byte. `quayOccupancy(raster, distance,
tidal)` corrects tidal and dry occupancy within 4 m of the surveyed
line. The Ocean surface, lowered bed, marine floor and Ground water
share the corrected fragment classification. The L0 distance layer is
16,900 bytes per qualifying tile. It uses the existing atlas allocation.

The CPU replay traces all 37,120 pixels in the affected crop, with
the locally decoded v10 tile, the Ground facets and the +0.889 m tide.
Of the 25,843 seaward rays with no quay or paving in front of the tide,
the 4 m mask exposed the bed on 9,122. The candidate selects the same
marine surface on all 25,843, with zero wet bed hits and zero dry-side
water hits. The other 11,277 pixels hit dry quay or paving. The CPU
replay uses a flat instantaneous water plane and excludes points within
0.30 m of the reference line for sub-cell distance quantisation. The
native replay separately exercises the displaced water mesh.

### Tagus shore lights and island cliff surge

`estuaryLightView(zone, e, s, height, night)` takes zone metres (east
and south), height above tide in metres and the shared night factor.
`createMarinaLights(atlas, THREE?, world?)` uses the existing W281
camera projection and visibility index for nearby lamps whose mirror
points fall on exposed Tagus water. Negative lobe strength identifies
these columns in the existing 24-entry uniform buffer. The shader
increases vertical extent, offsets the glints laterally and breaks each
column with independent short ripple phases. The exposed contribution
is at full weight through 20 m and fades out by 32 m above tide.

High and Ultra also stretch and modulate the luminous return already
present in the planar reflection texture. This gives distant emitters
on the opposite bank a path when their individual fixtures fall outside
lamp LOD. It uses the existing mirror transform, texture and capture
schedule. Low and Medium use the nearby columns. The native far-bank
fixture contains small warm sources in a dark mirror texture. It tests
the projection and breakup independently of the full scene capture.

At São Jorge the existing exposure gate reaches the cliff toe. The
40 m camera projects up to about 26 m of shore-normal travel onto
adjacent 720p rows, leaving the strongest toe foam undersampled. On
steep, wave-exposed island shores `islandCliffSurge` integrates a narrow
surge packet across the pixel's ground footprint. Its world-space
reach varies up to 13 m with the incoming pulse and rock position,
plus up to 8 m of filter support. The existing beach, fetch, swell,
lighting and distance gates also control this contribution.

The atlas change and the two shader terms use the existing material
program keys, sampler slots and draw calls. The v10 and legacy tile
wire formats are unchanged.

### Reproduction

```powershell
node client/ocean/tools/scene-probe.mjs data/tiles-v10 lisboa-belem-torre-eye --quay-grid
node client/ocean/tools/shader-smoke.mjs --wave30-w295
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Replay at High with clear Nortada on 21 June 2026. Use the fixed
daytime Belém pose from [wave29-W280.json](../../tools/qa/cameras/wave29-W280.json).
For `lisboa-belem-torre-night-eye` from
[night-w39.json](../../tools/qa/cameras/night-w39.json), the recorded
teleport is 38.69184° N, 9.21642° W at 3 m ASL, yaw 4, pitch −0.03,
22:30 WEST. Use `sao-jorge-faja-santo-cristo-low` from
[wave29-W282.json](../../tools/qa/cameras/wave29-W282.json).

### Measurements

The paired CPU replay alternated `a0d5f1a` and the candidate in one
Node 24.19.0 process. It attached 31 v10 L0 payloads with the actual
Props placements, Render fixture bounds, terrain and building
colliders. It measured 2,000 half-metre offsets around the settled
Belém camera after 400 warm-up updates. The selector averaged four
active exposed columns. Mean/p95 were 0.060/0.072 ms before and
0.131/0.160 ms after under desktop load. The candidate mean passes
the 0.4 ms budget. The 95 m replay selected identical lamp buffers.

Native ANGLE/D3D11 on an RTX 5080 linked 17 shader pairs. The 720p
Belém night fixture measured 108 pixels above the 20/255 threshold
in the amplified nearby-column readback, covering 29 rows with 225
below-threshold gaps between crest fragments. The distant source
readback adds 194 pixels at the same threshold. Belém at 95 m and
Ponta Delgada harbour were byte-identical across their colour and
lamp buffers. São Jorge had 2,533 toe-window pixels. The number above
32/255 foam increased from 395 to 458, with 262 pixels above 32/255
in the new surge term and zero changes outside the toe window.

The paired GPU figures use two rounds of 90 timer samples per
variant at High, 2560 × 1440, with reversed render order between
rounds. For the quay, the pair toggles the new atlas page. For the
other poses, it toggles the reflection and surge terms with identical
atlas input. The timer covers the native water pass and scheduled
spray draw. The full scene mirror capture and post-processing are
outside this timer.

| Pose | Mean paired median GPU delta | Draws / water triangles |
|---|---:|---:|
| Belém eye, 15:00, quay occupancy | +0.045 ms | 2 / 23,360 |
| Belém eye, 22:30, shore lights | +0.025 ms | 2 / 23,360 |
| Belém 95 m aerial | +0.004 ms | 2 / 23,360 |
| Ponta Delgada harbour aerial | +0.008 ms | 1 / 23,360 |
| São Jorge, 40 m | +0.002 ms | 1 / 23,360 |

The Ocean suite passed 159/159 on Node 24.19.0 in 338.687 s, with
zero skips. It includes the W194 storm caps and W282 open-sea checks.

Both isolated v7 waterfront runs passed all seven tests in 121.718 s
and 118.098 s. They alternated 396 first builds per variant and site
against W181 `a7d71b8` under desktop load.

| Site | Wall p50 ratio, runs 1 / 2 | CPU ratio, runs 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.027 / 1.038 | 1.032 / 1.037 | 36.50 / 33.83 |
| Ribeira das Naus | 1.009 / 1.019 | 1.024 / 1.032 | 31.33 / 33.83 |
| Cais do Sodré | 0.983 / 1.037 | 0.997 / 1.045 | 33.83 / 33.83 |
| Gaia | 0.940 / 0.948 | 0.987 / 0.916 | 18.17 / 15.67 |
| Aveiro | 0.987 / 1.017 | 1.017 / 1.013 | 33.83 / 33.83 |

The full serial suite at `7b51863` plus the working-tree changes ran
with a 4,096 MB Node heap in 1,443.037 s. It passed 2,989 of 2,991
tests, with zero failures and two skips for unavailable raw
Copernicus TIFFs. The waterfront and buildings benchmarks passed.
The native suite reproduced the same image counts and aerial buffer
matches. Its paired median GPU deltas were +0.044 ms at the Belém
quay, +0.024 ms at the Belém night eye and +0.000 ms at São Jorge.

### Integration requests

Use the listed cameras for the integrated High replay. The live
opposite-bank image depends on the existing planar capture, fog and
post-processing. This session verified the native water pass and the
CPU geometry and light-selection paths under the no-browser brief.
The v10 bake and regional coast already supply the required data.

### Enum requests

None.

## Wave 30 (W299)

### Vila Formosa diagnosis

The local v4 OSM feature bucket `0/3_-7.ndjson.gz` records ways
`880684139` and `880684142` as `natural=water, water=river`. The latter
starts upstream in the north tile. The line `83698785` is the stream
Ribeira de Seda. Line `1283223355` is an unnamed stream entering it from
the east. The v10 tile retains the polygon IDs and the stream classes.
None of these features has the basin, reservoir or managed-lake
classification. Both legacy water draws use `gnd.water` through the
non-tidal `waterRadiance` branch of `client/ground/water-material.js:WATER_FRAGMENT`
with the `FRESH` profile. The polygon has a constant 20 m bank
attribute, while the line ribbon grades from zero to one metre across
its width and follows its draped elevation. These surfaces therefore
give different depths and pigments even when their plan views overlap.

The main polygon's baked grade changes from 135.980 m ASL in tile
`0/0/58/-98` to 135.696 m across the cut into `0/0/58/-99`.
The second polygon is at 136.910 m in the north tile. The screenshots
show three distinct effects. These representative CPU intersections
use a 67° vertical FOV and the approximate camera origin read from
each screenshot's HUD. Heights are metres ASL.

| Pose and pixel | Front in the legacy render | Geometry below |
|---|---|---|
| `vf-air-close` (550, 525), flat face | Polygon `880684139`, Ground `FRESH`, 135.980 | Terrain 135.885 |
| `vf-air-close` (511, 479), cyan patch | `gnd.terrain`, water-coloured bitmap, 135.924 | Polygon `880684139`, 135.696 |
| `vf-air-close` (562, 467), pale bar | Stream ribbon `83698785`, Ground `FRESH`, 135.835 | Terrain 135.790 and polygon `880684139`, 135.696 |
| `vf-air-close` (494, 329), cyan patch | `gnd.terrain`, water-coloured bitmap, 136.462 | Polygon `880684139`, 135.696 |
| `vf-air-close` (498, 352), long pale bar | Stream ribbon `83698785`, Ground `FRESH`, 135.998 | Terrain 135.944 and polygon `880684139`, 135.696 |
| `vila-formosa-air` (616, 353), cyan patch | `gnd.terrain`, water-coloured bitmap, 137.478 | Polygon `880684139`, 135.980 |
| `vila-formosa-air` (360, 201), upstream face | Polygon `880684142`, Ground `FRESH`, 136.910 | Terrain 135.001 |

Ocean classifies this tile as inland dry for its marine surface. The
atlas has no enclosed-water coverage here. The polygon and line overlap,
the polygon datum changes at tile cuts, and the water-coloured terrain
emerges wherever the coarse ground is higher than the water mesh.
Ground's `groundPaintLayers(tile)` paints the generic water polygons
with `#386e73` and the waterway centre lines with `#3d787d`. These
are vector fills on the bitmap sampled by
`client/ground/materials.js:createTerrainMaterial`.

### Changes and interfaces

The worker's existing post-build `adjustLakeTerrain(tile, meshes)` hook
replaces the overlapping bank polygons and natural waterway ribbons
with one indexed `ocean.small-river` coverage surface per tile. The
admission rule uses Alentejo style regions and the intersection between
a generic fresh polygon and a natural narrow stream or river. It keeps
the legacy render path for tidal, named major-river, managed lake,
reservoir and basin profiles. A tile with only line data keeps its
legacy narrow ribbon. The rule contains no Seda-specific identity,
height or geometry.

Coverage comes from the union of wet polygons and line widths. Bank
distance is sampled every two metres at shores and tile cuts. The
interior uses four-metre cells where the field is well inside the
bank. Its finer neighbours share the same edge vertices. The height
is derived from the draped centre line using a smoothed downstream
profile. The baked line endpoints provide the datum along cut edges,
where the shader's shore fade measures from the endpoints of the
actual banks. Only raised wet render vertices are seated below it.
The same footprint clears the water raster fringe copy-on-write,
allowing Ground to fill it with neighbouring bank colour. The
collision DTM and the encoded tile are unchanged.

The material uses olive sediment and a brighter gravel shelf under
shallow margins, Fresnel-weighted sky and bank radiance, and weak
downstream ripples with screen-space filtering. The bank return
approximates foliage by sky occlusion and canopy colour. It requires no
planar reflection pass, new water atlas page or additional sampler on
an existing material. It shares the existing sky and aerial uniforms.

```js
smallRiverPlan(tile) // -> { areas, roads, limits, bankAt(x, y), size } | undefined
buildSmallRiver(tile, plan) // -> MeshBuffers[] with key 'ocean.small-river'
lowerSmallRiverFloor(positions, plan) // -> Float32Array, unchanged by reference if no vertex moves
createSmallRiverMaterial(ctx) // -> THREE.ShaderMaterial
```

`bankAt(x, y)` takes tile-local east and north in metres and returns
`{ bank, height, east, north }`. Bank distance is positive on the wet side,
height is ASL, and east/north give the unit flow direction.

### Verification

```powershell
node client/ocean/tools/seda-replay.mjs
node client/ocean/tools/shader-smoke.mjs --wave30-w299
node --test --test-concurrency=1 'test/ocean/**/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Both named cameras are in `tools/qa/cameras/vila-formosa-w43.json` and
`test/landmarks-sul/w287-cameras.json`. Replay `vf-air-close` and
`vila-formosa-air` at High on 21 June 2026 at 15:00 WEST with clear Nortada.
For fixed-height comparison use the HUD-derived poses in `seda-replay.mjs`.

| v10 L0 key | Baseline overlap samples at 1 m | Candidate wet samples | Clear core samples | Candidate triangles |
|---|---:|---:|---:|---:|
| `0/0/58/-99` | 1,074 | 16,263 | 11,919 / 11,919 | 7,733 |
| `0/0/58/-98` | 1,064 | 19,920 | 15,287 / 15,288 | 8,268 |
| `0/0/58/-100` | 448 | 6,964 | 5,048 / 5,062 | 3,687 |
| `0/0/59/-100` | 648 | 9,463 | 7,057 / 7,064 | 4,582 |

No sample in those four tiles has overlapping candidate water draws.
The core begins four metres from the bank. The 22 remaining core probes
where a Ground facet is higher occur on the three neighbouring tiles.
Across the two tested north/south cuts, the shared grade agrees within
1.5 cm and the optical bank distance within 2 cm. The base and full
worker stages produce identical replacement mesh buffers.

The 3 × 3 tile neighbourhoods of Alqueva, Belém, Ribeira (Douro),
Coimbra (Mondego) and Culatra did not select the new profile. Tests
compare their water and adjusted terrain buffers and marine payloads.

Native ANGLE/D3D11 on an RTX 5080 linked 19 shader pairs. For
`vf-air-close`, two rounds of 90 GPU queries per variant alternated
the order at 2560 × 1440. The water pass used one draw in both
variants. Its median went from 0.022 to 0.016 ms in both rounds,
with a mean paired delta of −0.005 ms. At 1280 × 720, the isolated
water readback had 124,915 legacy pixels and 124,386 candidate pixels.
Mean linear RGB8 before tone mapping changed from (29.54, 44.25, 32.68)
to (24.24, 24.15, 16.60). The timing excludes the terrain, landmark
and post-processing passes.

The Ocean suite at the first verification passed 165/165 with no
skips, including the W295 Tagus and São Jorge comparisons (631.886 s).
The final focused Seda suite passed 7/7 (8.678 s). It also covers
ownership of the raster buffer and the normal base-worker transfer.

Both isolated v7 waterfront runs passed 7/7 in 188.467 s and
156.817 s. Each run interleaved 396 first builds per variant and site.
Timing figures below were measured under desktop load against W181
`a7d71b8`.

| Site | Wall p50 ratio, rounds 1 / 2 | CPU ratio, rounds 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.022 / 1.021 | 1.020 / 1.032 | 44.17 / 41.67 |
| Ribeira das Naus | 0.972 / 0.998 | 1.006 / 1.003 | 36.50 / 36.50 |
| Cais do Sodré | 1.000 / 1.020 | 1.025 / 1.051 | 44.33 / 39.00 |
| Gaia | 0.925 / 0.939 | 1.071 / 0.971 | 18.33 / 18.33 |
| Aveiro | 0.997 / 1.003 | 1.015 / 0.971 | 44.33 / 36.50 |

The final serial suite on Node 24.19.0 with a 4,096 MB heap ran
3,006 tests in 1,464.514 s. It passed 3,004, failed none and skipped
the two tests that need unavailable raw Copernicus TIFFs. The
waterfront and buildings benchmarks passed. In that run, waterfront
paired wall p50 ratios were 1.047, 1.019, 0.986, 0.931 and 1.006
in the site order above. CPU ratios were 1.050, 1.036, 0.970, 0.986
and 0.990. Candidate CPU batch p95 was 41.67, 34.00, 36.67, 18.00
and 36.50 ms/build under load.

### Integration requests

No rebake is needed. The supplied cameras can verify the full scene and
the small residual bank facets after integration. The CPU replay omits
buildings, the bridge, vegetation and tone mapping. The native timing
covers the water pass.

For any remaining cyan tint on an exposed bank facet, Ground can skip
the admitted polygon and line commands in
`client/ground/texture.js:groundPaintLayers(tile)`. It can look up
`smallRiverPlan(tile)` once and skip only `plan.areas.has(area)` and
`plan.roads.has(road)` in the respective loops. This is a follow-up
to the vertex-only bed adjustment and does not change the shore geometry.

### Enum requests

None.

## Wave 30 (W313)

### Wave 40 (W313) terrain compile work

Terrain swash and marine bed tint share one atlas lookup call site. A bounded
fragment loop visits the centre, four 8 m surface lattice points, four shore
gradient points, the beach exit and the three five-point exposure rays. Each
stencil point retains the base, east/west edge, north/south edge and diagonal
reads in W310 order. It retains the strict distance comparison and therefore
the same tie winner. The vector shore still checks all four bilinear footprint
codes for missing data before it interpolates. The exposure threshold can use
the raster directly because the surveyed quay correction exchanges dry and
tidal values, both below the 0.99 threshold.

The shader keeps the 8 m sample offsets, the original floating-origin
conversion and the order of the four surface contributions. It applies the
sand colour before the bed tint and retains the lagoon discard, foam derivatives
and roughness mix. The water surface still uses its separate full coast graph.

`patchCoastalShader(shader, effects, uniforms)`, `coastalEffects(swash = false,
seabed = false)` and `createSwashMaterial(base, uniforms, { swash = true,
seabed = false } = {})` keep their call signatures. The patch binds one shared
zero float, `oCoastLoopStart`, to keep the terrain loops rolled even on a
standalone sand or platform material. It uses the existing atlas samplers,
material keys and payloads.

### Reproduction

```powershell
node test/ocean/terrain-coast-compile.mjs
node test/ocean/terrain-coast-compile.mjs --pixels
node test/ocean/terrain-coast-compile.mjs --swash-mask
node test/ocean/terrain-coast-compile.mjs --prep
node --test --test-concurrency=1 'test/ocean/**/*.js' test/ground/terrain-shader.test.js
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The paired harness compares the Ocean files against `52161fa` with the
W310 Ground fixture and the baseline Landscape shader sources on both sides.
`--live-landscape` switches both sides to the working-tree Landscape sources
for integration. The native run on Windows uses the existing ANGLE/D3D11
EGL harness on the RTX 5080, driver 32.0.16.1088. `ANGLE_DIR` can override the
local DLL directory. No browser process is required.

### Tile preparation

The same CPU payload builder and atlas image format serve the new shader.
The paired replay alternated fresh decoded v10 tiles in one Node 24.19.0
process under shared desktop load, with 48 warm-up builds and 288 measured
builds per variant and site. It timed Ocean payload construction and CPU
atlas updates, excluding decoding, regional reads and GPU work. Every atlas
buffer matched at the three controls.

| Tile | Wall p50 ms, before → after | Wall p95 ms, before → after | Thread CPU mean ms, before → after | CPU ratio |
|---|---:|---:|---:|---:|
| Belém `0/0/-184/-211` | 9.49 → 9.19 | 12.34 → 12.69 | 9.53 → 9.39 | 0.985 |
| Rocha `0/1/-11/-140` | 5.62 → 5.81 | 7.54 → 7.36 | 5.64 → 5.58 | 0.989 |
| Culatra `0/0/51/-580` | 6.64 → 6.16 | 8.16 → 8.18 | 6.30 → 6.17 | 0.979 |

A second run with more variable wall times gave CPU ratios of 0.993,
1.009 and 1.016 in the same site order. Belém wall p95 varied from 24.38
to 35.01 ms in that run while its mean thread CPU was 11.25 → 11.17 ms.
All six paired site comparisons meet the +5% thread CPU budget.

### Shader profile and pixels

The paired plain shader shrank from 103,457 to 102,782 GLSL characters and
from 13 to 10 loops. The settled shader shrank from 116,314 to 115,639
characters and from 16 to 13 loops. `terrain-coast.test.js` bounds the
Ocean patch itself at 13,600 characters and four loops (measured 13,379
characters and four loops). It checks that the atlas and stencil read each
have one call site. The profile times ANGLE translation plus native link,
under shared desktop load, in the same process and in baseline-first pairs.

| Plain shader variant | W310, s | W313, s |
|---|---:|---:|
| Full shader | 15.912 | 13.783 |
| Coast cut | 10.789 | 10.758 |
| Main Landscape mask gates cut | 5.594 | 4.630 |
| Both cut | 2.937 | 3.261 |

The coast ablation delta fell from 5.123 to 3.026 s with Landscape active
(41%) and from 2.657 to 1.368 s with the main Landscape gates cut (49%).
The 75% Ocean goal and the 5 s full-shader goal remain open. The settled
readback program linked in 15.402 → 18.002 s including translation, a
regression in that run. Timings are sensitive to patch composition and host
load. The fixture takes no GPU draw-time or live stream measurements.

The paired readback uses 256 × 256 native RGBA8 terrain draws with the
decoded v10 terrain and its live atlas bytes, default camera origin, time
3.7 s, swell 2 m and tide +0.9 m. It compares all colour and alpha channels,
including the discarded pixels. All 326,479 drawn pixels matched exactly.
Only Culatra enables the swash switch in these fixture inputs. Belém and
Rocha exercise the marine-bed modes; Vila Formosa and Arieiro are controls.

| Fixture | Tile | Drawn pixels | Maximum channel delta |
|---|---|---:|---:|
| Belém | `0/0/-184/-211` | 64,431 | 0 |
| Rocha aerial | `0/1/-11/-140` | 65,536 | 0 |
| Culatra | `0/0/51/-580` | 65,440 | 0 |
| Vila Formosa | `0/0/58/-98` | 65,536 | 0 |
| Pico do Arieiro | `1/0/-24/-25` | 65,536 | 0 |

The exposed-beach control (`--swash-mask`) writes wetness into the RGBA8
alpha channel and requires a nonzero result. It produced 1,079 wet pixels
and zero channel differences, exercising the active path independently
of Culatra's lagoon classification.

For the in-game check, use High and v10 on 21 June 2026 at 15:00 in clear
Nortada. Use `rocha-air` in `stall-w43.json`, `vf-air-close` in
`vila-formosa-w43.json`, the `belem-blue` camera in `tour-national.json`
with the time set to 12:00, `culatra-village-low` in `wave29-W280.json`
and `pico-arieiro-eye` in `tour-w41.json`. For the water regressions,
retain the W295 Belém day and night, São Jorge and high aerial controls,
and the W299 Vila Formosa river poses. All camera files are under
`tools/qa/cameras/`.

### Node validation

The serial Ocean suite and Ground shader budget guard passed 168 tests
with zero failures and zero skips in 249.185 s. This run includes the
native W295 Tagus ripple and São Jorge surge checks and the W299 Seda
replacement water and legacy-input controls.

Both isolated v7 waterfront runs passed all seven tests in 131.686 and
127.309 s under shared desktop load. Each site alternated 396 first
builds per variant against W181. This benchmark measures CPU tile builds.

| Site | Wall p50 ratio, run 1 / 2 | CPU ratio, run 1 / 2 | Candidate CPU batch p95, ms/build, run 1 / 2 |
|---|---:|---:|---:|
| Ribeira | 1.001 / 1.049 | 1.015 / 1.037 | 39.17 / 36.50 |
| Ribeira das Naus | 1.006 / 0.996 | 1.042 / 0.974 | 33.83 / 31.33 |
| Cais do Sodré | 0.994 / 1.020 | 0.992 / 1.012 | 36.50 / 36.50 |
| Gaia | 0.970 / 0.891 | 0.996 / 0.982 | 18.17 / 20.83 |
| Aveiro | 1.002 / 1.035 | 0.995 / 1.008 | 36.50 / 36.50 |

The requested full serial suite with a 4,096 MB Node heap completed in
1,441.622 s. It passed 3,071 of 3,073 tests with zero failures and two
skips for unavailable Copernicus TIFFs. The repository and module suite
runs used the working-tree plugins.

### Working-tree Landscape profile

With the concurrently developed Landscape sources on both sides, the
native plain program took 14.226 → 10.359 s. Coast-cut programs took
7.229 → 7.624 s. The coast ablation delta fell from 6.996 to 2.736 s
(61%). With the main Landscape gates cut, it fell from 3.205 to 1.513 s
(53%). This run also falls short of both compilation goals.

### Integration requests

Compare both terrain layouts at the supplied cameras when the final
Landscape patch is available. The settled-layout link regression in the
paired readback needs confirmation before this candidate is integrated.
Tile encoding, payloads and data are compatible with existing bakes.

### Enum requests

None.

## Wave 30 (W314)

### Wave 40 brief — Harbour weather

The blue patches in the weather survey draw with `ocean.surface`. The coast
atlas already marks these basins as sheltered. The surface fragment multiplied
the cloud deck by the same fetch mask used by swell, foam and spray.
Shelter drove the deck contribution to zero. The surface then reflected the
clear-air sky LUT or the planar capture, whose mirrored sky omits the main
camera's screen-space clouds. A mapped dock inside the Tagus profile could
also blend the clear-air river reflection in after the marine lighting pass.

The upper water surface now applies the existing ocean deck radiance, cloud-lit
water body and rain haze to sheltered basins. The atlas's interpolated shelter
weight feathers the entrance, while the raw atlas class retains the deck as
the fine shore field fades from 750 to 1,200 m. The existing overcast factor
reduces the planar capture. Basin weather attenuates the tidal optical
blend. The live Sky beam controls direct glitter. The
basin's existing swell limit passes 2.5% of the local offshore swell, and
the wind-normal field supplies the remaining chop. Precipitation contributes
to the existing wetness term in the surface roughness. Wave fetch, breaker
energy and spray keep their existing controls.

There are no new production uniforms, textures, material variants or public
interfaces. `createOcean(ctx, skyChunks = null)` still consumes the shared
`uCloudCover`, `uWindSpeed`, `uWetness`, `uSkyAmbient` and `uFogColor` plus
the existing atmosphere textures. The terrain swash source is unchanged.

### Verification

```powershell
node --test --test-concurrency=1 'test/ocean/**/*.js' test/life/marina-boats.test.js test/ground/marina-quays.test.js test/ground/small-river-bed.test.js
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
node client/ocean/tools/shader-smoke.mjs --wave30-w314
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The targeted Node run passed 189 of 189 tests with zero skips on Node
24.19.0 in 245.396 s. This includes W295's native reflection and surf
readback, W299's river inputs, W303's boat layout, W305's mole and apron
checks and W313's terrain coast shader gate (13,379 characters and four
bounded loops). The final storm and terrain-coast files passed all eight
tests in 0.131 s, including the new limited-swell assertion.

The final serial repository suite with a 4,096 MB Node heap completed in
1,107.953 s. It passed 3,074 of 3,076 tests with zero failures. Both skips
required unavailable raw Copernicus TIFFs. The final run included the W295
native readback, W299 river checks, W303 boats, W305 moles and W313 size
and loop caps.

Both isolated v7 waterfront runs passed all seven tests in 106.227 and
99.303 s. Each site paired 396 first builds per variant with W181
(`a7d71b8`) under shared desktop load.

| Site | Wall p50 ratio, runs 1 / 2 | CPU ratio, runs 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.016 / 1.052 | 1.028 / 1.065 | 31.33 / 31.33 |
| Ribeira das Naus | 0.977 / 1.002 | 0.988 / 1.014 | 28.67 / 31.17 |
| Cais do Sodré | 0.982 / 0.991 | 1.000 / 1.006 | 31.17 / 31.33 |
| Gaia | 0.954 / 0.926 | 0.941 / 0.981 | 15.67 / 15.67 |
| Aveiro | 0.979 / 0.982 | 0.997 / 1.014 | 31.33 / 28.67 |

The same five benchmark cases also passed during the repository run.
In table order, the wall p50 ratios were 1.031, 1.017, 1.009, 0.930 and
1.006. The CPU ratios were 1.047, 1.036, 1.026, 0.913 and 1.005, with
candidate CPU batch p95 at 36.50, 31.33, 36.33, 15.50 and 33.83 ms/build.

The v10 ANGLE D3D11 replay on an RTX 5080 pairs the production High
surface with baseline `e6de274`. Both versions use identical draw inputs,
including the live-weather-derived uniforms and a fixed blue planar
reflection fixture. The 1,280 × 720 linear RGBA8 water readback omits
opaque scene geometry and tone mapping. Basin pixels are selected by the
raw atlas class.

| Wet camera | Basin pixels | Mean linear luma before → after | Blue minus red before → after | Paired GPU median delta |
|---|---:|---:|---:|---:|
| wx-atlantic-cascais | 15,514 | 0.378 → 0.089 | 0.399 → 0.012 | −0.003 ms |
| wx-storm-cascais-marina | 114,320 | 0.239 → 0.056 | 0.298 → 0.009 | −0.007 ms |
| wx-atl-alcantara-doca | 243,324 | 0.098 → 0.044 | 0.151 → 0.008 | −0.029 ms |
| wx-atl-vilamoura | 16,581 | 0.363 → 0.086 | 0.406 → 0.009 | −0.001 ms |

These are the isolated five-view timings, with two alternating pairs of
90 GPU samples at 2,560 × 1,440 under shared desktop load. The fifth view,
`wx-clear-cascais-ref`, had a −0.001 ms paired median delta and a bitwise
identical colour readback. The four wet basins had zero pixels above
31/255 foam coverage.

The final 16-view replay linked all 17 shader pairs. The Cascais clear
reference and the four batch 39 marina views were byte-identical across
both readback sizes. The mean paired GPU median difference ranged from
−0.030 to +0.001 ms across the 16 views. The full replay's first surface
compile and link took 13.095 s for baseline and 15.843 s for the candidate,
with the candidate submitted first. On the repeated launch, with the
baseline first, the wall times were 12.373 and 12.107 s. Cold compilation
parity remains unverified under desktop load. The terrain shader size
and loop caps passed independently.

The matched reflection probe uses the same geometry, sun, sky and flat
normal for paired basin and open-water rays. It samples the production
directional sky return before the Fresnel mix and the scene capture.
The table gives the ratio of mean linear reflected luminance over at
least 15,400 basin pixels per preset.

| Preset | Basin / open |
|---|---:|
| clear_nortada | 0.99774 |
| atlantic_front | 1.06417 |
| fog_sintra | 0.99850 |
| morning_mist_douro | 0.99802 |
| alentejo_heat | 0.99846 |
| levante | 0.99834 |
| storm | 1.09014 |

### Integrated replay

Use the High preset on v10, 21 June 2026 at 15:00 local time. Teleport to
the exact coordinates, fix the fly camera height, yaw and pitch, and
allow at least 13 simulated seconds for weather to settle. Heights are
above mean sea level and angles are in radians. The Alcântara height is
the rounded 34 m shown in the capture HUD. The batch 39 low Cascais pose
uses the north-facing bearing documented in W305's replay.

| Camera | Lat, lon | Height | Yaw | Pitch | Weather |
|---|---|---:|---:|---:|---|
| wx-atlantic-cascais | 38.688907, -9.414047 | 40 m | 0.644 | 0 | atlantic_front |
| wx-storm-cascais-marina | 38.690703, -9.415774 | 25 m | 0.644 | -0.08 | storm |
| wx-atl-alcantara-doca | 38.700305, -9.168849 | 34 m | 0.322 | -0.10 | atlantic_front |
| wx-atl-vilamoura | 37.070508, -8.120378 | 60 m | -0.54 | -0.12 | atlantic_front |
| wx-clear-cascais-ref | 38.688907, -9.414047 | 40 m | 0.644 | 0 | clear_nortada |
| cascais-marina-air | 38.688805, -9.415123 | 90 m | 0.695 | -0.25 | clear_nortada |
| cascais-marina-low | 38.69126, -9.41644 | 12 m | 0 | -0.05 | clear_nortada |
| horta-marina-air | 38.529305, -28.622555 | 102 m | 0.785 | -0.25 | clear_nortada |
| vilamoura-marina-air | 37.0738, -8.119 | 93 m | 0.52 | -0.29 | clear_nortada |

### Integration requests

No rebake. Run the fixed cameras in the integrated game for scene-level
verification, including the live planar capture and postprocessing.

### Enum requests

None.

## Wave 30 (W315)

### Beach finish and foam

The sand finish now uses the height of the live mesh relative to `oTide`.
The last 0.30 m of the damp band fade up to a local swell-dependent limit
of 0.20–0.48 m above the visual tide. The existing coast slope, tide and
wave phase still control horizontal reach. Even flat beaches stay inside
the existing 28 m coastal bound. The foam tint has its own depth gate and
begins below the visual waterline. The 1.158 m Rocha apron therefore keeps
its base sand pigment with a visual tide of 0.88949 m ASL in clear Nortada.

`foamPattern(size = 128) → Uint8Array` still supplies one tileable RGBA8
texture. Its blue channel holds three scales of seeded, periodic noise.
The coarse field warps the filament coordinates, and a separate packet
field varies filament thickness and intensity. The shader stretches the
filaments along the wind in exposed shore wash and along the incoming
swell at storm breaker lips. The existing depth-limited breaker envelope
and crest phase set the local coverage. The resolved mask fades to its
mean as the footprint grows. The previous red channel still supports wakes,
sheltered water and clear rocky surf. The open-sea whitecap and wind-streak
envelopes remain in `surf-foam.js`. The quay dither, Tagus light columns
and island surge use their existing inputs and material programs.

The run-up model is a visual approximation. The choice of swell and beach
slope as inputs follows field observations, and the limited, intermittent
coverage follows whitecap observations. [Stockdon et al., 2006](https://pubs.usgs.gov/publication/70030520),
[Schwendeman and Thomson, 2015](https://doi.org/10.1002/2015JC011196)

`patchCoastalShader(shader, effects, uniforms)`,
`coastalEffects(swash = false, seabed = false)`,
`createSwashMaterial(base, uniforms, { swash = true, seabed = false } = {})`
and `createOcean(ctx, skyChunks = null)` retain their signatures. The
change adds no sampler, draw, texture, program family or tile field.

### Reproduction

```powershell
node client/ocean/tools/shader-smoke.mjs --wave30-w315
node test/ocean/terrain-coast-compile.mjs --pixels --live-landscape
node --test --test-concurrency=1 'test/ocean/**/*.js' test/ground/terrain-shader.test.js
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Integrated replay uses High, v10, 21 June 2026 at 15:00 local time. At
Rocha, use the fixed `rocha-tunnel-east-out-12` coordinates from
`test/landmarks-sul/w311-cameras.json` (37.0967361, −8.38638837, 2.87 m ASL,
yaw 2.23777, pitch 0) in `clear_nortada`. Check the foreground in front of
the mouth near normalized screen points (0.44, 0.81) and (0.58, 0.78).
For `storm`, use `wx-storm-cascais-marina` at 25 m ASL and
`wx-storm-nazare` at 80 m ASL from `tools/qa/cameras/weather-w51.json` after
13 simulated seconds of weather. For calm controls use `culatra-village-low`
and `lisboa-belem-torre-eye` from `tools/qa/cameras/wave29-W280.json`.
For the Tagus light columns and island surge use the W295 night and
São Jorge poses above.

### Native readback and GPU budget

The paired ANGLE/D3D11 replay compares `b450b9a` with the candidate on the
RTX 5080 (driver 32.0.16.1088) under shared desktop load. It linked 21
program pairs. The two full surface link incl. translation measurements
were 10.756 → 10.931 s and 9.761 → 10.577 s. The GPU timer samples the
water and scheduled spray draws at 2,560 × 1,440 in two reversed-order
pairs of 90 samples. Colour and mask comparisons use isolated 1,280 × 720
linear RGBA8 water draws with matching native fixture inputs and compare
only drawn pixels. All six occupancy masks and São Jorge surge values
matched exactly. The water mesh stays at 23,360 triangles per view.

| Pose | Drawn pixels | Mean absolute RGB delta (0–255) | GPU medians before, ms | GPU medians after, ms | Mean paired median delta, ms |
|---|---:|---:|---:|---:|---:|
| Cascais storm | 433,749 | 5.28966 | 0.524–0.530 | 0.526–0.529 | +0.000 |
| Nazaré storm | 418,454 | 0.57045 | 0.399–0.400 | 0.400–0.402 | +0.001 |
| Culatra clear | 312,993 | 0.00351 | 0.239 | 0.240–0.241 | +0.001 |
| Belém clear | 478,454 | 0 | 0.350 | 0.349–0.350 | −0.001 |
| Belém night | 476,147 | 0 | 0.411–0.412 | 0.409 | −0.002 |
| São Jorge clear | 592,796 | 0 | 0.609–0.610 | 0.613 | +0.003 |

Foam coverage above 63/255 at Cascais fell from 12.22% to 3.16% of drawn
water, and from 26.89% to 8.24% across the bottom 120 rows. At Nazaré it
fell from 22.90% to 20.56%, with unchanged foreground wind caps at 27.55%.
Culatra's 172 changed pixels are low-opacity lace near the exposed edge
of the lagoon, and neither version has foam above 63/255 in this view.
Belém's quay dither and night reflections produced identical water
readbacks both day and night. São Jorge's rendered foam is also identical.

In the resolved 24 × 24 m breaker patch at 0.80 input coverage, pixels
above half opacity fell from 80.98% to 16.12%. The number of enclosed
dark gaps of at least 0.015 m² fell from 1,189 to 3. One metre apart, a
white pixel finds a white neighbour along the strand 52.45% of the time,
and across it 29.31% of the time (baseline 80.87% and 80.74%). This
isolates the pattern from the distribution of breaker heights.

Both Rocha sample heights come from applying W311's sand fit to points
over the decoded v10 terrain in `0/0/-44/-558`. The isolated shader mask
uses the measured heights with a straight, exposed beach and sweeps
0–32 m into shore at peak wash. Both heights gave zero wetness, shade
and foam in the candidate. At tide +0.51 m they remained zero at both
tested swell strengths (0.65 and 8.5 m). The sample bands at +0.15 and
+0.01 m reached 19/255 and 177/255 wetness, with zero foam. The bands at
−0.10 and −0.22 m still drew foam, with peaks of 215/255 and 233/255.

The terrain coast patch is 13,508 GLSL characters and four loops. It
keeps W313's one atlas lookup and one stencil read call site. The
composed Ground fragment is 102,827 characters with ten loops for the
plain layout and 115,684 characters with 13 loops for settled layouts.

The W313 atlas readback binds the same sand finish to both variants so
it can check the atlas rewrite independently. All 326,479 drawn pixels
were RGBA8-identical across the five v10 terrain tiles. With the old
finish on the baseline, the Culatra terrain control changed 105 of
261,760 drawn RGBA channels. Culatra enables the swash path, so that
strict finish comparison is expected to change. Belém and Arieiro had
zero differences before sharing the finish as well.

The five `--wave30-w314=wx` controls passed. The clear Cascais readback
was identical and all four wet basin fixtures still had zero pixels
above 31/255 foam, with lower basin luminance under the cloud deck.

### Node validation

The serial Ocean, Ground shader, Ground marina quay and Life marina boat
run passed 182 of 182 tests in 229.178 s on Node 24.19.0, with zero skips.
It includes the W295 Tagus reflections and São Jorge surge readback,
the W282 open-sea patterns, the W194 streaks and whitecaps, and the W315
run-up and foam masks.

Both isolated v7 waterfront checks passed 7 of 7 tests in 107.415 s and
113.132 s. Each one paired 396 first builds per variant and site against
W181 (`a7d71b8`) under shared desktop load.

| Site | Wall p50 ratio, runs 1 / 2 | CPU ratio, runs 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.020 / 1.019 | 1.029 / 1.034 | 33.83 / 36.50 |
| Ribeira das Naus | 1.012 / 1.011 | 1.023 / 1.024 | 28.67 / 28.67 |
| Cais do Sodré | 1.011 / 0.998 | 0.966 / 0.983 | 31.33 / 33.83 |
| Gaia | 0.977 / 0.920 | 0.964 / 0.913 | 15.67 / 18.17 |
| Aveiro | 0.984 / 1.018 | 1.003 / 1.014 | 33.83 / 33.83 |

The requested full serial suite, with a 4,096 MB Node heap, completed in
1,122.131 s. It passed 3,075 of 3,077 tests with zero failures and two
skips for unavailable raw Copernicus TIFFs. The waterfront and buildings
benchmarks also passed in the full run.

### Integration requests

Replay the Rocha and storm cameras in the integrated game to check the
final scene lighting and phase in motion. The worker checked the decoded
sand samples and native shader readbacks. Native GPU timings cover the
water and spray passes at the listed poses. Live planar capture and
post-processing costs are outside that measurement. No rebake is needed.

### Enum requests

None.

## Wave 40 (W328)

### Rock impact and backwash

W315 selected the blue filament channel for exposed sand and storm surf.
Clear rocky surf still passed the same coverage through the red cell mask.
The surface fragment now carries the positive breaker distance when either
the local slope classified by `rockShore` or the vector bank's backing
cliff contributes. This includes stack collars where the near water tile
lacks bathymetry. The existing sand and storm paths take priority.

The existing wave carrier controls impact pulses, packet gaps and decay.
Within 0.6–4.5 m the mask blends towards dense contact coverage. Beyond
that band only wind-aligned strands remain, with lateral motion varying
with time and distance from the bank. This approximates backwash without
simulating local currents. Sheltered profiles and impulse-dominated wakes
keep their existing masks. Island surge still combines by maximum.
No change to the terrain shader, atlas, tile preparation, draw count,
textures, uniforms, program variants or public runtime API.

### Reproduction

```powershell
node client/ocean/tools/shader-smoke.mjs --wave40-w328
node --test --test-concurrency=1 "test/ocean/*.js"
node --test test/ground/terrain-shader.test.js test/ocean/terrain-coast.test.js
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The optional native replay uses `foamReplaySites(rockWash = false)` with
the flag enabled, comparing 701deb4 against the working tree on v10.
It treats eye or h as fixed camera altitude and uses 21 June 2026 and
clear_nortada unless specified. The dedicated 1024² mask test holds input
coverage at 0.80 over 24 × 24 m. At 7 m from rock, enclosed dark holes
of at least 0.015 m² fell from 1,189 to 3 (limit 29). Conditional white
neighbour frequency at 1 m was 52.59% along and 29.58% across the wind.
After one second 29.84% of pixels changed by more than 31/255. Mean
mask intensity at 1 m was 3.66 times that at 7 m. The W315 beach and
storm controls matched the original strand function byte for byte.

ANGLE/D3D11 on RTX 5080, 2560 × 1440, two opposite-order pairs of 90
timed samples per variant. The delta is the mean of the paired p95
differences (limit +0.200 ms). Coverage uses the separate 1280 × 720
water readback and a foam threshold of 63/255.

| Camera | Coverage before → after | Changed water pixels | GPU p95 delta |
|---|---:|---:|---:|
| k-piedade-arches | 11.880% → 5.035% | 98,713 / 230,415 | +0.084 ms |
| w-boca-inferno | 2.361% → 0.045% | 2,501 / 22,318 | +0.016 ms |
| w-ericeira | 3.551% → 1.140% | 16,103 / 178,449 | +0.058 ms |
| ria-formosa | 0% → 0% | 0 / 661,685 | +0.095 ms |
| nazare-praia-norte-storm | 9.458% → 9.458% | 0 / 192,146 | +0.100 ms |

All 26 shader pairs linked. Surface compile and link took 38.257 s
before and 32.982 s after, then 25.331 s and 23.714 s on repeat under
shared load. These are native timings, not browser startup measurements.
An independent replay with explicit beach colour and mask equality
assertions reproduced all pixel counts and passed. Its maximum paired
p95 increase was 0.128 ms. Compile/link varied from 15.655 to 19.500 s
before → after, then 16.725 to 16.275 s on repeat. There is no reliable
compile speedup conclusion from these runs.
Both compile budget tests passed. Coast had 13,508 characters and 4
loops, plain terrain 102,810 and 11, settled terrain 116,931 and 14.

### Validation

Node 24.19.0 passed 170/170 Ocean tests in 570.618 s. The two isolated
v7 waterfront runs passed 7/7 in 202.687 s and 3/7 in 240.293 s. On the
second run the wall p50 / CPU ratios exceeded 1.055 / 1.02 at Ribeira
(1.182 / 1.092), Cais do Sodré (1.082 / 1.039) and Aveiro (1.080 / 1.099).
The parent also failed. This CPU benchmark builds terrain, roads and areas
without running the ocean fragment shader.

The full serial run took 2,506.391 s. Of 3,119 tests, 3,114 passed,
three failed timing assertions and two skipped for absent raw Copernicus
TIFFs. Waterfront passed in 163.927 s. All three failures passed on a
targeted serial rerun (3/3 in 4.434 s), with no code changes between runs.
The measurements varied with the run, so the complete suite remains
recorded as failed.

| Timing check | Full run | Targeted rerun | Limit |
|---|---:|---:|---:|
| Cabo Girão cliff preparation p95 | 57.95 ms | 16.20 ms | 55 ms |
| W295 Belém column selection mean | 0.616 ms | 0.143 ms | 0.4 ms |
| Dense L0 props median | 32.72 ms | 2.48 ms | 10 ms |

### Integration requests

No rebake. The architect should check the lower left of k-piedade-arches
at 16:00 in motion, then w-boca-inferno and w-ericeira at 16:00. Check
especially whether enough foam remains at Boca do Inferno over a full
wave cycle. The fixed pose samples little water there. Native replay
omits landmark occlusion, live reflections and final post-processing.
No browser was launched.

### Enum requests

None.

## Wave 40 (W338)

### Water under cloud, rain and elevated fog

Fetch had attenuated cloud lighting as well as breaker energy. The final tidal
blend could then replace a storm reflection with the fair-weather river model.
There is a second path through Ground's water material for inland polygons,
including vector lake shores and reservoirs. Both paths integrated local fog
at absolute elevation even when Sky had lifted the fog floor to the valley.

The surface now keeps swell and breakers sheltered while accepting the sky
deck throughout the channel and docks. A wet deck replaces the clear tidal
return. The shared tile atmosphere chunk uses the resolved river, lake or
stream normal for a wind-dependent return under the same deck. Rain adds
filtered, time-dependent short waves and a broader reflected lobe. Both paths
use Sky's terrain-relative local fog and converge on its source colour inside
a dense bank. The existing aerial lookup remains in place. No extra texture,
draw, program variant, geometry or tile attribute is needed. Lake shore
geometry and the Ground plugin are unchanged.

No public API changes. `createOcean(ctx, skyChunks = null)` shares the live
`oStormOptics`, `oRain` and `oWaterFogBase` uniforms with tile materials.
The latter aliases the existing horizon base. The fallback without Ocean has
no live rain or raised fog base. The deck is a diffuse approximation that
suppresses local planar reflections at full coverage. Rain waves are analytic,
not individual impacts.

### Reproduction

Run from the root with Node 24.19.0. Native probes use installed ANGLE DLLs
and no browser. The camera replay needs v10 tiles and baseline cffe9f2.

```powershell
node --test "test/ocean/*.js"
node client/ocean/tools/shader-smoke.mjs --wave40-w338 --smoke
node client/ocean/tools/shader-smoke.mjs --wave40-w338
$env:NODE_OPTIONS = '--max-old-space-size=4096'
1..2 | ForEach-Object { node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js }
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

### Validation

- Initial Ocean run passed 170/170 in 250.252 s. The new native weather
  test passed separately (1/1 in 4.352 s), as did the extended plugin
  lifecycle test (1/1 in 0.706 s). Both also passed in the full run.
  The native test checks two identical draws, RGB8 clear transmission,
  grazing luminance and saturation against the marine envelope, and six
  fog distances over a 125 m elevated floor against exponential extinction.
- Waterfront isolated runs passed 7/7 in 211.423 s and 4/7 in 301.599 s.
  Paired wall p50 / CPU ratios in the second run were 1.055 / 1.076 at
  Ribeira and 1.093 / 1.059 at Ribeira das Naus. Both children and their
  parent failed. Waterfront passed in the serial suite.
- Full serial run took 2171.670 s. Of 3169 tests, 3162 passed, five failed
  and two skipped for unavailable raw Copernicus TIFFs. The Engine loader
  test ran twice expecting 15 plugins where the manifest lists 16.
  Landscape exceeded its 78500-character terrain chunk limit, failed an
  ArrayBuffer allocation in crop-season and exhausted heap in vineyard.
  No Ocean failure. Other workers' files were left untouched.
- Native ANGLE on RTX 5080, 2560 x 1440. All 47 shader pairs linked.
  Clear RGBA was byte-identical to cffe9f2 at Porto, Lisbon and inland
  Douro (142783, 474073 and 3202 common water pixels). Mean RGB8 over
  common water pixels changed from 77.23 to 59.77 at p-front-14, 48.23
  to 63.57 at s-lisbon-front, 55.50 to 75.47 at s-douro-mist and 108.81
  to 108.98 at s-nazare-storm. This is the channel mean, not luminance.
  The replay uses the camera eye as absolute height, 21 June 2026 where
  dates are absent and a synthetic 75 m valley base for mist. It omits
  live terrain occlusion, changing Sky floor and final post-processing.

### GPU budget

Each paired run alternates order over six rounds of 90 timed draws per
version per camera, after 48 warmups per pass. The table gives pooled p95
in ms, baseline to candidate. No samples were trimmed. The last column
uses the optional OCEAN_SYNC_SAMPLES=1 diagnostic, which drains prior
submissions before starting each timer. The default remains asynchronous.

| Camera | Default | Synchronized |
| --- | --- | --- |
| Porto front | 0.135 to 0.098 | 0.138 to 0.128 |
| Porto clear | 0.120 to 0.121 | 0.145 to 0.154 |
| Douro mist | 0.003 to 0.003 | 0.010 to 0.010 |
| Douro clear | 0.002 to 0.003 | 0.008 to 0.009 |
| Lisbon front | 3.083 to 2.945 | 0.199 to 0.184 |
| Lisbon clear | 3.174 to 3.319 | 0.207 to 0.215 |
| Nazare storm | 3.030 to 3.558 | 0.225 to 0.238 |

The isolated draw delta peaked at +0.014 ms using unrounded measurements.
The default run exceeded +0.1 ms in clear Lisbon (+0.145) and stormy
Nazare (+0.529). Results varied under load. The first single pass exceeded
the limit at Porto front (+0.167) and Lisbon clear (+0.262). An earlier
six-round run averaged paired p95 deltas of +0.108 at Lisbon front,
+0.509 at Lisbon clear and +0.243 at Nazare. The synchronized diagnostic
alone cannot establish the budget under normal queued rendering.

### Integration requests

No rebake or enum changes. Recheck queued GPU p95 on an idle target GPU
and inspect the four W86 views with the live fog floor and post-processing.
