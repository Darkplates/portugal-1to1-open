# W12 sky, atmosphere and weather

The main-thread `sky` plugin generates the atmosphere, clouds and night sky and owns the sky
uniforms, sun, hemisphere light, scene fog and reflection environment. It uses no tile-worker
geometry. The standalone preview is anchored at the OSM viewpoint for Miradouro de São Pedro de
Alcântara, looking toward Castelo de São Jorge. Drag to turn around and see the Atlantic-facing
sunset. The preview has Portugal civil time, date, preset and quality controls.

## Run

```powershell
node --test test/sky/
node --test test/sky/ test/engine/ test/server/ test/render/ test/ocean/
node client/sky/tools/shader-smoke.mjs --benchmark
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/sky/preview.html` for the procedural city, add `?tiles=1` to
load the available Lisbon slice, or append `selftest=1` to run five weather and time cases
over the four quality presets. The page reports `SELFTEST OK` or the shader/readback error.
The preview loads Three.js r170 via the Wave 2 import map. The optional native shader tool
uses the local Windows ANGLE DLLs from Firefox by default. Pass their directory as an optional
argument to use a different installation. It launches an offscreen EGL context, with no browser
process or download.

`node client/sky/bake-city-glow.mjs [data/features/places.ndjson]` rebuilds `city-data.js` from
the OSM place index. The checked-in result includes 135 city and town sources, capped by zone.
There is no place API request at runtime.

## Public API

```js
// plugin.js
default { id: 'sky', order: 10, async init(ctx), update(dt, ctx), selftest(), dispose() }
createSkyRuntime(ctx) // { update(dt = 0), dispose(), selftest() }
cloudBufferSize(width, height, quality) // [width, height] in pixels
cloudShadowTransform(matrix, centreE, centreS, originE, originN, extentKm = 36) // same matrix

// ctx.services.weather, published by init
names // readonly array of preset ids
setPreset(name, { seconds = 12 } = {}) // WeatherSnapshot
setAuto() // void
getState() // WeatherSnapshot

// ctx.services.sky, published by init
sun // THREE.DirectionalLight
patchMaterial(material) // the material
renderLightShafts({ camera, depth, width, height }) // { texture, strength } | null
invalidate() // void
getStats() // { atmospherePasses, cloudFrames, shadowPasses, environmentUpdates, shaftsPasses,
           //   cloudWidth, cloudHeight, halfFloat, quality }

// chunks.js
patchMaterial(material, ctx) // the same material, patched once per MeshStandardMaterial
aerialPerspectiveGLSL, fogGLSL, cloudShadowGLSL, wetnessGLSL // GLSL strings
// Their primary GLSL entry points
// vec4 portugalSampleAerial(sampler2D lut, vec3 ray, vec3 sun, float distanceMetres)
// float portugalLocalFog(vec3 eye, vec3 point, float density, float scaleHeight)
// float portugalCloudShadow(sampler2D map, mat4 transform, vec3 point)
// float portugalWetness(float wetness, vec3 point, vec3 worldNormal)
// float portugalPuddle(float wetness, vec3 point, vec3 worldNormal)

// astronomy.js
lunarPosition(lat, lon, instant, altitude = 0, convergence = 0)
// { direction, lightDirection, illuminated, waxing, distanceKm, angularRadius }
siderealDegrees(instant, lon = 0) // degrees
gridConvergence(zone, lon, lat) // radians
rotateToGrid(direction, convergence) // [x, y, z]
equatorialVector(ra, dec) // [x, y, z], arguments in degrees
equatorialToGrid(lat, lon, instant, convergence = 0) // row-major 3 × 3 array
transformDirection(rows, vector) // [x, y, z]

// weather.js
WEATHER_NAMES, WEATHER_PRESETS
createWeather({ initial = 'clear_nortada', onChange = () => {} } = {})
// { names, setPreset, setAuto, getState,
//   update(dt, { instant, zone, lat, lon, hour }) }
weatherRegion(zone, lat, lon) // region key
coastalHumidity(zone, lat, lon) // 0..1
weatherProbabilities(month, region, hour = 12) // Record<presetId, probability>
automaticWeather(instant, region, zone = 0, hour = 12) // preset id
```

`settings.date` is the current simulation instant as a `Date`. `dt` is in seconds.
The plugin consumes the camera and floating origin after the engine updates their world pose.
`WeatherSnapshot` contains `mode, preset, transition, wetness, recentRain, windDir, windOffset,
cloudCover` and the physical/rendering preset parameters `cumulus, stratocumulus, altostratus,
cirrus, rain, haze, fog, ceiling, heading, wind, heat, storm`. `windDir` points downwind in
grid east/south axes, `windOffset` is in metres and `wind` is in m/s. A target change emits
`weatherchange` with `{ preset, mode, duration }`.

The W26 loader discovers `plugin.js` and its self-test. Patch calls chain an existing
`onBeforeCompile` callback. The helper adds an exponential height fog, aerial transport,
ground cloud shadows, wet diffuse/roughness response and procedural pooling on nearly horizontal
surfaces. `tAerialPerspective` packs 16 distance slices into a 256 × 32 atlas. The chunk
returns in-scattered linear RGB in `.rgb` and scalar view transmittance in `.a`.
`uCloudShadowMatrix` maps local `vec4(x, altitude, z, 1)` directly to cloud-shadow UV.
The W13 renderer can request depth-masked shafts through `services.sky`. The standalone renderer
composites shafts in the sky pass. W11 ocean can import the same aerial, cloud-shadow and fog
chunks. Additional engine-facing uniforms are `tSkyMulti`, `uSkyFogHeight`,
`uSkyFogBase`, `uSkyPatchOrigin`, `uSkyAerialEnabled` and `uSkyCloudShadowEnabled`.

## Implementation decisions

- Spherical Rayleigh and Mie integration with a separate ozone absorption profile.
  Transmittance is 256 × 64. Multiple scattering is 32 × 32 with directional quadrature and
  approximate scattering feedback. The 192 × 108 sky-view LUT and aerial atlas refresh with
  observer altitude, sun angle and haze. The first two LUTs encode a distribution of light
  directions, so an angular sun change alone only needs to refresh the last two LUTs.
  The daylight directional light uses the same extinction coefficients as the GPU transmittance.
- Cumulus, stratocumulus, altostratus and cirrus share an advected weather map and two generated
  tileable 3D RGBA noise volumes. Rain shifts the weather map toward frontal bands. Clouds use
  Beer attenuation, two-lobe phase scattering, powder and silver lining. High renders at one
  quarter of each output dimension with velocity-aware history. Ultra renders at half of each
  dimension and alternates 8 × 8 raymarch blocks where reprojection is available. The shadow map
  integrates the same four layers over a 36 km tangent-plane square, aligned to the floating
  origin on each update.
- The moon uses a perturbed topocentric orbit, lunar parallax, standard near-horizon refraction
  and a directional terminator. The point field includes **177 hand-entered stars with
  approximate real J2000 coordinates and magnitudes**, plus **1,323 seeded faint points**.
  The Milky Way is oriented using the ICRS Galactic pole and centre. City glow uses the eight
  strongest local sources from the OSM population table. Tagged populations are the inputs
  for the glow model rather than a census or light-pollution survey.
- Seven authored climate regimes use month and region weights, cloud advection, height fog,
  screen-space heat shimmer, rain streaks, accumulated surface wetness, and an antisolar rainbow.
  Selection and evolution are deterministic for the same fixed-step clock and camera path.

## Verification

- Node 24.19.0 passed **13 W12 tests**. The combined sky, engine, server, renderer and ocean
  run passed **79 tests**, with zero failures and zero skips in 1.318 s. The W12 tests checked the seasonal distributions,
  interrupted weather transitions, lunar phases, frame conversions, atmospheric extinction,
  cloud target sizing, rebasing, exact reproduction of the OSM table and the material hook.
  The measured generation time for 409,344 bytes of weather and volume textures was 51.20 ms
  in that run. The point catalogue packs into a 30,000-byte Float32 array.
- Across the four June 2024 USNO phase times, the illumination model's largest absolute
  discrepancy from the nominal primary-phase fraction was 0.001824. The model accounts
  for lunar latitude, so full and new phase instants need not give exactly 1 and 0.
- The W09 loopback server returned HTTP 200 for the preview, the sky module entry point,
  and Lisbon L0 tile `(0,-172,-206)` containing the viewpoint. The tile decoded to
  228,692 bytes with 468 buildings. The preview route and tile data were verified independently
  of browser rendering.
- ANGLE D3D11 on an NVIDIA GeForce RTX 5080 linked 13 GLES3 shader pair variants, including
  both point shaders' logarithmic depth paths and the injected material code in a minimal
  instanced shader fixture. The native harness drew the LUTs and cloud pass into RGBA8,
  using the generated textures and an Atlantic-front fixture. The cloud probe returned
  `107,124,157,251` at High and `106,124,156,251` at Ultra.

| Pass | Resolution | Median | p95 |
|---|---:|---:|---:|
| Transmittance | 256 × 64 | 0.027 ms | 0.046 ms |
| Multiple scattering | 32 × 32 | 0.092 ms | 0.112 ms |
| Sky view | 192 × 108 | 0.030 ms | 0.034 ms |
| Aerial perspective | 256 × 32 | 0.032 ms | 0.057 ms |
| Clouds with High history | 640 × 360 | 0.219 ms | 0.250 ms |
| Clouds with Ultra history | 1280 × 720 | 0.470 ms | 0.519 ms |

Each timing covers 20 draws after four warm-up draws and includes synchronous one-pixel
readback. The clip-space test quad has no terrain, Three.js post-processing, shadow or
environment-map costs. The actual browser self-test and the full 1440p frame budget on
the RTX 4060 Ti remain unmeasured.

## Known limitations

- The 1,500-point night field is a visual approximation. Only the 177 bright anchors have
  hand-authored real coordinates. There is no validated brightness-ranked catalogue of the
  1,500 brightest stars in the module. The ephemeris omits eclipses and detailed lunar
  libration, and its apparent altitude uses a standard atmosphere.
- Weather probabilities and coastal humidity are hand-tuned for the game. Orographic and valley
  fog use a regional preset and exponential height distribution anchored to nearby terrain.
  Rain particles use a ground sample near the camera and depth testing. They have no roof
  or per-drop terrain collision.
  Wet puddle masks model surface optics. Runoff and puddle depth are outside the model.
- PMREM refreshes are throttled to 1.8 s during changing conditions. Cube views use the
  atmospheric sky and a weather-dependent overcast approximation. The temporal cloud buffer
  follows the primary gameplay or photo camera. Secondary draws such as planar reflections
  use the overcast approximation. The HDR environment requires half-float colour-buffer support.
  The byte fallback retains the atmosphere passes and hemisphere light.
- Aerial distance caps at 96 km and the cloud march at 88 km. At shallow angles from above
  a cloud layer, the renderer samples the nearest segment through the curved deck. The
  produced city-glow table has no source in the western Azores with usable tagged population.
- The flat Lisbon bake supplies real geometry/footprints without relief. The preview keeps
  the viewpoint at an approximate 82 m above sea level when that tile is flat.

## Integration requests

None. The W26 adapter already calls the sky service to patch standard materials. The W13
pipeline already queries the optional sun and shafts services. Use `?selftest=1` in the
standalone preview and the integrated engine for final browser validation, then measure High
against the 1440p Lisbon target on the designated GPU.

## Enum requests

None.

## Research

