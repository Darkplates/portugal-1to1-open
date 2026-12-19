# W13 Render pipeline and photo mode

The order-0 `render` plugin draws the scene into a linear RGBA16F target
with a sampleable depth attachment. It resolves screen-space occlusion and
ultra temporal anti-aliasing, composites optional HDR light shafts, meters
exposure, applies photo bokeh and bloom, then transforms the result for
display. Low, medium and high use the Three.js r170 SMAA addon after the
display transform. The renderer returns control to the base engine if the
WebGL context lacks HalfFloat colour attachments or is presenting in XR.

## Run

```powershell
node --test test/render/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

- `http://localhost:8080/render/preview.html` opens a procedural block with
  pitched roofs, lit windows, a square, tree canopies and a low afternoon sun.
  The quality selector, tone operator and effect checkboxes work independently.
- Add `?tiles=1` for the four real L0 tiles around Praça Luís de Camões.
  `?selftest=1` exercises all four presets and the photo PNG path, checks for
  shader and WebGL errors, logs a timing table for each preset, and reports
  `SELFTEST OK` or the error. The parameters can be combined.
- Press **P** to enter or exit photo mode. Drag to look, use **WASD** to move,
  **Space/C** to climb or descend and **Shift** to move faster. Photo mode hides
  the game overlay and player labels. **Escape** exits. The panel controls
  FOV, exposure compensation, automatic metering, focus distance, bokeh and
  the filter. Save PNG captures the current drawing buffer at its resolution.
- F3 exposes the timing rows. GPU results use an asynchronous query queue and
  an exponential moving average. The panel labels CPU submission times when
  the timer extension is unavailable and displays a dash during GPU query
  warm-up. Features sharing a physical pass share its timing row.

## Public interfaces

`client/render/plugin.js`

```js
export default { id: 'render', order: 0, init, onTileAdded, onTileRemoved, update, render, selftest, dispose }
createRenderPlugin()                       // independent plugin object
formatTimings({ gpuSupported, passes })    // string for a preformatted HUD element

init(ctx)                                 // Promise<void>, the Wave 2 context
onTileAdded(key, group, payload)           // void, group supplies the visible materials
onTileRemoved(key)                         // void
update(dt, ctx)                            // void, dt in seconds
render(ctx)                               // boolean, true when the plugin drew the frame
selftest()                                // { hdr, gpuSupported?, passes? }
dispose()                                 // void
```

`ctx.services.render` is published during initialization.

```js
hdr                                        // boolean
timings()                                  // { gpuSupported, passes: [{name, gpuMs, cpuMs, samples}] }
setPass(name, enabled)                     // void
setToneMapping(name)                       // void, 'agx' | 'aces'
setExposureEV(value)                       // void, finite compensation clamped to [-8, 8]
setLightShafts(provider)                    // void, pass null to clear the explicit provider
registerMaterial(material)                // void, for lit objects added outside the tile lifecycle
resetHistory()                             // void

photo                                      // object or null when HDR is unavailable
photo.active                               // boolean
photo.camera                               // THREE.PerspectiveCamera | null
photo.setActive(active)                    // boolean, resulting active state
photo.setOptions({fov?, exposureEV?, autoExposure?, focusDistance?, aperture?, filter?})
                                           // returns the complete, clamped option state
photo.capture()                            // Promise<Blob>, PNG
```

Pass keys are `shadows`, `ao`, `contact`, `aa`, `bloom`, `exposure`,
`toneMapping`, `grade`, `vignette`, `sharpen`, `chromatic`, `dof` and
`shafts`. Filters are `luz-de-lisboa`, `neutral`, `atlantic` and
`monochrome`. A photo transition dispatches `photomodechange` with
`detail: { active }`. Teleport exits photo mode and resets temporal history.

An explicit light-shafts provider, or `ctx.services.sky.renderLightShafts`,
receives `({ depth, camera, width, height, ctx, dt })` and synchronously returns
`{texture: THREE.Texture, strength?: number} | null`. It can render its own
target during the callback. Its texture must be scene-linear HDR, screen
aligned with the supplied camera and depth. Its contribution is added before
bloom and tone mapping. The provider owns its resources.

## Preset choices

| Preset | Cascade resolutions | Shadow range | SSAO size and taps | AA | Bloom levels | Photo taps |
|---|---|---:|---|---|---:|---:|
| Low | 512 / 512 / 512 | 200 m | Off | SMAA | 2 | 8 |
| Medium | 1024 / 1024 / 1024 | 340 m | 40%, 8 | SMAA | 3 | 12 |
| High | 2048 / 1024 / 1024 | 520 m | 50%, 12 | Reprojected TAA | 4 | 20 |
| Ultra | 2048 / 2048 / 2048 / 1024 | 1050 m | 67%, 18 | Reprojected TAA | 5 | 28 |

Render sizes are based on the renderer's drawing buffer. W26 already applies
its render scale to the drawing buffer. The standalone preview uses 75%, 90%,
100% and 100% as internal scales, with output at the full drawing-buffer size.
A host supplying `settings.renderScale` applies an additional internal scale.

- **Shadows.** Frustum slices use stable spheres, zone-anchored light-plane
  texel snapping, overlapping transition bands and PCF. Cascade depth passes
  run in the Three.js r170 shadow stage. The original sun supplies direct
  illumination and its legacy map is suppressed for the frame. Standard lit
  materials retain their own shader hooks and cache keys.
- **Anti-aliasing and occlusion.** SSAO reconstructs view-space position and
  surface normals from the scene depth and resolves with depth-weighted
  upsampling. Contact shadows are independently enabled and use a short
  screen-space march. High and Ultra TAA use a 16-sample Halton sequence, prior
  view-projection reprojection, log-depth rejection and neighbourhood colour
  clamping. History resets on projection and origin changes, teleports,
  camera cuts and relevant pass toggles.
- **Colour.** Bloom uses normalized downsampling and progressive tent
  upsampling. A 5.5% convex mix redistributes HDR energy and preserves a
  uniform field. The geometric-mean meter reduces weighted log luminance
  on the GPU and adapts exposure in EV with separate brighten and darken
  rates. The pinned Three.js AgX and ACES operators precede the authored
  32³ `Luz de Lisboa` LUT (131,072 RGBA bytes). Its cool shadows lift slightly
  while midtones warm and near-whites rise. Chromatic aberration applies only
  in photo mode.

## Verification

- Node v24.19.0 passed **11 W13 tests**. The combined render, engine, ground
  and buildings run passed **165 tests**, zero failures and zero skips, in
  **1,427.04 ms**. Tests use a renderer or GL API stub for pass flow,
  shader-hook composition, camera/state restoration, asynchronous timing,
  resource cleanup and the PNG API boundary. LUT, cascade math and jitter
  tests use the actual module code.
- The installed ANGLE OpenGL ES 3.0 compiler accepted **13 shader stages**,
  including the CSM material injection in a lighting fixture. The initial
  CSM build warned about dynamic indexing. The final implementation uses
  constant matrix/sampler indices and passed all **13** stages in the
  installed `glslc` ES compiler. The final compiler run took **1,349.41 ms**
  wall time, including compiler startup. Compilation fixtures replace the
  external Three.js tone-mapping and depth-packing chunks with signature
  stubs. The pinned source was checked for the production include and
  function names.
- The project server returned **HTTP 200** with the correct MIME types for
  the preview and four module URLs. The four preview tiles returned gzip,
  decoded to **2,612 buildings** and produced **59 meshes** containing
  **459,398 triangles** through the real ground/building builders.
- The browser self-test and representative pass timings on the target GPUs
  remain unmeasured. The isolated compiler checks do not measure cadence,
  verify the browser's complete shader assembly or confirm visual behaviour.

## Integration requests

- **W12 sky.** The current sky draws its cloud-related shafts internally.
  For a depth-aware sky contribution through the render pipeline, expose
  `services.sky.renderLightShafts` with the signature above and gate the
  equivalent internal contribution when exporting it. Exposing its
  directional light as `services.sky.sun` removes the fallback sun selection
  if more directional lights are introduced.
- **W26 engine.** The module supplies a self-contained photo camera and
  uses the existing F3 panel. To stream new territory around a detached
  photo camera, use `services.render.photo.camera` as the tile-selection
  anchor while photo mode is active, converting it through
  `origin.absolute(x, y, z)`. Keep player movement, collisions and network
  state tied to the player. A `photomodechange` listener can pause the player
  and use the photo camera as the atmosphere camera if desired.

## Limits

- TAA uses camera reprojection. Independent motion by vegetation, vehicles,
  water or avatars has no per-object motion vectors and may leave short
  trails. Motion and neighbourhood checks reduce the artefact.
- AO, contact shadows and bokeh use the visible depth buffer. Transparent
  layers without depth writes and occluders outside the screen are outside
  that representation. Logarithmic depth buffers use SMAA and omit the
  depth-dependent effects.
- Cascade receiver support targets the r170 built-in lighting chunks.
  Custom unlit materials and custom lighting implementations need their
  own shadow integration. Existing VSM setups retain the stock shadow path.
- The photo camera uses streamed geometry already present around the player.
  The world engine owns residency and sky updates.

## Research

- [Three.js r170 renderer and shadow stage](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js)
  and [packed depth render path](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLShadowMap.js).