- Sébastien Hillaire, EGSR 2020, for the four-LUT decomposition and scattering feedback.
  [Paper](https://doi.org/10.1111/cgf.14050)
- Eric Bruneton and Fabrice Neyret, EGSR 2008, for spherical transmittance parameterization
  and aerial transport. [Paper](https://doi.org/10.1111/j.1467-8659.2008.01245.x)
- Andrew Schneider and Nathan Vos, SIGGRAPH 2017, for weather-map controls, volume noise
  erosion and cloud lighting. [Nubis course](https://www.advances.realtimerendering.com/s2017/index.html)
- The read-only sky shaders of an earlier private project informed the link between visible cloud
  density and world-space shadows, and the use of clear/cloudy weather for reflection colour.
- Solar geometry comes from W26's engine solar module. Lunar orbital elements and major
  perturbations follow Schlyter. Approximate refraction uses the Sæmundsson relation.
  [NOAA solar calculation details](https://www.gml.noaa.gov/grad/solcalc/calcdetails.html)
  [Schlyter orbital methods](https://www.stjarnhimlen.se/comp/ppcomp.html)
  [Refraction reference](https://www.uai.it/pianeti/wp-content/uploads/2021/03/ppr_Sch93-1.pdf#page=4)
  [USNO validation phase times](https://aa.usno.navy.mil/calculated/moon/phases?date=2024-05-31&format=p&nump=5&submit=Get+Data)
- Gaia astrometry informed the ICRS Galactic coordinates. HIP documentation is a reference
  for bright-star identities and conventions. [ESA Gaia astrometry](https://gea.esac.esa.int/archive/documentation/GDR1/Data_processing/chap_cu3ast/sec_cu3ast_intro.html)
  [ESA Hipparcos/Tycho](https://www.cosmos.esa.int/documents/532822/552851/vol1_all.pdf)
- The qualitative weather regimes draw on IPMA's description of Atlantic circulation,
  the climatic divide and the summer nortada. [IPMA mainland climate](https://www.ipma.pt/pt/educativa/tempo.clima)
  [IPMA meteorological glossary](https://www.ipma.pt/pt/educativa/glossario/meteorologico/?print=true)
- The two preview anchors use the local OSM place records (ODbL). Visit Lisboa confirms
  the direction of the vista. [Visit Lisboa viewpoint](https://www.visitlisboa.com/pt-pt/locais/miradouro-de-s-pedro-de-alcantara)
- API and shader hook checks used the actual Three.js r170 sources.
  [Physical material shaders](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderLib/meshphysical.glsl.js)
  [WebGL shader prefix](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLProgram.js)
  [PMREMGenerator](https://github.com/mrdoob/three.js/blob/r170/src/extras/PMREMGenerator.js)

## Wave 4

The existing engine clock opens Camões with the descending sun near 5°. On
2026-12-04 at 16:41 Lisbon civil time, the apparent elevation is 5.007°.
The deterministic automatic weather draw for that interval selected
`fog_sintra` in Lisbon. The 24 s transition then filled the scene with dense
local fog, even with clear-weather lighting at the start of the transition.
The sky now holds fair weather on an initial golden-hour visit. Automatic
weather resumes after leaving the initial region or half-day period, leaving
the low-sun band, or explicitly selecting Automatic. Saved weather overrides
still apply during engine startup, and the engine owns the date and hour.
The seven weather regimes use their original parameters.

The aerial LUT retains its 16 quadratic-distance slices and two texture reads.
The shader now calculates the blend fraction in metres. The old square-root
weight made 10 m use the fraction for about 65 m of air in the first interval.
The old 0.42 PMREM multiplier also put too much fill on top of the hemisphere
light at 5°. The new daylight calibration ties the environment scale to the
directional irradiance and reduces the duplicate hemisphere fill when an HDR
environment is available. At 5° under clear weather the environment multiplier
is 0.1466 and the hemisphere multiplier is 0.39 of its previous intensity.
At 0° and below the values are exactly the old values. The direct beam retains
its extinction model. The same 80-step integral supplies the visible disc and
the direct light in daylight. A second integral remains only for the partly
visible solar limb when the geometric sun is below the horizon.

Fair-weather daylight adds cumulus coverage. Existing cloud samples get warmer
rim lighting at low sun and the existing shafts pick up cloud boundaries in
clear gaps. The shaft pass uses the clear depth value for its sky mask, including
with logarithmic scene depth. No changes were made to the exposure meter, grade,
night uniform, moon, city glow, stars or night cloud presets. Lamps, landmark
floodlights and facade emissives still use the same night controls. The corrected
aerial distance also applies at night, so strict pixel parity is unverified.

### Interfaces

```js
daylightFill(elevation, cloudCover) // -> { hemisphereScale, environmentIntensity }
// elevation in degrees, cloudCover in [0, 1]
createWeather({ initial = 'clear_nortada', fairGoldenHourStart = false, onChange = () => {} } = {})
weather.update(dt, { instant, zone, lat, lon, hour, elevation })
// elevation is the apparent solar altitude, required for fairGoldenHourStart
```

### Measurements

At 82 m above the local fog base, a horizontal GPU probe facing the sun
compared the current aerial sampler with the Wave 3 sampler against the
same RGBA8 fair-air atlas. The local fog column uses the corresponding
automatic weather before and after. `T_air` is molecular and aerosol
transmittance, `L_air` is linear airlight luminance and `T_fog` is the
separate weather-fog transmittance. At the same weather and elevation the
view-ray optical depth is independent of the sun direction.

| Camões, Lisbon civil time, 2026 | Elevation | 10 m L_air before → after | 2 km T_air before → after | 2 km T_fog before → after |
|---|---:|---:|---:|---:|
| 4 Dec, 16:41 | 5.007° | 0.00239 → 0.00037 | 0.96765 → 0.96863 | 0.016 → 0.969 |
| 14 Jun, 08:30 | 24.355° | 0.00227 → 0.00037 | 0.96765 → 0.96863 | 0.969 → 0.969 |
| 14 Jun, 17:30 | 38.642° | 0.00178 → 0.00025 | 0.96765 → 0.96863 | 0.937 → 0.937 |

At 5° geometric elevation with fair Lisbon haze, the scene-linear solar
transmission is RGB (0.561, 0.259, 0.067), corresponding to approximately
2,895 K using a chromaticity-based estimate. The two June hours are substantially
above golden hour at this latitude. Their tests exercise daylight fill and the
distance correction under the default weather for those hours.

Native ANGLE D3D11 on an RTX 5080 linked 14 programs, including the combined
instanced atmosphere/cascade material fixture. The following pass costs are
medians from 20 isolated draws with synchronous one-pixel readback after four
warm-up draws. The cloud fixture is the existing Atlantic-front view anchored
near Camões at 82 m, with a fixed sun direction (39.8° elevation) and the High
and Ultra sample counts. The LUT and cloud numbers do not include the scene,
the integrated frame, or the renderer's timer queries.

| Pass | Resolution | Before (ms) | After (ms) |
|---|---:|---:|---:|
| Transmittance | 256 × 64 | 0.030 | 0.021 |
| Multiple scattering | 32 × 32 | 0.086 | 0.078 |
| Sky view | 192 × 108 | 0.032 | 0.032 |
| Aerial perspective | 256 × 32 | 0.031 | 0.031 |
| Clouds with High history | 640 × 360 | 0.236 | 0.222 |
| Clouds with Ultra history | 1280 × 720 | 0.501 | 0.481 |

```powershell
node --test test/sky/ test/render/
node client/sky/tools/shader-smoke.mjs --benchmark
```

The owned Node suites passed 29 tests. The native probes exercise the fog
visibility, near-distance aerial sampling and combined material compilation.
The atmospheric parameterization follows the short-range sampling discussion
in [Hillaire, EGSR 2020](https://doi.org/10.1111/cgf.14050).
The environment calibration uses the r170 scene environment intensity path.
[Three.js r170 renderer](https://github.com/mrdoob/three.js/blob/r170/src/renderers/WebGLRenderer.js)

### Integration requests

Run the before/after screenshot and GPU timer replay documented in
[Render NOTES](../render/NOTES.md) on the game host. Browser validation,
including the lamp/floodlight/window balance, is pending because Chromium's
GPU process and Firefox's content process failed in the managed shell and
the desktop Chrome session was unavailable to Computer Use.

### Enum requests

None.

## Wave 9

At Belém on 4 December 2026 at 21:30 WET, the automatic weather selects
`fog_sintra`, which carries 0.07 rain. At the specified 15 m camera the Sun
is at −48.946° and the Moon is at −65.703°. The old Sun shaft gate, direct
solar transmittance and moon-glow horizon gate all evaluate to zero.
Foreground rain still rendered with a bright constant tint and no fog
attenuation. Its peak fragment alpha was 0.0301 with source luminance
0.3120 and a premultiplied contribution of 0.00939. The centre ray's base
night sky luminance is 0.00769, its city-glow radiance adds 0.01460 before
clouds and fog, and the cloud ambient input is 0.02539 before extinction.
These are scene-linear formula probes, not pixels sampled from the game.

`rainStreakAmount(rain, night) → number` takes two unitless fractions.
At full night it fades foreground streaks in over rain amounts 0.08–0.22,
leaving atmospheric fog for trace drizzle. The Belém foreground amount
and streak contribution are both exactly zero. Substantial rain retains
its particles, with nocturnal colour from the sky's ambient light.
The shared solar shaft shader returns zero below its existing cutoff,
before any cloud sampling. The HDR render pass also omits its shaft
provider call and composite at full night. There is no lunar shaft pass.

`node client/render/night-profiles.mjs` prints the ephemeris, weather and
radiance terms. `node client/sky/tools/shader-smoke.mjs` linked all 14
GLSL fixtures in native ANGLE D3D11 on the RTX 5080. The material fixture
uses the view-space position in its test shell so the production sky hook
can inject its world-position varying before linking.

### Integration requests

Replay Belém at both camera heights in [Render Wave 9](../render/NOTES.md#wave-9),
with Automatic weather and enough elapsed simulation time for the 24 s
weather transition. Check 21:30 and a daytime view as controls.

### Enum requests

None.

## Wave 10

The sky display samples two broad, uniformly scaled octaves of the existing
3D noise volume in an orthonormal galactic frame. The octaves have different
orientations to avoid reinforcing the texture's lattice axes. A diffuse core
and halo carry patchy dust, with the strongest lanes concentrated towards
Cygnus and the inner Galaxy. The band starts fading during twilight and is
fully enabled at solar elevation −18°. The eight existing OSM city sources
also supply a local urban washout factor, including when the view faces away
from their light domes. Lunar phase and elevation add diffuse washout, with
extra suppression near the Moon. Diffuse lunar washout reaches zero at the
horizon. `createSkyRuntime(ctx)` supplies the galactic frame, city washout
and shared 3D volume to the display pass.

### Measurements

```powershell
node --test test/sky/
node client/sky/tools/shader-smoke.mjs --galaxy
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The native ANGLE D3D11 test on the RTX 5080 linked 17 shader pairs. It renders
the production atmosphere LUTs, one High cloud pass and the display shader
on the same camera rays as Wave 9 (`625edc9`). At Belém it samples 1,024
directions horizontally at 88% screen height, measured from the bottom.
The table gives scene-linear luminance after cloud extinction and fog. The
ablation composites the same terms with the galaxy contribution set to zero.
The solar and lunar discs, moonlight, shaft and rainbow terms round to zero
along this line. The pass uses the sampled weather with cloud time zero and
local fog referenced to sea level. It excludes geometry, stars, temporal
cloud reprojection and post-processing.

| Screen x | Night base | Air | City | Clouds | Fog | Galaxy, Wave 9 | Galaxy, Wave 10 | Sky without galaxy |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.3765 | 0.002156 | 0 | 0.00000552 | 0.004982 | 0.008206 | 0.001658 | 0.00003647 | 0.01535 |
| 0.4155 | 0.002194 | 0 | 0.00000646 | 0.004858 | 0.008157 | 0.003695 | 0.00006520 | 0.01522 |
| 0.4351 | 0.002236 | 0 | 0.00000730 | 0.004727 | 0.008139 | 0.002672 | 0.00004915 | 0.01511 |
| 0.4546 | 0.002289 | 0 | 0.00000844 | 0.004569 | 0.008125 | 0.003565 | 0.00006184 | 0.01499 |
| 0.4937 | 0.002429 | 0 | 0.00001192 | 0.004144 | 0.008112 | 0.002486 | 0.00004261 | 0.01470 |

Within ±6° galactic latitude the RMS luminance second difference, with
four-pixel offsets, was 9.56 × 10⁻⁴ in Wave 9 and 2.75 × 10⁻⁶ after
zeroing the galaxy term. Wave 10 measures 3.07 × 10⁻⁶ with the band enabled.
On the texture itself, 1,024 tangent-plane gradient samples gave normalized
anisotropy of 0.331 before and 0.056 after. The metric is the gradient
second-moment matrix's eigenvalue difference divided by its trace.
The worst 45° sector went from 0.862 to 0.335. The regression limits are
0.20 over the band and 0.55 within any sector.

| View | Peak galaxy luminance, Wave 9 → Wave 10 | Max galaxy lift over background, Wave 9 → Wave 10 |
|---|---:|---:|
| Belém, Automatic (`fog_sintra`) | 0.004520 → 0.000067 | 30.2% → 0.45% |
| Belém, Clear Nortada | 0.010975 → 0.000168 | 192.0% → 2.92% |
| Alqueva, Clear Nortada, Moon below horizon | 0.008816 → 0.006645 | 205.5% → 154.0% |

Clear-sky Belém peaks at 2.53% of the dark-site galaxy luminance. At the
Alqueva pose, synthetic controls with a full Moon at zenith and with the
Sun at −12° retained 8.54% and 15.98% of the moonless-night peak.
The isolated 1280 × 720 display median/p95 was 0.046/0.093 ms before
and 0.065/0.074 ms after, from 20 draws and synchronous one-pixel
readback. This fixture does not establish a change in game frame time.

All 17 sky tests passed. The pole check uses the ESA Gaia ICRS pole and
an independent USNO mean sidereal expression. After undoing grid north
convergence, the true azimuth and altitude were 13.641° / −22.867° at
Belém, and 35.078° / −15.278° at Alqueva. Both formula comparisons
agreed within 0.00002°. This number measures agreement for an ICRS pole
transformed using mean sidereal time. The dust and light-pollution levels
are procedural.
[Gaia ICRS transformation](https://gea.esac.esa.int/archive/documentation/GDR3/Data_processing/chap_cu3ast/sec_cu3ast_intro/ssec_cu3ast_intro_tansforms.html)
[USNO sidereal time](https://aa.usno.navy.mil/faq/GAST)
[Gaia dust lanes](https://www.esa.int/media/the-density-of-stars-from-gaia-s-early-data-release-3)

Root test auto-discovery was interrupted after five minutes without output.
The explicit full-suite run finished in 128.47 s with 1,692 passes, five
failures and one skip. The failures were outside the sky module. Two
executions of `test/buildings/wave8.test.js` expected `Madeiran rendered house`
and received `Funchal historic frontage`. Three `test/landscape/cliffs.test.js`
cases encountered a missing v7 cliff patch while checking steep faces,
plateau controls and the Benagil seam.

### Integration requests

The isolated QA preflight failed before browser startup with
`Cannot read Win32_Process: Access denied`. Integrated browser appearance
and whole-scene timing are pending. Replay against v7 at High, vertical
FOV 67°, aspect 16:9, civil date 4 December 2026. Run
`__game.teleport(lat, lon, { exact: true })` and `__game.setTime(hour)`,
then set the pose below on `__game.player` once the teleport completes.
Allow the 24 s Automatic weather transition to settle. Alqueva's
Automatic preset at 23:00 is Atlantic Front, so select Clear Nortada
for the moonless comparison.

| Place | Latitude, longitude | WET | Mode | h (m) | yaw | pitch | Weather |
|---|---|---:|---|---:|---:|---:|---|
| Belém | 38.6908, −9.2146 | 21:30 | fly | 15 | 0.93 | 0.05 | Automatic, then Clear Nortada |
| Alqueva | 38.3200, −7.3800 | 23:00 | fly | 175 | 0.62 | 0.93 | Clear Nortada |

### Enum requests

None.

## Wave 13 (W98)

The sky-only ANGLE pass reproduced the straight line with the clouds disabled and without
terrain, water or post-processing. It followed the old `skyGround` tangency at all four
altitudes. On the first ground-intersecting ray the LUT switched from an atmosphere-length
optical path to the near intersection with the Earth's surface. Linear texture filtering
spread the resulting jump over a few rows. The new view and aerial LUTs continue tangent
airlight below the horizon and blend the two paths in linear radiance and transmittance.
The aerial blend applies when the ground intersects the requested distance slice.

The cloud pass was a separate source of aliasing. Base-level shape and weather samples
varied between adjacent quarter-resolution rays at grazing elevation. Rays now select
trilinear mip levels using an angular footprint measured before branching, a grazing-angle
estimate and the raymarch step length. One footprint is calculated per deck interval.
Fine erosion fades over 22–29 km. Extinction starts fading at 56 km and reaches zero at the
88 km march limit. Distant cloud opacity also fades before the ground tangent, and the
shell march keeps the far half of a deck when its near and far segments meet. Light samples
use the deck's filtered density, and the existing aerial transport still supplies haze
between the observer and the clouds. Cloud shadows and the Milky Way sample mip level zero.
Weather presets, quality scales, the LUT formats and the runtime interfaces are unchanged.

```powershell
node --test test/sky/index.js test/sky/horizon.test.js
node client/sky/tools/shader-smoke.mjs --horizon --galaxy --benchmark
```

### Native measurements

The new test runs the production GLES3 sky and cloud shaders on native ANGLE. It compares
against `6416ea1`. On the RTX 5080 with D3D11, the run linked 21 variants. The High fixture
composites at 1280 × 720, with a 320 × 180 cloud target, a vertical FOV of 67° and Clear
Nortada on 21 June 2026 at 13:00 local civil time. The sky column is the mean absolute
adjacent-row luminance difference within 0.004 in ray Y of the geometric tangent. The
cloud column is the RMS vertical second difference of opacity across the horizon strip.
The mip ablation uses the current geometry and fades with sampling fixed to level zero.

| Camera | Sky luminance step before → after | Cloud alpha step at tangent before → after | Cloud alpha RMS before → mip ablation → after |
|---|---:|---:|---:|
| Sintra, 540 m | 0.09287 → 0.00243 | 0.00000 → 0.00000 | 0.47715 → 0.42188 → 0.24456 |
| Fanal, 1,250 m | 0.05742 → 0.00225 | 0.23875 → 0.00328 | 0.50236 → 0.45284 → 0.18345 |
| Coimbra, 119 m | 0.15291 → 0.00186 | 0.01439 → 0.00000 | 0.48902 → 0.44378 → 0.13219 |
| Pena, 560 m | 0.09768 → 0.00277 | 0.00000 → 0.00000 | 0.46103 → 0.45944 → 0.18731 |

The 60-draw disjoint-timer-query batches below include warmed cloud history during timing.
The numerical readbacks use deterministic fresh cloud draws. Each entry is GPU median/p95
in ms. Timing isolates the passes and excludes terrain, reflections, exposure and display
transforms.

| Camera or pass | Clouds before → after | Full-size display before → after |
|---|---:|---:|
| Sintra | 0.025/0.078 → 0.023/0.062 | 0.021/0.023 → 0.020/0.023 |
| Fanal | 0.017/0.084 → 0.019/0.053 | 0.020/0.021 → 0.020/0.022 |
| Coimbra | 0.026/0.096 → 0.028/0.081 | 0.020/0.022 → 0.021/0.024 |
| Pena | 0.026/0.077 → 0.024/0.074 | 0.020/0.023 → 0.020/0.022 |

At Sintra, the sky-view LUT measured 0.003/0.010 → 0.006/0.019 ms and the aerial
LUT measured 0.001/0.003 → 0.003/0.007 ms. The separate Atlantic Front stress fixture
uses synchronous pixel readback. Its High median was 0.241 → 0.223 ms at 640 × 360,
and Ultra was 0.473 → 0.576 ms at 1280 × 720 across the two runs.

The Belém 20:50 probe on 21 June retains the sky-only peak luminance of 16.36373 and
the old horizon step drops from 0.15059 to 0.00823. The 4 December 21:30 night probe
retains a sky-only peak of 0.07457, and the Wave 10 galaxy profile checks pass. The
isolated Node sky tests passed 18/18 in 4.35 s, including the native continuity test.

Root `node --test` discovery was interrupted after five minutes without output.
Running the suite with explicit test globs and two workers took 188.98 s and recorded
1,803 passes, 3 failures and 2 skips for missing raw Copernicus TIFFs. The sky tests
passed, including the native continuity test in 5.41 s. The failures were the ground
waterfront budget parent and two children. Running `node --test test/ground/waterfront.test.js`
in isolation took 60.51 s and returned 14 passes and 4 failures including the parent.
These are median CPU batch p95 timings from the ground test, in ms per build against
its 30 ms limit. The runs used the shared Wave 13 checkout.

| v7 waterfront tile | Full suite | Isolated test file |
|---|---:|---:|
| Ribeira | 33.83 | 36.50 |
| Ribeira das Naus | 28.67 | 41.67 |
| Cais do Sodré | 23.50 | 31.17 |
| Gaia | 7.83 | 10.50 |
| Aveiro | 33.83 | 28.83 |

The texture filtering uses explicit LOD because implicit derivatives are undefined
inside divergent raymarch branches. Background and aerial transport follow the existing
LUT design, with a blend specific to this client's independently rendered terrain.
[GLSL ES 3.00 specification](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf)
[Hillaire, EGSR 2020](https://doi.org/10.1111/cgf.14050)
[Three.js r170 texture upload](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLTextures.js)

### Integration requests

Capture the integrated v7 client at `/?manual=1`, High, 1280 × 720, vertical FOV 67°,
Clear Nortada and 21 June 2026 at 13:00 civil time. The sandbox denied the isolated
browser's Windows process preflight before browser launch. The native tests establish
the sky-side cause and continuity. The integrated terrain/ocean composite and visible
cloud silhouettes under browser tone mapping still need the host replay. No changes
outside the sky module are indicated by the sky-only reproduction.

For each row, use `await __game.teleport(lat, lon, { exact: true })`, then set the values
on `__game.player` and step with `__game.step(1, 1 / 30)` while tiles stream. Set the date
and preset through the settings and apply the civil hour after the teleport.

| Camera | Latitude | Longitude | Mode | h (m) | yaw | pitch |
|---|---:|---:|---|---:|---:|---:|
| Sintra | 38.7860 | −9.3880 | fly | 540 | 0.75π | −0.25 |
| Fanal | 32.8150 | −17.1440 | fly | 1250 | 0 | −0.43 |
| Coimbra | 40.2075193 | −8.4260339 | fly | 119 | 0.8876 | −0.02 |
| Pena from the southeast | 38.7865502 | −9.3877044 | fly | 560 | 1.1233 | −0.12 |
| Belém at 20:50, 21 June | 38.6908 | −9.2146 | fly | 25 | 0.93 | 0.05 |
| Belém at 21:30, 4 December | 38.6908 | −9.2146 | fly | 15 | 0.93 | 0.05 |

### Enum requests

None.

## Wave 14 (W105)

The Monsanto probe isolated the main source of defect 33. At High the cloud target is
320 × 180 for a 1280 × 720 display. The interleaved-gradient phase advances each ray by a
different fraction of a step across that coarse grid. Long, shallow rays through the
cumulus deck made that phase visible as a checker pattern. Activating only the jitter,
with every history coordinate rejected, raised the checker RMS from 0.01732 to 0.05099.
The same pattern remained after warming the static history (0.04901). The fresh frame's
smaller residual came from reconstructing the coarse cloud field. The short ANGLE test
uses the weather controller's complete Clear Nortada snapshot, including the derived
coverage used to calculate fair-weather cumulus.

The cloud march now samples interval midpoints near the horizon, restoring the existing
jitter gradually as the absolute elevation rises from 12.1° to 18.7°. The sky display
smooths the premultiplied cloud radiance and opacity together with four bilinear taps
offset by up to 0.75 cloud texel on both axes. It uses the centre sample outside that
angular range. The filter samples the cloud buffer in the sky background before terrain
draws. Stars share the filtered extinction. The implementation uses the
existing High/Ultra reprojection, Ultra block scheduling, sample budgets, tile formats
and sky runtime interface.

### Measurements

```powershell
node --test test/sky/index.js test/sky/horizon.test.js
node client/sky/tools/shader-smoke.mjs --stipple --horizon --galaxy
```

Native GLES3 on ANGLE D3D11 and the RTX 5080 used the Monsanto camera at 820 m on
21 June 2026 at 12:00 civil time. The metric is the RMS of the alternating sum from the
four corners of a square, sampled across rays 2° to 12° above horizontal. It is measured
on the production display's premultiplied cloud contribution before tone mapping.
Square sides span four output pixels at High and two at Ultra, one source texel in
either case. The three history conditions are a fresh frame, a frame using the sampling
phase with reprojection rejected, and the 17th draw of a static-camera history sequence.

| Preset and history | Wave 13 bilinear RMS Y | Wave 14 filtered RMS Y |
|---|---:|---:|
| High, fresh | 0.01732 | 0.00900 |
| High, unresolved phase 0 | 0.05099 | 0.00900 |
| High, warmed | 0.04901 | 0.00900 |
| Ultra, fresh | 0.00787 | 0.00492 |
| Ultra, unresolved phase 0 | 0.02729 | 0.00492 |
| Ultra, warmed | 0.02369 | 0.00492 |

A second unresolved phase and both Ultra interleave parities passed. At fixed march
samples, the fresh band mean opacity was 0.14094 → 0.14097 at High and
0.16019 → 0.16015 at Ultra. The regression checks absolute luminance RMS ceilings of
0.0105 and 0.0058, opacity retention, and improvement over bilinear reconstruction on
the same cloud data.

| Monsanto pass | Source or output | Before median / p95 | After median / p95 |
|---|---:|---:|---:|
| High march, history enabled | 320 × 180 | 0.018 / 0.078 ms | 0.018 / 0.070 ms |
| Ultra march, history enabled | 640 × 360 | 0.087 / 0.126 ms | 0.086 / 0.120 ms |
| High sky display | 1280 × 720 | 0.021 / 0.024 ms | 0.022 / 0.025 ms |
| Ultra sky display | 1280 × 720 | 0.021 / 0.023 ms | 0.022 / 0.025 ms |

These are 60 GPU timer queries per variant. The shader ablations restore the original
sampling phase and bilinear display lookup for the cost comparisons. The isolated sky
suite passed 19/19 in 8.30 s on Node 24.19.0. All four Wave 13 horizon controls passed.
Belém retained its peak scene-linear sky luminance at sunset (16.36373) and at night
(0.07457), and the galaxy profile checks passed.

The full suite ran in 230.66 s with 1,831 passes, 2 skips and 3 failures. Explicit
test globs and two workers avoided walking the national data tree during discovery.
Both native sky cases passed in the full run, at 4.07 s for the horizon and 3.75 s for
the stipple. The three failures were the 30 ms waterfront budget and its Ribeira
and Ribeira das Naus subtests in `test/ground/waterfront.test.js`.
The isolated waterfront run took 55.93 s with 13 passes and 5 failures, including
the parent budget and four subtests. The following p95 values are CPU milliseconds
per build. Other workers were active in the shared checkout.

| v7 waterfront tile | Full suite | Isolated test file |
|---|---:|---:|
| Ribeira | 44.33 | 36.50 |
| Ribeira das Naus | 36.50 | 41.67 |
| Cais do Sodré | 28.67 | 31.17 |
| Gaia | 10.50 | 10.33 |
| Aveiro | 28.67 | 31.17 |

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node --test test/ground/waterfront.test.js
```

The jitter constants match the existing interleaved-gradient noise described in
[Jimenez's SIGGRAPH course](https://www.iryoku.com/next-generation-post-processing-in-call-of-duty-advanced-warfare/).

### Integration requests

Replay the following camera on the v8 game host with the Wave 14 shaders, High at
1280 × 720 and a vertical FOV of 67°. Use 21 June 2026, Clear Nortada and a paused
civil clock. Capture a fresh draw after invalidating the history, then a warmed frame
and a frame during a slow pan. The isolated ANGLE fixture excludes terrain, exposure,
browser antialiasing and whole-frame cost. The integrated browser capture was left
to the host as specified in the Wave 14 brief.

```json
[
  {"name":"monsanto-clouds","lat":40.039,"lon":-7.115,"mode":"fly","h":820,"yaw":3.141592653589793,"pitch":-0.3,"time":12,"wait":30}
]
```

### Enum requests

None.

## Wave 16 (W119)

The visual reference is the separation of warm direct light, blue open shade and
illuminated cloud edges in the official Vice City footage. The quantitative targets
below are project targets. They were chosen for the Portugal cameras and do not come
from pixel sampling the trailer. [Rockstar Games Trailer 2](https://www.youtube.com/watch?v=VQRLujxTm3c)

The sky uses shared CPU and GPU extinction coefficients, a slightly stronger green
ozone absorption band and a two-lobe aerosol phase function. Clear-air fog adds less
of a veil over the atmosphere LUT. Dense weather and night keep the local fog path.
The low-sun forward peak resolves at display resolution, uses the transmitted solar
spectrum and composes behind the cloud buffer. The clear-air low sun casts a stronger
key on vertical surfaces while the hemisphere fill cools. Clouds interpolate solar
transmission between their base and top and combine Beer attenuation, powder, a
silver lining and a broader multiple-scattered contribution. Wet interiors receive
less of that contribution. The cloud march counts, density field, horizon fade and
reconstruction filter carry forward from Waves 13 and 14.

The implementation follows spherical atmosphere transport, observed antisolar twilight
colours and approximate multiple scattering in volume clouds. [Hillaire, EGSR 2020](https://doi.org/10.1111/cgf.14050) ·
[Lee and Mollner, Applied Optics 2017](https://opg.optica.org/ao/abstract.cfm?uri=ao-56-19-G179) ·
[ESO Belt of Venus](https://www.eso.org/public/images/potw1331a/) ·
[Guerrilla Nubis³](https://www.guerrilla-games.com/read/nubis-cubed)

### Interfaces

```js
solarLightAt(altitude, geometricElevation, elevation, haze, cloudCover)
// { transmission: [r, g, b], color: [r, g, b], intensity }
diffuseSkyLight(elevation, cloudCover, storm, lunarFill, hdr)
// { ambient, cloudAmbient, fogColor, hemisphereIntensity, environmentIntensity, fairCumulus }
```

Altitude is in metres above sea level, solar elevations are in degrees and the RGB
values are scene-linear. Both exports are in `atmosphere.js`. The plugin publishes the
same shared uniforms to existing consumers. `clouds.js` also exports
`CLOUD_LIGHT_GLSL` for the native tests.

### Measurements

The ANGLE GLES3 probes used an RTX 5080 via D3D11 and the 21 June 2026 civil clock.
The colour samples are from the production atmospheric display before tone mapping,
with cloud composition disabled to measure air. The cloud ratio isolates the
production scattering function under controlled optical depths.

| Probe and target | Wave 15 | Wave 16 |
|---|---:|---:|
| Marinha 13:00, 70 m, zenith linear RGB with B/R > 2 and B/G > 1.3 | 0.292, 0.408, 0.712 | 0.291, 0.408, 0.723 |
| Marinha, 1° above the horizon and 90° from the solar azimuth, horizon/zenith luminance > 1.4 | 2.33 | 2.58 |
| Lisbon 20:43:30, 110 m, near-sun horizon linear RGB with R/B > 2 | 2.564, 1.027, 0.247 | 3.430, 1.272, 0.250 |
| Lisbon 20:43:30, 4° from the sun, linear RGB | 1.368, 0.779, 0.307 | 1.689, 0.873, 0.301 |
| Lisbon 21:12, 0.8° above the western horizon, linear RGB with R/B > 1.3 | 0.315, 0.085, 0.037 | 0.327, 0.073, 0.023 |
| Lisbon 21:12, 32° high opposite the sun, linear RGB with R/G and B/G > 1.4 | 0.0264, 0.0169, 0.0258 | 0.0252, 0.0155, 0.0247 |
| Lisbon 21:30, 32° high opposite the sun, linear RGB with B/R > 1.4 | 0.0027, 0.0022, 0.0039 | 0.0019, 0.0016, 0.0033 |

At 20:43:30 the sun was at 3.00°. The facade beam was approximately 2,219 K using
McCamy's chromaticity fit. Peak-channel direct irradiance was 2.324 in scene units
and hemisphere intensity was 0.346. In the cloud probe the noon top was 4.65 times
as bright as an optically shaded base. At golden hour the lit underside had linear
RGB 0.421, 0.230, 0.178. The Atlantic-front disc lost 26% of its red-channel
radiance against the clear case before cloud occlusion.

| Preset | Cloud resolution | Cloud march before / after, median (p95) | Sky display before / after, median (p95) |
|---|---:|---:|---:|
| Low | 283 × 160 | 0.009 (0.034) / 0.010 (0.029) ms | 0.036 (0.038) / 0.040 (0.042) ms |
| Medium | 479 × 270 | 0.032 (0.067) / 0.040 (0.071) ms | 0.063 (0.067) / 0.068 (0.070) ms |
| High | 640 × 360 | 0.103 (0.191) / 0.121 (0.159) ms | 0.087 (0.091) / 0.094 (0.098) ms |
| Ultra | 1280 × 720 | 0.285 (0.346) / 0.343 (0.358) ms | 0.088 (0.091) / 0.095 (0.098) ms |

Each timing is from 60 GPU timer queries with the Lisbon golden-hour camera and
2560 × 1440 output. The cloud pass uses one static history snapshot for the temporal
presets. The atmosphere LUT setup is timed separately. The sky-view update took
0.006 ms median, 0.021 ms p95. These shader draws exclude terrain, shadows,
environment-map refresh, browser costs and system-level frame time. The baseline
is `8ba763f`. Post timings are in [Render NOTES](../render/NOTES.md).

The Wave 13 horizon checks and Wave 14 cloud checks passed with their existing
criteria. Fresh Monsanto checker RMS Y was 0.01022 on High and 0.00568 on Ultra,
below the respective limits of 0.0105 and 0.0058.

The repository run with two test workers reported 1,892 passes, two skips and
zero failures in 178.97 seconds. The final irradiance headroom adjustment was
retested with all 48 owned Sky and Render cases, which passed in 10.19 seconds.
The native galaxy and atmospheric smoke probes also passed.

```powershell
node --test --test-concurrency=1 test/sky/index.js test/sky/horizon.test.js test/sky/daylight.test.js test/render/index.js test/render/night-lighting.test.js
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
node client/sky/tools/shader-smoke.mjs --horizon --stipple
node client/sky/tools/shader-smoke.mjs --daylight --daylight-baseline
node client/sky/tools/shader-smoke.mjs --galaxy --benchmark
```

### Integration requests

Replay [the seven W119 cameras](../../tools/qa/cameras/wave16-W119.json) on the
v8 game host at 1280 × 720 with the default 67° vertical FOV. Set 21 June 2026
on the page and pause the civil clock. The current capture tool reads each
shot's civil time and uses the page's active date. The date field in the camera
file records the required setup. The sun-facing Lisbon camera points within
0.8° of the computed grid azimuth, with the sun at 2.92° after the engine
rounds civil time to the minute. For the weather check, replay it under
Atlantic Front after the transition finishes. Integrated browser captures
and the RTX 4060 Ti frame budget still need host verification.

### Enum requests

None.

## Wave 17 (W120)

For clear low sun, the direct beam uses more of the calibrated irradiance
headroom while keeping its atmospheric transmission spectrum and sun
direction. The sky reduces overlapping PMREM fill by up to 30%, and the
hemisphere uses sky-coloured diffuse ground bounce with a small compensation
for the HDR environment. The relief between a surface facing the sun and a
surface in open shade comes from incident light and the existing BRDF.
The changes fade with cloud cover and outside the low-sun band. The 3°
Wave 16 sun, dense Atlantic Front and night use the prior lighting weights.
The direct beam stays in the same shader and DirectionalLight. The ground
bounce and the environment scale use existing lighting uniforms.

### Interfaces

```js
solarLightAt(altitude, geometricElevation, elevation, haze, cloudCover)
// { transmission, color, intensity }
diffuseSkyLight(elevation, cloudCover, storm, lunarFill, hdr)
// { ambient, groundBounce, cloudAmbient, fogColor, hemisphereIntensity, environmentIntensity, fairCumulus }
```

`groundBounce` has three linear RGB channels and supplies the hemisphere
ground colour. Altitude is in metres ASL and both solar elevations are
in degrees. The runtime keeps the shared sun and sky uniform interfaces.

### Measurements

```powershell
node client/sky/tools/shader-smoke.mjs --facades --facade-baseline
node client/sky/tools/shader-smoke.mjs --galaxy
```

The ANGLE D3D11 fixture uses Lisbon, 21 June 2026 at 20:14 WEST, Clear Nortada
and a solar elevation of 8.04°. It shades neutral 58%-reflectance plaster at
80 m with Lambertian direct and hemispherical diffuse terms. A 64-direction
cosine-weighted quadrature of the production sky-view LUT approximates the
PMREM diffuse mip. The aerial LUT is sampled at the facade distance.
The production auto-exposure, Filmic curve and Luz de Lisboa LUT are applied
to both compositions. CCT is the McCamy chromaticity estimate and Y is
relative scene- or display-linear luminance.

| Stage and composition | Sunlit CCT / Y, Wave 16 → Wave 17 | Shaded CCT / Y, Wave 16 → Wave 17 |
|---|---:|---:|
| Scene linear | 3,698 K / 0.363 → 3,687 K / 0.399 | 8,457 K / 0.033 → 9,898 K / 0.030 |
| Display, balanced | 3,610 K / 0.319 → 3,588 K / 0.344 | 9,750 K / 0.029 → 11,274 K / 0.027 |
| Display, shade-dominated | 4,454 K / 0.727 → 3,575 K / 0.509 | 8,889 K / 0.127 → 11,184 K / 0.047 |

The separated patches isolate the lighting and tone response. They omit
specular reflections, textures, scene shadows, bloom and spatial AA, and
approximate the environment convolution. The sky and Filmic targets from
Wave 16, four Wave 13 horizon controls, and the Wave 14 single-frame
Monsanto cloud test passed. The five night sky profile controls also passed.
The focused run and native SSAO timing results
are recorded in [Render NOTES](../render/NOTES.md#wave-17-w120).

### Integration requests

Replay the [W120 cameras](../../tools/qa/cameras/wave17-W120.json) with the
v8 tiles, High, 67° FOV and the recorded date and weather. Compare the
20:00 Lisbon view, the 20:14 Clear Nortada and Atlantic Front views, and
Belém at night. Check a sunlit wall and an adjacent wall in shadow
after the exposure settles. The integrated browser capture and GPU
timings remain host checks under the Wave 17 capture restriction.

### Enum requests

None.

## Wave 18 (W130)

The low-sun experiment used the existing solar ephemeris, Clear Nortada
weather and daylight calibration in the native renderer. The Lisbon
20:14 WEST comparison isolated the loss of direct light to cascaded
geometry occlusion. The 8.04° replay changed from p90 RGB 56/69/78 to
211/134/84 with shadows active, using the same atmosphere inputs and
0.50 EV golden exposure ceiling. Sky lighting and the public sky service
retain their existing behaviour. The sky's native ANGLE harness gained a
shared entry point for the render shadow profile.

```powershell
node client/render/shadow-profile.mjs --city --baseline
node client/sky/tools/shader-smoke.mjs --galaxy
node --test --test-concurrency=1 'test/sky/horizon.test.js'
```

The five native night-sky profiles passed, including the clear and
automatic Belém cases. The new Belém camera at 23:15 WEST has a solar
elevation of −19.32° and a directional solar intensity of zero.
Both isolated horizon and cloud-stipple tests passed. The city replay uses
approximate diffuse sky fill. Integrated
lighting and visual checks with the full sky remain separate.
See [the render notes](../render/NOTES.md#wave-18-w130) for the controls,
shadow lengths and timings.

### Integration requests

Use [the W130 camera file](../../tools/qa/cameras/wave18-W130.json) to
compare Lisbon, Porto and Évora in clear evening conditions, and Belém
at night, on the browser-capable v8 host.

### Enum requests

None.

## Wave 19 (W136)

The sky runtime suspends GPU work while the WebGL context is lost. After
restoration it invalidates atmospheric and cloud history, refreshes the cloud
shadow and regenerates the environment map on the next update. The existing
sky and weather service signatures apply.

### Measurements

The native ANGLE/D3D11 fixture used the [W136 cameras](../../tools/qa/cameras/wave19-W136.json),
High quality, 21 June 2026 and Clear Nortada. It ran the production cloud-shadow
shader and the aerial and local-fog sampling functions in
`node --test test/render/exposure.test.js`.

| Lisbon civil time | Cloud direct fraction, min / median / max | Combined air and fog transmission at 1 / 2 / 3 km |
|---|---:|---:|
| 20:00 | 0.201 / 0.738 / 1.000 | 0.976 / 0.958 / 0.943 |
| 20:14 | 0.194 / 0.921 / 1.000 | 0.976 / 0.958 / 0.943 |

The cloud sample spans the central 32 × 32 texels of the 36 km map, about
6 × 6 km around the camera. The fixture stores the cloud map as half-floats
and samples atmospheric transmission along the camera's centre ray.
Clear-air extinction is modest over those distances. Local cloud shadows can
remove much of the direct beam and help explain why a replay with an
unobstructed beam can read brighter. Determining their share of the integrated
frame difference requires visible-surface sampling on the browser host.

### Integration requests

Replay the two golden cameras and the noon, blue-hour, night and Atlantic
Front controls with the updated [tour runner](../../tools/qa/NOTES.md#wave-19-w136).
Use the same v8 bake and capture runner for baseline and candidate. Context
restoration was exercised through render mocks. A real WebGL context-loss
and restoration cycle remains a browser-host check.

### Enum requests

None.

## Wave 20 (W140)

`goldenSurfaceLight(elevation, cloudCover) → number` takes apparent solar
elevation in degrees and cloud cover in 0–1. Its weight ramps in from 4°
to 6°, falls from 12° to 24°, and fades as cloud cover rises from 0.32 to
0.70. `solarLightAt(altitude, geometricElevation, elevation, haze, cloudCover)`
still returns `{ transmission, color, intensity }`. The directional key
uses the calculated atmospheric transmittance with an extended effective
optical path. At full weight, it raises the peak-channel intensity by 30%
and applies a 1.32 exponent to the normalised transmittance. The solar
disc and sky LUTs use the physical atmospheric column. The hemisphere and
environment provide cooler, lower-energy fill. The cloud atlas scales its
optical depth by `1 − 0.72 × weight` in clear low sun so broad cloud
shadows allow more directional light through.

### Measurements

Clear Nortada over Alfama, 21 June 2026, h 110 m ASL. Photometric strength
is the dot product of the RGB directional key and the Rec.709 weights.

| Civil time | Normalised direct RGB before → after | Photometric strength before → after | Hemisphere intensity before → after | Environment intensity before → after |
|---|---|---:|---:|---:|
| 13:00, sun 72.69° | 1/.918/.800 → 1/.918/.800 | 2.926 → 2.926 | .701 → .701 | .209 → .209 |
| 20:00, sun 10.54° | 1/.650/.320 → 1/.567/.222 | 2.210 → 2.598 | .411 → .374 | .106 → .093 |
| 20:14, sun 8.04° | 1/.578/.231 → 1/.486/.144 | 2.004 → 2.310 | .371 → .337 | .104 → .092 |

The native ANGLE/D3D11 fixture rendered two 192 × 192 cloud shadow atlas
versions and measured the central 32 × 32 texels, about 6 × 6 km. Direct
transmission min / median / max changed from .201 / .738 / 1 to
.435 / .916 / 1 at 20:00, and from .194 / .921 / 1 to .375 / .977 / 1 at
20:14. Combined aerial and local fog transmission along the central ray
was .976 / .958 / .943 at 1 / 2 / 3 km. The fixture checks that the shadow
map is bounded and that transmission rises in cloudy texels. The existing
facade, horizon, cloud-stipple and night-sky tests passed in the focused
suite. See [Render NOTES](../render/NOTES.md#wave-20-w140).

### Integration requests

Replay the paired frames in [the W140 camera file](../../tools/qa/cameras/wave20-W140.json)
with the integrated cloud display. Inspect the warm sky in open views and
the cool shaded walls in Lisbon.

### Enum requests

None.

## Wave 30 (W189)

Defect 120. Stratocumulus and altostratus coverage, the observer's altitude
relative to the two layers, and precipitation determine the light under
an overcast deck. The direct beam and its solar disc, aureole and shafts
use the weather transmission. At zero directional intensity the existing
render cascade path exits before drawing the shadow maps. Broken cumulus
still uses the spatial cloud-shadow atlas. The same diffuse factor drives
the hemisphere and environment intensity, clouds and the encoded aerial
in-scattering. Aerial transmittance and the weather controller retain
their existing models.

The Hamburg measurements reported by Kasten and Czeplak give global
horizontal transmittances of approximately 16% for fully overcast
nimbostratus, 18% for stratus and 27% for altostratus. Cabauw observations
distinguish the effect of thick overcast from the alternation of direct
sun and cloud shadows under broken cloud. The game's target is a nearly
absent beam and a 23–25% multiplier on its existing diffuse scene terms
under the rainy presets. This is a scene-linear calibration informed by
those measurements. [Hamburg observations](https://doi.org/10.1016/0038-092X(80)90391-6),
[tabulated transmittances](https://www.cibse.org/media/tnal5uie/solar-radiation-long-wave-radiation-and-daylight-updated.pdf#page=41),
[Cabauw observations](https://essd.copernicus.org/articles/15/2139/2023/)

A rainbow requires a live beam, a sunward gap, and precipitation in the
opposite direction. The gap and shower probes sample the advected cloud
weather map at two positions. The rendered arc still follows the
antisolar direction and fades out by 42° solar elevation. The map is a
regional proxy for shower structure at the scale of kilometres.
[National Weather Service rainbow optics](https://www.weather.gov/fgz/Rainbow)

Daytime rain concentrates the existing particle counts into a 46 × 46 ×
30 m foreground volume. It projects 10–20 cm streaks using the render
viewport and camera, and uses an 8 m/s fall speed with wind drift. The
daytime volume and opacity blend back to the original night treatment
through twilight. Clear dry conditions keep zero rain and rainbow.
Captures with explicit weather use the same fixed warm-up as regression
shots, with streaming stepped at zero simulation time and at least 13
simulated seconds before the final draw.

```js
weatherLight(air, elevation, height) // { deck, beam, diffuse }
showerAt(map, size, air, { e, s, height }, { x, y, z }) // { sunGap, rain }
rainbowStrength(air, elevation, directIntensity, deck, { sunGap, rain }) // number, 0–1
```

`air` is the current weather snapshot, `elevation` is the apparent solar
elevation in degrees, `height` is metres ASL, and `e, s` are grid metres
with south positive. `map` holds the RGBA bytes from `makeWeatherMap(size)`.

### Measurements

`node client/sky/tools/weather-probe.mjs` uses the recorded poses, v10
terrain heights for the eye-height entries, and the same 13.267 s
simulation schedule on both paths. It starts dry. The architect's earlier
wetness readings of 0.72 for the Atlantic front and 0.66 for the storm
were taken with a different starting wetness. Direct intensities below
are game units. Diffuse is the multiplier relative to the preceding
lighting at the same pose and preset.

| Camera and preset | Rain | Wetness | Cover | Direct before → after | Diffuse | Rainbow before → after |
|---|---:|---:|---:|---:|---:|---:|
| Rua Augusta, clear | 0.000 | 0.000 | 0.156 | 3.304 → 3.304 | 1.000 | 0.000 → 0.000 |
| Rua Augusta, Atlantic front | 0.630 | 0.333 | 0.715 | 1.987 → 0.000 | 0.251 | 0.329 → 0.000 |
| Ribeira, storm | 1.000 | 0.446 | 0.884 | 1.448 → 0.000 | 0.230 | 0.006 → 0.000 |
| Ponta Delgada, Atlantic front | 0.630 | 0.333 | 0.715 | 2.007 → 0.000 | 0.251 | 0.329 → 0.000 |
| Braga, Atlantic front | 0.630 | 0.333 | 0.715 | 2.084 → 0.000 | 0.251 | 0.329 → 0.000 |
| Nazaré fort, storm | 1.000 | 0.446 | 0.884 | 1.470 → 0.000 | 0.230 | 0.006 → 0.000 |

The same clear Ribeira, Ponta Delgada, Braga and Nazaré poses give direct
intensities of 3.618, 3.123, 2.957 and 3.407 respectively on both paths,
with diffuse factors of 1 and rainbow strength zero.

With the generated weather map at Ribeira at 20 m ASL, a transition from
storm to Clear Nortada produces a peak rainbow strength of 1.000 at
5.800 s into the clearing. The complete storm has strength zero.

At 1280 × 720, the isolated ANGLE rain draw uses 3,000 seeded particles,
67° FOV and a 1.65 m eye. Pixels above alpha 0.04 rose from 75 to 506 at
rain 0.30, from 293 to 1,117 at rain 0.63, and from 459 to 1,847 at
rain 1.00. The dusk front rose from 293 to 1,009. The native fixture
compares raw rain draw buffers. Integrated HDR and street occlusion are
host checks. The wet material findings are in
[Ground NOTES](../ground/NOTES.md#wave-30-w189).
The full-night front changes zero pixels above alpha 0.04. Mean
absolute raw RGBA change is 1.46 × 10⁻⁹, with a peak of 0.00213 near
the shader's alpha discard threshold.

The focused serial Node run passed 253 of 253 Sky, Ground and QA capture
checks in 112.82 s. It covered the 12-second preset transition, the
sunward and antisolar gates, the existing dry golden and dusk controls,
legacy night drizzle, the native rain and wet material draws and the
non-regression capture schedule through a fake CDP session.

```powershell
node --test --test-concurrency=1 'test/sky/*.js' 'test/ground/*.js' test/qa/national-tour.test.js
```

The full serial run used 170 test entry points and finished in 721.19 s.
It passed 2,161 checks, recorded zero failures and skipped two checks
that require the unavailable raw Copernicus TIFFs. The full run repeated
the rain readback with the same coverage values. Render's existing
neutral-terrain ANGLE fixtures measured a peak RGBA delta of zero for
the untextured case and 2.98 × 10⁻⁸ for the painted case, each over
32,768 pixels.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

### Integration requests

The mandatory isolated launcher stopped at Windows process discovery
with `Cannot read Win32_Process: Access denied` before a browser opened.
Integrated screenshots and the ≤ 0.1 national-tour frame-delta threshold
remain unmeasured. Use pre-W189 `4147fd7` and that same revision with W189
applied, with v10 tiles on both. The camera exporter supplies the four
weather repros, Lisbon dusk and night angles and paired clear controls.
It also exports the 38 clear national-tour poses.

```powershell
New-Item -ItemType Directory -Force logs/qa | Out-Null
node client/sky/tools/weather-probe.mjs --cameras | Set-Content -Encoding ascii logs/qa/w189-weather.json
node client/sky/tools/weather-probe.mjs --national-clear | Set-Content -Encoding ascii logs/qa/w189-national-clear.json
node tools/qa/tour.mjs http://localhost:8081 logs/qa/w189-weather.json logs/qa/w189-before
node tools/qa/tour.mjs http://localhost:8080 logs/qa/w189-weather.json logs/qa/w189-after
node tools/qa/compare.mjs logs/qa/w189-before logs/qa/w189-after logs/qa/w189-comparison
```

For the wet pairs, inspect the disappearance of hard sun shadows and rainbows
under the decks, the rain in front of street facades, and the pavement
sheen, including the night lamp glints at Rua Augusta.

```powershell
node tools/qa/tour.mjs http://localhost:8081 logs/qa/w189-national-clear.json logs/qa/w189-clear-before
node tools/qa/tour.mjs http://localhost:8080 logs/qa/w189-national-clear.json logs/qa/w189-clear-after
node tools/qa/compare.mjs logs/qa/w189-clear-before logs/qa/w189-clear-after logs/qa/w189-clear-comparison
$clear = Get-Content -Raw logs/qa/w189-clear-comparison/metrics.json | ConvertFrom-Json
if ($clear.compared.Count -ne 38 -or @($clear.compared | Where-Object { $_.metrics.meanAbsoluteDifference -gt 0.1 }).Count) {
  throw 'The clear national-tour comparison did not meet the W189 limit'
}
```

### Enum requests

None.

## Wave 30 (W193)

Defect 123. Mid-month climatology sets a retention line and potential
summit depth for Estrela, northern mountains, the rest of the mainland,
Pico and Madeira. The mainland uses continuous spatial blends. Retention
adds a decaying contribution from deterministic weather sampled at noon
on the preceding four days. The present blended air mass lowers the
snowline and adds fresh snow in a cold front or storm. A warm, dry preset
raises the line and reduces the depth. Snapshots depend on the UTC day,
zone and current weather fields. They are independent of session length,
camera route and the controller's transient wetness history. Setting a
manual preset supplies the present air mass and keeps the deterministic
antecedent schedule. The monthly numbers are visual calibration values.

Mora and Vieira reconstructed about 120 recent snow-covered days per year
on the Torre plateau and compared satellite cover at roughly 1,500, 1,600,
and 1,800 m. IPMA reported roughly 50 cm at Torre and 25 cm at 1,650 m
during the January 2020 event, with a rapid late-month thaw. Its January
2026 mainland report records episodic snow across the North and Centre.
The rare Madeira dusting follows observations above about 1,500 m, and
Pico Natural Park documents prolonged snow deposits in the summit
habitat. These anchors inform the range of the game profiles.
[Mora and Vieira, Finisterra](https://doi.org/10.18055/Finis37506)
· [IPMA Estrela event](https://www.ipma.pt/pt/media/noticias/news.detail.jsp?f=Neve_Serra_Estrela_Janeiro.html&print=true&y=2020)
· [IPMA mainland report](https://www.ipma.pt/resources.www/docs/im.publicacoes/edicoes.online/20260313/FvTHXCNlkkXzTHuuxaHk/cli_20260101_20260131_pcl_mm_co_pt.pdf#page=22)
· [IPMA Madeira report](https://www.ipma.pt/resources.www/docs/im.publicacoes/edicoes.online/20100308/VbjEPakHoigENIDJLiEu/cli_20100101_20100131_pcl_mm_md_pt.pdf#page=4)
· [Pico Natural Park](https://parquesnaturais.azores.gov.pt/pt/parques/5/areasprotegidas/30)

Precipitation uses an estimated near-surface wet-bulb zero level and a
6.2 K/km lapse rate. A soft overlap turns liquid streaks into shorter,
faster wet flakes in the transition band, then drifting snow at 1.15 m/s.
Particle lighting uses the existing cloud ambient colour. High still
submits one 3,000-point precipitation draw. At a liquid-only observer
position the runtime selects the existing rain material. This is a
temperature and altitude approximation without an atmospheric sounding.
[Jennings et al., rain and snow thresholds](https://www.nature.com/articles/s41467-018-03629-7)
· [Pettersen et al., precipitation phase observations](https://doi.org/10.3390/rs13112183)

### Interfaces

```js
createSnowClimate() // (instant, zone, air = {}) => { zone, plain, north, estrela, active }
snowAt(climate, e, n) // [retentionLineASL, potentialDepthMetres, wetBulbZeroASL]
precipitationPhase(freezing, height) // { rain, sleet, snow }, fractions in [0, 1]
snowUniforms(uniforms) // live scene-specific terrain and scatter references
updateSnowUniforms(state, climate, originE, originN) // void
```

`instant` is UTC milliseconds or a Date. `air` uses the rain, storm and
heat fields from the existing weather snapshot. The terrain data, weather
presets and public weather service API remain compatible with existing
callers.

### Verification

At Torre on 21 December the calibrated clear line and potential depth
are 1,586 m and 0.254 m. After a storm preset settles they are 1,323 m and
0.609 m. In the 13 s replay the storm at Torre is all snow and the Lisbon
Atlantic front is all rain at intensity 0.63. The isolated native profile
produced 650 visible pixels in mixed sleet and 2,821 in pure snow at High.
In the focused paired run on the RTX 5080, the 3,000-point draw p50/p95
was 0.004 / 0.082 ms for legacy rain and 0.004 / 0.041 ms for snow.
These synchronized wall timings under shared desktop load exclude
streaming, atmospheric passes and the rest of the frame. The warm-rain
test still matched the W189 night particle footprint.

The full serial run passed 2,177 tests with two raw Copernicus TIFF skips.
Its paired precipitation p50/p95 was 0.003 / 0.039 ms for rain and
0.003 / 0.015 ms for snow. The
[Landscape notes](../landscape/NOTES.md#wave-30-w193) record the full
command and terrain timing.

For the 15 January 2027 noon replay at Pico, a 13 s clear-weather warm-up
gives a reference retention line of 2,056 m ASL, a potential summit
depth of 0.181 m and a wet-bulb zero level of 2,081 m. Slope, aspect and
shelter determine the visible edge. The regional water management plan
describes recurring winter snow at the highest elevations, and the
flora survey gives about 2,000 m as the elevation above which snowfall
can occur. Field observations also describe lingering snow on sheltered
upper slopes. Together they support an upper-mountain cap as a plausible
clear-day result. The exact January retention altitude and extent remain
model estimates. The Pico climate profile was left as originally tuned.
[Azores regional water management plan, p. 14](https://servicos-sraa.azores.gov.pt/grastore/DRA/PGRHA_2022-2027/PGRH-A_2022-2027_RT_Parte2_VOL6-PIC.pdf#page=14)
· [Pico flora survey](https://www.gbif.org/pt/dataset/f40f80dc-1815-4e73-9097-9d7893d87f6f)
· [Purvis et al., Pico field study](https://repositorio.uac.pt/bitstream/10400.3/2121/1/LMSpp35-50_PURVIS_etal-N12A.pdf#page=2)

### Integration requests

The architect verified falling snow at Torre and kept the lowland
precipitation controls. Landscape uses the live, grid-corrected sun
for filtered glints and reads the shared snow state to enable the
nearby tor shadow batch over snow. Terrain white balance is applied
to the resolved snow lighting. Sky lighting and the precipitation
phase are unchanged in the second resume. The architect will capture
the revised finish in High using the
[Landscape notes](../landscape/NOTES.md#wave-30-w193).
The second-resume focused and full runs passed the frozen-precipitation
profile and the warm-rain regression. In the full run, the paired
3,000-point draws measured 0.004/0.095 ms for rain and 0.004/0.084 ms
for snow (p50/p95 under shared load), with a median paired ratio of 0.989.

### Enum requests

None.

## Wave 30 (W196)

Defect 126. Daytime liquid precipitation uses seeded drops in a wrapped
58 × 42 × 58 m volume anchored in zone metres. Three terminal speeds are
4.70, 7.05 and 9.40 m/s. Wind and crosswind motion apply to both the drop
position and its velocity. The two projected endpoints of the 1/34 s
exposure give distance scaling and foreshortening. The 1.8–4.8 mm cores
use a sub-pixel coverage boost within that footprint. Opacity peaks at
0.64 and the active point fraction follows the current liquid rate. The
W189 cloud fill limits radiance per channel, and the mix with shaded
ground increases the visible contrast when looking down through the rain.
Scene-linear blending and depth testing account for the background and
geometry. Frame rebasing preserves the world phase.
[Garg and Nayar, Vision and Rain](https://doi.org/10.1007/s11263-006-0028-6)

Rain extinction starts at 150 m. It integrates an effective distance of
`x² / (x + 750)`, where `x` is distance beyond 150 m in metres, so the
foreground keeps its contrast and distant surfaces converge toward the
dimmed, desaturated local fog colour. The fourth-power calibration of the
unitless liquid rate gives fully developed 2% contrast visibility of
5.17 km at 0.63, 1.56 km at 0.85 and 0.82 km at 1.00. The onset ramp
extends these distances near the camera.
[Visibility measurements during precipitation](https://doi.org/10.1175/2009JAMC1927.1)

The aerial perspective atlas holds rain colour and normalized extinction
in one texel of the zero-distance slice, which has an analytic value for
ordinary air. The existing surface transport samples that texel beyond
150 m and applies the rain transmission before the original height fog.
The sky dome, cloud lighting, PMREM, weather state and the base fog use
their regular inputs. Clear, fog, snow and full-night controls have zero
rain extinction. Twilight hands off to the existing night draw. W193's
frozen precipitation retains its original draw and phase thresholds.
Localized rain curtains were omitted.

### Verification

The sky suite passed 35 of 35 checks in 18.92 s on Node 24.19.0. Native
ANGLE on the RTX 5080 (D3D11) rendered at 1280 × 720 after 13.267 s of
weather warm-up. The fixture uses the survey cameras and weather with
synthetic dark surfaces and distance bands. The daytime values include
the game's Filmic curve at fixed exposure and sRGB encoding. Streaks-off
and streaks-on draws share the same background and haze. The three vHP
samples are consecutive 30 Hz frames. The p2 pairs compare the base frame
against the highest p2 with rain.

| Fixture | vHP off → on | Minimum gain | p2 base → rain |
|---|---:|---:|---:|
| Rua Augusta, eye-level Atlantic front | 0.44 → 2.08 / 2.08 / 2.07 | 1.63 | 40.22 → 40.22 |
| Nazaré, 180 m storm | 0.30 → 2.42 / 2.43 / 2.45 | 2.12 | 56.57 → 56.08 |

Nazaré's far-bay contrast (p98 minus p2) fell from 4.19 to 1.28. In the
245 m Braga front, mean luma went from 108.27 to 106.35 and p2 went from
55.26 to 55.51. Storm and front rain-only transmission at 150 m is 1.000
for both. At 300 m it is 0.887 and 0.981, and at 1,000 m it is 0.114 and
0.711. The tests enforce distance, rate, near-field p2, Braga mean and
the 1.5 minimum vHP gain across all three frames for each daytime pose.

In the Alfama-pose fixture, vHP over the simulated lamp pool was 0.04
with streaks off and 0.16 with each of the `5deca05` and current streak
draws. The streaks changed 15 pixels by at least two luma levels, with a
peak change of 10.11. This measures the legacy streaks over a lit
background. The integrated appearance around the street lamps remains
unverified for the resumed change.

In the isolated aerial alpha draw, 44,261 pixels exceeded 0.015 alpha
with a peak of 0.640. A centred drop at depths of 6 m and 18 m had bounds
of 2 × 20 and 2 × 6 pixels. At High and 1440p, the isolated blended point
draw uses 36,000 points. The paired wall-time p50/p95 on the sky run was
0.003/0.080 → 0.010/0.102 ms from the 3,000-point legacy draw, with a
paired median ratio of 3.789. These timings cover the draw into the
fixture target. The test does not time the world scene, depth or post FX.

The first full-suite attempt stopped after the ground-water scope checker
flagged the 33-row prototype's GLSL lookup functions. The final layout
uses the original 256 × 32 atlas and its original sampler interface. The
three ground-water shader tests passed with that layout.

The completed serial suite ran 176 entry points in 608.94 s. It passed
2,187 checks with zero failures and two skips for unavailable raw
Copernicus TIFFs. The paired High storm point draw in this run measured
0.002/0.072 → 0.010/0.023 ms p50/p95, with a paired median ratio of 4.023.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The complete 11-pose survey remains in `test/sky/rain-cameras.json`.
The architect's integrated measurements cover the initial W196 change.
The resumed verification used the native fixture. The full-scene mean,
edge filtering and dry/fog and snow control differences for this revision
remain to be measured with the survey.

### Enum requests

None.

## Wave 30 (W197)

### Lamp-lit rain

W196's dense rain and haze use the daylight blend. At the Rossio
survey time that blend is zero, leaving the legacy night rain. The
first W197 pass sampled lamp light from a camera-centred precipitation
volume with a 58 m horizontal span and a 42 m view-depth cutoff. A
lamp about 71 m ahead of the Rossio camera could not light those drops.

The updated layer shares Ground's frustum- and occlusion-filtered
source list. Each lamp draws a deterministic group of 640 candidate
drops around the mounted emissive glass. The cone widens downwards,
tilts with the modern fixture's existing pool offset and fades with
distance. It has a soft edge from 6 to 8 m and follows the lens-to-base
height. Thin warm streaks depth-test against the scene. The layer
submits one draw with at most 7,680 points and uses its own fall clock.
The daytime streak shaders and haze match 7208d37 ignoring comments and
whitespace. The legacy and frozen precipitation paths retain their
existing timing and parameters.

### First-resume verification

The native ANGLE/D3D11 test uses the Rossio pose and the right-hand
wall-lamp glass at (27.375 m east, 17.701 m ASL, 70.893 m north)
relative to the camera's horizontal position. Its lens projects near
(850, 302). The measured window is x=825–874, y=289–333 from the
top left at 1280 × 720. Three frames start at 13.26 s, 30 Hz, with
fixed sRGB encoding over a synthetic HDR background. The old layer's
volume excludes this lamp, so the baseline here is the legacy dark
rain. The high-pass is the RMS vertical second difference of luma in
8-bit sRGB units.

| Weather | Vertical high-pass before | Vertical high-pass after |
|---|---:|---:|
| Atlantic front | 0.01–0.83 | 11.57–11.74 |
| Storm | 0.02–1.40 | 13.56–13.95 |

The lower control region is identical in the paired native readback.
The daytime ANGLE controls reproduce Rua Augusta's high-pass values
2.08/2.08/2.07 and Braga's mean luma 106.35. See
[Ground NOTES](../ground/NOTES.md#wave-30-w197) for the projected
calçada measurements and the source-position diagnosis.

The focused High 1440p draw measured 0.003/0.023 ms p50/p95
with clear cone uniforms and 0.006/0.079 ms with 12 live cones.
The full-suite sample measured 0.004/0.097 ms and 0.007/0.216 ms.
Ground and Sky passed all 257 tests in the focused serial run.
The complete suite ran once across 176 source entries. It passed
2,192 tests with zero failures and two unavailable Copernicus TIFF
checks skipped.

### Second resume

The lamp layer now uses one fall velocity with a horizontal component
driven by the local wind. Each trace starts with a 1/30 s exposure. The
shader extends distant traces along their projected axis to 10 px at
720p, using a subpixel core and tapered ends. The narrower downward
beam fades above the lens, across its sides and towards the paving.
Forward scattering raises the warm highlight when the eye faces the
lamp through the rain. The draw still submits up to 640 candidates per
lamp and 7,680 in total.

`test/sky/rain-profile.test.js` now reads the rain and storm poses from
`wave30-night-rain.json`. It measures the projected traces emitted for
the same right-hand fixture at 1280 × 720, for three frames starting
at 13.27 s. Aspect uses projected length divided by core width plus
the one-pixel filter. The height split uses each projected trace's
centre relative to the projected lens. The angle is measured from the
downward screen vertical.

| Rossio storm frame | Traces | Mean length | Mean aspect | Mean slant | Angle spread (SD / range) | Above / below |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 104 | 10.00 px | 8.20:1 | 5.31° | 0.18° / 0.72° | 0.0% / 100.0% |
| 2 | 102 | 10.00 px | 8.20:1 | 5.28° | 0.17° / 0.75° | 1.0% / 99.0% |
| 3 | 102 | 10.00 px | 8.20:1 | 5.29° | 0.17° / 0.75° | 0.0% / 100.0% |

Replaying the preceding shader in the same fixture produced 210–219
projected traces per storm frame at 2.04–2.09:1 and 14.12–14.32° angle
SD. In the new draw 380–443 pixels gain over two luma levels per storm
frame, compared with 454–483 previously. The storm window high-pass
is 3.41–4.19 with the revised layer and 0.00–1.60 with only legacy rain.
The matched 20 m single-drop views give 6.84× as much linear luma in
backlight as in front light.

Under shared desktop load, a paired native High 1440p measurement of
both shaders with 12 live cones gave 0.021/0.158 ms p50/p95 before and
0.026/0.170 ms after, with a median paired ratio of 0.906. The daytime
streak and haze shader sources match the preceding pass apart from
whitespace. The updated measurements use native fixtures. Full-game
frames for this revision still require the architect's capture.

Ground and Sky passed 257 tests. The complete serial suite ran once
over 176 entries with 2,192 passes, zero failures and two skips for
unavailable Copernicus TIFFs.

### Capture comparison

The architect reported clear-night control differences of 0.066 for
Rossio and 0.014 for Belém, and 0.024 for rainy Alfama. The supplied
daytime rain differences were 0.38 at Rua Augusta and 0.27 in Braga.
These are from the preceding pass. The resumed check ran without a
browser and has no new full-game image pair. The comparison tool can
read existing 1280 × 720 captures of the same v10 cameras after 13 s
of warm-up. It reports both the upper-air and the near-lamp high-pass,
ground mean against the clear frame and the positive reflection streak
count and mean length. For streak detection use 7208d37 without the
W197 edits as the reference to isolate the new local returns.

```powershell
node test/sky/night-rain-capture-metrics.mjs <before-directory> <after-directory>
```

### Enum requests

None.

## Wave 30 (W208)

Defect 140. The night draw now uses 9,000 points in one interleaved buffer. The
310 bright anchors include 228 systems at V < 3.5 and declination > −45°,
including epsilon and delta Cygni and alpha Cephei. The catalogue uses rounded
J2000 coordinates, visual magnitudes and measured colour indices. Close
multiple systems share a point. The extra stars follow the naked-eye count
curve and Galactic-plane density, with a 0.3° exclusion around anchors brighter
than magnitude 4. Every qualifying entry in an independent 300-star,
Hipparcos-ranked reference matched an anchor within the precision of its
printed coordinates (0.16° tolerance). No catalogue assets or services are
fetched at runtime.

`STAR_ANCHORS` uses four packed integers per record. Its 8,709-byte source
and 3,714-byte generator total 12,423 bytes. The buffer occupies 180,000 bytes
for 9,000 points (was 30,000). In one startup probe under desktop load,
field generation was 2.37 → 24.67 ms. At Douro, 744 → 4,496 points are above
the horizon, with 206 → 1,268 in the 67° vertical FOV before tone mapping.

The point fragment integrates a normalized tent over each physical pixel
using the projected position and current render viewport. It uses B−V tint,
subtle ±2.2% twinkle and a magnitude response that rolls off below night
bloom. Urban and moonlight adaptation lower the limiting magnitude. The
Milky Way has a signed Galactic longitude profile, with Scutum and Sagittarius
clouds, a continuous dust lane from Aquila into Cygnus and a dim outer Galaxy.
The filter samples the existing 3D noise for low-frequency variation.

The baseline cloud test found positive radiance above the clear sky at
225,505 Douro pixels, up to 0.00481 scene-linear luma. The closest city
source is 23.05 km away and the Moon is at −29.6°. The new night composite
limits premultiplied cloud light to below the airglow behind it and allows
warm local spill from sources within 15 km. The change blends in during deep
twilight and fades as the illuminated Moon rises. The Lisbon 14 June 2026,
14:30 WEST clear-weather sky and clouds were byte-identical in the ANGLE fixture.

### Interfaces and reproduction

```js
createStarField(count = STAR_COUNT) // Float32Array [J2000 x, y, z, V, B−V] per point
BRIGHT_STARS // readonly rows [RA degrees, declination degrees, V, B−V]
STAR_COUNT // 9000
localCloudGlow(sources) // number in [0, 1], using cityLights() source distance and strength
```

```powershell
node --test --test-concurrency=1 'test/sky/*.js'
node client/sky/tools/shader-smoke.mjs --dark-sky
node client/sky/tools/shader-smoke.mjs --galaxy
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The full run uses the repository's explicit test inventory because default
discovery in the workspace with the national bakes produced no results
after eight minutes.

The paired native harness loads the W208 baseline at `225e658`, runs the
production GLSL in ANGLE D3D11 on an RTX 5080, and applies the r170 AgX
transform to readback at the game's +1.25 EV ceiling. It uses 1280 × 720
linear half-float scene targets and High's quarter-resolution clouds. The
Alqueva full-Moon control fixes its illumination at 1 and altitude at 40°.
The star count uses local maxima at least 6 luma units above a 9 × 9 median
in display sRGB, restricted to pixels that gained star radiance. Deneb is at
84.5° altitude at Douro, so the band measurement uses the Cygnus–Cepheus reach
at Galactic longitude 107°, with the reference at b = +25° at the same altitude.

| Metric | Baseline | W208 |
|---|---:|---:|
| Douro detected stars, cloud-free | 195 | 1,083 |
| Douro detected stars, `clear_nortada` clouds | 195 | 1,073 |
| Belém detected stars, cloud-free | 188 | 23 |
| Alqueva detected stars, full Moon | 140 | 29 |
| Douro band/off-band display-luma ratio | 2.364 | 3.105 |
| Belém band/off-band display-luma ratio | 1.042 | 1.018 |
| Belém/Douro ratio of hemispheric band peaks, scene-linear | 2.77% | 0.68% |
| Douro cloud pixels lifting luma by > 0.00005 | 225,505 | 0 |
| Pan energy change, median / p95 | 50.45% / 385.61% | 0.047% / 0.290% |
| Max phase/DPR departure from median energy, magnitude 1 | 58.49% | 0.030% |
| Max phase/DPR departure from median energy, magnitude 6 | 100% | 0.040% |

The 0.1° yaw pan tracks baseline and candidate star peaks with a 5 × 5
aperture, subtracting the corresponding star-free frame before summing
energy. The isolated probe samples 64 sub-pixel phases per DPR. For a
magnitude 6 star the minimum peak lift over those phases is 7.85, 7.21 and
6.44 in 8-bit display luma, at DPR 1, 1.5 and 1.75 respectively. The
magnitude 1 star peaks at 0.054 scene-linear luma including the background,
below the night bloom prefilter's 0.28 luma start.

Paired GPU times below are ranges from two batches of 60 queries per
variant, in before / after / after / before order, measured under desktop load.

| Pass | Baseline median / p95 (ms) | W208 median / p95 (ms) |
|---|---:|---:|
| Sky display at 1280 × 720 | 0.021–0.022 / 0.023–0.026 | 0.024 / 0.025–0.027 |
| Star draw at 1280 × 720 | <0.001 / 0.001–0.003 | 0.001 / 0.005 |
| Sky display at High, 2560 × 1440 | 0.085–0.086 / 0.097 | 0.096 / 0.105–0.107 |
| Star draw at High, 2560 × 1440 | <0.001 / 0.001–0.006 | 0.001 / 0.005–0.008 |

The 1440p display and star medians increased by at most 0.012 ms combined in
this fixture, within the +0.15 ms budget. During the serial suite, the extra
hemispheric scan repeated the correctness checks and kept the same medians.
Its two candidate 1440p display p95s were 0.285 and 0.105 ms versus a
baseline of 0.096–0.097 ms. One loaded p95 therefore exceeded the +0.15 ms
margin. The sky suite passed 40 tests.
The magnitude bins contain 176 / 510 / 1,600 / 4,800 / 9,000 stars at
V ≤ 3 / 4 / 5 / 6 / 6.5. The faint plane-to-pole density ratio is 2.772,
and 25 named anchors passed the 0.1° position check.

The full serial inventory completed in 991.001 s with 2,442 passes, two
failures and two skips. The failures were the pinned-baseline payload
equality checks in `test/workers/measure-urban-infill.mjs` (Baixa) and
`test/workers/measure-urban-pool.mjs` (tile `0/0/-94/-94`). Those checks
run the tile worker without the night display and star modules. The tree
also received other workers' integrations during the run.

### Limits and integrated replay

Faint stars are synthetic and variable stars use one reference magnitude.
The native harness measures isolated passes and omits terrain, temporal AA,
auto-exposure history, grading and the full Three.js frame. It used the local
ANGLE libraries without a browser process.

Use `douro-milkyway` in `tools/qa/cameras/wave30-sky-crowd.json` at High,
with an explicit `clear_nortada` override and at least 13 s of weather
settling. This is 41.16° N, 7.54° W, eye 5 m,
yaw 0, pitch 0.6, 12 August 2026 at 00:30 WEST. At the same site and time,
yaw 2.57 and pitch 0.70 frame Scutum and the Sagittarius clouds. For Belém
use 38.6908° N, −9.2146° longitude, the same time and preset, yaw 0 and
pitch 0.60, at 15 m ASL.

### Research

- [British Astronomical Association cross-identifications and B−V](https://britastro.org/computing/data_bright.html)
  and the [Hipparcos main catalogue](https://heasarc.gsfc.nasa.gov/W3Browse/catalog/hipparcos.html).
  The [300-star Hipparcos ranking](https://www.spektrum.de/sixcms/media.php/1308/sterne-die-hellsten.pdf)
  supplies the independent completeness check.
- [SIMBAD epsilon Cygni](https://simbad.u-strasbg.fr/simbad/sim-id?Ident=Epsilon+Cygni),
  [alpha Cephei](https://simbad.u-strasbg.fr/simbad/sim-id?Ident=%2A+alf+Cep) and
  [beta Leporis](https://simbad.u-strasbg.fr/simbad/sim-id?Ident=Beta+Leporis)
  supplied astrometry and photometry cross-checks.
- [NASA Scientific Visualization Studio's Deep Star Maps](https://svs.gsfc.nasa.gov/4851/),
  [the Cygnus Rift](https://science.nasa.gov/image-article/apod-2020-august-26-cygnus-skyscape/)
  and [the Aquila–Scutum Great Rift](https://apod.nasa.gov/apod/ap161110.html)
  were references for the analytic band.
- [Three.js r170 tone mapping](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js)
  gives the AgX reference transform for the readback.

### Integration requests

Capture the integrated Douro and Belém controls above at High and compare
the dark lane, urban washout and star visibility with the native profile.

### Enum requests

None.


## W208 round 2 — Postprocessed night targets

The full 9,000-entry field remains deterministic. At a dark site, 4,003
entries up to V 5.85 are submitted as points. The very faint population is
represented by the diffuse galactic light. Star-view extinction is evaluated
once per visible vertex. The brightest stars use a capped HDR core and a
separate soft wing, with a flat centre and tapered coverage for stable
SMAA peaks. The Milky Way gains a Scutum cloud, a Sagittarius cloud and a
continuous dust lane once the Sun is sufficiently far below the horizon.
The original sky and star path supplies the daylight, dusk and bright-Moon
controls. Urban night views retain the original diffuse sky and show only
the upper end of the magnitude range.

### Native replay

```powershell
node client/sky/tools/shader-smoke.mjs --dark-sky --time "--three=$three170Build" "--smaa=$threeExamplesJsm"
node --test test/sky/index.js 'test/sky/*.test.js'
```

Supply the local Three.js r170 build and its local `examples/jsm` directory.
The measurement below loaded the exact r170 AgX shader chunk and used the
locally installed r186 SMAA shaders and lookup textures. ANGLE D3D11 on an
RTX 5080 ran the project's High exposure meter and reduction, exposure
pass, four bloom levels, Filmic/AgX display shader, Lisbon LUT, sharpness,
vignette, sRGB encoding and SMAA to RGBA8. HEAD was `36d8189`. The two
variants share the camera inputs, cloud history and weather. Night
exposure reached +1.25 EV in both. The dusk and noon control exposures
were +0.50 and −1.009 EV respectively.

The replay uses the declared `eye` heights as absolute sky observer inputs
and the prescribed camera orientation, time and weather. Clear Nortada
also supplies the two control poses without a named preset. The separate
full-Moon control fixes illumination to 1 and altitude to 40 degrees.
Constellation-centred poses and a moonless spring Arcturus pose cover
members beyond the original frame edges. Terrain, buildings, emissive
scene geometry, streamed horizon occlusion and gameplay exposure history
are outside this native fixture. The architect's capture retains those
inputs and supplies the in-game check.

### 1280 × 720 final display luma

Readable counts use distinct peak pixels at least 20 levels above a
sky-only reference processed with the same exposure. Weak counts include
catalogue points with a positive lift below 20. Shimmer measures the
absolute change relative to the first peak under a 0.2-degree yaw, from
the stars with V ≤ 3 visible in both frames.

| Pose | Readable HEAD → working | Weak HEAD → working | Mean background HEAD → working | Shimmer p95 / max (%) HEAD → working |
|---|---:|---:|---:|---:|
| douro-milkyway | 140 → 543 | 58 → 5 | 35.27 → 34.16 | 23.01 / 23.01 → 1.45 / 1.53 |
| douro-south-sagittarius | 129 → 472 | 46 → 19 | 39.1 → 38.51 | 29.09 / 29.09 → 0.45 / 2.9 |
| alqueva-winter-orion | 107 → 439 | 53 → 6 | 38.91 → 36.8 | 25.74 / 25.74 → 0 / 0.1 |
| lisboa-night-city | 88 → 7 | 56 → 3 | 55.6 → 55.6 | — |
| lisboa-dusk-air | 0 → 0 | 0 → 0 | 128.72 → 128.72 | — |
| baixa-noon | 0 → 0 | 0 → 0 | 134.39 → 134.39 | — |
| Alqueva full Moon | 63 → 63 | 123 → 123 | 60.2 → 60.2 | — |
| Orion | 147 → 593 | 47 → 0 | 34.51 → 30.25 | 18.21 / 20.01 → 0.1 / 1.47 |
| Cassiopeia | 143 → 578 | 47 → 0 | 32.18 → 31.72 | 19.3 / 19.3 → 0.33 / 1.47 |
| Summer Triangle | 165 → 607 | 35 → 0 | 29.22 → 29.03 | 23.56 / 23.56 → 0.35 / 7.12 |
| Plough | 139 → 408 | 42 → 0 | 33.15 → 31.13 | 13.63 / 13.63 → 0.1 / 0.1 |
| Arcturus | 151 → 396 | 44 → 0 | 30.32 → 27.28 | 25.3 / 25.3 → 1.45 / 1.51 |

Douro counts increase by 3.88× north and 3.66× south. At the south pose,
the mean Scutum/Sagittarius core and its same-altitude references 30 degrees
away use 1,635 paired samples. The core/reference means are 53.46/30.59 →
60.75/30.16, a ratio of 1.747× → 2.014×. The 241 dust-lane samples and
flanks give 53.34/54.38 → 42.57/57.37, a dip of 1.89% → 25.79%.
The Lisbon city frame changes 713 pixels while its diffuse luma stays at
55.60. All three dusk, noon and full-Moon controls are byte-identical.

| Pose | V ≤ 1 | 1 < V ≤ 2 | 2 < V ≤ 3 | 3 < V ≤ 4 |
|---|---:|---:|---:|---:|
| douro-milkyway | 175.1 → 245.1 | 169.5 → 222 | 144.2 → 195.8 | 120.2 → 139.8 |
| douro-south-sagittarius | 208.3 → — | 142.4 → 232 | 127.1 → 193.8 | 82 → 148.3 |
| alqueva-winter-orion | 225.9 → 248.8 | 152.9 → 228.6 | 133.8 → 203.1 | 94.5 → 150.9 |
| Orion | 217.6 → 247.4 | 166.3 → 228.6 | 146.5 → 204.1 | 91.2 → 147.3 |
| Cassiopeia | — → — | 151.3 → 231.1 | 136.7 → 203.6 | 96.2 → 148.9 |
| Summer Triangle | 225.9 → 248.8 | 217.9 → 250.9 | 132.6 → 200.7 | 116.6 → 153.7 |
| Plough | — → — | 170.4 → 229 | 133.1 → 183.8 | 101.4 → 146.3 |
| Arcturus | 220.5 → 248.1 | 204.7 → 233.6 | 126.8 → 198.7 | 110.9 → 129.9 |

The table gives the lowest individual postprocessed peak in each magnitude
bin, HEAD → working. A dash indicates a bin with no sample in the frame.
Across all rural samples, 0/13 → 12/12, 12/32 → 33/33, 81/83 → 134/134
and 49/49 → 352/352 pass the respective thresholds. All 199 matched
catalogue samples equal or exceed their HEAD peak. The comparisons use
both J2000 coordinates and include repeated stars across views.

| Pose | Star | Peak luma HEAD → working | Halo radius (px) HEAD → working |
|---|---|---:|---:|
| douro-milkyway | Capella | 175.1 → 245.1 | 1.55 → 2.5 |
| alqueva-winter-orion | Sirius | 225.9 → 248.8 | 1.99 → 2.61 |
| alqueva-winter-orion | Rigel | 226.4 → 248.8 | 1.89 → 2.81 |
| Orion | Sirius | 226.6 → 248.8 | 2.38 → 2.52 |
| Orion | Rigel | 226.4 → 248.8 | 1.69 → 2.92 |
| Orion | Procyon | 226.3 → 248.9 | 1.76 → 2.9 |
| Orion | Betelgeuse | 217.6 → 247.4 | 1.82 → 2.43 |
| Summer Triangle | Vega | 225.9 → 248.8 | 1.52 → 2.93 |
| Arcturus | Arcturus | 222.2 → 248.1 | 2.15 → 2.12 |

The halo radius uses connected pixels at least 20 levels above the
sky-only reference. The constellation rank counts brighter nonmembers
within 10 degrees of each member.

| Group | Member order | HEAD ranks | Working ranks |
|---|---|---|---|
| Orion | Rigel, Betelgeuse, Bellatrix, Saiph, Alnitak, Alnilam, Mintaka | 1, 1, 1, 2, 1, 1, 3 | 1, 1, 1, 1, 1, 1, 1 |
| Cassiopeia | Caph, Schedar, Gamma Cassiopeiae, Ruchbah, Segin | 1, 1, 1, 1, 2 | 1, 1, 1, 1, 1 |
| Summer Triangle | Vega, Altair, Deneb | 1, 1, 1 | 1, 1, 1 |
| Plough | Dubhe, Merak, Phecda, Megrez, Alioth, Mizar, Alkaid | 1, —, 1, 3, 1, 1, 1 | 1, 1, 1, 1, 1, 1, 1 |

At 2560 × 1440 on the south Douro view, 60 ANGLE time queries per variant
measured sky compositing and the star draw together. The final asserted
run measured 0.084 → 0.089 ms median, an increment of 0.005 ms. The p95
was 1.153 → 0.468 ms in that run. A separate run of the same shader
settings measured 0.082 → 0.089 ms median and 0.096 → 0.107 ms p95.
The figures cover the sky and star draws at full resolution. The
in-game renderer remains the source for whole-frame GPU timing.

### Test results

The sky inventory passed all 42 tests. The asserted native profile also
passed. The package script's `node --test test/` stopped before test
discovery on Node 24.19.0, so the complete suite ran once with an explicit
inventory of 191 entry points.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=2 @suite
```

In 505.67 seconds, 2,255 tests passed, eight failed including parent
subtests, and two were skipped. The leaf failures were the Ribeira
waterfront build budget (`test/ground/waterfront.test.js`, wall ratio
1.069 against 1.055), the Marinha, Benagil, Peniche and Piedade cliff
buffer hashes (`test/landscape/wave19.test.js`), and the fake-browser
timeout test (`test/qa/index.js`, Windows UserDataDir policy error before
the expected startup deadline).
## Wave 31 (W224)

Defects 162 and 165. At twilight, the standard-material patch samples the
sky-view LUT at the fragment azimuth, 0.0015 in ray elevation above its
ridge or the geometric horizon, whichever is higher. The reference uses the
display's atmospheric background, deck attenuation and local fog. The
aerial in-scatter is bounded per channel by the reference times absorbed
light, and the transmitted surface term rolls off into the remaining
headroom. The correction blends in from 900 m to 6 km and is fully active
from +5° to −12° solar elevation. It reaches zero at +6° and −13°.
The scalar fog fill gives up its constant warm term over the same interval.
The residual weather-light floor then follows `uNight` through twilight.

Fog-bank opacity above density 0.00055 m⁻¹ blends into the height integral
used by terrain, reaching full weight at 0.0015 m⁻¹. The sea horizon uses
the curved ray-to-water hit, the same fog base, height scale, density and
source colour as land. The displayed sky uses the corresponding tangent
column close to the horizon. The fair-air horizon and its shallow fixed-path
veil are retained at lower densities. The ground-to-eye height integral is
evaluated from the lower endpoint to avoid overflow on steep descending rays.

### Interfaces

- `twilightAirWeight(sunY) → number` and `fogLightScale(diffuse, night, twilight) → number`
  take the vertical component of the unit sun vector and normalised lighting
  factors, respectively. `uSkyNight`, `uSkyDeckDarkening` and `uSkyTwilight`
  are live uniform references in the standard-material hook.
- `portugalSkyFog(vec3 ray, float height, float floorHeight, float density, float scaleHeight, float night) → float`
  returns sky fog opacity. The ray is unit length and heights are in metres.
- `seaFoggedHorizonOpacity(vec3 ray, float height, float distance, float density, float scaleHeight) → float`
  integrates the same `portugalLocalFog` between the sea hit and the eye.
  The existing Ocean uniform `oFogBase` supplies the floor height.

### Verification

```powershell
node client/sky/tools/twilight-profile.mjs
node --test --test-concurrency=1 "test/sky/**/*.js" "test/ocean/**/*.js"
node client/ocean/tools/shader-smoke.mjs --wave30-w212 --smoke
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The offscreen ANGLE D3D11 test on an RTX 5080 runs the production sky and
aerial LUTs, the material patch and the Ocean horizon helpers. Across 144
sun-angle/azimuth pairs and 24 pose directions, the maximum ratios to the
reference sky were 0.8608 for the shaded surface and 0.5845 for in-scatter,
by RGB channel in sRGB code units. At −4° the in-scatter was 29 / 13 / 11
towards the afterglow and 6 / 6 / 9 on the opposite side. The table gives
one probe ray per camera with the old scalar fog and the new transport,
using the same representative surface radiance on each side of the comparison.

| Pose | Old terrain RGB | New terrain RGB | Sky RGB |
|---|---:|---:|---:|
| Faro, 21:15 | 98 / 93 / 89 | 47 / 27 / 23 | 61 / 32 / 27 |
| Horta, 21:42 | 86 / 87 / 80 | 13 / 14 / 19 | 15 / 16 / 22 |
| Angra, 21:33 | 93 / 92 / 85 | 62 / 41 / 27 | 92 / 50 / 32 |

Sintra's lower-band luma and chroma step against the sky fell from
15.072 / 35.132 to below 0.001 / 0.001 code values. In Douro morning mist
the corresponding step was 26.440 / 7.562 → 0.210 / 0.136. Across two
sea-hit distances and eight azimuths, the largest sea/terrain luma difference
at equal range was below 0.0001% in Sintra and 0.2057% in Douro mist.
Cabo da Roca golden hour, Baixa noon, Alfama night and Douro Sagittarius
changed by at most 0.0001 code values per channel in the isolated pass.

Sky and Ocean suites passed 161 of 161 in 24.07 s on Node 24.19.0. The
W212 ANGLE water replay also passed. Its primary water masks measured
scene-linear total luma 0.00921 at Faro at 21:15 and 0.00992 at Horta at
21:42, matching the W212 results at the precision documented there.
The W208 postprocessed replay in `--dark-sky --measure-only` mode
reproduced 472 readable stars and sky luma 38.51 at `douro-south-sagittarius`.
The galactic core contrast was 2.014 and the dust-lane dip was 25.79%,
matching both HEAD's background and the W208 round 2 reference.

The full serial run took 629.52 s and returned 2,441 passes, 5 failures
and 2 skips for missing raw Copernicus TIFFs. The failures were outside
the W224 paths:

- `test/buildings/benchmark.mjs` reported a timing regression against
  `3c81b0d`. The paired wall and CPU ratios were 1.1658 and 1.1487,
  against the respective gates of 1.055 and 1.02.
- `test/buildings/wave3.test.js:146` expected roof `attrs` to be undefined
  and received `aRoofFinish`. This case ran twice through test discovery.
- `test/buildings/index.js:410` raised `TypeError: Cannot read properties
  of undefined (reading 'aRoofFinish')` in its material fixture.
- `test/workers/urban-pool.test.js:62` reported `RangeError: Array buffer
  allocation failed` for the Santarém 24-order pooled plan. A filtered
  rerun reproduced the same error in 39.41 s.

### Round 2

The aerial target is 256 × 140. Rows 0–31 hold the original aerial grid
and rain texel. The next 108 rows carry the full 192 × 108 encoded sky
view, copied at texel centres. The twilight comparison uses the original
sky-view footprint through `portugalAerial`. The two shared fragment
samplers are `portugalAerial` and `portugalShadow`.

```powershell
node client/sky/tools/material-budget.mjs <path-to-three-r170-module>
node client/sky/tools/twilight-profile.mjs
```

The budget check submits three.js r170's generated GLSL from the
production material factories, with the environment map and the game's
four custom cascade maps. ANGLE links the programs and reflects the
active fragment samplers, including arrays. It fails above the WebGL2
minimum of 16. The round 1 sky sampler reproduced the painted terrain
link error with Landscape's committed material. Round 2 linked that same
variant at 16. The combined checkout includes W222's two additional
samplers, `lsNativeCover` and `lsCoverEdges`. Both combined terrain variants
still fail ANGLE's 16-unit limit. An in-memory shader diagnostic sharing
those two bindings with the existing mask linked the combined variants
at 15 and 16 and left the checkout untouched.

| Production material or shared program | Round 1 | Round 2 |
|---|---:|---:|
| Ground terrain, committed Landscape, unpainted / painted | 16 / 17 | 15 / 16 |
| Ground terrain, combined Landscape, unpainted / painted | 18 / 19 | 17 / 18 |
| Ground asphalt, sett, calçada, dirt, kerb, rail, grass, bank | 8 | 7 |
| Ground sand, platform and their swash variants | 12 | 11 |
| Ground water and strict-depth ocean lake | 6 | 6 |
| Building facade | 11 | 10 |
| Building tiled/flat roofs and glass | 9 | 8 |
| Building far facade, far tiled roof and detail | 8 | 7 |
| Fallback blocks | 5 | 5 |
| Landmark lioz and Lajido | 9 | 8 |
| Landmark white, Pico walls and Pico plants | 8 | 7 |
| Landscape canopy, grass/scrub and cliff | 8 | 7 |
| Props, character, life walkers, road vehicles and trams | 8 | 7 |
| Decor solid, folding, fish and lamp | 8 | 7 |
| Decor text | 9 | 8 |
| Heritage masonry and rotor | 8 | 7 |
| Ocean surface | 9 | 9 |
| Ocean seabed / underwater / spray and storm spray | 3 / 1 / 0 | 3 / 1 / 0 |
| Ocean deadwood | 8 | 7 |
| Sky display / shafts / legacy stars | 3 / 2 / 2 | 3 / 2 / 2 |
| Sky stars and precipitation draws | 0 | 0 |
| Sky aerial LUT generation | 2 | 3 |

The twilight profile reproduced 0.8608 and 0.5845 for the maximum surface
and scatter ratios across all 168 directions. At all eight Sintra
azimuths the lower-band sky-to-sea luminance and chroma steps were each
under 0.001/255. The W208 Douro control reproduced 472 readable stars,
38.51 mean sky, 2.014 core contrast and 25.79% dust-lane dip. The W212
readback reproduced primary-water luma of 0.00921005 at Faro and
0.00991758 at Horta.

Sky and Ocean passed 161 of 161. The full serial run finished in
614.32 s with 2,444 passes, two failures and two skips for missing raw
Copernicus TIFFs. Both failures came from `test/ground/water-shader.js:64`,
which expected no undeclared identifiers and returned
`['ivec2', 'texelFetch', 'textureSize']`. ANGLE linked the production
ground-water program. The three tests in that file passed when a
test-process-only overlay added those GLSL ES 3 names to the checker's
lists. The full-run totals above include both failures.

The reference represents the atmospheric background with the current
weather deck. The offscreen figure excludes individual screen-space cloud
occluders, reflected scene geometry and the game post chain. The optics
below the Ocean horizon blend retain their separate water material.

### Integrated replay

Use the High preset on v10 and at least 13 simulation seconds of weather
settling. The Faro and Horta dusk cameras also exercise the W212 water.
Heights are metres above sea level. The Douro night height is the v10
sampled terrain elevation (199.02 m) plus the original 5 m eye height.

```json
[
  {"name":"faro","lat":37.0122,"lon":-7.935,"h":80,"yaw":0.12,"pitch":-0.2,"time":21.25,"wait":35,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"horta","lat":38.529,"lon":-28.628,"h":150,"yaw":-1.45,"pitch":-0.1,"time":21.7,"wait":35,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"angra","lat":38.6515,"lon":-27.215,"h":95,"yaw":0.58,"pitch":-0.16,"time":21.55,"wait":35,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"sintra-overcast","lat":38.786,"lon":-9.388,"h":540,"yaw":2.3562,"pitch":-0.25,"time":13,"wait":35,"date":"2026-06-21","weather":"fog_sintra"},
  {"name":"sintra-fog-west","lat":38.786,"lon":-9.388,"h":540,"yaw":1.571,"pitch":-0.05,"time":13,"wait":35,"date":"2026-06-21","weather":"fog_sintra"},
  {"name":"cabo-da-roca-golden","lat":38.7827,"lon":-9.503,"h":175,"yaw":-1.75,"pitch":-0.18,"time":20.1,"wait":35,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"baixa-noon","lat":38.7098,"lon":-9.1446,"h":155,"yaw":-1.35,"pitch":-0.29,"time":12.5,"wait":40,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"alfama-night","lat":38.7118,"lon":-9.13,"h":120,"yaw":1.571,"pitch":-0.35,"time":23.25,"wait":40,"date":"2026-06-21","weather":"clear_nortada"},
  {"name":"douro-south-sagittarius","lat":41.16,"lon":-7.54,"h":204.02,"yaw":3.14,"pitch":0.35,"time":22.5,"wait":35,"date":"2026-08-12","weather":"clear_nortada"}
]
```

### Integration requests

Replay the cameras above in the integrated browser. The native profile
and sampler-budget check live under `client/sky/tools/`.

### Enum requests

None.

## Wave 30 (W316)

The cloud march keeps supplying opacity throughout the day and night. Once the sun
is below the horizon, it skips the daylight cloud lighting and finite-distance
airlight work. The sky compositor uses its existing directional sky sample as
the basis for premultiplied underside light, including the warmer afterglow in
the sunset azimuth. The baked city sources and lunar phase/elevation add broad
fill as the sky darkens. Cloud opacity still screens the sky and stars.

The visible cirrus noise changes from 36 × 6 km by day to 12 × 9 km at
twilight, with a smaller change for altostratus. The mip footprint grows along
the deck at oblique angles. Both adjustments blend with the daylight solution
from apparent solar centre altitude 0° to about 3.44°. Runtime uniform writers,
weather coverage and the existing cloud-shadow density profile retain their
interfaces and settings.

### Interfaces

- `CLOUD_DAYLIGHT_GLSL` exports the shared GLSL function
  `float cloudDaylight(float sunUp)`. The input is the vertical component of
  the unit solar direction. The result is the weight of the daytime solution.
- The Sky plugin API and the cloud render target format stay the same.

### Diagnosis and verification

The supplied `logs/tour-w54/nt-sheet*.png` show the bright converging streaks at
21:30. `nt2-sheet.png` still shows weak clouds at 23:30, particularly over
Évora and Funchal. The clear Nortada preset keeps stratocumulus, cumulus and
cirrus coverage at night. The reduction in contrast originates in lighting
and in the sampled cloud field.

At `n-evora`, the native 21:30 replay of `5c4ac82` measured a peak upper-left
cloud excess of 0.04919 in scene-linear luminance. Zeroing city and lunar
glow produced 0.04841. Suppressing both low cloud layers brought the excess
down to 0.01958, and zeroing the old cloud ambient light eliminated it.
The bright patch came predominantly from the low cloud layers receiving
ambient fill that was too bright for the background. The revised
compositor measured zero positive excess in the same region.

```powershell
node client/sky/tools/shader-smoke.mjs
node client/sky/tools/twilight-cloud-profile.mjs
node --test --test-concurrency=1 'test/sky/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The paired ANGLE D3D11 replay uses the RTX 5080, the production LUTs and a
320 × 180 High cloud buffer with 16 temporal draws for each 1280 × 720 pose.
It loads the baseline's Cloud and Display shaders from Git and gives them
identical inputs. Its scene-linear readbacks exclude terrain, the separate
star point draws and the game's post-process. Baseline camera heights are
the heights above sea level shown in the architect's captures.

| 21:30 pose, 21 June 2026 | Peak sky-frame luma / clear sky, before → after | Opacity anisotropy, before → after | Visible streak RMS retained |
|---|---:|---:|---:|
| Baixa | 5.30 → 1.00 | 2.30 → 2.44 | 1.97% |
| Porto Ribeira | 7.11 → 1.00 | 2.08 → 1.50 | 0.99% |
| Funchal | 4.94 → 1.00 | 1.53 → 1.34 | 3.23% |
| Ponta Delgada | 7.81 → 1.00 | 2.26 → 2.50 | 1.74% |
| Coimbra | 8.54 → 1.00 | 2.43 → 1.74 | 0.37% |
| Évora | 12.02 → 1.00 | 1.48 → 1.27 | 1.04% |
| Alfama | 9.84 → 1.00 | 1.88 → 1.02 | 0.31% |
| Lagos marina | 9.80 → 1.00 | 2.88 → 2.43 | 0.74% |

Anisotropy is the across-wind to along-wind RMS opacity-gradient ratio,
measured in image space relative to the projected wind vanishing point.
Visible streak RMS is the across-wind gradient of the cloud-induced
luminance difference from clear sky. The gates are 2.60 for opacity
anisotropy, 12% of the baseline streak RMS, and 1.06 for the composited
twilight luma ratio. The raw opacity ratio rises in the Baixa and Ponta
Delgada views despite the much lower visible streak contrast.

At the separate −4.00° Baixa solar control, peak luma ratio fell from 4.87
to 1.00 and visible streak RMS fell to 3.41% of baseline. Porto and Baixa
at 15:00 matched in every linear RGBA channel, with zero mean and peak
pixel difference. Both 23:30 controls and Évora at 01:30 retain faint
cloud contrast. Forcing all four layer covers to zero gives zero difference
from the clear sky.

ANGLE linked all 15 shader-smoke programs. Across two paired replays, the
cloud program compiled and linked in 455 → 460 ms and 476 → 512 ms.
Display took 146 → 146 ms and 153 → 159 ms. No draw pass, sampler or
shader variant was added. The following are 60 GPU timer queries per pass
and variant, in ms, from the final replay on the shared desktop.

| Pose | Cloud median / p95, before → after | Display median / p95, before → after |
|---|---:|---:|
| Évora 21:30 | 0.021 / 0.064 → 0.023 / 0.047 | 0.022 / 0.024 → 0.022 / 0.023 |
| Baixa 15:00 | 0.026 / 0.081 → 0.031 / 0.102 | 0.026 / 0.029 → 0.026 / 0.028 |
| Porto 15:00 | 0.030 / 0.071 → 0.029 / 0.091 | 0.026 / 0.027 → 0.027 / 0.030 |

The cloud median increased by up to 0.005 ms across these runs.
Compile and GPU parity were not established in the integrated client.
The focused sky suite passed 42 of 42 tests in 17.32 s on Node 24.19.0.
The two isolated waterfront runs passed 7 of 7 tests each, in 93.84 s and
98.92 s. Their paired candidate/reference wall p50 ratios spanned 0.924
to 1.036 and their CPU ratios spanned 0.892 to 1.051.

The full serial run with a 4,096 MB Node heap completed in 1,141.18 s.
Of 3,077 tests, 3,075 passed, zero failed and two were skipped because
the raw Copernicus TIFFs were unavailable. The included Buildings
benchmark passed.

### Integration requests

Replay the eight `tools/qa/cameras/night-w54.json` poses at High on v10, on
21 June 2026 in `clear_nortada`. Include `n-baixa-augusta` and
`n-porto-ribeira` at 15:00, and `n-baixa-augusta` and `n-evora` at
23:30 and 01:30. Compare Évora's upper-left sky and the radial cloud
contrast in Baixa, Porto, Lagos and Alfama. No rebake is required.

### Enum requests

None.
## Wave 40 (W337)

### Cause and implementation

The QA path writes the requested preset, sets civil time and advances over
13 simulated seconds. The manual controller keeps its target across clock
changes. The cloud march retained opacity, but cloudDaylight reached zero
at sunset. The replacement diffuse colour multiplied the very background
it was supposed to hide, including the directional twilight and city glow.
The daylight diffuse attenuation also returned to unity at night. Gaps in
the resolved density field still transmitted both star populations.
Foreground rain survived the rate gate but outside lamp volumes it relied
on faint night ambient light, especially with a flying camera.

Added wetDeckLight(deck, rain, elevation, city, moon, target) in
weather-light.js. It writes and returns a Vector4 with linear RGB and
opacity. Inputs are the existing altitude-dependent weatherLight deck,
rain rate, solar elevation in degrees, localCloudGlow and illuminated
lunar fraction weighted by moon altitude. The extra optical depth is
9 * deck squared times a smooth precipitation weight. The contribution
fades from full at -1 degree to zero at +3.5 degrees. It is applied once
after temporal reconstruction, never fed back into cloud history.
Resolved cloud opacity shades the underside. The diffuse source includes
cool twilight, moonlight and warm local light within 15 km of settlements.
The reflection sky receives the same broad fill. Both star shaders
multiply their existing transmission by the remaining deck transmission.
No public service or tile format changed. No lightning path existed here.

The original rainStreakAmount(rain, night) rule is unchanged. At full
night trace rates through 0.08 stay in the fog, rising smoothly to full
visibility at 0.22. Front and storm retain rates 0.63 and 1. Camera fill
fades with view depth from 8 to 22 m under the wet deck. Lamp volumes,
precipitation phase, wetness, puddles and the 4500 m cutoff are unchanged.

### Validation

Node 24.19.0. Run node --test "test/sky/*.js" for all 47 tests, including
the five new wet-deck checks. All passed in 27.998 s. The directory
entry point alone ran 17 tests. In the native night-front point replay
203 pixels above alpha 0.04 gained over 0.02 green radiance, 67 stayed
unchanged and all alpha values were identical.

Run node client/sky/tools/twilight-cloud-profile.mjs --wet-deck for the
four W86 views against cffe9f2. ANGLE D3D11, RTX 5080, High, 1280 by 720,
320 by 180 clouds, 60 GPU queries per timed pass. The table shows upper
half linear luminance before and after the change and display p95 in ms.

| View | Mean | Peak | Display p95 |
| --- | --- | --- | --- |
| Porto front 14:00 | Identical RGBA | Zero peak delta | 0.031 to 0.031 |
| Porto front 22:30 | 0.02983 to 0.01902 | 0.10098 to 0.03005 | 0.027 to 0.026 |
| Lisbon front 22:30 | 0.01807 to 0.01679 | 0.07351 to 0.02317 | 0.027 to 0.028 |
| Porto storm 22:30 | 0.02587 to 0.01977 | 0.06545 to 0.02857 | 0.027 to 0.027 |

The replay uses eye height as altitude over the waterfront. It excludes
terrain, exposure and the separate rain and star draws. The largest
display p95 increase was 0.001 ms. The integrated frame budget of
+0.1 ms remains unverified. No browser was launched.

The first isolated v7 waterfront terrain run passed 7/7 in 199.144 s.
The second failed at Ribeira with wall p50 ratio 1.077 (limit 1.055)
and CPU ratio 1.068 (limit 1.02). The output tail retained the failure
but omitted the second summary. No ground code was changed.

With NODE_OPTIONS=--max-old-space-size=4096, ran node --test
--test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs once.
The shared workspace run took 2258.934 s, with 3173 tests, 3163 passed,
8 failed and 2 skipped. The failures were the plugin count twice (16 vs
15, reproduced separately), Cais do Sodre (wall 1.113, CPU 1.029) and
its parent suite, Cabo Girao (55.41 ms p95 vs 55 ms), ocean ANGLE, QA
early process exit and sky daylight ANGLE. The output filter did not
retain the inner daylight error. No root cause established for that
failure. After the run, node --test test/sky/daylight.test.js passed
2/2 in 7.119 s and node --test --test-concurrency=1 "test/sky/*.js"
passed 47/47 in 39.041 s. The wet-deck coefficients and native rain
check were refined while the serial run was still in earlier modules.

### Integration requests

Replay the four W86 waterfront cameras on 21 June at High with the
integrated renderer, including city lamps and puddles. Check the
20:30 to 22:00 transition and total GPU time. No tile rebake required.

### Enum requests

None.

## Wave 40 (W347)

### Island inversion

The distant sky cannot obscure foreground valleys. A lazily created,
depth-tested transparent grid now intersects opaque terrain in the scene.
One 160 by 96 cell plane uses the existing repeating weather map at two
scales. The displaced top has slope lighting, soft cellular shading, a
warm forward rim at low sun and eroded gaps. A grey underside and local
fog take over on descent. There is no depth write or new texture. No
mesh is created on the mainland. An existing grid is hidden when inactive.

Internal API in `inversion.js` (no service changes):

- `inversion(zone, e, n, h, hour, elevation, season, preset)` takes grid
  metres, eye altitude in metres, civil hours, solar degrees and a year
  fraction. Returns null or a record with bank, mean, top, cover, lee,
  opacity, front, fog and below. The analytic surface bounds are 1202
  to 1498 m on Madeira and 802 to 1388 m in the Azores. The W86 eye
  position at year fraction 0.47 gives 1418.8 m at the camera.
- `createInversion(THREE, scene, uniforms)` returns
  `update(deck, originE, originN)` and `dispose()`. The plane is anchored
  in regional grid coordinates and rebased against the live origin.

The chosen daylight window is 06:00 to 18:00 with positive solar
elevation, strongest around 08:30 to 10:00. Only clear_nortada and
atlantic_front participate. The latter fills gaps and reduces direct
light. Madeira has a lee gradient to the south. The Azores footprints
cover Pico, Faial, Terceira, Fogo, Sete Cidades, Furnas, Flores and Corvo.
The model uses the nearest normalized footprint, so it can switch banks
between islands. This is a seasonal approximation. The single sheet
interpolates between top and base through the fog, without volumetric
side walls. Interior fog follows regional coverage rather than each tiny
hole. The preset gate follows the controller target immediately.

### Validation

`node client/sky/tools/shader-smoke.mjs --benchmark` compiled the new
shader with the harness log-depth substitution. At the W86 Arieiro
position, 1850 m, 09:00 summer clear, pitch 0.02 and 67 degree FOV,
the native ANGLE test checks both north and south because the shot has
yaw pi while the brief describes north. The synthetic 100 m foreground
depth blocked a previously dense pixel in both directions. Of 544 samples
per view, north had 381 dense and 72 clear (26 foreground gaps), south
209 dense and 252 clear (129 foreground gaps). Dense means alpha above
200/255 and clear below 30/255. The first tuning had almost no northern
gaps away from the horizon, so the final shader erodes low-density tufts.

RTX 5080 ANGLE D3D11, 1280 by 720 under load, 60 GPU queries per
direction with blending and depth testing. Median 0.008 ms both ways,
p95 0.009 ms north and 0.008 ms south. This measures the extra draw
alone against no draw, without the integrated HDR pipeline or real DEM.
No browser was launched.

Node 24.19.0, shared workspace under load:

- `node --test --test-concurrency=1 "test/sky/*.js"` passed 51/51 in
  56.653 s initially and 51/51 in 44.115 s after final shader tuning.
- `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
  passed 7/7 twice in 123.333 s and 130.372 s.
- With `NODE_OPTIONS=--max-old-space-size=4096`,
  `node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
  ran once in 1933.220 s. 3233 tests, 3231 passed, 2 skipped, 0 failed.
  The native fixture and gap tuning were completed while earlier modules
  of the serial suite were running.

### Integration requests

Replay `s-madeira-sea-clouds` in the integrated High renderer with both
yaw 0 and pi, then descend through the bank. Verify ridge clipping,
interior transitions and the +0.3 ms p95 frame budget. No tile rebake
or enum changes required.

### Round 2

The integrated comparison in `logs/w347-r1/xmc-sheet.png` showed why
the first fixture overstated coverage. W86's 1850 m was relative to
ground, giving 3160 m above sea level, with yaw pi facing the lee side.
At that height most rays hit the first sheet beyond its southern margin.
The front already showed subdued land in the baseline. Its contrast
against the bright opaque cloud exaggerated the cut at the ridgeline.

The Madeira footprint now has 39 and 25 km half-axes, summer morning
cover extends over the sea and the lee penalty grows during afternoon
breakup. The same API now draws four back-to-front instances in one
call, distributing opacity over 125 m down from the top or up from the
base. Depth testing each wisp retains the existing terrain shader and
atmosphere. No terrain colour replacement, depth write or new render
target. The front has separate muted radiance. Cells displace the base
and darken its cores, while noise breaks up the perimeter. The Azores
have a radial collar with more gaps towards the outside.

The contact remains a finite approximation. On a very shallow slope
individual samples may be visible. The test verifies partial transmission
and an unobstructed foreground, not integrated terrain exposure. Local
fog, preset selection and the one-bank limit described above still apply.

**Cameras.** `tools/qa/cameras/sea-of-clouds-w347.json` contains eight
complete fly poses, including matching Ruivo morning, front and afternoon
views. Absolute h uses tiles-v10 ground plus 1.7 m except for the Pico
collar at 2000 m ASL. Arieiro north is at the requested coordinates.
The NE view is 13 m away to avoid a building and the uphill sightline.
Ran `node tools/qa/pose-check.mjs tools/qa/cameras/sea-of-clouds-w347.json
--fix --out <unique-temporary-file>` with separate output. Final result
8/8 clear, no corrections, no water. No tile changes.

**Native ANGLE.** `node client/sky/tools/shader-smoke.mjs --benchmark`,
1280 by 720 under load. Rounded June fixture uniforms, fixed sun and
fog for comparisons. Each view samples 544 points and times 60 blended
draws using GPU queries. Dense and gap thresholds as in Round 1.

| View | Dense | Gaps | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Madeira 3160 m north 08:00 | 406 | 72 | 0.032 | 0.035 |
| Madeira south 08:00 | 352 | 77 | 0.030 | 0.031 |
| Madeira south 11:00 | 298 | 83 | 0.030 | 0.035 |
| Madeira south 16:00 | 0 | 544 | 0.030 | 0.033 |
| Madeira south front | 440 | 71 | 0.030 | 0.033 |
| Pico underside 600 m | 53 | 20 | 0.060 | 0.064 |

Dense samples averaged 46/255 green under the front versus 221/255
in the southern morning controls. The Pico dense range was 38 to 83.
A synthetic depth sweep retained two partial contact levels before
the dense core. The 100 m foreground occluded the bank. These are
isolated RGBA8 results. The architect still needs to check HDR exposure,
contact appearance and the +0.3 ms p95 integrated High budget. No browser
was launched.

`node --test --test-concurrency=1 "test/sky/*.js"` passed 52/52 in
42.181 s.
With `NODE_OPTIONS=--max-old-space-size=4096`, ran
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`
once in 2080.586 s. Of 3254 tests, 3251 passed, 2 skipped and 1 failed.
Cabo Girão High L0 cliff preparation exceeded 55 ms at 72.53 ms p95.
`node --test --test-name-pattern="Cabo Girão High L0 cliff preparation" test/landscape/wave19.test.js`
then passed in isolation at 36.77 ms p95 across seven tiles. The cause
of the timing difference is unconfirmed. No landscape code changed.

## Look hooks (`services.sky.setLook`)

`services.sky.setLook(nameOrObject)` / `getLook()` apply the world-lighting fields of a look (`client/render/looks.js`, helpers in `client/engine/sky-look.js`). All are exact no-ops at neutral.

- `ibl`: this plugin already builds `scene.environment` from its own HDR sky (`reflectScene` through PMREM, regenerated by `renderEnvironment` at most every 1.8 s when the sun, cloud cover or haze change; half-float GPUs only). `ibl = 0` keeps the plugin intensity (`fill.environmentIntensity * diffuse`, about 0.15 to 0.42). `ibl > 0` replaces it with `ibl * light.diffuse`, so `ibl 1` is roughly 2.5x to 7x stronger than stock. The regeneration thresholds are unchanged.
- `fillScale` multiplies the hemisphere light (`hemisphereBase`).
- `fogScale` multiplies `uFogDensity` (also read by the sky shader and other plugins) and `scene.fog.density`.
- `fogSunTint` mixes `uFogColor` toward the sun hue at constant luminance, weighted by `(1 - uNight) * light.beam`, so it fades at night and under overcast. `uFogColor` stays the single source, so `scene.fog.color`, the dome and custom shaders match.
- Tests: `test/sky/look.test.js` (helpers plus structural checks; the runtime itself needs WebGL and was not exercised).