- [Three.js r170 CSM addon and texel snapping](https://github.com/mrdoob/three.js/blob/r170/examples/jsm/csm/CSM.js).
- [Three.js r170 SMAA addon](https://github.com/mrdoob/three.js/blob/r170/examples/jsm/postprocessing/SMAAPass.js)
  and [AgX/ACES shader chunk](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js).
- [Scalable Ambient Obscurance, McGuire et al.](https://research.nvidia.com/publication/2012-06_scalable-ambient-obscurance).
- [A Survey of Temporal Antialiasing Techniques, Yang et al.](https://research.nvidia.com/labs/rtr/publication/yang2020survey/).
- [Next Generation Post Processing, Jimenez](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/).
- [Khronos WebGL 2 disjoint timer query specification](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query_webgl2/).

## Enum requests

None.

## Wave 4

The cascades retain their split distances, texture resolutions and four-tap
PCF. The fitted radius now reserves space for the maximum texel-centre
snap, including at the wide end of the engine's FOV range. At low sun, the
sunward padding admits a 32 m obstacle intersecting the receiver's sun
ray, with at most 400 m from the low-sun padding term. The preset's existing
farther-cascade padding can exceed that. The receiver bias is 0.28 to 0.84
world texels along the light depth axis, compared with 0.65 to 1.65 before.
Standard shaders use the unperturbed mesh normal, so facade and roof normal
patterns no longer modulate the bias. Single-sided facade, glazing and roof
shells cast from the front face. Authored shadow-side overrides are retained,
and disposing or detaching the material restores its initial side.

Projection fits are cached by preset, camera optics and texture-size limit.
Moving a camera without changing its optics reuses the fitted radii. A static
sun can also reuse the orthographic projection matrices. The engine's tile
frustum masks and prop LOD remain the authority for caster residency. No scene
traversal or shadow pass was added to the steady frame. The exposure meter,
tone operators and grade retain their existing settings.

### Interfaces

```js
cascadeFootprint(start, end, halfDiagonal, resolution) // -> { radius, texel, offset }
cascadeDepthPadding(radius, sunUp) // -> metres; sunUp is the normalized Y component
```

In High at 16:9 with a 67° vertical FOV, receiver coverage starts at 0.1 m and
the split ends are 40, 145 and 520 m. The fitted ranges are 0.1–40,
34.414–145 and 130.3–520 m. Radii were 59/205/730 m before and are now
59/205/731 m. At a fixed 5° elevation the old sunward padding of
211.3/313.5/681 m becomes 367.2/367.2/681.7 m. The first map samples
5.76 cm per world texel. Its bias against horizontal paving at 5° falls
from about 9.0 cm to 4.6 cm along light depth. More fully occluded ground at
the opening hour also benefits from the sky's lower daylight fill.

### Caster audit

The national `data/tiles-v2` L0 data and the engine's existing flags were
checked at these views. Counts are tile records, before mesh frustum culling,
and represent candidate geometry.

| Site | Zone/level/x/y | Baked buildings | Mapped trees | W08 instances | Landmark roots |
|---|---|---:|---:|---:|---:|
| Praça Luís de Camões | 0/0/-172/-207 | 759 | 41 | 298 | 4 |
| Alfama | 0/0/-170/-207 | 924 | 155 | 452 | 3 |
| Avenida da Liberdade | 0/0/-172/-205 | 599 | 190 | 721 | 0 |

The selected Camões sun elevations are 41.796° at 10:00 and 55.981° at
16:00 on 14 June 2026. At 16:00, Alfama and Avenida are at 55.969° and
55.980°. Camões's L0 ground and calçada are shadow receivers. L0 buildings
and landmark mesh children cast and receive. W08 trees and furniture use the
150 m High caster distance measured to the tile bounds and the engine's
per-model visibility rules. The W25 near skinned actor receives and casts
within 18 m at High. Its mid and far LODs omit casting. W21 landscape scatter
and the W19 decor overlay meshes are receiver-only under the existing
contracts. W19's standard tile instance batches follow the engine caster
rules. The CSM material hook still matches the named QA materials through
their r170 lighting includes and the receiver flag. The native ANGLE shader
fixture compiled the combined W12/W13 hooks on the RTX 5080.
[Three.js r170 shadow stage](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLShadowMap.js)

### Replay and verification

```powershell
node --test --test-concurrency=1 test/sky/ test/render/
node client/render/capture-light.mjs before
node client/render/capture-light.mjs after
```

The replay starts a private loopback server on an ephemeral port with the
national v2 bake. The before run serves the seven lighting modules from
`70d4497` over the same current checkout and data. It does not change the
working tree. The after run uses the current sources. The harness steps the
game manually at High and 1280 × 720, uses the engine's civil time controls,
and records the W13 GPU timer rows when the extension is available. It also
checks the sky and render previews at `?tiles=1&selftest=1`. A browser path
can be supplied after the phase. The expected output is
`client/render/.wave4-captures/{before,after}/report.json` and the following PNGs:

- `camoes-dec-golden.png`, `camoes-jun-morning.png`, `camoes-jun-afternoon.png`
- `camoes-jun-shadow-am.png`, `camoes-jun-shadow-pm.png`, `alfama-shadow.png`, `liberdade-trees.png`
- `camoes-night.png`, `sky-preview.png`, `render-preview.png`

Both replay attempts in this workspace stopped before navigation. Chromium's
GPU process launch was denied with Windows error 0xC0000022. Firefox headless
also failed to launch its renderer process. Windows Computer Use could see the
regular Chrome window but access was denied. The two replay reports record the
startup failure. No comparison PNGs or integrated per-pass GPU timings were
obtained. The measurable before/after atmospheric timings and probes are in
[Sky NOTES](../sky/NOTES.md).

The 29 owned tests passed, including cascade coverage across all presets and
FOVs, active prepare and cache reuse, front-facing shell shadow policy, shader
composition and state restore. The final combined suite covered sky, render,
engine, ocean, ground, buildings, props, characters and QA. It passed 262 tests
with zero failures or skips in 6.46 s on Node 24.19.0.

### Integration requests

- Replay all eight views and both previews on the game host with an authorised
  WebGL2 browser. Check the browser images for visible sun shadows, particularly
  off-screen casters and close bias, and compare the night view against the
  baseline. The native timings cover the sky passes only.

### Enum requests

None.

## Wave 8

The city detail uses the existing sky light budget. The integrated sky has one
directional sun and one hemisphere light. The engine's fallback has the same
two light types. At 21:30 the directional intensity is zero, the hemisphere
supplies night fill, and the sun casts zero cascades. The High preset uses
three shadow cascades during daylight and four bloom levels. Facade windows
are emissive, decor already had seasonal bulbs, and mapped street-lamp lenses
previously only reflected light. The new fixtures, paving pools and monument
lighting add zero Three.js Light objects or shadow passes.

L0 road and sidewalk ribbons carry up to two nearby fixture positions per
span in `aStreetPools`, an unnormalised four-component Int16 attribute stored
in decimetres. The material hook adds a warm, albedo-modulated term after
the pavement textures and markings, with a radius of 19 m and a soft edge.
Elevation filtering keeps lamps on nearby levels from lighting an overpass.
The existing `uNight` reference fades the fixture lenses and pavement in
together. The render plugin installs the road hook once through tile
attachment, including the LDR fallback, and uses three-dimensional batch
bounds to cull lamp fixtures at the active render camera. Lighting on the
pavement remains visible when the small fixture geometry culls.

High's existing four bloom levels remain. An exposure ceiling of +1.25 EV
and a metering target of 0.125 apply at full night. The night bloom prefilter
smoothly selects bright pixels on the first level and the display adds a
5.5 percent contribution from the filtered image. Daytime metering and
bloom retain their existing settings.

The shared landmark palette samples the local height above the model origin,
including instanced ornaments, and uses a warm linear RGB bias after material
albedo, decals and surface normal calculation. Upward-facing roofs get a
smaller contribution. The half-power height is 13 m for regional builders
through the shared palette and 10–24 m for national landmarks, scaled to
recorded height. Material-level flood strengths remain available to regional
builders. The five requested models built at High and their material hooks
used the new shader. The main-thread root datum is independent of the
horizontal floating origin.

### Interfaces and validation

- `patchStreetPools(material, night)` chains the MeshStandard hook and uses a
  shared Three.js uniform object. `streetPoolAt(distanceSquared, night)` takes
  squared metres and a scalar night factor and returns reference irradiance.
- `makeMaterials(THREE, palette, uNight?, { reach }?)` returns the landmark
  material map. `bindFloodlightOrigin(mesh, root)` binds that material's datum
  through the shared `ModelBuilder`. `floodlightFalloff(height, reach?)` takes
  metres and returns a unitless relative weight.

```powershell
node --test test/props/build.test.js test/props/models.test.js test/props/street-lamps.test.js test/decor/index.js test/render/index.js test/render/night-lighting.test.js
node client/render/check-night-shaders.mjs
node client/render/measure-night.mjs
node client/render/measure-night.mjs 78438ca data/tiles-v5
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}'
```

The targeted tests passed 53 of 53, including the night term, 30 m spacing,
historic wall and avenue pole placement, linked drawable meshes, the rural
motorway, the road shader hook and all five requested landmark models.
Native ANGLE D3D11 on an RTX 5080 linked seven programs with the new road,
lamp, landmark, instanced landmark, bloom, exposure and display GLSL. The
standalone harness substitutes the standard material body and display tone
mapping functions.

The full explicit `test/` run on Node 24.19.0 completed in 159.88 s.
Of 1,617 tests, 1,615 passed, one was skipped and one failed outside W76.
`test/landmarks/placement-audit.test.js:14` compares 547 saved Wave 7 survey
controls with 627 entries in the current mixed Wave 8 registries. A direct
rerun reproduced the mismatch. The ordinary directory argument did not
resolve under this Node setup, and repository-wide discovery was interrupted
before completion. The quoted glob above runs the test tree explicitly.

At the Alfama camera below, the Node probe read the 16 available High L0
tiles and compared sources at `78438ca` with the current source. It built the
road and prop buffers, merged them with area buffers and counted submitted
batches using a conservative frustum test at 67° and 16:9. Buffer and list
times use 12 replays after four warmups. The software frame rasterises the
visible paving with a depth test and the pool kernel at 256 × 144, using 10
replays after four warmups. The machine was running other workers.

| Bake | Visible paving draws | Visible lamp draws | Fixtures in L0 selection | Road triangles | Build and list median / p90 | Pavement frame median / p90 |
|---|---:|---:|---:|---:|---:|---:|
| v6 before | 72 | 10 | 333 | 332,004 | 71.35 / 79.30 ms | 16.35 / 19.32 ms |
| v6 after | 93 | 6 | 3,885 | 332,004 | 126.88 / 133.90 ms | 22.01 / 23.69 ms |
| v5 before | 72 | 10 | 333 | 332,004 | 74.39 / 80.83 ms | 18.00 / 29.97 ms |
| v5 after | 93 | 6 | 3,886 | 332,004 | 134.75 / 147.25 ms | 21.66 / 24.59 ms |

The v6 after buffer contains 1,749,040 pool-attribute bytes and 864 wall
lanterns within the L0 selection. Road and area batches with distinct
attribute layouts account for the extra paving draws. The software frame
is a diffuse paving probe. The approved headless launcher failed at
`Win32_Process` discovery with access denied, before opening a browser.
Integrated frame times, full-scene draw counts and final display pixels
therefore remain unmeasured.

### Integrated cameras

Use High, clear weather, 4 December 2026 at 21:30 WET, and teleport with
`__game.teleport(lat, lon, { exact: true })`. Let the L0 tiles settle before
setting the pose. Set `h`, `yaw` and `pitch` on `__game.player`, and advance
frames after the time change for exposure to settle. Radians are in the game
frame.

| Place | Latitude, longitude | Mode | h (m) | yaw | pitch |
|---|---|---|---:|---:|---:|
| Alfama | 38.7118, -9.1300 | fly | 120 | π/2 | -0.35 |
| Baixa, across the street grid | 38.7110, -9.1326 | fly | 400 | π/2 | -0.80 |
| Porto, Cais da Ribeira | 41.14048, -8.61257 | walk | 4.0 | π/2 | -0.02 |
| Torre de Belém, 300 m south in grid northing | 38.68889583, -9.21588132 | fly | 22 | 0 | -0.03 |

At Alfama, check warm paving beside dark roofs and distinct window and lamp
cores. At Baixa, check that the road pattern still reads above the pole draw
range. Ribeira's v6 plaza ground is 4.0 m and the walking eye is 1.68 m above
it. At Belém, check the change in stone brightness from the foundation to
the turrets. Compare the same camera at noon to check the day switch.

### Integration requests

- Regenerate the landmark audit controls against the finished regional
  registries. The current controls still describe the Wave 7 set.
- Compare the live frame timings and draw counts at the Alfama camera on a
  browser host that can start the isolated QA profile. Use
  `/?manual=1&profile=1` and compare `__game.stats()` after the same
  camera settles in each version. Inspect the remaining three camera views
  for sky luminance and highlight chroma.
- Centro's legacy `customMaterial` in `client/landmarks/centro/materials.js`
  uses its own emissive shader. It can start from
  `makeMaterials(THREE, ['white'], night).white`, then assign its existing
  name, map, colour, roughness, vertex-colour flag and flood strength before
  compilation. Its shared and Wave 7 palettes already inherit the change.
- Consider merging road and area batches with compatible layouts by filling
  missing `aStreetPools` entries with the unlit sentinel in the worker merger.
  The current worker and both existing tile generations remain compatible.

### Enum requests

None.

## Wave 9

Road and sidewalk vertices still carry nearby fixture centres. The new
profile reaches half power at 5 m and zero at 12 m. This gives a 10 m
half-maximum diameter and preserves the night sky and ground fill between
the pools. The nearest pool supplies the road lighting term. The paved
area pass projects the same centres from prop instance matrices and adds
one normalized byte per vertex to the already resident, eligible pavement
meshes. Sampling rejects fixtures more than 4 m away in elevation and
uses the maximum eligible pool at each vertex. Staged loads add plaza
lighting when the prop instances arrive. Tall or wide faces with coarse
area triangulation can smooth the small pools. Pool lookup is tile-local.

`streetPoolAt(distanceSquared, night) → number` returns relative irradiance.
`streetPavingLuminance(albedo, ambientLuminance, distanceSquared, night)
→ number` is the diffuse scene-linear reference with linear RGB albedo.
`createPavingLightSampler(instances) → (positions) => Uint8Array | undefined`
uses tile-local XYZ positions and returns an array only for a lit surface.
`patchStreetPools(material, night)` chains the existing material hooks with
the live night uniform. The implementation uses no per-lamp lights, extra
pavement draws or new post-process passes.

### Measurements

```powershell
node client/render/night-profiles.mjs data/tiles-v6
node client/render/night-profiles.mjs data/tiles-v5
node client/render/measure-night.mjs e6c7626 data/tiles-v6
node client/render/check-night-shaders.mjs
node client/sky/tools/shader-smoke.mjs
node --test test/props/build.test.js test/props/models.test.js test/props/street-lamps.test.js test/render/index.js test/render/night-lighting.test.js test/sky/index.js
node --test
# Explicit discovery fallback for checkouts that contain the national bakes:
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The real Rua Augusto Rosa centreline uses baked lamp locations and road
elevations. Its scene-linear profile holds the asphalt albedo and ambient
Y = 0.011 fixed so the pool contribution can be compared on both revisions.
Every metre was sampled and the script prints every fifth sample. Peak/gap
went from 0.06351/0.02773 (2.29:1) to 0.06008/0.01100 (5.46:1).
The new minimum is 18.3% of the peak. The v5 probe produced the same
profile. The reference omits fog, markings, bloom and tone mapping.
The Belém term breakdown is in [Sky Wave 9](../sky/NOTES.md#wave-9).

The Node draw-list probe uses 16 tiles at the Alfama camera, with High,
67° vertical FOV and a 16:9 aspect ratio. It compares Wave 8 sources
(`e6c7626`) with this revision on the same v6 data. It measures the road,
paved-area and lamp batches, using the same culling model for each run.
It is a conservative CPU estimate of submitted batches.

| Counter | Wave 8 | Wave 9 |
|---|---:|---:|
| Paving batches in view | 93 | 93 |
| Lamp batches in view and range | 6 | 6 |
| Lamp instances in all selected tiles | 3,885 | 3,241 |
| Road triangles in all selected tiles | 332,004 | 332,004 |
| Road pool bytes | 1,749,040 | 1,759,168 |
| Area pool bytes | 0 | 204,207 |
| Build and list median / p90 | 150.50 / 159.46 ms | 152.42 / 167.39 ms |
| Paving-only software frame median / p90 | 23.26 / 25.48 ms | 24.20 / 31.34 ms |

Build and list timings use 12 replays after four warm-ups. The 256 × 144
software frame uses 10 replays after four warm-ups. Other workers were
active during measurement. Node 24.19.0 passed all 55 focused tests.
Root auto-discovery was stopped after more than five minutes without test
output. The explicit discovery fallback included both standalone landmark
test files and passed 1,690 tests with zero failures and one skip in
234.77 s. The skipped terrain test needs the absent Copernicus TIFFs.
Native ANGLE D3D11 on an RTX 5080 linked seven render and 14 sky fixtures.
The isolated browser preflight failed with `Win32_Process: Access denied`,
so no live screenshot, frame time or whole-scene draw count was obtained.
The v7 manifest was absent during validation.

### Integrated cameras

Use the v6 or completed v7 server, High quality, 4 December 2026,
`__game.setTime(21.5)`, and `__game.teleport(lat, lon, { exact: true })`.
After teleport and tile settling, set the pose below on `__game.player`.
For Ribeira, the walk eye sits 1.68 m above player height. Run frames until
exposure and weather settle. Use Automatic weather for Belém and
Clear Nortada for the isolated paving and fixture checks.

| Place | Latitude, longitude | Mode | h (m) | yaw | pitch |
|---|---|---|---:|---:|---:|
| Alfama | 38.7118, −9.1300 | fly | 120 | π/2 | −0.35 |
| Belém | 38.6908, −9.2146 | fly | 15, then 30 | 0.93 | 0.05 |
| Porto, Cais da Ribeira looking west | 41.1405, −8.6125 | walk | 4 | 1.55326 | 0.02759 |
| Porto, Cais da Ribeira looking east | 41.1405, −8.6125 | walk | 4 | −1.39978 | 0.02934 |

### Integration requests

Capture the four views on the game host through the isolated QA launcher.
Compare the same Alfama view to `e6c7626` after streaming settles, including
`__game.stats().draws`, and inspect the two Ribeira wall lanterns.

### Enum requests

None.

## Wave 16 (W119)

The default Filmic operator shapes scene luminance with a rational curve and
compresses saturated highlights smoothly towards their mapped luminance.
Luz de Lisboa adds a small cool lift in shadows and warmth in highlights.
Clear low-sun metering lowers the reference by up to 0.52 EV and the ceiling
by up to 0.65 EV. The bias fades into dense overcast, daylight and night.
The bloom prefilter selects exposed highlights in daytime and keeps the
night fixture threshold. The existing pyramid spreads the selected energy
over a broader lobe. Filmic blends into the existing AgX response after
the city lights begin coming on. AgX and ACES are also selectable directly
in the render preview.

The highlight and bloom design used the gamut compression principles in
Khronos PBR Neutral and the progressive HDR downsample/upsample discussion
from Jimenez. [Khronos PBR Neutral](https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md) ·
[Jimenez, SIGGRAPH 2014](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/)

### Interfaces

```js
ctx.services.render.setToneMapping(name) // 'filmic' | 'agx' | 'aces'
twilightExposure(sunUp, cloudCover = 0)  // 0..1, exported by pipeline.js
```

`sunUp` is the y component of the unit solar direction. The default photo
exposure compensation applies to both the bloom threshold and the final
transform, including when the photographer disables automatic exposure.

### Measurements

The isolated GLES3/ANGLE RTX 5080 test used an HDR disc over a flat sky-coloured
background. The scene raster used each preset's in-game scale at an output of
2560 × 1440. Bloom and the display used the production shaders. The table shows
the sum of the bloom draw medians, plus the median and p95 of the display
transform. Each recorded draw used 60 GPU timer queries.

| Preset | Scene raster | Bloom levels | Bloom, sum of medians | Filmic display, median (p95) |
|---|---:|---:|---:|---:|
| Low | 1664 × 936 | 2 | 0.011 ms | 0.106 (0.112) ms |
| Medium | 2176 × 1224 | 3 | 0.023 ms | 0.093 (0.098) ms |
| High | 2560 × 1440 | 4 | 0.030 ms | 0.101 (0.111) ms |
| Ultra | 2560 × 1440 | 5 | 0.030 ms | 0.056 (0.059) ms |

The initial meter pass measured at most 0.001 ms median and 0.006 ms p95.
The GPU figures exclude the rest of the exposure chain, SMAA/TAA, shadow
passes and the world scene. The native shader harness substitutes the Three.js
AgX and ACES chunks and exercises the production Filmic branch in daylight.
The earlier sky costs are compared with Wave 15 in [Sky NOTES](../sky/NOTES.md).

High's bloom extended to a 25 px radius at a display-luminance threshold of
0.01 above a matching disabled-bloom frame. At a 200 px radius the difference
was −0.0063. The neutral ramp mapped linear 0.09, 0.18 and 0.36 to 0.098,
0.200 and 0.363. Neutral 16 mapped to 0.971. A warm linear RGB highlight
of 8.0, 2.0, 0.4 mapped to 0.975, 0.836, 0.799 before the LUT and sRGB encode.

```powershell
node client/sky/tools/shader-smoke.mjs --daylight
```

### Integration requests

Use the [W119 cameras](../../tools/qa/cameras/wave16-W119.json) and the date
setup in [Sky NOTES](../sky/NOTES.md) for paired integrated captures. Check the
three-degree sun camera with bloom toggled and compare the side-lit Lisbon
facades and Belém night with the Wave 15 host. Time the complete render graph
with the render plugin's GPU timings at the target hardware.

### Enum requests

None.

## Wave 17 (W120)

The SSAO shader now reconstructs each depth sample at the centre of its source
texel. It reads depth at high precision and evaluates perspective distance
from the near and far planes without cancellation as depth approaches one.
The normal uses a two-texel baseline on each side. It combines the two
tangents where window-depth slopes agree and chooses the smaller gradient
at a discontinuity. The depth-weighted resolve uses the same reconstruction.
The existing radius, fade, pass toggles, render targets and sample counts
carry forward. The method follows the view-position and bilateral
reconstruction in [Scalable Ambient Obscurance](https://doi.org/10.2312/EGGH/HPG12/097-103).

Clear skies with the sun at roughly 6–12° cap automatic gain at +0.50 EV.
The cap blends with the Wave 16 ceiling on either side of that range and
as cloud cover rises. It protects the warm beam from the Filmic shoulder
in shadow-dominated compositions. The display curve, grade and photographer's
manual compensation retain their existing controls.

### Interfaces

```js
goldenExposure(sunUp, cloudCover = 0) // 0..1, exported by pipeline.js
```

`sunUp` is the world-up component of the unit solar direction. The weight
blends the automatic exposure ceiling. The public render service and photo
interfaces continue to use their existing signatures.

### Verification

```powershell
node --test --test-concurrency=1 test/sky/index.js test/sky/horizon.test.js test/sky/daylight.test.js test/render/index.js test/render/night-lighting.test.js test/render/occlusion.test.js
node client/sky/tools/shader-smoke.mjs --occlusion --occlusion-baseline
node client/sky/tools/shader-smoke.mjs --facades --facade-baseline
node client/render/check-night-shaders.mjs
```

The focused run passed 49 tests in 12.62 s on Node 24.19.0. ANGLE D3D11 on an
RTX 5080 drew a plane into a 24-bit depth buffer at 1.8, 4.2 and 20 m above the
surface for pitches −0.20, −0.35, −0.50, −0.70 and −0.90 radians. The projection
uses the game camera's 67° FOV, 0.1 m near plane and 125 km far plane, with a
subpixel offset to exercise the jittered projection path. SSAO and resolve
both use the production shaders. The table shows maxima across the 15 cases.
The row metric is the largest step between adjacent row means in the resolved
linear output of a uniform input.

| Plane measurement | Wave 16 | Wave 17 |
|---|---:|---:|
| Raw AO peak | 0.70980 | 0 |
| Peak absolute luminance change from 0.375 | 0.10767 | 0 |
| Maximum adjacent-row step | 0.04200 | 0 |

On the geometry fixture, the relative resolved darkening at the corner,
wall baseline and ground beside the post under the canopy was 20.19%, 9.27%
and 8.38%, respectively. Wave 16 measured 19.93%, 9.74% and 8.53% at the same
points. The open-ground control read zero in both runs.

| Pass, High at 1280 × 720 | Wave 16 median / p95 | Wave 17 median / p95 |
|---|---:|---:|
| SSAO, 640 × 360 | 0.031 / 0.044 ms | 0.032 / 0.039 ms |
| Resolve, 1280 × 720 | 0.007 / 0.007 ms | 0.007 / 0.008 ms |

Each timing is from 60 GPU queries on the geometry fixture. The extra
exposure calculation runs in the existing 1 × 1 exposure pass. The fixture
uses analytic ground, walls and canopy geometry. Integrated costs include the
full depth distribution, scene draw, antialiasing and browser overhead.
The tonal measurements are in [Sky NOTES](../sky/NOTES.md#wave-17-w120).

The night shader harness compiled seven programs, including exposure,
display and bloom. Its launcher loads all parts of the shared ANGLE harness.

The full explicit suite ran with two test workers in 222.93 s on the shared
Wave 17 tree. Of 1,912 tests, 1,906 passed, two skipped for unavailable raw
Copernicus TIFFs and four failed in `test/ground/waterfront.test.js`.
The four failures count the parent budget and its three failing subtests.
The isolated rerun took 49.25 s with the same four failures. The table shows
the reported CPU batch p95 against the 30 ms/build budget.

| v7 waterfront tile | Full suite | Isolated |
|---|---:|---:|
| Ribeira | 41.83 ms | 31.17 ms |
| Ribeira das Naus | 62.50 ms | 44.33 ms |
| Cais do Sodré | 49.50 ms | 33.83 ms |

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test test/ground/waterfront.test.js
```

### Integration requests

Replay the [W120 cameras](../../tools/qa/cameras/wave17-W120.json) on the v8
game host at High, 1280 × 720 and 67° FOV with the civil clock paused. Capture
Rossio with AO on and off and compare the same 600 × 400 crop. Check the
ground beside the building bases and trees. Use the render GPU timing rows
after tile streaming and shader compilation settle. The native timings
cover the isolated shaders. Integrated visual and GPU checks remain open
under the Wave 17 sandbox capture restriction.

The opt-in props and Wave 10 building shader launchers still reference
`AngleSmoke.cs` alone. Their owners can use the three-source invocation in
`client/render/check-night-shaders.mjs` to account for the partial ANGLE
class introduced in Wave 16 and extended here.

### Enum requests

None.

## Wave 18 (W130)

### Diagnosis and implementation

The Lisbon replay used 25 v8 L0 tiles, 320,980 casting triangles, High cascade
resolutions, a 67° vertical FOV and the recorded Clear Nortada pose on
21 June 2026 at 20:14 WEST. The computed solar elevation was 8.04°. A native
ANGLE/D3D11 renderer reproduced the cascade depth comparisons and used the
live meter, Filmic curve and Lisbon grade. Equal geometry, light and camera
were used for each shadow and exposure toggle.

Two independent effects were measurable. The four shadow taps had shared one
receiver depth. This only allowed the 12 m block roof to receive 61.6% of
its expected direct beam at 8°. A horizontal receiver at this angle changes
depth by 7.12 world texels per light-plane Y tap. The new comparison fits
the rasterized triangle plane from view-position derivatives and adjusts
each tap independently. It keeps a 0.28-texel depth offset for precision.

Plane correction alone left the Lisbon lower-half p90 at RGB 56/69/78.
Among the sun-facing pixels with less than half the direct beam, the
estimated stored blocker distance had a 148 m p10 and a 314 m median.
A diagnostic near-plane restriction to the sunward receiver extent plus
110 m still gave p90 56/69/78. The same fixture with the shadow comparisons
disabled gave p90 232/146/86. These measurements isolate broad cast
occlusion as the main contributor in this pose. The integrated render's
shadow toggle also leaves the cloud and atmospheric code active.

The local cascades now keep their usual occlusion through 160 m of
blocker-to-receiver separation. At and beyond 320 m they permit up to
90% of the direct beam while the sun is at 9° or lower. The effect fades
smoothly to zero at 16°. The separation is measured along the light ray
in metres, so the same contact region applies across cascade transitions.
The map allocation, caster list, snapped projections and four depth
reads per cascade lookup carry forward.

This distance response is an artistic treatment of distant occlusion in
the local maps. A map records one depth per texel. When distant and local
occluders overlap along a light ray, the distant depth can mask the local
one, so a nearby shadow may be lighter inside the larger shadow.

### Interfaces and repeatability

`distantShadowFade(sunUp) → number` in `settings.js` returns the maximum
direct-light fraction available to distant blockers, in [0, 0.9].
`sunUp` is the world-up component of the unit solar direction. The public
render service and `CascadedShadows` method signatures carry forward.
The technique follows the per-texel receiver-plane depth comparison
described in the [Microsoft CSM sample](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/cascaded-shadow-maps#calculating-a-per-texel-depth-bias-with-ddx-and-ddy-for-large-pcfs)
and uses [Three.js r170's shadow depth conventions](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderLib/depth.glsl.js).

### Verification

```powershell
node client/render/shadow-profile.mjs --city --baseline
node --test --test-concurrency=1 'test/sky/*.js' 'test/render/*.js' 'test/qa/*.js'
```

| Lisbon lower half, sRGB by luminance | p50 | p90 | p99 |
|---|---:|---:|---:|
| Wave 17, shadows on, 20:14 | 33/38/43 | 56/69/78 | 56/69/78 |
| Receiver-plane correction alone, 20:14 | 33/38/43 | 56/69/78 | 56/69/78 |
| Wave 18, shadows on, 20:14 | 66/57/50 | 211/134/84 | 241/187/121 |
| Wave 18, golden exposure ceiling disabled, 20:14 | 66/57/50 | 211/134/84 | 241/187/121 |
| Wave 18, shadows off, 20:14 | 66/55/48 | 232/146/86 | 238/183/115 |
| Noon control, Wave 17 → Wave 18 | 160/82/59 → 159/81/58 | 145/132/113 → 145/132/113 | 195/175/142 → 195/174/141 |
| 08:00 control, Wave 17 → Wave 18 | 74/75/63 → 127/63/46 | 118/104/87 → 183/87/55 | 170/146/113 → 168/144/112 |
| 18:00 control, Wave 17 → Wave 18 | 157/78/55 → 99/92/80 | 155/159/137 → 203/152/123 | 200/184/156 → 201/185/156 |

With the distance response active, 69,815 of 87,616 sun-facing pixels
received at least half the direct beam, up from 7,154 with only plane
correction. The 0.50 EV golden exposure ceiling was retained. At the
target pose, both exposure ceiling settings cleared the colour and
brightness bound on the same shadowed inputs.

| Block fixture | Expected ground shadow | Wave 17 | Wave 18 |
|---|---:|---:|---:|
| 12 m at 8° | 85.38 m | 86.13 m | 86.13 m |
| 32 m at 8° | 227.69 m | 230.31 m | 227.19 m |
| 12 m at 24° | 26.95 m | 27.13 m | 27.13 m |
| 12 m at 42° | 13.33 m | 13.38 m | 13.38 m |
| 12 m at 70° | 4.37 m | 4.38 m | 4.38 m |

All five current fixtures read full direct visibility on the tested roof,
sun-facing wall and open-ground samples. Isolated 1280 × 720 filter time
changed from 0.005/0.006 ms median/p95 to 0.007/0.008 ms on the RTX 5080,
with 60 GPU queries per version. The probe draws the filter on an analytic
block. City percentiles use a 640 × 360 replay, baked geometry, approximate
diffuse lighting and the production exposure and display shaders. The
timing and colour measurements omit the integrated atmosphere, shadowing
from decor or landmarks, water, AO, AA and scene submission costs.

The final serial Sky, Render and QA run passed all 90 tests on Node 24.19.0
in 28.64 s. The same 25 Lisbon positions also decoded successfully from
v5, v6 and v7. Respectively, 13, 15 and 25 of those compressed tiles are
byte-identical to the v8 inputs.

The full shared-tree run took 292.32 s with 1,829 passes, 13 failures and
two skips for unavailable raw Copernicus TIFFs. The Lisbon colour-bound
test passed. PowerShell/CLR startup failed for the SSAO and block native
tests during that run. Both passed on the serial rerun. The other failures
were a Lisbon landmark replacement assertion, memory or test-process
failures in the landmark and OSM suites, and ground timing. The dense L0
ground p95 was 59.50 ms. The v7 waterfront p95 values were 41.67 ms
at Ribeira, 46.83 at Ribeira das Naus, 39.00 at Cais do Sodré and 36.33 at
Aveiro, against a 30 ms limit.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Tour framing

`baixa-noon` moved west to 155 m ASL. The v6 DSM under the camera is
54.15 m ASL, and the highest sampled v8 roof within 100 m is 81.91 m ASL.
Rossio and Praça do Comércio project to x ≈ −0.51 and +0.50 in normalized
device coordinates, both near the vertical centre. `cabo-girao` is
1,586 m from the crest at 300 m ASL above the sea, facing north. The base
and crest both project inside the central third of the vertical frame.
The other 38 national camera records are byte-identical to the Wave 17
file. Both camera files pass the QA schema.

### Integration requests

Replay [the seven W130 cameras](../../tools/qa/cameras/wave18-W130.json) and
the two updated [national tour cameras](../../tools/qa/cameras/tour-national.json)
with v8, High quality, a 67° vertical FOV and the recorded settings.
Record the integrated Lisbon lower-half sRGB percentiles with the
shadows pass on. Check street shadows beside the sun-facing wall,
compare the 08:00, noon, 18:00 and Belém night controls, and verify
the two tour views on the browser-capable host.

### Enum requests

None.

## Wave 19 (W136)

The standard Filmic auto-exposure path applies a soft midtone lift on depth-covered
pixels during clear golden hour. With peak display-linear channel `p` and
`g = 1 + 4 * goldenExposure(sunUp, cloudCover)`, it scales RGB by
`g / (1 + (g - 1) * p)` before the Lisbon grade. The curve is monotone, fixes the
white point and preserves RGB ratios through this step. The +0.50 EV low-sun meter
ceiling continues to protect the highlights. Background pixels receive their existing
curve. The noon, blue-hour, night and Atlantic Front camera poses have zero lift.

The GPU meter discards non-finite luminance samples. An empty or corrupt meter uses
the last valid EV or neutral 0 EV. The exposure texture carries a valid-history bit
so the first valid reading can take effect immediately after an invalid first frame.
Bloom and the display check their EV reads too. The native ANGLE/D3D11 run returned
wrong results for GLSL `isnan()` on half-float NaNs. It returned the expected values
with classification by IEEE float exponent. [ANGLE D3D workarounds](https://chromium.googlesource.com/angle/angle/+/ab2bfa814ceefdcbe24483b3a12ba525345d486c/include/platform/WorkaroundsD3D.h)

`RenderPipeline.resetFrameState()` invalidates temporal and exposure history.
`RenderPipeline.restoreContext()` also initializes GPU timers against the restored
context. The render plugin installs and removes the canvas restoration listener.

### Measurements

The old tour issued one render with its 13-second weather warm-up, followed by
eight 1/30 s draws. The render plugin caps dt at 0.25 s per draw, for only 0.517 s
of meter adaptation. The new schedule uses 4.517 s of adaptation within the same
weather warm-up. With a starting EV of −1 and a +0.50 EV target, the native
half-float chain reached −0.417 EV on the old schedule and +0.478 EV on the new
schedule. The W130 scene replay initialized exposure directly on its valid target
and omitted cloud shadows.

The colour probe uses 1280 × 720, the High preset's 64 × 64 meter and
the camera dates, clock and weather from [wave19-W136.json](../../tools/qa/cameras/wave19-W136.json).
Its HDR swatches approximate the published integrated p50 and p90 colours at
the previous +0.50 EV ceiling. Both columns use the settled meter.

| Camera and calibrated swatch | Previous curve, sRGB | Wave 19 curve, sRGB |
|---|---:|---:|
| Alfama 20:00 median | 35 / 42 / 43 | 74 / 88 / 85 |
| Alfama 20:00 warm | 92 / 75 / 51 | 168 / 131 / 84 |
| Lisbon 20:14 median | 53 / 48 / 47 | 108 / 97 / 90 |
| Lisbon 20:14 warm | 133 / 100 / 64 | 207 / 154 / 92 |

The noon, blue-hour, night and Atlantic Front controls matched byte for byte
in the sampled GPU output. The sky pixel also matched with the lift on.
The native fixture uses the existing ANGLE stand-ins for Three.js AgX and ACES
and exercises the production Filmic branch.
The probe passed zero, NaN and infinity meter values with and without history,
and returned +0.50 EV immediately after either invalid starting data or
a non-finite previous value. The 25-tile W130 Lisbon replay also passed its
original shadow and colour bound. These tests cover the post response and
isolated shadows. Integrated acceptance still needs the actual scene
distribution, material shaders, bloom and AA.

```powershell
node --test --test-concurrency=1 'test/sky/*.js' 'test/render/*.js' 'test/qa/*.js'
```

The focused run passed 95 tests with zero skips in 33.38 s on Node 24.19.0.
The atmosphere diagnostics are in [Sky NOTES](../sky/NOTES.md#wave-19-w136).

The full serial run completed in 484.99 s with 1,996 passes, two skips for
unavailable Copernicus TIFFs and three failures outside W136's paths. The
waterfront build budget failed for two sites and their parent test. An isolated
rerun of the file took 42.34 s and reproduced both failures.

| v7 waterfront tile | Full suite CPU p95 | Isolated CPU p95 | Budget |
|---|---:|---:|---:|
| Ribeira | 31.33 ms | 31.33 ms | 30 ms |
| Ribeira das Naus | 31.33 ms | 31.33 ms | 30 ms |

```powershell
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test --test-concurrency=1 test/ground/waterfront.test.js
```

### Integration requests

Run the [W136 tour](../../tools/qa/NOTES.md#wave-19-w136) on the browser-capable
host. Select p50 and p90 pixels by sRGB luminance in the lower half of both
Lisbon captures. The acceptance bounds are p50 R ≥ 70 and p90 R ≥ 160 with
R > G > B. Review the controls with baseline and candidate captured using the
same runner so both have the same adaptation time.

### Enum requests

None.

## Wave 20 (W140)

The Filmic display applies the existing grade directly to the tone-mapped
image. Clear low-sun frames get contrast from the warmer directional key,
cooler sky fill and geometric shadows. The exposure meter accumulates
screen-centred log luminance and the depth-covered fraction in the same 4×4
samples. At full golden strength the weighted coverage ramps in from 35%
to 55%. A surface-heavy frame meters within +1.72 to +1.82 EV, before the
tone curve. A sky-heavy frame retains the W136 +0.50 EV ceiling and usual
lower bound. Solar elevation and cloud cover interpolate these bounds.

`RenderPipeline.meter(input, depth, preset) → Texture | null` takes the scene
render target's depth texture. `RenderPipeline.display(input, exposure,
exposureEV, bloom, preset, photo, spatialAA, outputWidth, outputHeight)`
presents the frame. The ANGLE exposure probe returned −2.578 EV for a
uniform bright scene with clear depth and +1.720 EV for the same HDR values
with covered depth. Invalid meter and history samples recovered on the first
valid draw.

### Measurements

`node client/render/shadow-profile.mjs --golden --tour` compares the W136
reference shaders and atmosphere from `0ec2b81` to the current ones on the
same geometry. The ANGLE/D3D11 replay ran on an RTX 5080 with real v8 L0
building meshes and terrain from 5 × 5 neighbourhoods, High cascade settings,
640 × 360 pixels and a 67° vertical FOV. It uses the production shadow filter,
atmospheric LUTs, cloud-shadow map, meter and Filmic transform. The scene
approximates Three.js materials with diffuse albedo and distant water with a
sky reflection. The full scene, material textures, volumetric cloud display,
bloom, AA and live exposure history require the integrated browser replay.

Each triplet is an 8-bit RGB sample at that rank in the lower 60%. The rank
and spread use linear Rec.709 luminance after decoding sRGB. The four
controls matched across the entire frame byte for byte.

| W136 camera | Sun | p10 / p50 / p90 before | p10 / p50 / p90 after | Linear p90−p10 before → after |
|---|---:|---|---|---:|
| alfama-golden | 10.54° | 91/65/66 · 163/101/90 · 185/173/161 | 70/51/54 · 90/106/115 · 227/183/137 | 0.3638 → 0.4807 (1.321×) |
| lisbon-facades-sun-at-eight-degrees | 8.04° | 103/67/62 · 135/117/104 · 230/184/132 | 53/61/68 · 128/103/87 · 251/205/168 | 0.4552 → 0.6249 (1.373×) |
| baixa-noon | 68.92° | 62/61/49 · 156/82/62 · 140/135/123 | 62/61/49 · 156/82/62 · 140/135/123 | 0.1975 → 0.1975 |
| belem-blue | −4.84° | 49/47/50 · 50/48/50 · 88/64/59 | 49/47/50 · 50/48/50 · 88/64/59 | 0.0314 → 0.0314 |
| alfama-night | −19.34° | 33/19/18 · 29/27/29 · 48/44/49 | 33/19/18 · 29/27/29 · 48/44/49 | 0.0182 → 0.0182 |
| lisbon-facades-atlantic-front | 8.04° | 65/46/47 · 87/78/80 · 116/111/114 | 65/46/47 · 87/78/80 · 116/111/114 | 0.1301 → 0.1301 |

The wall probe rerenders the lower 60% with the same depth and camera. It
selects vertical, sun-facing faces (vertical tolerance 0.12, normal-to-sun
dot at least 0.35), labels pixels lit at cascade visibility of at least
0.9 and in shadow at visibility of at most 0.1, and selects the shared
albedo with the largest minimum group count. It measures the ratio of
the groups' median display-linear luminances on exactly the same pixels
in both versions.

| Camera | Shared wall albedo | Lit / shade pixels | Wall luminance ratio before → after | p90 R−B | Meter EV before → after |
|---|---|---:|---:|---:|---:|
| alfama-golden | `#ded0af` | 661 / 1,536 | 1.945× → 3.766× | 90 | +0.500 → +1.720 |
| lisbon-facades-sun-at-eight-degrees | `#ded0af` | 3,417 / 2,116 | 3.134× → 5.614× | 83 | +0.229 → +1.720 |

The golden-window national tour contains `alfama-golden` above and these
eight poses. Selection evaluates local solar elevation and default or
explicit weather for each pose in `tour-national.json`.

| National camera | Sun | p10 / p50 / p90 before | p10 / p50 / p90 after | Spread ratio |
|---|---:|---|---|---:|
| ribeira-bridge | 8.99° | 85/94/104 · 151/126/103 · 157/133/113 | 63/70/77 · 138/107/83 · 142/113/92 | 0.871× |
| evora | 9.61° | 72/84/92 · 73/85/93 · 120/138/153 | 51/60/67 · 52/61/68 · 93/110/123 | 0.661× |
| cabo-da-roca | 9.75° | 126/109/94 · 132/115/105 · 209/163/114 | 146/116/94 · 151/124/107 · 246/186/129 | 1.488× |
| arrabida | 10.88° | 95/107/120 · 101/113/125 · 165/142/124 | 70/82/93 · 76/87/97 · 153/125/102 | 0.985× |
| sagres | 9.22° | 105/100/98 · 113/112/115 · 208/236/235 | 113/96/85 · 131/105/86 · 200/229/230 | 0.926× |
| pinhao | 9.82° | 87/98/110 · 181/92/73 · 192/156/122 | 62/74/84 · 83/94/108 · 187/143/104 | 1.006× |
| pico | 10.30° | 123/112/107 · 115/150/187 · 165/199/221 | 44/68/90 · 93/126/165 · 144/173/191 | 0.918× |
| corvo | 10.53° | 135/125/119 · 167/148/136 · 191/160/132 | 114/101/95 · 160/128/100 · 188/146/107 | 1.111× |

The darker Évora replay has extensive shaded terrain. Review that pose and
clear sky brightness in ground-heavy views on the host. Archived integrated
W136 readings were p50 (128, 117, 122) and p90 (200, 183, 163) at Alfama,
and p90 (231, 184, 131) at 8°. A fresh paired browser capture is needed to
apply the same crop, luminance ranking and wall segmentation to both builds.

### Verification

```powershell
node --test --test-concurrency=1 'test/sky/*.js' 'test/render/*.js' 'test/qa/*.js'
node client/render/shadow-profile.mjs --golden --tour
```

The focused run completed 99 tests in 48.91 s with zero skips. Its native
replay took 10.80 s in isolation and 14.42 s in the full run. The two
Lisbon targets, the full-frame controls and the finite-exposure checks
passed in both runs.

```powershell
$w140Suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$w140Suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @w140Suite
```

The full serial run used 118 entries and took 454.32 s on Node 24.19.0.
It recorded 1,879 passes, two skips for missing Copernicus source TIFFs,
and two failure entries for the same Ground budget check (Ribeira and
its parent). The v7 Ribeira ground mesh p95 was 31.17 ms against a 30 ms
budget. Ribeira das Naus passed at 28.67 ms. The isolated Ground rerun
took 53.59 s and measured 39.00 ms at Ribeira and 33.83 ms at Ribeira
das Naus. Both runs took place on the shared machine.

### Integration requests

The Wave 5 browser rule and the Wave 20 sandbox constraint leave the integrated
screenshots and GPU frame costs to the browser-capable host. Capture all 14
poses and compare the two Lisbon wall samples and the control frames using
[the QA commands](../../tools/qa/NOTES.md#wave-20-w140).

### Enum requests

None.

## Wave 22 (W147)

Ground terrain now uses a single program per bitmap mode. The Landscape
mask, volcanic finish, Ocean swash and marine-floor tint use per-tile
uniforms. Sand and platform draws use the same source with or without swash.
An implicit platform retains its original shadow response through a zero
cascade count. The shared coastal shader for ground surfaces omits the
wave-height, wind and water-optics functions used by the ocean surface.

With `KHR_parallel_shader_compile`, the engine mounts incoming geometry
off-scene and uses `renderer.compileAsync` before admitting the tile to the
LOD planner. A replacement keeps its predecessor visible while linking.
The base tile also stays visible while its extension links. Stale staged
tiles are disposed after relocation or a quality change. Cliff cutting
and the matching beach adjustment wait for their render materials.
Renderer passes defer unfamiliar world and depth draws while their
programs link. The boot screen covers preparation of terrain, sand,
water, ocean, facades, roofs, foliage and the regular HDR passes.
Browsers without the extension retain immediate admission.

### Interfaces

- `createProgramCompiler(ctx, { schedule?, warn? } = {})` returns the
  compiler service or null. `prepareWorld(root)` and
  `prepare(root, pass)` return a promise while any required program is
  queued or linking. `pass(scene, camera, linear, suppressShadow?)`
  captures the pass inputs. `accepts(object, geometry, material, pass)`
  checks readiness and queues a missing program. `pending` counts
  outstanding entries. `close()` releases representatives and returns
  a promise when an r170 poll still needs to finish.
- `createTileAdapter(ctx, mock, getPlugins?)` exposes
  `stage(tile, origin, extension)` when the service is available. The
  adapter's existing `extend(tile, addition, staged?)` accepts its prepared
  geometry. `World.streamReady` includes staged tile results, and the game
  HUD and capture hook also count renderer programs awaiting admission.
- Ground's `createGroundMaterials(ctx)` and
  `createTerrainMaterial(ctx, bitmap?)` retain their signatures. The
  tile material exposes `terrainEffects` and `coastalEffects` for the
  two plugins. Setting a uniform keeps its existing wrapper alive after
  compilation. The shader supports both v5–v8 tiles and stand-alone Ground.

### Measurements

```powershell
node client/render/program-audit.mjs f8e6103
node --test --test-concurrency=1 test/render/program-audit.test.js test/engine/program-gate.test.js
node client/landscape/shader-smoke.mjs
node client/ocean/tools/shader-smoke.mjs
node client/render/check-night-shaders.mjs
```

The Node audit builds v8 worker payloads at High, samples the selected
LOD tree within 4.2 km for L0/L1 and includes its coarse nodes. It records
the startup and extension variants with the same v8 data and other
modules on both sides. Each key includes material type, the fixture's
defines, `customProgramCacheKey()` and the patched vertex and fragment
sources. The run groups the island terrain by mask, swash, seabed tint,
volcanic finish and cover availability, as in the integrated profile.
It samples 11 terrain variants at Cabo Girão across both stages, while
the browser's Wave 21 draw trace linked 10. Totals include tracked
Ground, building, cliff, prop, Landscape scatter and Ocean material
groups. Post, Sky LUTs, shadow depth, landmarks and the remaining
plugins require the integrated trace. Sizes include the shared shader
stub and exclude three.js chunk expansion.

| Camera | v8 land tiles visited | Terrain variants | Platform variants | Tracked programs | Largest terrain source, chars |
|---|---:|---:|---:|---:|---:|
| Cabo Girão | 50 | 11 → 1 | 2 → 1 | 39 → 28 | 47,188 → 45,256 |
| Calheta | 59 | 11 → 1 | 2 → 1 | 38 → 27 | 47,188 → 45,256 |
| Lisbon Baixa | 123 | 6 → 1 | 1 → 1 | 32 → 27 | 40,471 → 45,256 |
| Porto Ribeira | 127 | 4 → 1 | 1 → 1 | 30 → 27 | 38,661 → 45,256 |

The RTX 5080 ANGLE/D3D11 test drew 32,768 pixels per bitmap mode. The
neutral terrain readbacks had a maximum absolute RGBA delta of zero
against Wave 21 in both modes. Enabling the volcanic finish on the
same linked program changed the readback. The painted candidate
compiled and linked in 5.270 s, compared with 4.775 s for the largest
painted Wave 21 fixture and 0.082 s for the plain painted fixture.
The serial suite measured 4.327 s, 5.315 s and 0.074 s respectively.
The candidate replaces the plain terrain's fast link with the full
shader's first link. Its timing relative to the old largest variant
varied between runs. The driver timing includes the synchronous native
status check. The game queues the new program outside frame submission
and initializes shader reflection after the driver reports completion.
The same native run linked 11 Landscape, 29 Ocean and seven Render smoke
pairs. The Ocean probe measured zero RGB delta at its three horizon
altitudes.

### Verification

The full serial run used 124 test entry points on Node 24.19.0 and took
380.34 s. It passed 1,911 checks with zero failures and skipped two
checks for missing Copernicus TIFFs. The default discovery first spent
over two minutes walking the local data tree without reaching any test.
The explicit test inventory avoided scanning that tree.

```powershell
$w147TestFiles = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$w147TestFiles += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @w147TestFiles
```

The initial focused run measured 31.33 ms CPU batch p95 at Ribeira das
Naus against its 30 ms limit. The full run measured 26.00 ms at both
Ribeira and Ribeira das Naus. The isolated rerun passed all six checks
in 36.52 s and measured 28.67 ms at both sites. The full run's dense L0
ground build measured 22.19 ms p95. A final targeted run of the compiler,
streaming and Landscape fixtures passed all 15 checks in 1.04 s.

### Integration requests

Use the current six-camera set on the browser host with the Wave 5
isolated launcher. Record the full WebGL program count, longest frame
and stream idle time in High. Compare the national tour to Wave 21
at the same quality and bake. The Node audit still counts 28 program
groups at Cabo Girão across both stages. The 25-program target, 250 ms
per link-related frame, 35 s tour budget, Lisbon and Porto browser
timing, and per-camera mean absolute difference below 0.5 require the
integrated trace. [Cameras](../../tools/qa/cameras/wave22-W147.json)

```powershell
node tools/qa/tour.mjs http://localhost:8080 tools/qa/cameras/wave22-W147.json logs/qa/w147-candidate
node tools/qa/compare.mjs logs/qa/w147-baseline logs/qa/w147-candidate logs/qa/w147-comparison
$env:PROFILE = '1'
$env:PROGRAMS = '1'
node tools/qa/stream-probe.mjs . http://localhost:8080 tools/qa/cameras/wave22-W147.json cabo-girao 60
```

The r170 renderer uses the target scene's lights and waits on the last
program per material. The preparation step also checks the remaining
sides of a transparent double-sided material before initializing shader
reflection. [r170 WebGLRenderer](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/WebGLRenderer.js)
[r170 WebGLProgram](https://raw.githubusercontent.com/mrdoob/three.js/r170/src/renderers/webgl/WebGLProgram.js)

### Enum requests

None.

## Wave 29 (W176)

The Rossio foreground is the draped `gnd.calcada` area for Praça Dom
Pedro IV (OSM 1317749306, tile `0/0/-171/-206`). The landmark renders
the column and fountains. At the tour pose, the nearest ornate lamp beam
is 2.63 m away horizontally. The 4 m terrain grid gives the area triangles
a maximum edge of 5.66 m in the sampled part of the plaza. Interpolated
weights at the two-lamp midpoint, under the near lamp and 3 m in front of
the camera were 0.113, 0.923 and 0.580. Exact distance weights at those
positions were 0.037, 1.000 and 0.641. Interpolation widens the shoulders.
The bright foreground also falls within the direct beam and has a larger
pool radiance per unit area than darker paving.

The area lighting shader now rolls the warm lamp contribution off above
scene-linear Y = 0.11, with an asymptote at 0.14. Light above the knee
gets a steeper falloff between the existing byte samples, preserving the
brightness order of the stone colours around the lamp's edge. The same program
handles both ribbon and area draws, with the existing attribute sentinel
selecting the path. Lamp positions, geometry, daylight and the exposure
meter use their existing inputs. There are no additional uniforms,
attributes, lights, draw calls or program variants for this area effect.

`pavingAreaLuminance(albedo, ambientLuminance, weight, night) → number` takes
linear RGB and the interpolated normalized `aPavingPool` weight. The
`streetPavingLuminance` reference still adds 0.05633 Y on asphalt at
2.55 m, at full night. The native Render smoke test linked all seven
fixtures, including the street pool shader, on ANGLE/D3D11.

### Measurements

The v8 fixture in `test/render/night-lighting.test.js` interpolates the
weights from the actual calçada buffers and tile-local prop instances.
The measurements hold stone albedo fixed within each row and use diffuse
fill Y = 0.011. They exclude tone mapping, bloom, texture grain and fog.

| Scene-linear Y | Under the lamp | Between lamps | 3 m in front of the tour camera |
|---|---:|---:|---:|
| Limestone | 0.4202 → 0.1360 | 0.0610 → 0.0238 | 0.2683 → 0.0841 |
| Basalt | 0.0697 → 0.0697 | 0.0182 → 0.0182 | 0.0479 → 0.0479 |

The limestone midpoint is 17.5% of the value under the lamp. The baseline
was already bright in scene-linear values. A software ground-only replay
projected 12,000 samples in the survey's 1,000 × 300 lower crop at 67° FOV
and 1280 × 720, with the Mar Largo band filter and the same diffuse fill.
Every sample struck the area calçada. The mean interpolated pool weight
was 0.561. Mean Y fell from 0.1195 to 0.0583 and p90 from 0.2534 to 0.0839.
At the night meter ceiling
of +1.25 EV, automatic gain alone can multiply these values by 2.378
before tone mapping. The screenshot's selected exposure is unavailable.
The scene-linear result supports adjusting the paving term without
changing the exposure. Area pools
still depend on the imported tile's fixtures and triangle size.

### Integration requests

At `rossio-eye` in [the Wave 29 camera set](../../tools/qa/cameras/wave29-W176.json),
compare the lower-frame crop with the baseline and check that both stone
colours remain visible between the pools. The quantitative probe covers
the lamp term before exposure. Integrated crop luma and exposure were
unavailable in the sandbox.

### Enum requests

None.

## Wave 30 (W182)

Defect 118 exposed two separate inputs to street lighting. The shader needs
to be installed on the checker material, and its clipped vertices need the
weights already sampled for the live ground calçada. Render accepts
`material.userData.streetSurface === true` on standard materials alongside
the existing six `gnd.*` names. Flagged surfaces add street radiance after
the landmark emissive hook, which initializes the emissive accumulator.
The ribbon falloff, area highlight shoulder and night uniform are shared.

`isStreetSurface(material) → boolean` checks the material opt-in.
`patchStreetPools(material, night)` retains its signature. When the tile
handler installs at least one normalized `aPavingPool` attribute, it
dispatches `{ type: PAVING_LIGHTS_CHANGED, child: group }` on the mounted
group's parent. `PAVING_LIGHTS_CHANGED` is `'pavinglightschanged'`. This
lets draped surfaces pick up the weights after the tile mounts, including
when its prop payload arrives after the ground payload.

### Program census

The High Node fixture loaded the baseline from `e014167` and composed Sky,
street lighting and cascaded-shadow hooks with the standard shader proxy.
It counted unique source, define and cache-key signatures.

| Fixture | Baseline | W182 |
|---|---:|---:|
| Union of the six street materials and four Centro models | 10 | 11 |
| Six ground street materials | 6 | 6 |
| Tomar square alone | 3 | 5 |
| Tomar church, Sé de Aveiro and Nazaré sanctuary | 4 each | 4 each |

The checker adds one signature to the union. Its colour map and landmark
emissive hook differ from the procedural ground shader. The square also
uses the existing untextured `landmark.dark` program for its recesses and
statue. The ground and the three control models matched the baseline
signatures. The square retained 13 draws and four materials. A dedicated
GLSL fixture linked the checker with both lighting hooks in 31 ms on
native ANGLE/D3D11 on an RTX 5080. The whole-frame WebGL program count was
unavailable because the browser launcher failed during process discovery.

### Verification

The focused Landmark, Render and Sky suites passed 848 of 848 tests in
183.24 s on Node 24.19.0. The existing W172 and W176 tests passed. The
Rossio v8 limestone reference measured scene-linear luma 0.1360 at the
near lamp and 0.0238 between lamps. The Tomar v8 replay found nonzero
weights at 178 of 341 sampled clipped faces, with peak weight 0.86928
and a largest difference of 7.962e-8 from the corresponding source face.

The serial repository suite selected 158 files containing `node:test`
and finished in 485.88 s. It reported 2,115 passes, two skips for missing
raw Copernicus TIFFs and two failure entries for the same Ground budget.
The Ribeira subtest reported 31.17 ms median thread CPU batch p95 against
30 ms, also failing its containing waterfront test. The W181 Ground notes
record the same pair of failure entries before W182. The isolated rerun
passed all six entries in 42.87 s. Ribeira measured 28.67 ms by the same
thread CPU batch p95 metric.

### Integration requests

Run `node test/landmarks/tomar-paving-browser.mjs` for the integrated
10:30 and 23:00 luma and height checks. Replay the
[three 23:00 poses](../../tools/qa/cameras/wave30-W182.json) with tiles-v8,
High and Clear Nortada on 21 June 2026. Compare the square and its street
edge from eye height and 60 m, with Rossio as the ground control. The
approved headless launcher stopped at `Cannot read Win32_Process: Access denied`
on both revisions. The integrated images and display luma remain unverified.

### Enum requests

None.

## Wave 30 (W229)

Evidence: [review §12 and the Moura crop](../../tools/qa/review/review-tour-w31.md#12-shadow-map-stair-steps-along-pavement-shadows-at-eye-level)
and [the W213 walker notes](../characters/NOTES.md#wave-30-w213).

The Moura pavement shadow in defect 171 used a 118 m light-space square
with a 2048² map. At eye level the first cascade now projects the eight
corners of the 0.1–22 m view slice onto the light plane. It fits those
receivers with a square, rounds its span up to a metre and reserves space
for texel snapping and filtering. The centre snaps to the existing zone
grid, independent of the floating origin. The original sunward caster
depth and bias convention carry through. The new blend occupies 20–22 m.
The second map admits that overlap with its original projection and
snapping phase. The fit is enabled when the first map can use at least
2048², the original second projection covers the overlap and the camera
is within 4 m of loaded collision ground. The ordinary fit covers aerials,
unloaded ground, lower presets and near planes at or beyond the blend start.

The baseline bilinear PCF compares four packed depths on the rasterized
receiver plane. The street map uses a separable nine-comparison quadratic
tent with a daylight contrast curve that keeps the 50% contour. The
receiver-plane depth adjustment and the low-sun blocker fade apply to
each new tap. The shader uses the existing four sampler bindings and
the renderer submits the original number of maps.

```js
streetShadowSlices(slices, halfDiagonal) // -> fitted slices with street split, or original array
fitStreetShadow(slice, halfWidth, halfHeight, right, up) // -> { radius, texel, rightOffset, upOffset }
isStreetShadowHeight(height, ground) // -> boolean
```

`halfWidth` and `halfHeight` are perspective half-angle tangents. The
slice includes `start`, `end` and `resolution`. The two axes are light
plane unit vectors expressed as `{x, y, z}` in camera space. Sizes and
centre offsets are metres. The render service and its callers use the
same API.

### Fit and image measurements

The native replay pinned `9bd21f8` and used v10 tile geometry, Clear
Nortada poses, 1280 × 720, 16:9 and a 67° vertical FOV. The three street
cameras were 1.7 m above sampled terrain on 21 June 2026 at 11:00 WEST.
At view depths 2, 5, 10 and 20 m these poses use cascade 1 at each probe.
Every cascade has fixed world texel size within one frame. Cascades 2
and 3 begin to contribute in the overlap bands.

| High view, split ends (m) | Light-plane square side, C1 / C2 / C3 (m) | World texel C1 at 2 / 5 / 10 / 20 m (cm) | World texel C2 / C3 (cm) |
|---|---:|---:|---:|
| HEAD, all three, 40 / 145 / 520 | 118 / 410 / 1,462 | 5.76 / 5.76 / 5.76 / 5.76 | 40.04 / 142.77 |
| Moura, 22 / 145 / 520 | 58 / 410 / 1,462 | 2.83 / 2.83 / 2.83 / 2.83 | 40.04 / 142.77 |
| Castelo de Vide, 22 / 145 / 520 | 43 / 410 / 1,462 | 2.10 / 2.10 / 2.10 / 2.10 | 40.04 / 142.77 |
| Marvão, 22 / 145 / 520 | 44 / 410 / 1,462 | 2.15 / 2.15 / 2.15 / 2.15 | 40.04 / 142.77 |

Light depth spans for the three High street poses are 332.8 / 727.0 /
2,147.2 m in both versions. High fade starts in HEAD are 34.414 / 130.3 /
452.5 m and in the candidate 20 / 130.3 / 452.5 m. On a level receiver,
the longest world footprint of a near texel is 3.47 cm in Moura,
2.59 cm in Castelo de Vide and 2.64 cm in Marvão at these sun angles.
At the same optics
the Low preset splits are 24 / 80 / 200 m, widths are 72 / 228 / 560 m
and texels are 14.06 / 44.53 / 109.38 cm. Medium splits are 32 / 110 /
340 m, widths are 96 / 312 / 954 m and texels are 9.38 / 30.47 / 93.16 cm.
Each uses cascade 1 at all four probe depths, allocates its existing three
512² or 1024² maps respectively, and uses the four-tap filter.

The native metric traces the same 50% visibility contour between
receiver pixels in each version. The table gives perpendicular residuals
from the local 17-scan fit. The range is view-space depth.

| View | Depth range (m) | Samples | p95 before → after (px) | Max before → after (px) |
|---|---:|---:|---:|---:|
| Moura | 3.45–9.25 | 132 | 1.24 → 0.67 | 1.45 → 0.77 |
| Castelo de Vide | 2.04–7.84 | 269 | 2.58 → 1.19 | 3.32 → 1.41 |
| Marvão | 12.71–16.16 | 95 | 0.27 → 0.37 | 0.27 → 0.38 |

At Castelo de Vide the maximum residual at 4–7 m is 2.40 → 0.85 px.
Near 2 m its median 10–90% transition width is 11.94 → 3.97 px, with
some residual stepping still above one pixel. The Marvão edge was
already subpixel and changes by about 0.11 px at its maximum.

Native ANGLE/D3D11 on an RTX 5080 timed 60 GPU queries per configuration.
The High depth-pass p95 in ms was Moura 0.065 → 0.062, Castelo de Vide
0.049 → 0.051, Marvão 0.037 → 0.029, Rossio 0.127 → 0.125,
Baixa 0.110 → 0.111, Ribeira 0.194 → 0.194. These queries cover depth
submission and rasterization of the three maps in the native fixture.
Integrated renderer CPU submission, fragment-filter GPU cost and moving
crowd timing were outside that measurement. The aerial mask bytes match
HEAD at Baixa and Ribeira over the full frame. Ground pixels with at
least half occlusion are 8,568 of 96,743 and 71,729 of 474,353 respectively.
The High range is 520 m in both, with identical farther maps.
Above 22 m the street view uses the second map sooner, so geometry at
22–40 m uses its coarser texels. The switch between street and ordinary
fits happens at the 4 m height gate. The centimetre target applies to
the tested lens; a wider view needs a wider fit.

The regression harness also replays the Rossio building geometry and
renders an isolated W213-derived near-walker mesh at 4 m, using the
Rossio camera and sun with a flat receiver. At the edge of the visible
shoe silhouette the first ground sample is in full shadow in both
versions, with a measured gap of 0 mm at a 2 mm world probe spacing.
The fixture uses the authored mesh at rest. The game capture is needed
to assess animated feet, population, props, infill and main-pass shading.
The existing 8° block and Lisbon sun tests cover low-angle building
bias and long shadows. The native street probe uses the tile builders
and the production shader patch with an isolated visibility output,
without the full game material and post chain.

### Reproduction

```powershell
node --test --test-concurrency=1 client/render/street-shadows.test.js "test/render/*.js"
node client/render/shadow-profile.mjs --street
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The focused Render run passed 45 tests in 54.26 s on Node 24.19.0.
The three new tests exercise split order, overlap containment, snapped
corner coverage, the 5 m High limit at 67°, the ground-height gate and
the world-grid phase after rebasing.
The native street profile passed against the pinned baseline. The repeat
reproduced the edge metrics and aerial mask checks. Its six site p95
deltas ranged from −0.007 to −0.001 ms.

The requested serial repository run reported **2,328 passed, 29 failed
and 2 skipped** (2,359 total, 672.78 s) on the shared working tree.
Its failures are grouped below by the diagnostic printed in the run.

| Failures | Diagnostic |
|---|---|
| Ground Glória frontage | `assert.ok(maxFront <= 0.05 && minRear >= 0.39)` evaluated to false. |
| Landscape High terrain snow | ANGLE reported undeclared `lsDetailPhase` and `lsDetailMap`, no matching `textureGrad` or `groundSettledSurface` overload, and associated field and type errors. |
| Life `plaza-crowd.test.js`, `walker-lod.test.js`; Ocean `coast-vector.test.js`, `depth.test.js`, `horizon.test.js`, `index.js`, `lakes.test.js`, `river-reaches.test.js` | Node reported `test failed` at file scope. The Ocean import diagnostic was `SyntaxError: The requested module './regions.js' does not provide an export named 'HARBOUR_WATER_IDS'`. |
| Ocean vector banks and render beds for Lagoa Azul, Lagoa Verde, Fogo, Furnas, Alqueva, Castelo do Bode and Régua, plus Fogo's single-plane check | `ReferenceError: waterProfileForFeature is not defined` in `isReplacedLake`, from ground-water and inland-shore calls. |
| Ocean straight-coast foam and the storm streaks and whitecaps probes | The shader-smoke child failed to import `HARBOUR_WATER_IDS` from `./regions.js`. |
| Prepared lake worker payload | `AssertionError: 'error' !== 'tile'`. |
| Render v8 golden replay | The child profile failed before rendering with `ReferenceError: waterProfileForFeature is not defined` from `client/ocean/lake-mesh.js` through `client/ground/inland-shore.js`. |

After the Ocean modules changed in the shared tree, the eight file-scope
Life and Ocean failures were replayed and passed all 108 tests. The
focused Render rerun, including the golden replay and the three new tests,
passed 45 of 45 in 113.10 s. The repository suite totals above are from the
single requested full run.

### Integration requests

Capture the following on High, using v10 tiles, FOV 67 and 1280 × 720.
For Rossio, check attachment at the feet of moving W213 walkers and
sun-facing building surfaces for acne. At Moura, compare the calçada
edge against the archived review. The street heights are metres ASL
from the v10 probe. This worker launched no browser.

```json
[
  {"name":"moura-eye","lat":38.140397,"lon":-7.450468,"h":183.622,"yaw":3.138,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"castelo-de-vide-eye","lat":39.416022,"lon":-7.455811,"h":574.823,"yaw":-1.201,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"marvao-eye","lat":39.393967,"lon":-7.376857,"h":825.110,"yaw":0.647,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"rossio-crowd-close-shadows","lat":38.714,"lon":-9.1395,"h":11.804,"yaw":0,"pitch":-0.05,"time":17,"date":"2026-05-15","weather":"clear_nortada","wait":60,"mode":"fly"},
  {"name":"baixa-noon","lat":38.7098,"lon":-9.1446,"h":155,"yaw":-1.35,"pitch":-0.29,"time":12.5,"date":"2026-06-21","weather":"clear_nortada","wait":40,"mode":"fly"},
  {"name":"ribeira-bridge","lat":41.1385,"lon":-8.6094,"h":90,"yaw":0.66,"pitch":-0.22,"time":20.2,"date":"2026-06-21","weather":"clear_nortada","wait":40,"mode":"fly"}
]
```

### Enum requests

None.


## Wave 30 (W246)

Program preparation now visits every present `LOD.levels[i].object`,
including hidden level roots. Visibility still applies below those
roots and to non-level children such as suppressed sea. Preparation
shares entries by shader signature, render pass and geometry flags.
The per-material lookup avoids serializing the same signature for each
mesh. The per-object draw memo is populated when the object reaches the
gate. Each queued entry is submitted once per compiler epoch.

Three r170 emits `childadded` when `LOD.addLevel` attaches a level. The
compiler observes those events on LOD roots and on their level roots.
The latter handles W245's empty slots, which receive a complete subtree
after the model mounts. World insertions capture the current pass and
other callers reuse their prepared pass. A level builder finalizes
material hooks before attaching its subtree, as W245 does. The compiler
does no per-frame scan and starts no geometry build of its own.
[Three r170 Object3D](https://github.com/mrdoob/three.js/blob/r170/src/core/Object3D.js).
[Three r170 LOD](https://github.com/mrdoob/three.js/blob/r170/src/objects/LOD.js).

### Interfaces

`createProgramCompiler(ctx, { schedule?, warn? } = {})` keeps the
existing compiler interface. `prepare(root, compilePass)` and
`prepareWorld(root)` still return a promise while programs collected
during that call are queued or linking, and `undefined` when ready.
Late insertions participate in the existing `pending` count. An
already-returned preparation promise only covers its own snapshot.
`pass(scene, camera, linear, suppressShadow?)`,
`accepts(object, geometry, material, compilePass)` and `close()`
retain their signatures.

### Prepare budget

Run `node test/render/prepare-budget.mjs ae94f48`. Node builds High
v10 tile payloads and instantiates the Pena LOD in the headless geometry
adapter. All Pena levels are materialized for the test. Each pair uses
the same scene and material identities on both sides, with new object
graphs in 31 alternating batches of 120 staging calls per version.
Times measure CPU wall time in synchronous `prepare`, including
deduplicating and queueing. The renderer double excludes driver link
latency and the first visible-draw lookup. Figures are under shared
desktop load.

| High v10 fixture | Baseline p50 / p95 (µs/tile) | W246 p50 / p95 (µs/tile) | Paired median ratio | First-tile program keys |
|---|---:|---:|---:|---:|
| Baixa | 137.92 / 340.92 | 9.99 / 87.42 | 0.077 | 44 → 44 |
| Ribeira | 106.38 / 679.21 | 8.55 / 18.50 | 0.075 | 37 → 37 |
| Pena, Far visible at staging | 172.58 / 777.71 | 27.86 / 98.96 | 0.178 | 28 → 28 |
| Pena, Near visible at staging | 184.16 / 398.51 | 27.08 / 110.85 | 0.142 | 28 → 28 |

The final harness replay used `git show` and a temporary Node loader
hook for the baseline. Its paired median ratios were 0.074, 0.085,
0.184 and 0.134 in table order. Candidate p50/p95 times in µs/tile were
6.23/11.29, 5.56/12.46, 16.95/42.26 and 17.10/42.54. The four key
counts matched the original measurements.

### Terrain sampler design

`gnd.terrain.painted` uses **16 → 16** fragment texture units.
The ground and landscape audits each pin four cascade samplers, and
the ground audit pins the resulting per-material totals. Validating a
new binding requires changes to those tests outside this scope. The
existing native shadow and pixel fixtures keep their original binding.

A packed RGBA8 atlas can preserve the original normalized depth and
reuse the existing per-cascade projection and bias. Copy the original
maps with nearest filtering into integer-aligned rectangles after each
shadow pass. High can fit its 2048² map and two 1024² maps in a
3072 × 2048 atlas. Ultra can fit its three 2048² maps and 1024² map in
4096 × 4096. Convert each PCF tap to its original map's texel coordinate,
clamp there to reproduce the standalone texture's edge behavior, and
fetch that texel within the atlas rectangle. Keep the four- and
nine-tap weights and packed-depth comparisons. This design targets
**16 → 13** fragment units. It adds a GPU copy and atlas storage, whose
cost and exact output require measurement. Three r170 currently
allocates, binds and clears each shadow target in its shadow pass.
[Three r170 WebGLShadowMap](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLShadowMap.js).

### Camera replay

Use the two Pena poses in one High fly session, letting the initial tile
stage, then moving along the bearing in both directions. The anchor
tile is `0/0/-214/-190` at 481.50 m ASL. Far and Near distances from
the anchor are 1,069 m and 291 m, across the High split distances of
950 m and 350 m. The High tile selector includes the owner L0 tile
at both poses. The Alfama street is 23.907 m on the v10 ground triangle
at the exact coordinates, giving 25.607 m at eye height.

```json
[
  {"name":"pena-far","lat":38.78367386,"lon":-9.37940873,"h":620,"yaw":1.1233,"pitch":-0.11226,"time":13,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"pena-near","lat":38.78662690,"lon":-9.38755305,"h":559,"yaw":1.1233,"pitch":-0.20597,"time":13,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"alfama-sao-miguel-08h","lat":38.711527,"lon":-9.129171,"h":25.607,"yaw":-0.962,"pitch":0.02,"time":8,"wait":60,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

A ray from the Alfama eye position towards the 08:00 sun (18.50°
elevation, 74.34° azimuth) meets baked building 1297779339 at 5.05 m.
Its eaves are at 32.12 m ASL and the ray meets the wall at 27.21 m ASL.

### Verification

```powershell
node --test --test-concurrency=1 client/render/street-shadows.test.js "test/render/*.js" test/engine/program-gate.test.js test/ground/sampler-budget.test.js test/landscape/sampler-budget.test.js
node --test --test-concurrency=1 --test-name-pattern 'track the 30 ms L0 budget' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The focused suite passed 52 tests in 157.47 s, including the program
gate, the program audit, both sampler budgets, the native terrain
pixel readback and the native shadow probes. The final compiler run
passed five tests in 0.64 s. The regression renders both Near and Far
through the engine gate. It records zero gated draws on the first
Far frame, one compile entry per distinct key, and zero entries for
independently hidden meshes. The second fixture covers level insertion
and insertion into an initially empty level root, with zero gated
draws after the queued link settles. Both fixtures failed against
`ae94f48`, which prepared only the visible Near key and queued zero
keys for the late insertions.

Each isolated waterfront run passed six checks (five sites and their
parent), in 214.47 s and 242.21 s. The tables use the paired wall p50
and pooled thread CPU ratios against W181. Each site measured 396 first
builds per variant under desktop load.

| Site | Run 1 wall / CPU | Run 2 wall / CPU |
|---|---:|---:|
| Ribeira | 0.949 / 0.969 | 1.040 / 1.010 |
| Ribeira das Naus | 1.033 / 1.018 | 0.983 / 1.013 |
| Cais do Sodré | 1.028 / 1.038 | 1.017 / 1.030 |
| Gaia | 0.978 / 0.962 | 0.999 / 0.968 |
| Aveiro | 1.060 / 1.004 | 1.016 / 1.058 |

The full serial run restarted after the host interrupted the first
attempt. On the shared working tree at `0b62b72` with Node 24.19.0,
it finished in 2,153.94 s with **2,583 passed, 2 failed and 2 skipped**
(2,587 total). The Render LOD regressions, program gate, program audit,
sampler budgets, native shadow readbacks, waterfront and Cabo Girão
budgets passed. Both failures were in Landmark survey coverage.
`test/landmarks/placement-audit.test.js` found 647 controls for 649
registrations, and `test/landmarks/survey-generation.test.js` named
the two missing controls listed below. Both skips were for unavailable
raw Copernicus TIFFs.

### Integration requests

- Replay the Pena transition and the Alfama shadow camera in the
  integrated client. The Node gate fixtures cover colour draws.
  Driver linking latency and first-use depth-pass behavior need
  integrated profiling. A level created by `LOD.update()` in the
  same frame that selects it can still wait if it introduces a key
  the driver has never linked. W245's idle build queues that work
  as soon as the slot fills. If an on-demand switch must also be
  seamless for a cold key, have the LOD owner retain its last ready
  level while the new program finishes.
- For the atlas, coordinate the Render change with
  `test/ground/sampler-budget.test.js` and
  `test/landscape/sampler-budget.test.js`. Require identical cascade
  mask and colour readbacks, including slice overlaps and map edges,
  at all presets. Measure the extra copy on the integrated GPU.
- Reconcile the placement fixture with the Sul registry during
  landmark integration. The working tree has 649 registry entries
  and 647 surveyed origins. The missing controls are
  `forte-de-santo-alberto-do-pessegueiro` and
  `forte-de-nossa-senhora-da-queimada`.

### Enum requests

None.

## Street realism

### Recessed windows

Render registers the fragment-only hook for `bld.facade` before cascaded shadow registration and program warming. The hook uses the existing aperture, measured bay dimensions, material normal and solar bindings. The 12–25 cm recess projects the view ray to a second plane for the sash and glass. The visible returns shade separately at the jamb, head and sill. A ray toward the sun masks the direct light behind the lintel. A deeper projection supplies a muted interior and curtain band. Angle-dependent sky reflection is analytic. Geometry, draw count, textures and sampler bindings stay the same. The maps-off shader activates the two existing solar uniforms, which are already present in the facade's JavaScript bindings.

The metric effect fades between 36 and 58 m and falls off earlier when the aperture is too small on screen. The far and curtain-wall batches retain their original code. The hook preserves existing physical reveals and specialised openings. The material-key registration is entirely in Render.

### Contact shadows

Medium and High already enabled SSAO at eight and twelve taps. The previous 2.8 m kernel distributed the same samples over a larger footprint, then the resolve used a 0.58 AO multiplier and suppressed up to 75% of the result on bright surfaces before display. The tuned kernel concentrates the same taps within 2 m. The resolve gives bright diffuse surfaces more contact contrast while attenuating high emissive values. Bilateral depth weights reject dissimilar neighbours and sky pixels bypass the resolve. The target sizes, pass count, sampler count and directional contact shadow toggle carry forward.

Paired native ANGLE/D3D11 on RTX 5080, 60 GPU queries per pass. The fixture measures relative darkening in the resolved linear image.

| Preset | Wall base | Inside corner | Beside post under canopy | SSAO p95, ms | Resolve p95, ms |
|---|---:|---:|---:|---:|---:|
| Medium | 9.75% to 19.69% | 19.88% to 46.03% | 9.53% to 12.42% | 0.029 to 0.030 | 0.006 to 0.006 |
| High | 9.27% to 19.06% | 20.19% to 46.27% | 8.38% to 11.56% | 0.044 to 0.043 | 0.008 to 0.010 |

Open pavement, the sky control and all 15 grazing-plane probes had zero measured darkening for both presets. Reproduce with `node test/render/street-realism-ao.mjs HEAD` against the pre-change HEAD.

### Street proof and GPU cost

Two attempts to run the isolated street capture tool on v11 stopped at its Windows process-discovery check. Access to Win32_Process was denied. The reproducible commands are `node test/render/street-realism-capture.mjs before` and `node test/render/street-realism-capture.mjs after`. Run each against the corresponding source version. The browser was never started and no profile remained.

The [six paired native replays](../../test/render/street-realism/angle/) use the specified r43, r44 and r45 absolute camera poses, live v10 worker buildings and the same facade material, geometry and sun on each side. The views show baseline on the left and the window patch on the right. The native harness simplifies ground and sky and measures the SSAO separately. Reproduce with `node --max-old-space-size=4096 test/render/street-realism-angle.mjs`.

| View | Changed facade pixels | Draws both | GPU median before / after, ms | GPU p95 before / after, ms |
|---|---:|---:|---:|---:|
| Amadora | 49429 | 54 | 0.8067 / 0.8141 | 2.3547 / 2.5357 |
| Odivelas | 60603 | 54 | 0.8440 / 0.8501 | 1.8841 / 3.0628 |
| Viseu | 26585 | 46 | 0.6666 / 0.6752 | 1.3928 / 2.4612 |
| Beja | 29677 | 46 | 0.4221 / 0.4241 | 0.7841 / 0.8148 |
| Leiria | 39466 | 33 | 0.3666 / 0.3684 | 1.2848 / 0.7265 |
| Braga | 32909 | 67 | 0.4976 / 0.5025 | 0.7493 / 1.1701 |

All differences were confined to the facade surface. Each side used 120 interleaved timer queries at 1280 × 720. Median increases ranged from 0.0018 to 0.0086 ms. The measured p95 increase was as large as 1.1787 ms, with substantial variability even between baseline runs on the shared machine. Native link times for the facade were 61.2 s before and 84.6 s after in the final run. These figures are for the isolated replay and do not establish end-to-end client frame time or warm-up time.

### Validation

The ten focused test files ran separately with 51 passes and zero failures. Render coverage included the window-depth and occlusion fixtures, the program audit, program LOD, shadow, exposure and night lighting tests and the render index. Ground sampler and GLSL assembly checks passed. Native ANGLE linked both generated window variants in the targeted test. The complete suite and the dense and waterfront benchmarks were excluded.

### Round 2

Window lighting runs after the existing facade generator. The generator supplies the metre rectangle, aperture coverage, panel seed and reveal colour. Every compatible material instance reuses the same extension and program key for its existing material configuration. The lighting code has one coverage and distance gate. It keeps existing frame patterns and computes separate head, jamb and sill bands with analytic masks. The 12–25 cm recess projects the incoming sunlight onto the sash. A darker interior, seeded blind band and oblique glass reflection share the existing glaze mask. The effect fades from 60 to 90 m. Samplers, uniform bindings, meshes and draw counts remain unchanged. Dedicated physical returns and specialised openings retain their existing treatment.

The AO disk has four inner quadrant taps in each tier and a single rotation per pixel. It reinforces the nearest hit within 1.5 m and caps the response. The existing bilateral resolve rejects depth discontinuities. The paired fixture uses the same taps, pass sizes and formats as before. Fixed-exposure grayscale Filmic with sRGB output gives the following changes. The wall foot sample is 0.2 m from the wall.

| Preset | Wall foot | Inside corner | SSAO p95, ms | Resolve p95, ms |
|---|---:|---:|---:|---:|
| Medium | 7.6% to 25.4% | 21.3% to 33.6% | 0.027 to 0.029 | 0.009 to 0.009 |
| High | 7.2% to 24.7% | 21.4% to 33.6% | 0.040 to 0.041 | 0.010 to 0.011 |

In linear light the Medium and High feet darkened by 51.5% and 50.2%. At 1 m the effect had already fallen to about 24% linear. It measured zero at 1.5 m, on open pavement and in the sky control. All 15 flat-plane tests per preset were unchanged. The fixed-exposure reference omits the client grade and adaptive exposure.

The [native street proof](../../test/render/street-realism/round2/) uses identical v10 worker geometry verified byte for byte. It uses the Amorosa placement from polish-w340-r18 and the Odivelas and Ramalde r43 poses. The `-100.png` panels are unscaled crops with Round 1 on the left. Street proof isolates window rendering. The contact results above use the separate ANGLE fixture.

| View | Crop pixels differing by at least 20 luminance levels | Draws both | GPU p50 R1 / R2, ms | GPU p95 R1 / R2, ms |
|---|---:|---:|---:|---:|
| Amorosa | 5030 | 58 | 0.6953 / 0.6991 | 1.0360 / 0.9337 |
| Odivelas | 13315 | 54 | 0.8476 / 0.8551 | 1.1061 / 1.1005 |
| Ramalde | 4592 | 57 | 0.6066 / 0.6098 | 0.9425 / 0.6620 |

The same-context facade links were 48.563 s and 35.898 s on ANGLE/D3D11. The second candidate link in a separate context took 55.682 s. Frame profiles used 120 interleaved timer queries per variant. No measured p95 increase exceeded 0.5 ms. Reproduce with `node --max-old-space-size=4096 test/render/street-realism-angle.mjs --round2`, `node test/render/street-realism-crops.mjs` and `node test/render/street-realism-ao.mjs --round1`. The client composite was not measured in Round 2.

29 targeted tests passed across the window-depth and occlusion fixtures, render index and program audit, and Ground GLSL and sampler budgets. The facade linked in both material-map configurations. No complete suite, dense or waterfront benchmark, browser capture, rebake or commit.

### Round 3

The architect v10 image exposed grain on the white facade and the shop band. The old 2×2 depth-aware resolve interpolated the full-resolution image from the raw AO samples without smoothing the AO buffer. The new pass filters 13 symmetric taps at the AO resolution. It compares decoded view normals, view-space tangent planes and metre separation. Sky pixels and geometric edges have separate support. The reconstruction reduces false seeds at unstable depth gradients, while a tangent-cone bias and corroboration suppress shallow trim and isolated high hits. The High and Medium AO sample counts and 1.5 m radius carry forward. Contact-only rendering retains its original path.

The paired ANGLE scene includes an independent flat wall patch and shallow projecting trim. The 2 px high-frequency RMS on the trim wall fell from 2.52% to 0.35% at Medium and from 2.58% to 0.41% at High. The independent wall patch, open ground and sky each measured 0% darkening. The Medium and High Filmic corner samples were 27.8% and 32.3%. The 0.2 m wall-foot samples moved from 25.4% to 13.4% and from 24.7% to 18.8%. This lower foot contrast traded some of the previous spread for cleaner wall surfaces. The added filter cost 0.005 / 0.008 ms at Medium and 0.010 / 0.011 ms at High (median / p95, 60 RTX 5080 timer queries per pass).

The reference Amorosa and white Odivelas crops have the same r43 pose at 38.793542085, -9.177909135 and 55.196322 m absolute altitude. The native v10 worker replay material probes returned surface 32 (`bld.facade`) at the painted wall and selected panes, and 192 (`bld.detail`) on a separate balcony detail. The facade uses the metric procedural aperture inside `bldFacade`. Round 2 excluded glazed balcony enclosures from the window hook. These rectangular enclosures now use the same reveal shader, with wider stone returns derived from the surrounding paint and a more visible lintel shadow. The directional mask retains the original metric depth and sun angle. In indirect light the head also shields the upper sky. The native window comparison changed 101286 pixels on the facade only with 54 draws and identical geometry. Its paired p95 was 2.0057 ms before and 1.5820 ms after. Link times in the same context were 36.005 / 39.242 s, with a separate final link at 35.436 s.

The mandatory isolated browser launcher rejected both v10 capture attempts during Windows process discovery. Win32_Process returned access denied before Chromium started. The real-client result remains unverified. The [native 100% window crops](../../test/render/street-realism/round3-native/) compare Round 2 on the left and Round 3 on the right. They isolate window shading, while the separate native fixture verifies the AO filter. Reproduce with `node test/render/street-realism-ao.mjs --round2`, `node --max-old-space-size=4096 test/render/street-realism-angle.mjs --round3` and `node test/render/street-realism-crops.mjs --round3`. In an authorised Windows session, `node test/render/street-realism-capture.mjs round3-after` uses the real v10 client, records facade material and program probes and exports two 100% crops from that shared camera.

The six focused Render and Ground test files passed 29 checks, including the native facade links, wall-grain regression, sampler budgets and GLSL assembly. Full-suite and dense performance runs were excluded.

## Looks (colour grade override)

`looks.js` defines `NEUTRAL_LOOK`, a `LOOKS` preset table (`current`, `golden`, `soft-glow`, `cinematic`, `postcard`, `blue-hour`) and `resolveLook(nameOrObject)`, which returns a full, clamped look; unknown preset names throw `RangeError` and unknown object keys are ignored. `RenderPipeline.look` feeds the bloom prefilter (daytime threshold only, the night lamp path is untouched), the bloom upsample mix (radius), the bloom strength, exposure EV and new `uLook*` display uniforms: white balance before the tone map, then contrast (pivot 0.45 in gamma 2.2), saturation, lift, luminance-neutral split toning and an optional vignette override after it. Every term is guarded and an exact no-op at its neutral value, so the `current` look renders as before. Use `window.__game.setLook('golden')`, `?look=golden`, or `services.render.setLook/getLook`. Look values are not part of the quality presets. Tests: `test/render/looks.test.js` (string checks only; no GPU capture).

### Looks: world-lighting fields

`NEUTRAL_LOOK` also carries four world-lighting fields, clamped by `resolveLook` and applied by the sky, not by the post pipeline: `ibl` (0..2, neutral 0, scales `scene.environmentIntensity`), `fillScale` (0..2, neutral 1, multiplies the hemisphere fill), `fogScale` (0..4, neutral 1, multiplies the FogExp2 density and `uFogDensity`) and `fogSunTint` (0..1, neutral 0, mixes the fog/horizon colour toward the sun colour, weighted by sun strength so night stays blue). Presets form a ladder defined by spreading shared objects: `aaa-grade` (grade only), `aaa-sky` (+ IBL, reduced fill, cool shadow tint), `aaa-atmos` (+ denser sun-tinted fog, lift), `forza-golden` (+ warmer highlights). `window.__game.setLook` and `?look=` resolve the look once and forward it to `services.render.setLook` and to `sky.setLook(look, renderer)` (the fallback sky from `client/engine/sky.js`, plus `services.sky.setLook` if the sky plugin ever implements it). Caveat: the production sky is `client/sky/plugin.js`, which owns its own hemisphere light, fog and dome and does not implement `setLook` yet, so only the post-grade half takes effect when that plugin is loaded. See `client/engine/NOTES.md` for the IBL build details.

### Looks: gloss and specular (material override)

`NEUTRAL_LOOK` also carries `gloss` (0..1, neutral 0) and `specular` (0..3, neutral 1), applied by `client/render/gloss.js` (created in the render plugin `init`, updated by `service.setLook`). No material module is touched. `patchShaderChunks` appends to two r170 chunks at startup, before any program compiles: `uniform float uLookGloss; uniform float uLookSpecDelta;` at the end of `lights_physical_pars_fragment`, and at the end of `lights_physical_fragment` (after `material.roughness` and `material.specularColor` are final, so after every module's own roughnessFactor/glazing/facade-map logic) `if (uLookGloss > 0.0) material.roughness = max(material.roughness * (1.0 - 0.6 * uLookGloss), 0.12);` and `if (uLookSpecDelta != 0.0) material.specularColor *= max(1.0 + uLookSpecDelta, 0.0);`. `specularColor` feeds both the direct GGX lobe (sun and lights) and the indirect/IBL specular, so one factor scales both. Neutral is 0 in both uniforms on purpose: a program that declares them but whose material never got the uniform object reads GLSL's default 0 and renders exactly as before; three's `WebGLUniforms.seqWithValue` skips uniforms missing from the material's uniform map. The two shared uniform objects reach programs by (1) a `Material.prototype.onBeforeCompile` fallback for materials with no own hook, and (2) `gloss.patchMaterial`, called from the plugin's `prepareSurface` (so both `registerMaterial` and `onTileAdded`), which wraps an own `onBeforeCompile` and keeps its program cache key (`original key + ':look-gloss'`, `needsUpdate = true`). Presets `glossy` (`aaa-atmos` + gloss 0.55, specular 1.6) and `glossy-golden` (`forza-golden` + gloss 0.5, specular 1.8, exposureEV -0.15). Caveats: the chunk change alters source for every physical program (one-time recompile, no new variants: the guards are runtime branches on uniforms, not defines); materials with their own `onBeforeCompile` that never pass through `prepareSurface`, and `ShaderMaterial`s that bypass the chunks, do not receive gloss; unverified on a real GPU. Tests: `test/render/gloss.test.js` and `test/render/looks.test.js`.

### Gloss: facades, glass and vegetation (follow-up)

- Facades, roofs and `bld.detail` all set `roughnessFactor` in or before `roughnessmap_fragment`, so the global
  `lights_physical_fragment` override already sees their final roughness. The facade material also gets one extra,
  `#ifdef LOOK_GLOSS`-guarded hook (`glossGlazingGLSL('bld.glazing')`, injected right after `lights_physical_fragment`
  in `client/buildings/materials.js`): roughness mixes toward 0.04 and specularColor grows up to 2.5x by
  `glazing * gloss`, so window glass mirrors the sky environment. Exact no-op at gloss 0.
- Vegetation opts out with `material.userData.lookGloss = false` (crown material, landscape scatter/scrub, grass
  ground surface, terrain). `gloss.patchMaterial` then wraps those materials (even without their own
  `onBeforeCompile`) and gives them private zero uniforms; cache key suffix `:look-gloss-off`. The flag must be set
  before the material is attached to the scene.
- Water (`ShaderMaterial`) and Lambert greenery never use `lights_physical_fragment` and are unaffected.

## Wide-scale ambient obscurance (2026-12-17)

The contact SSAO has a 1.5 m radius and stops at 145 m, so street canyons, courtyards, eaves and the gaps between blocks received no occlusion and the city read flat from street and aerial views. High and Ultra now add a second, wide term. Low has AO off and Medium keeps its previous programs and draws: `OCCLUSION`, `BLUR_OCCLUSION` and `APPLY_OCCLUSION` are byte-identical (the file text outside the new section hashes to the pre-change value), Low and Medium compile and run none of the new programs (`wideAoScale` is 0 there, and `warmPrograms` skips them). The contact AO, the contact shadows and their resolve are untouched.

**Passes** (all in `RenderPipeline.occlusion`, after the contact resolve):

1. `WIDE_OCCLUSION` runs at `wideAoScale` of the render size (High 0.35, Ultra 0.40; contact AO is 0.5 / 0.67). It reconstructs a view normal with the same affine-depth tangent test as the contact pass, then does a horizon search in `wideAoDirections` slices (High 2, Ultra 3) with `wideAoSteps` (4) taps per side. Each tap is rejected beyond the world radius, otherwise its elevation above the tangent plane (minus a 0.14 sine bias and 2.5 depth-buffer quanta) is weighted by a falloff that is 1 out to 0.7 R and reaches 0 at R. Per side the visibility term is `h * (0.4 + 0.6 h)` with `h` the normalised horizon sine. The screen footprint is capped at 0.16 of the screen so near pixels keep a finite search. The pattern is a fixed interleaved-gradient rotation plus an R2 step jitter, with no frame index, so High (SMAA) is stable; Ultra TAA integrates the residual.
2. `WIDE_BLUR_OCCLUSION` is a separable 9-tap depth-aware blur, run twice. Taps are weighted by view-distance gap against a tolerance that grows with the local surface gradient (grazing ground has large per-pixel depth steps), so floors and walls blend across creases but silhouettes do not.
3. `APPLY_WIDE_OCCLUSION` upsamples with the same depth test and multiplies the colour: `color * (1 - w)`. Applied after the contact resolve this is exactly `1 - (1 - contact)(1 - wide)`.

**Constants.** World radius `clamp(distance * 0.035, 3 m, 30 m)` (`WIDE_AO` and `wideAoRadius` in `settings.js`, compiled into the shaders from the same object). Fade: 1 up to 0.6 of the range, smoothstep to 0 at the range (`wideAoFade`); range 900 m on High, 1500 m on Ultra. Sky pixels are untouched. Strength: `w = 0.65 * (1 - exp(-1.6 * ao * aoStrength)) * fade * diffuseWeight`, where `diffuseWeight` removes up to 45% for bright sunlit pixels (there is no separate ambient buffer, so the multiply also hits direct light; this keeps sun-lit facades from going muddy). The exponential saturates instead of clipping, which avoids hard black halos; the ceiling is 0.65 per term.

**Channels and targets.** The existing `occlusion` target is full (red contact AO, green contact shadow, blue/alpha octahedral normal), so wide AO has its own RGBA8 targets `wideOcclusion` and `wideOcclusionBlur` (red channel used) plus the `applyWideOcclusion` output in the other composite buffer. The three draws are measured inside the existing 'Occlusion filter' (raw and blur) and 'Occlusion resolve' (apply) labels. No new label was added because the render tests pin the Ultra pass list; adding a 'Wide AO' label is a one-line change plus that test's list.

**Look field.** `aoStrength` (neutral 1, range 0..2.5) scales only the wide term and is read from `pipeline.look` each frame; 0 skips the three draws entirely. `glossy` and `glossy-golden` set 1.4.

**Depth modes.** The shaders use the same linear-depth reconstruction as the contact pass. When the renderer uses a logarithmic depth buffer, `render` already skips every depth effect (and `warmPrograms` skips these programs), so the wide term is skipped as well. Orthographic cameras skip it (the radius law is distance based). At the default near 0.1 / far 125,000 the 24-bit depth step is about 0.6 m at 1000 m, so the bias grows with `distance^2 * 6e-8 / near` and the fade starts at 0.6 of the range.

**Budget** (estimate from sample counts at 2560 x 1440, not measured): High about 0.7 to 0.9 ms, Ultra about 1.0 to 1.3 ms over the previous occlusion cost. The heaviest piece is the full-resolution resolve (about 15 fetches per pixel including a five-tap surface gradient); if the budget is exceeded, drop `wideAoScale` first, then the blur width. `occlusion-profile.mjs` and `AngleOcclusion.cs` were not changed or run: they time only the three contact programs; adding the wide programs needs the native harness to learn new pair names.

**Verification status.** Unit tests cover preset gating, shader identity for Low/Medium, the radius and fade laws and the look field. The GLSL has not been compiled or looked at on a GPU in this change; tune `0.65`, `1.6`, the 0.14 bias and the 0.7 R falloff from captures. The old `glossy` look test pins every non-gloss field to its `aaa-atmos` value and must learn that `aoStrength` differs.

## Screen-space reflections and High TAA (phase A+B of the AAA stack)

**High is now TAA.** `PRESETS.high.aa` is `'TAA'` (Ultra already was); `smaaSteps` stays so toggling the `aa` pass still falls back to SMAA, exactly as on Ultra. `warmPrograms()` keys the canvas display program on `preset.aa === 'TAA'`, so High now warms the canvas variant only (Ultra's behaviour). TAA softens, so High `sharpen` went 0.06 -> 0.09, i.e. just above Ultra's 0.08, since the temporal resolve (0.91 history weight) removes more high-frequency detail than SMAA does and High has the lower baseline. This is the brief's ~0.09 starting point, not a tuned value; re-check it against a capture.

**Reflectance in the scene alpha.** The HDR scene target is RGBA16F. `gloss.js` appends a fragment to the `opaque_fragment` chunk that writes `alpha = 1 - uSsrOn * (1 - smoothstep(0.06, 0.55, material.roughness))` (`SSR_ROUGHNESS` in settings.js), guarded by `OPAQUE && STANDARD && LOOK_GLOSS && !USE_TRANSMISSION`. It runs after every module's own hook and after the gloss/glazing overrides, so `r` follows the FINAL roughness (facade glazing, polished stone, wet paving, car paint). Everything that does not write it (custom ShaderMaterials, Lambert/Basic, transparent and transmissive materials) stays at alpha 1, i.e. r = 0. Vegetation and terrain (`userData.lookGloss === false`) get a private `uSsrOn` of 0. `uSsrOn` is the shared uniform object `pipeline.reflectance`: the pipeline sets it to 1 only while it draws the scene for a frame that runs the reflections pass and back to 0 in a `finally`, so Low/Medium, the direct fallback render, photo captures and failed frames keep alpha exactly 1.0 (the only change to their programs is one extra uniform and a multiply by zero). No pass read the scene alpha before: occlusion resolve writes alpha 1, TAA writes `log2(1 + distance)` into the history alpha and reads RGB only, everything else reads `.rgb`. The renderer clear alpha is 1 (`alpha` is not requested in main.js). The reflection passes read the scene target directly (not the occlusion output, which overwrites alpha with 1).

**Reflections pass** (`REFLECTIONS`, half resolution, program `reflections`; timer label `Reflections` covers march and composite). Per pixel: skip depth 1 and r < 0.02 and anything beyond 3 x `ssrDistance`; view position from depth (same `positionAt` helper as SSAO); normal from the smaller one-sided depth difference per axis; reflect the view ray; clip the segment to the near plane and to the viewport; march `ssrSteps` perspective-correct steps (interpolating position/w and 1/w linearly in screen space) with a power-1.5 step distribution, a per-pixel interleaved-gradient jitter that also moves per frame (`uFrame`); a hit is a crossing (previous sample in front of the surface, this one behind it by at most the depth covered in the step plus a distance-scaled slack); a depth sample in the plane of the reflecting pixel is not a hit; 8 binary refinement steps (the brief said 5; the hit position was visibly quantised in blocks), after which the residual gap must be within a tolerance that includes the unresolved interval. Live-client fix (2026-12-17): the first version clipped the screen segment with the wrong edge distance for rays heading toward the left/bottom edge, which made 90% of rays exit with zero steps (Reflections cost 0.05 ms, 0.006% non-zero); with that fixed, thin-step capping rejected most real crossings, hence the crossing rule. Measured after: 8.4% / 14.4% non-zero half-res texels (Nacoes / Chiado), Reflections 0.09-0.11 ms GPU at 2560x1440 High. After a hit: the history texture (previous frame's TAA output, scene-linear HDR, before exposure and tonemap) is read at the hit reprojected with `previousViewProjection` and accepted only with the same off-screen and log-depth plausibility test TAA uses; otherwise the current frame's unresolved colour at the hit is used (a disocclusion falls back instead of producing a hole). Confidence fades at the screen edge (8%), for rays heading back to the camera (r.z 0.15..0.55), with grazing depth normals (facing 0.012..0.08), with hit distance (0.55..1 of range), with the pixel's distance (1..3 x range), for back-facing hits (`dot(Nhit, R)`) and for coplanar hits. Output is `(hit - env) * confidence * fresnel * r * uStrength` (signed; half float), fresnel is Schlick with F0 = 0.04, `uStrength` is `look.reflection`. The hit colour is capped at `4 * luminance(env) + 1.5` against fireflies. A miss writes 0 and costs nothing visually.

**Environment term.** `scene.environment` is the sky's PMREM render target texture (cube-UV, `texture.image.height` 1024 for the sky's 256 px cube). The shader includes three's `cube_uv_reflection_fragment` chunk and calls `textureCubeUV(tEnvironment, world, roughness)` at the world-space reflected direction (`mat3(camera.matrixWorld)` then `scene.environmentRotation` when set), times `scene.environmentIntensity` (`look.ibl`). The roughness is approximated from `r` (`0.06 + 0.49 * (1 - r)`) because only `r` is stored. The three `CUBEUV_*` defines are computed from the texture height the way `WebGLProgram` does (`cubeUvDefines` in settings.js: maxMip = log2(h) - 2, texel height 1/h, texel width 1/(3 * max(2^maxMip, 112))). The material is created with the defines for the default 1024 height so the program compiles and warms before the sky has built an environment (`uHasEnvironment` false: env = 0); only a different environment size flips `needsUpdate`. A non-cube-UV environment is ignored.

**Composite** (`APPLY_REFLECTIONS`, full resolution): depth-aware bilinear upsample of the half-resolution result that also weights by reflectance similarity (a window does not smear onto the wall around it), added to the colour after occlusion and before TAA. Order: scene -> occlusion -> reflections -> TAA -> shafts -> exposure -> DOF -> bloom -> display. The pass is skipped without valid TAA history (first frame, after `resetHistory`, aa pass off), with logarithmic depth, with orthographic cameras, when the `reflections` pass is toggled off (which also resets history) and when `look.reflection` is 0. Programs are warmed for High/Ultra only.

**Look field.** `reflection` (neutral 1, range 0..3) multiplies the final SSR weight; `forza` sets 1.6, no other preset sets it.

**Verification status.** Unit tests cover presets, pass registration, look field, chunk patch gating and opt-out, shader contract strings, cube-UV defines, pass order, history gating, reflectance uniform lifecycle and warm-up. The two programs were compiled and linked with the native ANGLE D3D11 backend (NVIDIA RTX 5080) with a stand-in for three's `textureCubeUV`; the real chunk, the chunk patch inside three's full physical shader, the reprojection and all visual behaviour have not been run. Cost is unmeasured: the budget (about 0.8 ms High, 1.2 ms Ultra at 2560x1440) must be checked under `?profile=1` (`Reflections`). If it is exceeded, lower `ssrScale` or `ssrSteps` first. Known approximations: no roughness-dependent blur (only the TAA integrates the jitter); a single depth layer, so reflections of things hidden behind other things and off-screen content are missing (the environment keeps the material's baseline there); a custom opaque ShaderMaterial that writes alpha below 1 into the scene target would read as reflective.

## Screen-space bounce light (phase C of the AAA stack)

Shaded walls and ground opposite a sunlit surface get a warm, coloured bounce; sunlit pixels barely change. High and Ultra only (presets `giScale 0.5`, `giRays` 4 / 6, `giSteps` 8 / 10; zero on Low and Medium, which keep their programs and passes unchanged). Order: scene -> occlusion -> reflections -> **bounce** -> TAA -> shafts -> ... One timer label, `Bounce light`, covers the gather, the two blur draws and the composite. Pass name `bounce` (default on; toggling it resets TAA history). Look field `bounce` (neutral 1, range 0..3, `forza` 1.4; no other preset sets it) multiplies the final term.

**Gather** (`BOUNCE` in shaders.js, half resolution, program `bounce`). Each half-res texel traces from ONE full-res pixel of its 2x2 block; the block position rotates with `uFrame % 4`, so the TAA integrates the other three. Per pixel: view position and depth normal (the same `surfaceNormal` helper as the SSR, now in the shared `SCREEN_SPACE_COMMON` chunk together with `interleavedNoise`/`clampCoord`/`viewAt`; the `ENVIRONMENT_SAMPLE` chunk holds the cube-UV include, its uniforms and `environmentRadiance`, and both passes use them). `giRays` cosine-distributed rays (stratified: ray i takes u1 in [i, i+1) / N with a per-pixel offset and a golden-ratio rotation of phi), each marched with `giSteps` view-space points at `radius * f^1.3` (f jittered per pixel/ray/frame), radius = `clamp(distance * 0.12, 5, 30)` m. Every point is projected and compared with the depth buffer; a hit is a crossing (previous point in front, this one behind by at most `0.25 + 0.01 * depth + the depth covered in the step`) on a sample that is not in the plane of the receiving pixel (`dot(n, hit - p) > 0.05 + 0.004 * distance`). At a hit the PREVIOUS frame's TAA output is read at the hit reprojected with `previousViewProjection` (same off-screen and log-depth plausibility test as TAA and the SSR; the current frame's unresolved colour when that fails), soft-capped at `L / (1 + luma / 4)` against fireflies, and faded over the last 40% of the radius. Misses contribute 0. The mean over rays is the cosine-weighted irradiance (divided by pi).

**Albedo.** No albedo buffer exists, so `albedo = clamp(sceneColour / max(E_amb, 0.08), 0, 0.85) * sceneAlpha`, with `E_amb` = `scene.environment` (PMREM cube-UV) at the world normal at maximum roughness times `environmentIntensity` (irradiance approximation) and `sceneAlpha = 1 - reflectance` (polished glass and stone scatter less; without the factor window panes read as bright albedo and veil). In shadow this is close to the true albedo; in sun it saturates at 0.85 and the bounce is small next to the sun there. Output: `rgb = albedo * mean(L) * k`, alpha = linear view distance of the traced pixel (0 where nothing was traced).

**Denoise and composite.** The raw half-res result is noisy (4 rays per texel per frame, and the TAA clamps its history to the 3x3 neighbourhood of the current colour, so it only removes part of it). A separable nine-tap depth-aware blur (`BLUR_BOUNCE`, program `bounceBlur`, run horizontally then vertically at half resolution; edge-stopping on the distance in alpha with a tolerance that grows with the tap offset, because a ground plane at a grazing angle changes depth fast) removes the grain for about 0.05 ms. `APPLY_BOUNCE` (full resolution) then does the depth-aware 3x3 blur-upsample (weights from the stored distances, so no depth fetches for neighbours), multiplies by `look.bounce`, the distance fade (full to 250 m, zero at 600 m: `BOUNCE.fadeStart/fadeEnd`) and daylight (`1 - nightFactor`), and ADDS it to the colour before TAA. It is skipped without valid TAA history, with the `aa` pass off, with logarithmic depth, with orthographic cameras, at full night, with `look.bounce` 0 and until its three programs are compiled. Night-time city lights are out of scope. Programs are warmed for High/Ultra only.

**Calibration.** `BOUNCE` in settings.js holds `radiusScale 0.12, minRadius 5, maxRadius 30, k 1, cap 4, albedoMax 0.85`. `k = 1` is the physical value (albedo * mean radiance of cosine rays); the brief's start value 0.6 and the brief's gather radius `clamp(0.06 * d, 2, 30)` were tried first: at eye height that radius is 2 m in a street, so the bounce only appeared as a thin contact band at wall and step bases and never reached across a lane. Radius `clamp(0.12 * d, 5, 30)` reaches across a 6-10 m street and shows the intended warm wash on shaded walls; at `k = 1` and the forza weight 1.4 the base of a shaded facade next to sunlit paving gains about 16% luminance on average over a 100 px band (peak near the contact, falling off up the wall), shaded ground next to sunlit paving gains a warm band, sunlit paving, sunlit walls and the sky change by only the auto-exposure response (about -2.5%, the meter sees a slightly brighter frame).

**Verification status.** See the render test suite (`ssgi.test.js` and the pipeline tests at the end of `index.js`) for presets, pass registration, look field, shader contract strings, pass order, history gating, night fade, program warm-up and cube-UV define sync. The programs were compiled and run in the real client (ANGLE D3D11, RTX 5080) at 2560x1440 with `?profile=1`; Measured `Bounce light` GPU time at 2560x1440: High 0.33-0.48 ms (street views; 0.31 ms from 160 m up), Ultra 0.68-0.73 ms (budgets 0.9 / 1.4 ms); at night the pass is skipped and costs nothing. Known approximations: one depth layer (nothing behind occluders and no off-screen sources contribute), the history hit colour contains the previous bounce (a one-frame feedback loop whose gain is below 0.5, so it converges), no normal in the blur (a bright contact band spreads a few pixels across a perpendicular corner), albedo estimated from colour so a sunlit pixel counts as albedo 0.85, and no bounce from the sky or from beyond `maxRadius`.

## Shadowed volumetric sun light (phase D of the AAA stack)

Street-level light shafts: low sun through street canyons and between buildings lights the air, and the sides of the beams are cut by the real building shadows (the cascade shadow maps the scene was just lit with). High and Ultra only (presets `scatterScale` 0.25 / 0.5, `scatterSteps` 12 / 20, `scatterRange` 220 / 400 m; all zero on Low and Medium, which keep their programs and passes unchanged). Order: scene -> occlusion -> reflections -> bounce -> **sun scatter** -> TAA -> shafts -> ... One timer label, `Sun scatter`, covers the march and the composite. Pass name `scatter` (default on; toggling it resets TAA history). Look field `scatter` (neutral 1, range 0..4, `forza` 1.8; no other preset sets it) scales the density. The sky's own cloud shafts (`applyShafts`) are untouched; this is an additional, geometry-shadowed term.

**March** (`SUN_SCATTER` in shaders.js, program `sunScatter`). One march per texel of the low-resolution target. The texel stands for the one of its four footprint taps whose distance is closest to the footprint mean (sky counts as a long finite distance), so a silhouette texel keeps one side of the edge; the ray runs to `min(that distance, scatterRange)`. Samples sit at `z = end * u^2` with `u = (i + jitter) / steps` (dense near the camera; jitter = interleaved gradient noise per pixel and frame, so the TAA integrates it). Each sample picks a cascade by view depth against `w13SliceEnds` (constant indices, unrolled: GLSL ES 3.0 has no dynamic sampler-array indexing), transforms the view-space point with `w13ShadowFromView[i]`, compares with the packed depth (`unpackRGBAToDepth` from `<packing>`) and gets visibility 0 or 1 (no PCF; jitter + TAA smooth it). Bias `max(params.y, 0.4 * params.z)` (about one shadow texel). `w13DistantShadowFade` is applied as in the surface shader, so the low-sun softening of distant blockers matches what the surfaces show. Outside a cascade the sample counts as lit. The pipeline passes the CascadedShadows uniform values straight through (same arrays), so nothing is copied.

**Density.** `sigma(sample) = look.scatter * (SCATTER.base * exp(-|dy| / SCATTER.baseHeight) + SCATTER.fogGain * uFogDensity)` per metre, where `uFogDensity` is the scene fog density the sky plugin sets per weather (`air.fog` plus the inversion deck, times the look's `fogScale`), so fog and mist weathers (`fog_sintra` 2.7e-3, `morning_mist_douro` 1.55e-3) scatter 3 to 4 times more than the clear-air term, and a clear day (1.8e-5) adds almost nothing. `base` 0.0006 /m is a clear urban atmosphere (calibrated by eye; 0.004 was a uniform glow over the whole sky, 0.001 still too strong from 150 m), `dy` is the height difference to the camera, so the term fades above and below it. Transmittance to the camera `exp(-sigma0 * s)` uses the camera-level density. Phase: Henyey-Greenstein g = 0.6 mixed 70/30 with isotropic (`scatterPhase` in settings.js is the JS twin used by the tests). Radiance: sun colour * sun intensity (the real light, so cloud cover and the golden-hour colour already apply) * daylight (`1 - nightFactor`). Open-sky pixels take `SCATTER.skyShare` (0.3) of the term because the sky already carries its own aerial perspective (without it the sky turned pink all over).

**Composite** (`APPLY_SCATTER`, program `applyScatter`). Depth-aware bilateral upsample: the four nearest texels, weighted bilinearly and by `1 - smoothstep(0.15 + 0.02 d, 0.5 + 0.06 d, |d_pixel - d_texel|)` (d capped at 1000 m for the tolerance); when no texel matches the weights fall back to the nearest-depth texel alone, so beams stop at building edges, there is no halo on the sky and nothing leaks across a depth jump. The result is ADDED to the colour before TAA.

**Skipped** without valid TAA history, with the `aa` or `shadows` pass off or `scatter` off, with a zero look weight, when no cascade map was rendered this frame (sun below the horizon, sun off, shadows unsupported), when the sun is below 0.6 degrees, at full night, with orthographic cameras, with logarithmic depth and until both programs are compiled. Programs are warmed for High/Ultra only.

**Verification status.** Static contract in `test/render/scatter.test.js` (presets, pass, look field, density, phase normalisation, shader constants, constant cascade indices, Low/Medium carry no scatter code); pipeline order, uniforms and gating in `test/render/index.js` (the cascades are stubbed there). Run in the real client (ANGLE D3D11, RTX 5080, 2560x1440, `?profile=1`, 21 June, 20:18 local, sun 7 degrees up): Cais do Sodre station looking into the sun (shafts between the canopy columns), Baixa from 62 m and 150 m (a beam between buildings with clean silhouettes, no grain, no halo on the sky), Porto Ribeira in morning mist (strong warm haze with visible beams), midday (unchanged to the eye), night (pass skipped). `Sun scatter` GPU time: High 0.04-0.05 ms, Ultra 0.09-0.10 ms. Known approximations: binary visibility from the cascade maps only (trees, vehicles and anything that does not cast into them leave no beams), a texel marches one distance for its whole footprint, no cloud shadows in the air, and the density is homogeneous (no ground fog layer).

## Cascade time slicing and the 1440p GPU budget (High and Ultra)

Profiling at 2560x1440 (`?profile=1`, per-pass GPU timers, hide-one-group bisection in a live page) found two costs:

- **Far cascades were re-rendered every frame.** Cascade cost on Ultra was 2.7-5.6 ms, and the two far maps (145-440 m and 440-1050 m) were about 4/5 of it (turning each off alone saved about 1.7 and 2.3 ms in the aerial view). High's third map was about half of its 0.7-1.3 ms. Nothing cached the maps.
- **The HDR scene is dominated by `bld.facade` L0 tiles** (about 45 to 50 percent at High, up to 7.4 of 14.7 ms on Ultra aerial). It is geometry bound, not shader bound: 4x fewer pixels removed only 4 of 14 ms, and swapping far L0 facade tiles to the cheap far-facade material changed nothing. Ultra draws 35 L0 facade tiles (8.7 M triangles) where High draws 15 (3.9 M), because `QUALITY_LOD_DISTANCE.ultra[0]` is 1200 m against 560 m. Hiding the L0 facades beyond 700 m cut the aerial HDR scene from 19.7 to 13.2 ms in the same session. That ring lives in `client/engine/lod.js` and the facade relief budget in `client/buildings/`, outside this module.

**Change.** `PRESETS.high.shadowInterval = [1, 1, 3]` and `PRESETS.ultra.shadowInterval = [1, 1, 3, 6]` (Low and Medium have none and are unchanged). `CascadedShadows.chooseRefresh` decides per cascade whether its depth pass runs this frame; the r170 shadow stage skips the others through `shadow.autoUpdate = false` and `shadow.needsUpdate`. A skipped cascade keeps both its map and the `shadow.matrix` and bias terms of the frame that drew it, so it stays registered with the world, and the receiver shader is unchanged. A cascade is redrawn early when:

- it has no map, its radius or resolution changed, the street split toggled (cascade 1 is also always drawn in street mode), or the floating origin was rebased;
- its centre drifted more than 1 percent of its radius (`SHADOW_CACHE.driftScale`) since the cached frame, which covers camera turns and flight;
- the sun turned by more than 0.5 degrees;
- the cache is older than 100 ms (`SHADOW_CACHE.maxAgeMs`), so low frame rates redraw sooner;
- photo capture is active (`prepare(..., exact = true)`) or `resetHistory()` ran (`invalidate()`).

The first draw ages are staggered by cascade index so the far cascades do not all refresh on one frame. Dynamic casters (vehicles, crowd, animated trees) in the sliced cascades update at most every third to sixth frame (never more than 100 ms apart).

**Verification.** In one page, dt = 0 renders of the same pose and of a 120-frame camera path (24 m, 0.7 rad) differ between the old per-frame behaviour and the sliced one by at most 6 of 255 on any channel, with no pixel above 8. Cascade GPU time on a loaded machine fell from 5.1-5.6 to 1.9-2.4 ms on Ultra and from 1.7-2.0 to 0.6-1.2 ms on High. Tests: `test/render/index.js` (preset shape, refresh rules, interval pattern, shadow-stage flags).
