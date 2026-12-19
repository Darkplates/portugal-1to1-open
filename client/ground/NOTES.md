# W06 ground

The W06 module builds terrain, roads, plazas and other ground areas, and water from
decoded tiles. Geometry and texture painting run in a Web Worker. Materials are
created on the main thread through the engine's Three.js context.

## Public API

`client/ground/build.js`

```js
buildTerrain(tile, opts = {}) // { meshes: MeshBuffers[], heightAt: (x, y) => number }
terrainSampler(tile)          // (x, y) => number
buildRoads(tile, opts = {})   // MeshBuffers[]
buildAreas(tile, opts = {})   // MeshBuffers[]
buildWater(tile, opts = {})   // MeshBuffers[]
paintGroundTexture(tile, size = (tile.level ?? 0) === 0 ? 1024 : 512) // ImageBitmap
```

`client/ground/materials.js`

```js
createGroundMaterials(ctx)          // { [materialKey]: THREE.Material }
createTerrainMaterial(ctx, bitmap)  // THREE.MeshStandardMaterial
```

`heightAt` uses tile-local metres and clamps queries to the tile. It interpolates
on the actual terrain triangles. Terrain UVs span the tile from southwest
`(0, 0)` to northeast `(1, 1)`. The returned ImageBitmap has its northern row
first. Use `createTerrainMaterial(ctx, bitmap)` to attach it with the matching
UV transform. The caller owns the per-tile texture, material and bitmap.

The registry includes `gnd.terrain`, `gnd.asphalt`, `gnd.sett`, `gnd.calcada`,
`gnd.dirt`, `gnd.rail`, `gnd.kerb`, `gnd.grass`, `gnd.sand` and `gnd.water`.
Surface UVs are absolute zone metres, so paving remains fixed during a floating
origin rebase. `aGround` carries surface-specific longitudinal distance, lateral
distance, markings or paving preset, and width or tint. `aWater` carries shore
distance, water kind and sea displacement weight. Attribute sizes are included
in each mesh. The water material keeps the engine's shared uniform objects.

## Geometry and painting

- Terrain includes separate skirt normals, with a skirt depth of 20 m at L0
  and a factor of four per level.
- L0 roads use road elevations and a 5 cm lift. Bounded miter and bevel joins
  keep the carriageway and sidewalks aligned. Road details include kerbs,
  steps, tram grooves, railway sleepers, lane markings and runway markings.
  Bridges use the baked deck profile, with a soffit, parapets and piers to the
  sampled ground. Detail 0 omits sleepers.
- Area meshes use ear clipping with holes, including holes opened by tile
  clipping. Draped pieces follow individual terrain triangles. Calçada uses
  plain, wave or stripe presets, with Rossio assigned waves. Pools are returned
  by `buildAreas`, and lakes and reservoirs by `buildWater`.
- Sea covers SEA cells at zero base elevation. Water shading includes
  shallows, foam, waves, Fresnel reflection, glint and fog. Sea displacement
  drops to zero at tile edges to keep the water surface continuous.
- The texture pass blends landcover classes, adds seeded noise, then paints
  prioritized areas and roads at measured widths. L0 bridges are painted by
  their deck material. `rasterGroundColors(tile, size)` and
  `groundPaintLayers(tile)` in `texture.js` expose the browser-independent
  colour buffer and vector draw commands.

## Running and verification

```sh
node --test test/ground/
node --test --test-name-pattern "30 ms" test/ground/
node server/server.mjs --port 8080
```

With the server running, open `http://localhost:8080/ground/preview.html`. The
page uses a synthetic coastal tile with a street grid, a Rossio-style plaza,
tram and railway lines, stairs, and a river bridge. Drag to orbit and use
the time slider for day and night. The page uses the pinned Three.js 0.170.0
import map and needs no baked tiles.

- Node 24.19.0 passed 14 of 14 tests. The suite checks polygon triangulation,
  offset joins, terrain nodes, skirts, finite meshes, exact draping at terrain
  breaks, water masks, pure paint layers and the canvas and material adapters.
- The dense L0 fixture contained 181 lines, 2,586 line vertices and 54 areas.
  Terrain, roads and areas produced 12 meshes with 89,430 vertices, 85,084
  triangles and 5,030,864 mesh bytes. The first combined build took 15.24 ms.
  After 12 warm-up runs, 35 measured builds took 7.81 ms at p50, 14.09 ms
  at p95 and 15.20 ms at maximum. This timing covers CPU geometry only.
- An integration smoke test built the synthetic tile through the W07 worker
  payload, with 13 meshes and 66 transferable buffers. W09 served the preview
  and five checked module URLs with HTTP 200 on loopback.
- Headless Chrome and Edge exited before validation in this environment.
  The canvas adapter was tested under Node. Native bitmap transfer, GPU shader
  compilation and the visual preview remain unverified. No external requests
  were made for verification.

## Known limitations

- Shore distances are calculated from each tile's landcover. Coastline
  continuity across a tile border depends on the baked landcover alignment,
  and foam falls off independently on each tile.
- Draped paths and bridges use their local clipped line fragments. Lane dash
  phase, runway thresholds and pier placement may restart at tile boundaries
  because the tile format carries no along-feature distance. Sharp turns
  with very short adjacent segments can narrow the inside sidewalk.
- The collision height sampler still follows the base terrain. Walking or
  driving at the rendered bridge deck or stair elevation needs an engine
  collision representation for those surfaces.
- The performance fixture is synthetic. Browser frame time and baked Lisbon
  performance still need integration measurements.

## Enum requests

None.

## Wave 3

Ground meshes share the two joint vertices on each continuous kerb, parapet and
rail face where the packed normals agree. Hard corners retain separate vertices.
Kerbs originally emitted four vertices per wall segment, up to four wall strips per
street, plus bridge structure and sleeper boxes in the same batch. The carriageway
normally emitted two shared vertices per section. The 23-tile sample had 410,682
kerb vertices and 70,998 asphalt vertices before the change. Kerbs now use 348,456
vertices with the same 205,626 triangles and retain the original wall heights.

- Non-water ground ribbons and areas use signed 8-bit normals. The shader normalizes
  them before lighting. Terrain and water retain floating-point normals for existing
  consumers. `Uint16Array` indices cover meshes with up to 65,536 vertices.
- `aGroundOrigin` holds signed 16-bit L0 tile coordinates. The shader combines this
  origin with the original vertex position to recover metre coordinates. Ground
  batches with noncanonical origins keep their floating-point metre UVs.
  `aGroundUv` holds unsigned 16-bit terrain UVs over `[1, 65535]`.
- `aGroundStyle` holds byte pavement, kerb, rail or grass selectors. `aGroundPacked`
  stores asphalt data as signed 16-bit fixed point, with 1/16 m along the road and
  1/128 m across it. Large lines that exceed the field range retain the legacy
  float `aGround` format. The material also accepts previous float UV streams.
- The L0 bitmap is capped at 512², including when a worker requests 1024². Lower
  requested resolutions still work. The colour raster retains landcover and vector
  fills, and the shader adds footprint-filtered stone and terrain grain. The two
  terrain noise frequencies wrap at the 512 m tile seam.
- Lisbon's names drive the Rossio bands, Camões waves, Chiado lattice, Avenida da
  Liberdade waves and Restauradores interlace. Generic Lisbon sidewalks use diagonal
  courses, northern stone uses grey granite setts, and Madeira's calçada uses dark
  rounded stones and pale four-petal outlines. Sidewalk kerbs use limestone, granite
  or island basalt. Bridges and railway sleepers retain the concrete treatment.
  Paving pigments use the pixel footprint to filter repeating bands and converge to
  the mean coverage. Stone joints, painted markings and grain also fade when undersampled.
- Water reads the W12 sky-view and aerial-perspective LUTs lazily after sky startup
  and falls back to the shared atmospheric gradient and fog. It uses W11's estuary
  geometry, body colours, attenuation, Fresnel and sun glint convention. A centre
  seam in river ribbons interpolates shallows from the banks. Lakes retain their
  baked elevations. Pools remain a distinct kind. The engine's sea batch remains
  separate for W11. W21 already applies and releases its terrain hook through its
  tile lifecycle; it continues to read the original terrain positions and normals.

### Wave 3 interfaces

```js
// build.js and materials.js
buildTerrain(tile, opts = {}) // { meshes: MeshBuffers[], heightAt: (x, y) => number }
buildRoads(tile, opts = {}) // MeshBuffers[]
buildAreas(tile, opts = {}) // MeshBuffers[]
buildWater(tile, opts = {}) // MeshBuffers[]
paintGroundTexture(tile, size = 512) // ImageBitmap with size capped at 512 at L0
createGroundMaterials(ctx) // { [materialKey]: THREE.Material }
createTerrainMaterial(ctx, bitmap) // THREE.MeshStandardMaterial

// styles.js, paving.js and water-material.js
pavingRegion(tile) // { lisbon, calcada, sett, kerb }
calcadaPattern(feature, region) // PAVING id, region is optional
areaSurfaceKey(area, region) // string | null | undefined
filteredBand(phase, duty, footprint) // CPU reference, phase and footprint in cycles
createWaterMaterial(ctx) // THREE.ShaderMaterial
```

### Wave 3 measurements and verification

`node client/ground/audit.mjs [tile-directory]` reads and decodes the 23 existing
L0 tiles with centres closest to Praça Luís de Camões. The default source is
`data/tiles-lisbon-flat`. The table compares the Wave 2 and Wave 3 builders on that
same slice before renderer-side mesh merging. Byte counts cover the emitted typed
arrays. Bitmap bytes are calculated for RGBA8 and the full mip chain from the sizes
returned by the canvas adapter. They exclude CPU bitmap backing and driver overhead.

| Ground mesh | Wave 2 bytes | Wave 3 bytes |
|---|---:|---:|
| Terrain | 22,333,920 | 16,044,708 |
| Kerb | 22,180,248 | 8,504,040 |
| Calçada | 12,346,140 | 5,415,150 |
| Rail | 7,845,696 | 2,949,040 |
| Asphalt | 4,477,752 | 2,451,870 |
| Sett | 3,089,844 | 1,336,446 |
| Dirt | 678,240 | 282,180 |
| Water | 92,752 | 88,168 |
| Grass | 120,072 | 52,752 |
| Sand | 36,300 | 15,530 |
| **All meshes** | **73,200,964** | **37,139,884** |
| RGBA8 bitmap mip chains | 128,625,292 | 32,156,300 |
| **Total** | **201,826,256** | **69,296,184** |

Geometry fell by **49.3%** and the combined allocation by **65.7%**. The bitmap
mip chain fell from 5,592,404 to 1,398,100 bytes per tile. The individual Camões tile
uses 1,705,567 mesh bytes, compared with 3,557,748 in Wave 2.

A same-process Node 24.19.0 comparison alternated versions on the 23 decoded tiles.
The median geometry build was 7.33 ms/tile before and 6.33 ms/tile after, over nine
batches per version after six warm-up batches. The colour raster took 17.11 ms/tile
at the former 1024² and 4.96 ms/tile at 512², over five batches per version. The
512² landcover raster differed by 2.57 RGB counts RMS on a 0–255 scale from a 2×2
box-downsample of the former raster, across 18,087,936 channel samples. That comparison
covers the base colour raster. The vector overlay and GPU appearance require a render check.

- `node --test test/ground/` passed all 20 tests. The combined serial ground, engine,
  ocean and landscape suites passed 79 of 79. In that run, the dense L0 fixture had
  181 lines and 58 areas, used 2,442,597 mesh bytes, and took 15.39 ms p50 and
  28.84 ms p95 over 35 warmed runs against the existing 30 ms p95 budget.
- The worker test checks compact-buffer transfer and the actual ultra bitmap path.
  The water test verifies scoped GLSL identifiers and detects a missing `sky` variable.
  The installed ANGLE runtime linked 11 shader programs on an RTX 5080, covering the
  nine ground standard-material hooks and water with and without logarithmic depth.
  The harness emulates the r170 shader prefix and the tested chunk inputs.
- W09 returned HTTP 200 on loopback for both preview modes, the checked JS modules
  and the 237,764-byte decoded Camões tile. Run `node server/server.mjs --port 8080
  --tiles data/tiles-lisbon-flat`, then open `http://localhost:8080/ground/preview.html`.
  Add `?tiles=1` for the baked Camões tile or `?selftest=1` to render three lighting
  states and report `SELFTEST OK`. The flags can be combined.

### Wave 3 limits

Native shader linking and server delivery were verified. Browser screenshots, perceived
fidelity at 2–50 m, the WebGL frame time and the rendered W11 shoreline transition
remain unverified. W11 can blend a planar scene reflection while ground water reflects
the sky. Inland vector lakes lack bathymetry. Pavement designs are procedural
interpretations, anchored to geometry and names that survive PTT1. Unnamed geometry
receives regional defaults. The old tile codec does not carry an area surface tag.

### Wave 3 research

- The Lisbon public-space report describes the Rossio's black-and-white bands and
  Baixa limestone kerbs. [Lisbon municipal Baixa report](https://informacao.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=19)
- The municipal Rua Garrett works describe the Chiado lattice. The tourism authority
  identifies Liberdade's waves, Lisbon's limestone cubes, and the historic figurative
  ornament around Camões. The existing game waves were retained at Camões.
  [Rua Garrett](https://www.lisboa.pt/cidade-informa/dossies-tematicos/viva-a-rua/intervencoes/rua-garrett) · [Calçada Portuguesa](https://www.visitlisboa.com/en/places/calcada-portuguesa) · [Portuguese Paving Route](https://www.visitlisboa.com/en/lisbon-stories/14-route-du-pavage-portugais)
- The published symmetry analysis describes the interlaced, fourfold design at
  Restauradores. [As simetrias nas calçadas de Lisboa](https://rce.casadasciencias.org/rceapp/art/2024/025/)
- The Porto mobility specification documents granite setts and microcubes. The Madeira
  regional resolution and field research document rounded basalt, black-and-white
  composition and embroidery-inspired floral and geometric designs.
  [Porto mobility specification](https://www.cm-porto.pt/files/uploads/cms/Ponto%206%20%2815%29.pdf#page=88) · [Madeira regional gazette](https://joram.madeira.gov.pt/joram/1serie/Ano%20de%202025/ISerie-115-2025-07-07.pdf#page=7) · [Madeiran pavement field research](https://sigarra.up.pt/fmup/pt/pub_geral.show_file?pi_doc_id=466968#page=177)
- The local OSM and PTT1 samples identify Rossio `1317749306`, Camões `97306179`,
  Restauradores `1340657685`, Avenida da Liberdade `1340657686`, and the central
  pavement of Avenida Arriaga `137503906`. Rua Garrett and Largo do Chiado contribute
  named line features. Three r170 accepts raw integer attributes through its existing
  binding interface. [Three.js r170 attribute bindings](https://github.com/mrdoob/three.js/blob/r170/src/renderers/webgl/WebGLBindingStates.js)

### Integration requests

- The normal W29 worker/renderer path already accepts the compact buffers and calls
  `paintGroundTexture`. Its explicit ultra L0 request can be aligned to `512` when touched.
  Ground enforces the cap in either case.
- Include the Camões, Rossio and Tagus shoreline views in the architect's visual QA,
  checking the 2–50 m range and fog transitions with sky and ocean enabled.

### Enum requests

None. Paving and kerb selectors stay private to ground rendering.

## Wave 6

The Ribeira v3 tile `0/0/-79/319` carries a 2.849 m mean elevation on the
`Rio Douro` polygon while the marine atlas marks the channel below it wet.
The former triangle filter kept this portion above its 2.5 m cutoff. At 15:00
the old ground shader's Fresnel was 0.937 at the measured grazing angle and
the resulting sky-reflection contribution was 0.953 in linear luminance.
The ocean's old horizon reflection also remained bright at dusk.
The ground shader unpacked the cached ellipse cosine and sine as an angle.
Both shaders now evaluate the same projected ellipse axes.

Ground and ocean now share the water-leaving pigment, air-to-water Fresnel
(`F0 = 0.02037`), short normals, sky LUT reflection, direct glitter and W12
aerial sampling at the Douro and Tagus handoffs. The horizon reflection
includes a bank occlusion approximation. Named water profiles and a short
list of observed PTT1 area IDs distinguish the Douro, Tagus, Mondego and
reservoirs. Pools retain their separate cyan pigment. The ground worker
continues emitting three `aWater` floats. The third is displacement weight on
the sea batch and a pigment selector on inland water and pools. It comes from
the decoded tile in the worker and requires no rebake.

With the ocean active, the ground shader uses the same streamed occupancy
texture to cede marine pixels. Discarding by fragment preserves inland sections
of triangles that cross the boundary. The mapped Douro and Tagus channel
profiles may cede wet pixels above the old 2.5 m cutoff. Pools are exempt, high
reservoirs remain ground surfaces, and missing atlas tiles preserve the ground
mesh. The named estuary colours agree through the Cais do Sodré land/water edge
and Douro mouth, then blend out to the open-water palette seaward. These are
static optical regions and an art-directed depth proxy.

Interfaces `buildWater(tile, opts = {}) → MeshBuffers[]` and
`createWaterMaterial(ctx) → THREE.ShaderMaterial` retain their signatures.
`waterProfileForFeature({ id, name }, pool = false) → number`,
`waterPigments(profile) → [deepRGB, shallowRGB]`,
`tidalWaterAt(zone, e, n) → { profile, weight }` and
`waterFresnel(cosine) → number` are exported by `../ocean/water-optics.js`.

### Measurements

`node client/ground/water-probe.mjs [tile-directory]` defaults to the v3 bake.
The walk eye is 8.673 m at `(41.1405, -8.6125)` and looks downstream at
`(41.1392, -8.6175)`, approximately 444 m away. All rows use December 4, 2026,
mainland time, clear nortada, identical atmospheric inputs, a 1.25 m pixel footprint
and flat normals as a High diagnostic. The CPU probe uses the engine's solar
position and a single-scattering equivalent of W12's sky integrator.
Its old-ocean evaluation uses the sky-only path. The pavement column
uses the Porto granite setts pigment, and the facade uses the ochre Porto
historic base colour. Both references use a Lambert diffuse term. Values are
relative linear HDR luminance after aerial transport and fog, before post-processing.

| Time | Old ground overlap | Old ocean | New ground at baked Z | New ocean at tide Z | Granite | Ochre facade |
|---|---:|---:|---:|---:|---:|---:|
| 12:00 | 0.63029 | 0.54355 | 0.06965 | 0.06889 | 0.12493 | 0.47767 |
| 15:00 | 0.96496 | 0.61003 | 0.07291 | 0.07197 | 0.09365 | 0.40253 |
| 16:25 | 0.91199 | 0.55762 | 0.03387 | 0.03350 | 0.04315 | 0.20898 |
| 17:30 | 0.02968 | 0.19443 | 0.00510 | 0.00517 | 0.01135 | 0.02481 |

At 15:00 the sky contribution in the ground calculation fell from 0.95330
to 0.05893. The largest ground/ocean difference in the new probe was 0.00094,
including the different surface elevations. The analytic alignment at 16:25
gave 4.54009 of direct glitter before fog, versus less than 0.000005 on the
downstream ray. The aligned ray is a term-isolation check. The CPU numbers exclude
actual wave slopes, multiple scattering, planar captures, shadowing between
buildings, auto-exposure and tone mapping. They do not measure display pixels.

`node --test --test-concurrency=1 test/ground/ test/ocean/` passed 50 tests
on Node 24.19.0. The v3 cases decode the relevant L0 tiles and verify their mesh
pigments and wet-cell classification. On the four predecoded v3 probe tiles,
an alternating same-process comparison against `HEAD` measured `buildAreas`
plus `buildWater` at 6.71/8.02 ms p50/p95 before and 6.62/7.64 ms after.
Each version ran 23 batches of eight passes through all four tiles. Mesh
byte counts matched. Other workers were active during the measurement.

The full Node suite entry-point run
(`node --test --test-concurrency=1 "test/**/index.js" "test/**/*.test.js"`)
had 1,226 passes, one skip for missing Copernicus source TIFFs, and one
failure after 362.42 s. The existing dense ground fixture recorded 42.60 ms
p95 against its 30 ms limit during that run, and 22.94 ms p95 on the final
module rerun. Native ANGLE linked both ground depth variants and the four
ocean qualities with and without W12 and logarithmic depth on the RTX 5080.
A loopback server returned HTTP 200 for all three checked shader modules and
the 237,172-byte decoded Ribeira tile. Isolated Chromium reached DevTools
and failed starting WebGL2 with `0xC0000022`. Integrated colour and motion
still need visual QA.

### Integration requests

Run the national v3 client at `/client/?manual=1`, set date to 2026-12-04,
quality High, time scale 0, weather Clear Nortada, and FOV 67°. For each row,
run `__game.teleport(lat, lon)`, step at 1/60 s with a short wall-clock wait
between batches until L0 has streamed and the player has spawned, then set the
listed `player.yaw` and `player.pitch` in radians. Call `__game.setTime(hour)`
and `__game.step(1, 0)`. Use a walk camera for the first four rows. For Alqueva,
after spawning set `player.mode = 'fly'` and `player.h = 188` metres before
stepping. Compare the same frames before and after the change.

| Place | `teleport(lat, lon)` | Time | Yaw | Pitch | View |
|---|---|---|---:|---:|---|
| Ribeira | `(41.1405, -8.6125)` | 15:00 and 17:30 | 1.896 | −0.018 | Downstream towards `(41.1392, -8.6175)`, with the quay in frame |
| Douro mouth | `(41.14096, -8.66566)` | 15:00 | −2.204 | −0.020 | From the north bank into the channel; pan right past the mouth to the Atlantic |
| Cais do Sodré | `(38.70611, -9.14251)` | 15:00 and 17:30 | −3.105 | −0.033 | From the riverfront square across the tidal edge |
| Coimbra | `(40.20487, -8.43092)` | 15:00 | 0.189 | −0.012 | From the park promenade across the Mondego toward `(40.20558, -8.4311)` |
| Alqueva | `(38.2341, -7.5032)` | 15:00 | −2.732 | −0.068 | From above the dry bank across the reservoir toward `(38.2291, -7.5005)` |

References for air–water optics and reservoir colour variability.
[PBRT dielectric Fresnel](https://www.pbr-book.org/4ed/Reflection_Models/Specular_Reflection_and_Transmission) ·
[Alqueva optical-water-type observations](https://hess.copernicus.org/articles/16/1623/2012/hess-16-1623-2012.html)

### Enum requests

None. The pigment IDs are private render attributes and do not enter PTT1.

## Wave 7

The standalone ground sea pass now takes its sky reflection, air–water Fresnel,
directional marine fog and aerial transport from the same GLSL helpers used by
the Atlantic surface. The old synthetic shoreline foam was removed from
ground water. Open-shore breaking is driven by the ocean plugin's streamed
fetch mask. The inland water, pool and tidal-river material terms keep their
existing profiles and fallbacks. `createWaterMaterial(ctx)` and
`buildWater(tile, opts = {})` retain their signatures and mesh attributes.

The Foz High v4 probe measures the actual downsampled terrain grid passed
through the renderer's seabed adjustment. The adjacent L0 SEA terrain is
at −1.03 m at 50 m offshore and −10.80 m at 100 m. Beyond the shore, the
legacy SEA water batches are hidden by the integrated adapter. The
lowered terrain is submerged under the Atlantic surface. The visible sea
extends through open-sea fallback regions past the last baked L3 tile.
The isolation runs, colour-term table, GPU estimates and viewport checks
are in [ocean Wave 7](../ocean/NOTES.md#wave-7).

Run `node --test test/ground/`, `node client/ocean/tools/foz-probe.mjs`,
or `node client/ground/water-probe.mjs` to repeat the checks. The two
ground-water GLSL depth variants link under native ANGLE. All 27 ground
tests passed in the final 67-test combined run. The existing synthetic
dense ground fixture's 35 warmed runs gave 12.99 ms p95 on that run,
23.30 ms p95 in the full suite, and 48.23 ms p95 on a concurrent run
while the machine was also compiling shaders and running other tests.
Chromium WebGL2 startup is blocked in this Windows sandbox.

### Integration requests

Use the Foz and Cubo views in [ocean Wave 7](../ocean/NOTES.md#wave-7) to
check the ground-to-water shoreline silhouette with the integrated v4 client.

### Enum requests

None.

## Wave 7 — W69

The standalone ground sea material now treats the capped shoreline value of
24 m as deep water and blends the near-shore pigment into the deep profile
before the cap. The streamed Atlantic uses the longer, continuous coastal
shelf described in [ocean W69](../ocean/NOTES.md#wave-7--w69).

The inland ground meshes use the existing Douro pigment along the main
stem, including the Crestuma-Lever, Carrapatelo, Régua, Valeira and
Pocinho impoundments and the mapped border reservoirs. The Portuguese
dam inventory identifies Bagaúste as the site of the Régua dam. Area IDs
come from `features-v3`; names cover accent variants and blank names
fall back to the mapped IDs. The reservoir predicate remains separate
from the pigment selector, keeping those water areas outside the
marine atlas. The Tagus and unaffiliated reservoirs retain their own
profiles. [Portuguese dam inventory](https://cnpgb.apambiente.pt/content/r%C3%A9gua) ·
[APA reservoir plans](https://apambiente.pt/agua/lista-de-albufeiras-lagos-e-lagoas-classificados) ·
[Duero international water bodies](https://www.chduero.es/documents/20126/104739/Capitulo_4.pdf#page=239)

The v3 and v4 tile `0/0/96/329` carries area `-18334925` (Albufeira da
Régua). Its built mesh carries the Douro selector and the ocean atlas
leaves it inland on both versions. The pigment id changes from 4 to 1.
The deep linear RGB changes from `[0.021, 0.066, 0.079]` to
`[0.056, 0.077, 0.035]`. The selector applies to vector water meshes.
Raster-only landcover at distant LODs lacks waterbody IDs. The ground entry points
`buildWater(tile, opts = {}) → MeshBuffers[]` and
`createWaterMaterial(ctx) → THREE.ShaderMaterial` retain their signatures.
Run `node --test test/ground/index.js` for the ground tests. The native
ANGLE smoke runner above compiles both ground-water depth variants.

### Integration requests

Use the Pinhão and Foz cameras in [ocean W69](../ocean/NOTES.md#wave-7--w69).

### Enum requests

None.

## Wave 7 — W71

`renderLandcover(tile) → {n, cls} | undefined` resolves ambiguous legacy
`DEFAULT` and `ROCK` cells. The test uses the directed coast, available land
and water footprints, and the four terrain corners of each candidate cell.
The 2 cm tolerance covers sea-level PTT1 quantisation. Existing SEA,
inland-water and explicit land classes remain authoritative. Where present,
`tile.coastlines` holds directed flat XY chains in tile-local metres and
`tile.hasLand` supplies whole-tile evidence. PTT1 v1 has neither field.
Decoded v3–v5 tiles use the zone-wide coastline snapshot for neighbouring
land and sea evidence, including tiles without a local coastline crossing.

`rasterGroundColors(tile, size)` and `paintGroundTexture(tile, size)` also
use the exposed-sea cliff-foot repair from the Ocean builder. Vector
underpainting is clipped to keep it out of newly recognised marine cells.
`buildWater(tile, opts)` uses the resolved raster when called with a
landcover grid. The integrated worker still hides the stand-alone SEA
meshes while the Atlantic plugin is active. The new views leave the source
landcover bytes unchanged, including Node's Buffer-backed decoding.

The client coast snapshot comes from the OSM coastline ways in the local
`data/features-v3` extract. It contains 27,698 vertices in 274,013 bytes.
Chains use 32 m simplification and metre deltas. Closed components below
256 m² use the available raster and height evidence in the client. The
baker uses the full coastline and all of its components.
[OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)

To regenerate the snapshot, export to a fresh path and compare it with the
checked-in data before replacing it.

```powershell
node pipeline/bake/export-client-coastline.mjs data/features-v3 client/ground/coastline-data.rebuild.js
node --test test/ground/offshore.test.js test/ocean/depth.test.js test/bake/offshore.test.js
```

In the Ponta da Piedade L0 tile `0/0/-94/-562`, the shared occupancy repair
recolours 165 cells in each of v3, v4 and v5. Directly under the down-looking
camera, the 128² CPU raster changes from RGB `[156, 149, 134]` to
`[38, 88, 98]` before vector painting, lighting and post-processing.
The Foz L0 tile `0/0/-90/321` gained four render-only sea cells in v4 and
v5. Ponta Delgada L0 `4/0/-47/40` gained 308 in v4 and 447 in v5.
The landcover pass measured 1.293 ms median and 1.450 ms p95 per tile
across nine predecoded tiles. Node 24.19.0 ran 20 warm-up batches and
50 measured batches on 5 December 2026. Timing excludes the raster,
bitmap creation and GPU work.

### Integration requests

Replay the cameras in [Ocean W71](../ocean/NOTES.md#wave-7--w71).
The managed Windows launcher stopped at the `Win32_Process` permission
check before opening a browser, so the integrated pixels remain a host check.

### Enum requests

None.

## Wave 8

`createWaterMaterial(ctx) → THREE.ShaderMaterial` uses the shared estuary
optics for wide tidal water and a gradual sunset transition for narrow
rivers. The legacy bank term still lights the Douro at Pinhão during the
day and at night. The material uses the existing shore-depth proxy, the
sky LUT and the ocean occupancy mask. The `Gargalo do Tejo` area ID
selects the Tagus profile when the feature name is empty.
`buildWater(tile, opts = {}) → MeshBuffers[]` and the three-float
`aWater` attribute retain their existing formats.

The v6 centre-column geometry probe found no ground-water surfaces in
front of the Atlantic at Belém or the Ribeira. Pinhão drew 174 isolated
ground-water rows on ANGLE using the actual baked vector meshes. The
reported centre-line samples matched 8102335 at 10:00, 13:00, 15:00
and 21:30. At 15:00 the 123 m sample was linear RGB `[15, 19, 17]`
on both revisions. The median GPU draw took 0.012 ms before and
0.013 ms after. The combined ground and ocean run passed 103 test
entries on Node 24.19.0, including the v5 and v6 Douro profile checks.
The full suite results and repeatable commands are in the Ocean notes.

### Integration requests

The integrated camera, time and lighting settings are in
[Ocean Wave 8](../ocean/NOTES.md#wave-8). The native fixture checks
ground-water colour and the geometry probe checks which material is in
front. The isolated browser preflight failed on `Win32_Process`
permissions. The quay and harbour terrain silhouettes remain part of
the integrated replay.

### Enum requests

None.

## Wave 9

`createWaterMaterial(ctx) → THREE.ShaderMaterial` samples the shared ocean
wind-wave normals and filtered sky reflection on its tidal and standalone
sea surfaces. It reads `ctx.uniforms.uWindDir` when available. Inland
water and pool shading retain their local ripples. The water mesh format,
the atlas occupancy check and `buildWater(tile, opts = {}) → MeshBuffers[]`
keep their existing interfaces.

Run `node --test --test-concurrency=1 'test/ocean/*.js' 'test/ground/*.js'`.
The 106 focused tests passed on Node 24.19.0. Native ANGLE linked both
ground-water depth variants and drew 174 isolated water rows at Pinhão
at 15:00 on the v6 bake. The sampled RGB values matched Wave 8, including
`15/19/17` at 123 m. Median GPU draw time was 0.013 ms on both revisions.
The complete Node run reported 1,686 passes, one skip and one failure.
The terrain, roads and areas benchmark measured 46.12 ms p95 against
its 30 ms budget. It passed at 22.93 ms p95 when rerun in isolation.

### Integration requests

Replay the tidal handoff in the integrated Belém views in
[Ocean Wave 9](../ocean/NOTES.md#wave-9). The isolated browser preflight
was blocked by Windows permissions.

### Enum requests

None.

## Wave 10

The L0 ground builder splits terrain triangles at the actual waterfront edges.
The land cap uses nearby dry terrain samples, and the water-side edge reaches
at least 2 m below the baked water level. A vertical mesh joins the cap and bed.
Quay and embankment lines, named frontage and mapped paved promenades select
procedural granite ashlar. Other qualifying steep banks use earth and rock.
The two surfaces share the breakline in plan, including splits at grid
diagonals. Paving is clipped against the rendered triangles, including
on downsampled L0 render grids. Edge skirts follow the cut geometry at
tile crossings.

PTT1 water areas provide river, basin and estuary shapes. The builder resolves
their union to avoid drawing walls inside overlapping water features. Where a
managed marine frontage has only a coastline, the client uses the exact
directed OSM line. Beach, sand and wetland geometry and the W77 ramp and beach
sections retain their original grade. The cut tapers to the original surface
at protected sections. Unengineered marine rock faces stay on the grid
for the landscape cliff pass, including the two overlapping v7 coves at
Ponta da Piedade. L1–L3 and the engine's collision heightfield retain their
existing terrain representation.

```js
buildTerrain(tile, opts = {}) // { meshes: MeshBuffers[], heightAt: (x, y) => number }
buildAreas(tile, opts = {}) // MeshBuffers[]
terrainSampler(tile) // (x, y) => number, the original grid sampler
createGroundMaterials(ctx) // { [materialKey]: THREE.Material }, includes 'gnd.bank'
```

`buildTerrain().heightAt` follows the split render surface, with the dry cap
preferred at the break itself. `gnd.bank` uses the ground material conventions,
with `aGroundStyle` 1 for ashlar and 0 for earth and rock. The change works
with the existing tile codec and bake. The v5, v6 and v7 Ribeira control tiles
were decoded and built against the same entry points.

The checked-in waterfront snapshot uses `features-v4` and the W77
`terrain-v5/waterfront.json` and `shore-cuts.json` sidecars. It includes
129 tagged quay chains, 290 protected ramp sections, 3,795 protected beach
sections in the managed coast cells and precise coastline for 620 L0 tiles.
The snapshot is 1,584,774 bytes (383,785 bytes with Node's default gzip).
Regenerating it into a fresh path produced the same SHA-256 digest.
The baker's other protected beach polygons still reach the client through
the existing BEACH and SAND area classes and landcover.
[OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)

```powershell
node client/ground/export-waterfront.mjs data/features-v4 data/terrain-v5 client/ground/waterfront-data.rebuild.js
node --test --test-concurrency=1 'test/ground/*.js' 'test/workers/*.js' 'test/ocean/*.js' 'test/landscape/*.js'
node --test test/ground/index.js
```

### Measurements

The original dense synthetic fixture has 181 lines and 58 areas and emits
86,862 triangles and 2,735,357 bytes in both revisions. On Node 24.19.0,
35 warmed runs after 12 warm-ups measured 8.91 → 8.62 ms p50 and
13.90 → 11.56 ms p95 against the 30 ms p95 budget. Cold runs took
17.23 → 18.39 ms. The synthetic fixture exercises the uncut path.

The separate v7 benchmark used the High geometry settings and predecoded
tiles, alternating the terrain and area builders from `38f44d6` and Wave 10
in the same process, with 12 warm-ups and 35 measured builds per version.
Both sides use the same road builder.
The CPU measurements exclude lighting, raster paint, network delivery and
GPU time.

| L0 tile | CPU p50 before → after | CPU p95 before → after | Wall triangles |
|---|---:|---:|---:|
| Ribeira, `0/0/-79/319` | 12.99 → 25.09 ms | 15.05 → 30.40 ms | 1,384 |
| Gaia, `0/0/-79/318` | 3.65 → 5.44 ms | 4.38 → 6.49 ms | 250 |
| Cais do Sodré, `0/0/-172/-208` | 12.89 → 18.17 ms | 13.77 → 19.24 ms | 579 |
| Ribeira das Naus, `0/0/-171/-208` | 28.38 → 38.28 ms | 31.34 → 42.26 ms | 593 |
| Nazaré beach, `0/0/-158/-15` | 6.54 → 7.47 ms | 9.42 → 11.50 ms | 0 |

At the Cubo shore control `(41.1402699, -8.6129668)`, samples along grid
north show where the original v7 triangles crossed the water plane.

| Offset from control | Baked terrain | Render surface after split |
|---:|---:|---:|
| −1.0 m | 0.58 m | −2.00 m |
| −0.5 m | 1.33 m | −2.00 m |
| −0.1 m | 1.93 m | −2.00 m |
| +0.1 m | 2.23 m | 4.00 m |
| +0.5 m | 2.83 m | 4.00 m |
| +1.0 m | 3.58 m | 4.00 m |

In the briefing's Cubo camera, a ray at yaw 0 and pitch −0.20 hit the
old terrain ramp at 54.03 m. It hits the new wall at 52.90 m and 3.49 m
elevation when tested against the front faces of the terrain and wall
buffers alone. The shallower rays at pitches −0.16 and −0.18 still hit
the promenade at 4.00 m.

The final focused Ground, Landscape, Ocean and Workers run passed all 143
entries. The waterfront tests cover projected triangle coverage, the
six-metre test wall, area draping on original and downsampled grids,
natural material, coastline-only cuts, tile seam alignment, overlapping
water and protected grades. Native ANGLE/D3D11
linked the ashlar/earth material hook in the shader harness on the RTX
5080. The isolated browser preflight stopped at `Win32_Process: Access
denied` before browser launch. Integrated WebGL pixels and frame rate
remain to be checked on the host.

The full Node run passed 1,713 of 1,714 entries in 131.36 s, with one
skip because the raw Copernicus TIFFs were unavailable. Repository-wide
auto-discovery was stopped before test execution after scanning the
national data copies for more than five minutes. The full run used 98
enumerated JavaScript test entrypoints and two test processes. It includes
the rocky-cove fix and all three passing v7 cliff regressions. The final
downsampled-drape regression ran in the later focused pass.

### Integration requests

Replay in the v7 client at `/?manual=1`, High quality, 4 December 2026,
15:00 local, Clear Nortada, time scale 0. Use the specified latitude and
longitude in `await __game.teleport(lat, lon, { exact: true, mode: 'fly', h })`.
Set `player.yaw` and `player.pitch` after teleport and step until nearby L0
has arrived. Heights are absolute camera metres. The channel-side views
face the visible ashlar side of the walls.

| Site | Latitude, longitude | `h` | `yaw` | `pitch` |
|---|---|---:|---:|---:|
| Ribeira Cubo | `41.1398, -8.6130` | 14 | 0 | −0.20 |
| Cais do Sodré approach | `38.7055, -9.1440` | 14 | −2.96 | −0.25 |
| Cais do Sodré from the Tagus | `38.70470, -9.1440` | 11 | −0.16 | −0.20 |
| Ribeira das Naus approach | `38.7068, -9.1395` | 24 | −2.05 | −0.19 |
| Ribeira das Naus from the Tagus | `38.70585, -9.13855` | 14 | −0.45 | −0.23 |
| Gaia Cais approach | `41.1375, -8.6130` | 14 | 0.26 | −0.22 |
| Gaia from the Douro | `41.13845, -8.61310` | 14 | 3.01 | −0.24 |

Check the Ribeira view with `Atlantic surface` first visible and then
hidden. The latter view should show the submerged bed and vertical wall.
Check the promenade silhouette and beach grades with the ocean visible.
The split is render-only and uses the local heightfield for cap elevations.
A PTT1 area edge that coincides with the complete tile boundary is
indistinguishable from a clip closure unless there is directed coastline
evidence.

The current landscape cliff adapter expects the regular-grid buffer layout.
The surveyed cliff tiles in its v7 regression suite stay on that path.
Any future surveyed tile with both a qualifying quay and a cliff needs
the two mesh passes to agree on their shared buffer layout.

### Enum requests

None.

## Wave 11

The waterfront pass retains Wave 10's cell clipping and reconstructs the
same split faces, skirts, dry caps, beds and walls. Water polygon ray tests
use row bins. Corner wet/dry classifications are reused across shore probes
and at shared grid nodes. Each cell retains its ordered edge neighbourhood,
with separately accessible hard and protected segments. The triangle pass
reuses segment endpoints and computes side anchors only where it needs them.

The Ribeira das Naus control contains two plazas with 27 and 17 holes.
Hole bridging first checks the closest vertex pair, then retains the original
visibility search for obstructed pairs. Bounds and ray rows reduce the work
of that search. Area draping keeps the clip buffers in scratch storage, shares
the grid coordinates of the normal probes, and packs the common grid-line
vertex cache keys into small integers. Terrain and area tests cover the original
and downsampled grids. A comparison against `382c5da` matched the complete
terrain, bank and area mesh objects on all five v7 controls, including typed
array values, index order and material attributes.

### Interfaces

```js
buildTerrain(tile, { level, waterfrontCollision: true })
  // { meshes: MeshBuffers[], heightAt: (x, y) => number, waterfrontCollision?: WaterfrontCollision }
terrainSampler(tile) // (x, y, gradient?: Float64Array) => number
sampleWaterfront(data, x, y) // { h: number, water?: boolean } | undefined
```

The sampler optionally writes the centred east and north slopes into
`gradient[0]` and `gradient[1]`, using one metre on each side. The collision
payload is opt-in and appears on L0 tiles with cuts. It holds `size`, `cells`,
sorted `Uint32Array` cell keys, `Uint32Array` face offsets, and `Float64Array`
face records. The query accepts tile-local east and north metres and returns
the dry cap at the break itself. `undefined` falls back to the baked ground
and water mask. A result containing only `h` updates the lowered grid height
and retains the baked water flag. The standalone query can be imported from
`waterfront-collision.js` without loading the coastline snapshot.

### Profiling and verification

```powershell
node --test --test-concurrency=1 test/ground/index.js test/ground/waterfront.test.js test/ground/offshore.test.js
node --test --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

Profiles used Node 24.19.0 on a Ryzen 7 7800X3D, High settings and decoded
129×129 v7 L0 grids. Time covers terrain, roads, areas and worker mesh merging.
Decode, water meshes, bitmap paint, transfer and GPU rendering are outside
this budget, following W88's geometry scope. The same road builder ran on
both sides of the comparison. The benchmark uses a fresh options object per
build, so each timed build prepares the cut once and shares it with paving.

The original inspector samples attributed 9.1 ms/build to polygon containment
and 5.1 ms/build to bridge visibility at Ribeira das Naus. Aveiro took about
9.2 ms/build in triangle refinement and 3.1 ms/build in land-height searches.
Bank emission was at most 0.30 ms/build across the five and worker mesh merging
under 0.1 ms/build at p95. The timing comparisons below exclude the profiler.

A paired run alternated Wave 10 and Wave 11 for 192 timed builds per version
after 16 warm-ups. It ran before the final water ray-row index. The final
version passed the five 30 ms checks in the complete Node suite. The test
skips with a message when the v7 manifest is absent. It uses three rounds of
120 builds per site and asserts the median of their batch CPU p95 values.
Each CPU sample covers six builds to reduce the Windows clock's granularity.
The wall p95 column reports individual elapsed samples, including scheduling
and memory contention.

| v7 L0 control | Paired elapsed p95 before → after | Paired batch CPU p95 before → after | Wall triangles |
|---|---:|---:|---:|
| Ribeira `0/0/-79/319` | 29.66 → 27.21 ms | 26.38 → 23.38 ms | 1,384 |
| Ribeira das Naus `0/0/-171/-208` | 46.28 → 30.56 ms | 42.00 → 26.38 ms | 593 |
| Cais do Sodré `0/0/-172/-208` | 21.19 → 20.13 ms | 20.50 → 18.56 ms | 579 |
| Gaia `0/0/-79/318` | 6.47 → 5.89 ms | 5.88 → 5.88 ms | 250 |
| Aveiro `0/0/-87/211` | 29.79 → 23.63 ms | 26.38 → 20.50 ms | 2,728 |

| v7 L0 control | Focused CPU p95 | Focused elapsed p95 | Full-suite CPU p95 | Full-suite elapsed p95 |
|---|---:|---:|---:|---:|
| Ribeira | 20.83 ms | 20.77 ms | 23.50 ms | 33.14 ms |
| Ribeira das Naus | 23.50 ms | 23.99 ms | 26.00 ms | 36.91 ms |
| Cais do Sodré | 18.33 ms | 18.05 ms | 20.83 ms | 30.11 ms |
| Gaia | 5.33 ms | 5.45 ms | 7.83 ms | 8.67 ms |
| Aveiro | 18.33 ms | 22.64 ms | 20.83 ms | 32.55 ms |

The final focused run passed 56 tests in 32.20 s and met the 25 ms target on
all five tiles. The dense synthetic fixture passed at 11.91 ms elapsed p95.
Under full-suite load, Ribeira das Naus measured 36.50, 26.00 and 23.50
ms/build CPU p95 across its three rounds. Ribeira measured 23.50, 34.00 and
20.83 ms/build. The worker's optional collision payload is excluded from
these timings. Its buffer allocation ranged from 32,156 bytes at Gaia to
385,980 bytes at Aveiro.

An explicit full run of 100 test entry points with two test processes
reported 1,732 passes, two failures and one skipped test in 149.13 s.
Root auto-discovery took over 55 s without starting a test, so the run
enumerated the `test/` tree and the two inline landmark test files. Both
failures report the same Wave 10 calçada shader assertion for
`islandPavingStyle` in `test/buildings/wave10.test.js`, which runs twice
through the explicit entries. The W92 paving shader uses `pavingSquare`.
The Copernicus test skipped because its raw TIFFs were unavailable.
The dense synthetic ground build passed at 13.70 ms elapsed p95.

The Ribeira v3–v7 controls all built against the same API. The Node worker
transfer collector found all three collision buffers, and transfer through
`structuredClone` preserved the queries. The v3 Cubo transect uses the baked
fallback at both probes. V4–v7 return the rendered height and water flag
on both sides.

### Integration requests

Have the tile worker set `opts.waterfrontCollision = level === 0` on the same
options object it already shares between the terrain and area builders. Pass
`optionalGround?.waterfrontCollision` through the L0 payload. The worker's
existing `transferables()` traversal handles its three buffers. In
`CollisionWorld.ground`, after conversion to local coordinates, use
`sampleWaterfront(tile.waterfrontCollision, x, y)` and fall back individually
for `h` and `water` via `??`. Existing walking and driving checks then reject
the first water-side substep. Keep `CollisionWorld.dryDisk`'s conservative
landcover check for teleport clearance. The collision tests replay the existing
`Player.update` loop with the query and verify the dry-side stop.

Replay at the Ribeira Cubo with the v7 bake in High on 4 December 2026 at 15:00,
using the Wave 10 camera at `41.1398, -8.6130`, fly height 14 m, yaw 0 and
pitch −0.20. For the walking check, approach the break at
`41.1402699, -8.6129668` from the promenade, southbound (`yaw = Math.PI`).
At the published grid-north transect, 0.5 m landward returns approximately
4 m and dry. At 0.5 m riverward the query returns approximately −2 m and wet.
The browser and live worker-to-engine collision wiring remain integration
checks.

### Enum requests

None.

## Wave 14 (W107)

The contour stripes originate in the Landscape terrain material. Its 4.7 m
stratum phase combines elevation and planar coordinates, and it contributes
to colour and bump on every shaded terrain class with a rock component.
The Ground material adds slope-based rock colour and planar noise. Pinhão's
terrace shading uses a separate 4 m phase on vineyard terrace cover, and
the landscape worker emits its retaining walls and treads independently.

`rock-surface.js` supplies a region-aware rock layer for the Landscape
terrain shader. Projected controls feather each region's edges and give
the same result at a world position across tile seams and LODs. Monsanto,
the central Serra da Estrela massif and the Penedono plateau use weathered
grey granite, warm sandy patches and filtered lichen flecks. The existing
bedding formula applies to steep rock in the southern Algarve cliff belt
and the Peniche peninsula. The control extents are an authored approximation
of these regions. They require no new tile fields or rebake.

```js
rockRegionWeights(zone, e, n) // { granite, sedimentary }, weights in [0, 1]
sampleRockSurface({ zone, e, n, h, slope, broad, fine, footprint, layerWidth, mineral })
// { color: [r, g, b], bump }, CPU reference for the rock component before terrain blending
ROCK_SURFACE_GLSL // defines groundRockSurface, to be composed after lsNoise and lsBand
```

`e`, `n`, `h` and `footprint` are in metres, `slope` is `1 - normal.y`,
`broad` and `fine` are Landscape noise samples, `layerWidth` is the
screen-space footprint of the old stratum phase in cycles per pixel,
and `mineral` is the existing linear RGB palette. The granite uses the
same value-noise CPU reference as the paving tests. See [PAVING.md](PAVING.md)
for the calçada shader and its own verification.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/paving-*.test.js' test/ground/rock-surface.test.js
node --test --test-name-pattern 'meet the 30 ms dense L0 budget' test/ground/index.js
```

The focused run passed 27 tests on Node 24.19.0. On v8 around Monsanto,
the 443 valid exposed-rock samples along a 45.6 m descent gave a fitted
coefficient of 0.10863 before and 0.02156 after in the mineral green
channel against the old stratum phase. The fit subtracts each local
window's mean. Shifting every sample by half the original period in
elevation, with planar position held fixed, changed the new colour by
exactly zero. The v8 Pinhão control reported 4,456 terrace cells and
1,074 wall and tread instances. The Serra da Estrela and Penedono CPU
controls confirm spatial granite variation independent of elevation.
The steep Marinha and Peniche controls agree with the old bedding colour
and bump across layer phases. On v5, v6, v7 and v8 the Rossio L0 control
emitted the same 7,213 paving triangles, and the Monsanto control
supplied a 65,536-byte Landscape mask in each edition.

The proposed Landscape composition compiled and linked in a GLES 3 shader
fixture on ANGLE/D3D11 (RTX 5080), using the actual Landscape compile hook
with the integration below applied in memory. The integrated scene still
uses the original Landscape rock term until the owner applies that change.
There was no browser capture.

The full run used 98 JavaScript test entrypoints with
`node --test --test-concurrency=2` and took 175.42 s. It reported 1,812
passes, two skips for missing raw Copernicus TIFFs and five failures. The
failures are four waterfront CPU timing cases and their parent test.
The dense synthetic L0 case passed at 21.15 ms p95. See the isolated and
full-run timings in [PAVING.md](PAVING.md).

### Geological references

- [DGEG, Monsanto granite inselberg](https://roteirodasminas.dgeg.gov.pt/en/lista-de-pontos/monsanto-granite-inselberg-en-1/)
- [Serra da Estrela granite geomorphology study](https://www.sciencedirect.com/science/article/abs/pii/S0169555X14003924)
- [LNEG geological map notes for the Penedono–Escalhão massif](https://geoportal.lneg.pt/download/maps/50k/news/15-C.pdf#page=20)
- [Municipality of Lagoa, geology of the coastal belt](https://www.cm-lagoa.pt/cmlagoaalgarve/uploads/document/file/790/volume_ii__espaco_fisico_as_pessoas_e_a_dinamica_socioeconomica_junho_2021.pdf#page=57)
- [IUGS Lower Jurassic reference section of Peniche](https://iugs-geoheritage.org/geoheritage_sites/the-lower-jurassic-reference-section-of-peniche/)

### Integration requests

In `client/landscape/materials.js`, import `ROCK_SURFACE_GLSL` from
`../ground/rock-surface.js`. Insert `uniform float lsZone;` and
`${ROCK_SURFACE_GLSL}` after `lsBand`, before `lsShadeTerrain`. Bind
`lsZone: { value: data.zone ?? 0 }` alongside `lsMask`. `data.zone` is
already present on the worker payload.

In `lsShadeTerrain`, keep the calculation of `layer`, and replace the old
`strata` assignment with `float layerWidth = fwidth(layer);` at the same
point, before the `C_NONE` return. At the end of shading, apply the new
rock component while retaining the existing moisture, terrain blend and
vineyard terrace branch.

```glsl
  if (kind == C_ROCK) rock = max(rock, 0.72);
  vec4 surfaceRock = groundRockSurface(p, lsZone, lsSlope, mineral,
    broad, fine, footprint, layer, layerWidth);
  color = mix(ground, surfaceRock.rgb, rock);
  color *= (0.89 + 0.22 * fine) * (1.0 - clamp(lsWet, 0.0, 1.0) * 0.16);
  bump += (fine - 0.5) * 0.05 + surfaceRock.a * rock;
```

Replay `tools/qa/cameras/wave14-W107.json` on v8 in the integrated client,
High quality, Clear Nortada, 21 June 2026. Compare the Monsanto slope to
Serra da Estrela and Penedono. Check the surviving vine terraces in Pinhão
and exposed limestone at Marinha and Peniche.

### Enum requests

None.

## Wave 15 (W111)

Inland `LC.WATER` contributes neutral ground pigment. The terrain bitmap
uses the original sea palette and retains the mapped estuaries' coarse
water pigment. Lake polygons also skip the canvas's later water-colour
fill. Lake surfaces keep their own material. Known lake outlines and
levels come from Ocean's snapshot at all LODs. Other identified lakes use
real edges of the tile-clipped polygons and their baked level.
The shore treatment blends exposed soil and stone into the surrounding
cover by distance to the vector shore and height relative to the lake
plane. The maximum reach is 28 m, with an 8 m height taper or 12 m at
Alqueva. The field is sampled on a 4 m grid at L0 and interpolated into the
bitmap. Higher LODs use the bitmap spacing where it exceeds 4 m. Furnas
and the other Azorean lakes have a darker volcanic substrate.

The old Alqueva fragments in `0/0/116/-308` used 148.27 and 151.67 m as the
breakline elevation. The rendered lake is 145.70 m ASL. The 590 original
bank triangles all faced the water with corresponding normals. An
artificial vertical cut above the rendered lake exposed these dark
faces, and their horizontal normals could receive little direct sun.
Natural lake margins now follow the DEM. Mapped engineered walls still
cut the terrain. Where available, such cuts use the matching managed
lake level. The bank material retains directional lighting and adds a
daylight-only diffuse-coloured contribution for sky bounce. The minimum
unoccluded linear earth luminance from that term alone is 0.02392, before
atmosphere and post-processing.

```js
rasterGroundColors(tile, size) // Uint8ClampedArray, north-first opaque RGBA
groundPaintLayers(tile) // Ordered vector fill commands in tile-local metres
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
createGroundMaterials(ctx) // Registry, including gnd.bank
isInlandLake(area) // boolean, internal Ground classification
drawdownShore(tile, size, sample) // { palette, weight(x, y) } | undefined, internal Ground probe
```

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-name-pattern 'meet the 30 ms dense L0 budget' test/ground/index.js
```

The serial Ground suite passed all 118 entries in 41.07 s on Node 24.19.0.
The serial dense L0 run measured 12.46 ms p95. The isolated measurements
and full suite are recorded in [PAVING.md](PAVING.md).

Blue-green pixels were counted in the base RGBA bitmap using
`red < green < blue`. The L0 bitmaps are 512 square, the L2 bitmap 256
square, and the L3 bitmap 128 square. Bitmap p95 uses 20 measured samples
per revision after four warm-ups. Builds alternated between the original
Ground code and W111 on the same decoded v8 tile. Ocean code was shared
between both versions. Timings exclude canvas vector fills and GPU upload.

| v8 control | Tile | Blue-green pixels before → after | Bitmap p95 before → after | Bank triangles before → after |
|---|---|---:|---:|---:|
| Alqueva | `0/0/116/-308` | 8 → 0 | 7.90 → 14.25 ms | 590 → 0 |
| Castelo do Bode | `0/0/-30/-27` | 3,329 → 0 | 5.32 → 13.44 ms | 315 → 0 |
| Furnas west shore | `4/0/10/45` | 1,008 → 0 | 4.00 → 10.50 ms | 489 → 0 |
| Alqueva L2 | `0/2/7/-20` | 18 → 0 | 1.76 → 9.87 ms | — |
| Alqueva L3 | `0/3/1/-5` | 85 → 0 | 2.19 → 4.22 ms | — |
| Ria Formosa | `0/0/34/-576` | 73,429 → 73,429 | 5.22 → 5.00 ms | 553 → 553 |
| Tagus at Cais do Sodré | `0/0/-172/-208` | 37,158 → 37,158 | 8.09 → 9.70 ms | 579 → 579 |
| Douro at Ribeira | `0/0/-79/319` | 110,533 → 110,533 | 5.22 → 8.41 ms | 1,384 → 1,384 |

The three estuary and river bitmap controls matched byte for byte.
The Alqueva L0 control produced zero blue-green pixels, lake-colour vector
fills and bank meshes from each of the v5, v6, v7 and v8 bakes.
The regression tests also exercise the vector paint list, a synthetic
above-water DEM, bank face winding and the shared night uniform. The
bank and both calçada shader variants compiled and linked on native
ANGLE/D3D11 with an RTX 5080. The terrain uses the shipped tile format.
Without a water level or shoreline, the ground bitmap can remove the
teal raster but cannot reconstruct a drawdown band. The lake snapshot
and the clipped polygons approximate the historic mapped extent.

### Integration requests

Replay `tools/qa/cameras/wave15-W111.json` on v8 at High, Clear Nortada,
21 June 2026. Check the exposed Alqueva arms at L0 and during the
parent-to-child transition. Compare the Bode and Furnas margins with
the Ria Formosa tidal control. The Ocean pass owns bed lowering and
water surface overlap. See [PAVING.md](PAVING.md) for the Rossio shadow
ablation. The integrated browser captures require the architect's host.

### Enum requests

None.

## Wave 16 (W116)

The drawdown material evaluates the live terrain elevation against the
water plane per fragment. A broad, feathered mask from the vector bank
limits the effect to the neighbourhood of each lake. The shoreline starts
at the water plane and fades into the landscape above it, over 12 m of
freeboard at Alqueva and 8 m elsewhere. The Azores use darker volcanic soil.
The fragment applies the tint after the Landscape albedo and softens its
categorical transitions across the exposed-earth band. Texture painting fills
the former water-cell fringe with nearby dry land pigment, reducing the
base-colour discontinuity where the drawdown fades into the vegetation.

Ground builds the mask from the managed outlines or the physical edges
of a tile's lake polygons. The packed attribute uses a weighted elevation
and weighted signed band height to preserve the lake plane at mask edges.
The material uses the active position
attribute, including Ocean's bed lowering. The attribute is present only
on terrain meshes with shore influence. The original bitmap, tile codec,
collision interface and Ocean lake data contract continue to work with
existing bakes. The main-thread material loads the GLSL separately from
the national outlines.

```js
drawdownShore(tile, size, spacing) // ((x, y, out: Float32Array, index) => boolean) | undefined
drawdownWeight(freeboard, height) // number, CPU reference before screen-space antialiasing
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
rasterGroundColors(tile, size) // Uint8ClampedArray, north-first opaque base RGBA
```

`aGroundShore` packs geographic weight, water elevation times weight,
and band height times weight, with the height sign selecting the soil.
`drawdownShore` uses tile-local metres and writes three floats starting at
`index`. At distant LODs the band follows the actual coarser terrain.
An area without a recognized lake level receives only base-colour
reconstruction. The nearest shoreline supplies the profile at each vertex.
At very coarse LOD two nearby lakes at different elevations can share an
interpolation triangle.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.test.js' test/ground/index.js
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The regression traces the half-strength drawdown contour at 349 points
on each of two rendered grids, with 4 m and 16 m terrain spacing. The
control has a diagonal shore, a mismatched 8 m land-cover lattice and a
13 m displacement between two versions of that lattice. Every point
returns the same contour after the displacement. The height standard
deviation and maximum residual step are both below 0.00001 m in the
synthetic slope. The bitmap check compares the former water-cell fringe
with a dry control pixel for pixel. Real v8 controls cover Alqueva at L0,
L2 and L3, Castelo do Bode and Furnas, with the Tagus, Douro and Ria Formosa
as water-pigment and quay controls. ANGLE/D3D11 on an RTX 5080 linked the
terrain shader with and without the Landscape material hook.

The isolated Ground suite passed all 107 tests in 39.06 s on Node
24.19.0. Dense synthetic L0 geometry measured 11.62 ms elapsed p95
before and 11.24 ms afterwards, with 86,862 triangles and 2,843,101
mesh bytes in both runs. The final full suite passed 1,892 tests,
with two missing-Copernicus-TIFF skips and zero failures in 181.14 s.
It measured 13.27 ms p95 on the synthetic geometry control.
The waterfront values are the median of three CPU batch p95 runs,
each using six builds per sample.

| v7 L0 site | Isolated before | Isolated after | Full-suite after |
|---|---:|---:|---:|
| Ribeira | 23.50 ms | 26.00 ms | 26.00 ms |
| Ribeira das Naus | 26.00 ms | 26.17 ms | 28.67 ms |
| Cais do Sodré | 20.83 ms | 20.83 ms | 23.50 ms |
| Gaia | 7.83 ms | 5.33 ms | 7.83 ms |
| Aveiro | 20.83 ms | 20.83 ms | 23.33 ms |

On the three decoded v8 reservoir L0 controls the benchmark alternated
old and new builders with eight warm-ups and 24 timed samples per
operation. The terrain numbers include the shoreline attribute build.
The bitmap numbers cover the 512² base colour raster before the Canvas
vector overlays. These are elapsed p95 values.

| v8 L0 site | Terrain before → after | Bitmap before → after |
|---|---:|---:|
| Alqueva | 2.46 → 5.55 ms | 8.43 → 3.88 ms |
| Castelo do Bode | 2.22 → 6.89 ms | 13.37 → 4.49 ms |
| Furnas | 0.68 → 3.33 ms | 7.54 → 3.70 ms |
| Ria Formosa | 6.62 → 5.17 ms | 5.61 → 4.31 ms |

The Ria Formosa base RGBA matches byte for byte. The v5 through v8
Alqueva L0 controls each return 13,557 vertices with shore influence,
zero teal bitmap pixels and a single terrain mesh. The live High worker
payloads carry an additional 212,076 bytes at Alqueva L0, 16,236 at L2
and 5,100 at L3. The Ria Formosa control carries zero drawdown bytes.

### Integration requests

Replay [the Wave 16 cameras](../../tools/qa/cameras/wave16-W116.json) at
High on v8. For Alqueva use 21 June 2026 at 13:00, Clear Nortada, and inspect
the inside edges of the drawdown arms as L0 replaces the parent tiles.
The browser preflight reported `Win32_Process: Access denied` before launch.
The headless integrated capture is pending on the host. See
[PAVING.md](PAVING.md#wave-16-w116) for the Rossio isolation results.

### Enum requests

None.

## Wave 17 (W121)

The L0 and L1 ground builders reconstruct unresolved terrain on the mapped land side of the directed OSM coast. A tile enters the pass if it has a DEM sample of at most 0.02 m, a nearby coast segment and marine or rocky cover. The 2 cm tolerance accounts for PTT1 quantisation. Within 160 m of the coast, the pass clips the low terrain triangles to the vector segments and mapped substrate boundaries. It lifts the surface to a shallow, deterministic profile that blends into the existing rise. Platform vertices span 0.30–1.50 m ASL. Shared vertices use the same zone coordinates and height function across tile edges. A separate `gnd.platform` mesh survives Ocean floor lowering and Landscape geometry replacement.

The bitmap samples the vector land boundary at its own resolution and replaces the exposed marine contribution with dry rock or sand pigment on the mapped land side. Beaches use the mapped sand palette and retain swash. The platform respects beach areas and the existing waterfront survey, mapped water and marina polygons, known estuary and harbour coverage, quays, ramps, paved waterfronts, building footprints and wetland cover. Tiles wholly inside one sheltered estuary region skip platform preparation. The rock shader models dark wet rock, directional grain, barnacle flecks and glossy pool patches. The habitat is inferred from shore and height data. Tide pools are a material effect and do not introduce new water bodies.

The water atlas keeps the vector sign over the full landward page. Before Wave 17 it switched to the raster beyond 46 m, leaving raster sea inside mapped headlands. Classified tidal or harbour pages retain their marine masks. The rock platform and ground bitmap require no bake or codec change. Existing collision heights and the L2/L3 terrain remain as baked. Features beyond the mapped shore, masked harbour structures and small unmapped beaches depend on the input coverage. The sea atlas is bilinearly filtered at 4 m for L0 and 16 m for L1. The platform geometry and ground paint use the vector directly, and sub-texel effects at the animated waterline need visual playback.

### Interfaces and repeatability

```js
coastForTile(tile) // { index, ox, oy } | undefined; local coast override or national vector index
coastalPlatform(tile, size) // { edges, shapes, side(x, y), raster(samples), substrate(x, y, useSurvey?) } | undefined
buildCoastalPlatforms(tile, size, cells, sample) // MeshBuffers[], called by buildTerrain
buildImplicitPlatform(payload) // MeshBuffers | undefined, for an omitted L0 or L1 tile
createCoastalPlatformMaterial(ctx) // THREE.MeshStandardMaterial for gnd.platform
```

```powershell
node client/ground/audit-platforms.mjs data/tiles-v8 data/terrain-v6
node client/ground/benchmark-platforms.mjs data/tiles-v8 cc5a579
node --test --test-concurrency=1 'test/ground/*.js' 'test/ocean/*.js'
```

### National audit

The audit traced 3,186,069 m of mapped coast in 412,762 sections of at most 8 m. It probed each section at 2, 6, 12, 24, 48, 96 and 144 m on the exact land side. A section is low if any probe is at or below 0 m in a present `terrain-v6` DSM cell or at or below +0.02 m in v8. The 82 distinct omitted L0 tiles encountered are counted as the implicit sea datum for the baked comparison. The rock column requires an eligible probe in a present tile and applies the runtime protections. The sand counts use the same test and can overlap rock counts on mixed stretches. These are sample-based DEM mismatches and inferred substrates. They include broad strands and tidal margins where the mapped support is incomplete.

| Zone | Sections | Low DSM | Low baked | Low stretches | Rock stretches | Eligible rock length |
|---|---:|---:|---:|---:|---:|---:|
| Mainland | 245,870 | 89,520 | 130,673 | 8,862 | 6,123 | 466,117 m |
| Madeira | 47,344 | 10,693 | 26,969 | 2,396 | 2,263 | 172,756 m |
| Western Azores | 14,266 | 6,276 | 9,200 | 595 | 630 | 59,835 m |
| Central Azores | 67,275 | 13,421 | 33,213 | 3,261 | 3,086 | 232,783 m |
| Eastern Azores | 38,007 | 8,876 | 19,641 | 1,903 | 1,838 | 142,246 m |
| **Total** | **412,762** | **128,786** | **219,696** | **17,017** | **13,940** | **1,073,737 m** |

| Regional control | Sections | Low DSM | Low baked | Rock | Sand |
|---|---:|---:|---:|---:|---:|
| Cabo Espichel | 327 | 91 | 193 | 193 | 0 |
| Peniche | 1,077 | 197 | 467 | 410 | 20 |
| Arrábida | 882 | 83 | 344 | 302 | 90 |
| Algarve Barlavento | 18,976 | 7,739 | 11,613 | 5,801 | 5,431 |
| North Madeira | 7,940 | 1,684 | 4,049 | 3,953 | 177 |
| São Miguel | 27,979 | 6,999 | 14,761 | 13,963 | 771 |

The 20 longest eligible rock stretches are below. Endpoints are directed latitude and longitude pairs in decimal degrees. A near-coincident pair can enclose an islet or a loop. The audit command also reports the 20 longest unfiltered low DEM or baked stretches.

| Zone | Length (m) | Start (lat, lon) | End (lat, lon) |
|---|---:|---|---|
| 0 | 15,211 | 40.05537, -8.89140 | 39.92758, -8.95031 |
| 1 | 4,006 | 32.58553, -16.54313 | 32.58551, -16.54306 |
| 3 | 3,327 | 38.75006, -28.31016 | 38.72875, -28.28419 |
| 1 | 2,983 | 32.77655, -16.83083 | 32.79188, -16.84912 |
| 3 | 2,851 | 38.56873, -27.90913 | 38.55761, -27.88033 |
| 0 | 2,809 | 38.04574, -8.82732 | 38.02214, -8.83884 |
| 0 | 2,762 | 37.17398, -7.35398 | 37.18081, -7.32734 |
| 4 | 2,648 | 37.77753, -25.76265 | 37.76395, -25.73878 |
| 4 | 2,617 | 37.85475, -25.24491 | 37.85921, -25.26930 |
| 0 | 2,535 | 40.48515, -8.79319 | 40.46343, -8.80156 |
| 0 | 2,487 | 41.84479, -8.86911 | 41.82734, -8.87360 |
| 0 | 2,450 | 41.44486, -8.77940 | 41.42350, -8.78457 |
| 0 | 2,406 | 38.01684, -8.84169 | 37.99706, -8.85287 |
| 0 | 2,325 | 38.13920, -8.79138 | 38.11886, -8.79770 |
| 0 | 2,294 | 37.92509, -8.84724 | 37.92584, -8.84687 |
| 3 | 2,149 | 39.04385, -28.05200 | 39.02782, -28.03976 |
| 3 | 2,101 | 38.71267, -27.37014 | 38.69685, -27.35955 |
| 0 | 1,981 | 38.18282, -8.78047 | 38.16528, -8.78469 |
| 0 | 1,877 | 40.25659, -8.87522 | 40.24070, -8.88272 |
| 1 | 1,855 | 30.13969, -15.87052 | 30.13830, -15.85951 |

The runtime location and footprint use the project's OSM coastline and baked DEM data. The wet rock, irregular hollows, barnacle distribution and wave-cut edge draw on the general intertidal habitat description. [NOAA Shoreline Assessment Manual](https://response.restoration.noaa.gov/sites/default/files/manual_shore_assess_aug2013.pdf#page=102)

### Verification and costs

The three v8 fixtures counted ocean occupancy at the atlas cell centres and RGB on the 512 × 512 base bitmap. Every tested low land probe was dry. The synthetic V-shaped shelf checks the exact beach and pier boundaries. The test suite also checks a shared platform edge and v5–v8 reads at Espichel.

| L0 control | Platform triangles | Platform heights | Dry bitmap pixels | Dry ocean samples (baked as sea) |
|---|---:|---:|---:|---:|
| Espichel `0/0/-186/-271` | 2,542 | 0.301–1.500 m | 11,179 | 702 (692) |
| Peniche `0/0/-215/-66` | 788 | 0.302–1.500 m | 1,563 | 100 (99) |
| Arrábida `0/0/-146/-260` | 831 | 0.309–1.500 m | 2,291 | 143 (143) |

The isolated comparison used Node 24.19.0, `cc5a579`, eight warm-ups and 28 alternating timed runs per site. The values are p95 with decoding, canvas overlays, transfer and GPU work outside the interval.

| Site | Terrain before → after | Bitmap before → after | Added platform bytes |
|---|---:|---:|---:|
| Espichel | 1.04 → 12.63 ms | 7.88 → 8.53 ms | 160,432 |
| Peniche | 0.81 → 7.00 ms | 8.17 → 12.89 ms | 52,008 |
| Arrábida | 0.51 → 12.61 ms | 7.96 → 11.29 ms | 54,846 |
| São Miguel `4/0/23/67` | 0.69 → 39.40 ms | 7.48 → 17.86 ms | 524,386 |
| Ribeira quay `0/0/-79/319` | 10.67 → 16.55 ms | 11.73 → 10.00 ms | 0 |

An earlier isolated run measured 24.33 ms at São Miguel for the same 8,801-triangle platform. The final run reached 39.40 ms on that tile. The new pass is off the main thread in the normal worker path.

The focused regression pass passed 132 tests, including the atlas division edge case and estuary skips. The final serial Ground and Ocean sweep passed 232 tests and reported two waterfront timing subtests and their parent as failures. Dense synthetic L0 geometry measured 11.16 ms p95. The reference waterfront run used `cc5a579` Ground and Ocean modules loaded from Git with the same test. A paired run before the estuary guard traced additional work to tiles that produced no platform meshes. A direct timing of the platform step used 12 warm-ups and 68 measurements. The p95 went from 27.53 to 0.0062 ms at Ribeira das Naus and from 10.92 to 0.0064 ms at Cais do Sodré. The table measures the whole geometry build against the 30 ms limit.

| v7 waterfront control | Baseline isolated CPU p95 | Final serial CPU p95 | Full-suite CPU p95 |
|---|---:|---:|---:|
| Ribeira | 26.17 ms | 31.33 ms | 26.17 ms |
| Ribeira das Naus | 31.33 ms | 33.83 ms | 33.83 ms |
| Cais do Sodré | 28.67 ms | 20.83 ms | 26.00 ms |
| Gaia | 7.83 ms | 7.83 ms | 7.83 ms |
| Aveiro | 20.83 ms | 26.00 ms | 23.50 ms |

The final repository run finished in 197.25 s with 1,919 passes, two missing-Copernicus-TIFF skips, and two failure entries from Ribeira das Naus and its parent. Ribeira das Naus also exceeded 30 ms in the reference run. Dense synthetic L0 measured 14.40 ms p95 in the full run.

```powershell
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Integration requests

Replay [the Wave 17 camera file](../../tools/qa/cameras/wave17-W121.json) at High, Clear Nortada, on 21 June 2026 with v8. Compare the exposed shelf at Espichel from both cameras, the rock-to-sand transition at Arrábida, the volcanic coasts of Porto Moniz and São Miguel, and the unchanged Ribeira quay. The camera file validated against the repository schema. Integrated headless images are pending host capture under the Wave 5 browser rule.

If the platforms become walkable gameplay terrain, integrate the corrected surface with the worker's collision sampling and persist the coastal survey with the bake. The current platform is a render correction over the existing collision DEM.

### Enum requests

None.

## Wave 18 (W126)

The rock shelf starts at the synchronous coast index, with W125's prepared regional
coast supplying the directed segments when available. The shelf preserves the
source junctions and adds deterministic intermediate vertices in zone metres.
Displacement is limited to 0.8 m seaward and 2.8 m landward of each source segment.
The low ledge rises into jointed beds over the first 14 m from the coast. The platform
material uses Landscape's regional lithology selector and corresponding rock colours,
with a dark wet band, algae, glossy tide pools and animated patches of wash. Tide pools
are shaded depressions. For sea-level pads the base bitmap and vector paint use rock
pigment, with baked beach polygons and surveyed beach edges supplying the sand exception.
The correction is in the render meshes and ground paint. Gameplay uses the existing
terrain surface for collision.

Large ground areas now use scanlines to identify whole terrain cells inside an area
and outside its holes. These cells emit the two existing terrain faces directly.
Boundary cells and cells affected by waterfront cuts still use the clipping pass.
The area pass also reuses quantized vertex lookups. The shore work avoids repeated
segment and polygon allocations. Tests verify the five original terrain and bank
triangle counts and cover the draped footprint and height of a concave plaza with
two holes.

The granite massif around Serra da Estrela has a material transition across
1,610–1,740 m for open ground cover. It combines grey granite, yellowed matgrass
and dwarf-juniper patches. Slope and local convexity increase the rock fraction.
The ground material applies the transition in zone coordinates after Landscape colour
and before drawdown shading. Water and paving are excluded by cover. Monsanto's
granite transect retains the earlier contour fit of 0.02156, and Pinhão retains
4,456 terrace cells and 1,074 wall and tread instances.

### Interfaces

```js
coastalPlatform(tile, size) // { edges, shapes, side(x, y), raster(samples), substrate(x, y, useSurvey?) } | undefined
coastalCells(edges, cells, step) // Uint8Array mask for the coast-influence range
buildCoastalPlatforms(tile, size, cells, sample) // MeshBuffers[]
buildImplicitPlatform(payload) // MeshBuffers | undefined
createCoastalPlatformMaterial(ctx) // shared MeshStandardMaterial
samplePlatformPigment(x, y, h, style) // { color: [r, g, b], wet, algae, pools }
sampleAlpineGround({ zone, x, y, h, slope, convexity = 0, coverage = 1, base, footprint = 0 })
  // { color: [r, g, b], weight, rock }
alpineAttributes(tile, size, step, positions, normals, sample) // Float32Array | undefined
```

Coordinates in the two pigment references are zone metres and colours are linear RGB.
`gnd.platform` uses `aGroundStyle` 1 for sand, 2 plus the Landscape lithology ID for
rock, and supports the earlier rock selector 0. `gnd.terrain` optionally carries
`aGroundAlpine` as four floats per vertex for tile easting, tile northing, convexity
and open-ground weight.

### Measurements

The paired harness compares the workspace with `a346537` on Node 24.19.0 and the
Ryzen 7 7800X3D. Each High v7 L0 control is warmed 16 times per version and then
timed for 80 alternating builds. Figures are elapsed p95 in ms per build. Breaklines
excludes the waterfront-plan time. Terrain buffers excludes both, plus the platforms.
Area clip includes vertex and index emission. Decode, water geometry, bitmap paint
and upload are outside the timing window. The phase percentiles are sampled separately.

| v7 control | Waterfront plan | Breaklines | Terrain buffers | Platforms | Area triangulation | Area clip | Roads | Merge | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Ribeira | 1.43 → 1.47 | 4.71 → 4.81 | 1.70 → 1.60 | 0.019 → 0.018 | 0.27 → 0.28 | 11.08 → 8.26 | 7.33 → 7.01 | 0.047 → 0.046 | 26.27 → 23.28 |
| Ribeira das Naus | 3.42 → 3.24 | 3.20 → 2.93 | 0.97 → 0.85 | 0.023 → 0.022 | 1.23 → 1.20 | 22.67 → 17.36 | 4.21 → 3.89 | 0.058 → 0.067 | 34.71 → 29.75 |
| Cais do Sodré | 0.93 → 0.94 | 2.68 → 1.96 | 0.68 → 0.68 | 0.010 → 0.009 | 0.42 → 0.41 | 11.56 → 8.46 | 5.62 → 5.56 | 0.045 → 0.040 | 20.39 → 16.88 |
| Gaia | 0.28 → 0.23 | 0.75 → 0.50 | 0.54 → 0.46 | 0.116 → 0.222 | 0.03 → 0.04 | 2.78 → 1.97 | 2.87 → 2.73 | 0.033 → 0.041 | 6.58 → 5.87 |
| Aveiro | 3.15 → 3.39 | 9.42 → 8.24 | 2.24 → 1.99 | 0.020 → 0.024 | 0.07 → 0.08 | 4.70 → 3.98 | 5.09 → 4.82 | 0.043 → 0.040 | 22.74 → 19.49 |

| v7 control | Baseline isolated CPU p95 | W126 isolated CPU p95 | W126 CPU p95 during the full-suite attempt |
|---|---:|---:|---:|
| Ribeira | 26.00 | 20.83 | 23.50 |
| Ribeira das Naus | 26.17 | 20.83 | 28.67 |
| Cais do Sodré | 20.83 | 15.83 | 28.67 |
| Gaia | 7.83 | 5.33 | 7.83 |
| Aveiro | 20.83 | 18.33 | 20.83 |

The isolated budget uses the existing 30 ms limit and 360 builds per site. The Ground
suite passed 141 tests in 34.65 s. The synthetic dense L0 fixture reached 11.33 ms p95.
The native ANGLE/D3D11 smoke test linked 29 shader pairs on the RTX 5080, including
terrain with the sky and swash hooks and the rock platform with both hooks.
Ground passed its timing checks during the repository run, including 14.94 ms p95
on the dense synthetic tile. After 146 s the Node runner exited with code 134 after
an out-of-memory error, before reporting an overall total. Its output included two
Landmark replacement-ID failures for v4/v5 and a native failure in
`test/engine/measure.mjs`.
The serial Ground, Ocean, Landscape, Regional and Workers run on the final code
passed 338 tests in 52.54 s. The same waterfront controls reached 20.83, 20.83,
15.67, 5.33 and 18.33 ms CPU p95 respectively. Dense synthetic L0 reached
11.20 ms elapsed p95.

On the prepared Espichel v8 coast, 3,215 rock triangles gave 1,492 algae and 487 tide
pool samples above a material weight of 0.12. Across the same triangle centres the
unlit red-channel standard deviation rose from 0.037 to 0.132. This compares CPU
references for the two shaders before lighting and postprocessing. Maximum measured
edge recession was 2.09 m. The longest generated shore segment measured 6.01 m, and
the longest exposed mesh edge measured 5.14 m. Mean total turning per source segment
was 1.26 rad. The Piedade v8 control produced 895 rock and 538 mapped-beach triangles.
The synthetic islet also verified that grass and sand raster classes fall back to
rock at sea level, while a mapped beach retains the sand pigment.

At the v8 Estrela control, 4,926 of 16,126 high open-cover L0 samples were
granite-dominant. The mean absolute summed linear RGB shift from the lowland grass
reference was 0.249 at L0, 0.245 at L1 and 0.256 at L2. The field is an authored
regional approximation of granite exposure and alpine cover. Glacial lakes retain
their baked water cover and shoreline shading.

### Reproduction

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 'test/ground/*.js' 'test/ocean/*.js' 'test/landscape/*.js' 'test/regional/*.js' test/workers/index.js
node client/ground/benchmark-waterfront.mjs a346537
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

The palette and ground-cover controls use the descriptions of the Jurassic cape,
glacial granite terrain, matgrass and dwarf juniper in these sources.
[Sesimbra geological circuit](https://www.sesimbra.pt/cmsesimbra/uploads/writer_file/document/7571/geobrochura.pdf#page=10)
[Serra da Estrela high plateau vegetation study](https://scielo.pt/scielo.php?lng=en&nrm=iso&pid=S0430-50272025000300202&script=sci_arttext)
[ICNF, Parque Natural da Serra da Estrela](https://www.icnf.pt/conservacao/rnapareasprotegidas/parquesnaturais/pnserradaestrela)

### Integration requests

Replay the nine validated camera poses in High on v8 after the regional coastline
shards are in place. At Espichel and Piedade compare the edge, bedding and intermittent
wash, then check the beach contact at Arrábida. Compare Estrela against Monsanto and
the Pinhão terraces. Browser appearance and GPU frame timings are pending the host replay.
[Wave 18 camera file](../../tools/qa/cameras/wave18-W126.json)

### Enum requests

None.

## Wave 19 (W132)

### Sea-level ground

The Piedade v8 tiles contain above-datum terrain under the coastal water mask.
The base bitmap could still blend `LC.DEFAULT` into grass green there. The Wave
18 correction was restricted to the directed coast's land side near the DEM's
quantized zero. Detached stacks also use bare-rock area polygons that are absent
from the directed coastline. The east-stack control at local (165, 76) in
`0/0/-93/-561` is 80.8 m from the nearest directed edge and its terrain is
0.15 m above datum.

Paint exposed ground up to 1.5 m ASL with the local platform rock palette in the
first 30 m from the directed shore. Landward, the rule uses nearby baked rock or
a mapped rock footprint. Seaward, nonnegative DEM ground supplies the substrate
under the coastal water mask. Exact mapped offshore rock polygons can also supply
their footprint within the coast query range. The bitmap samples the height at
the edges of the filter footprint where the texel centre falls outside the height
band. Truly submerged unmarked ground keeps the marine palette. Mapped beach,
sand and engineered areas keep their own surfaces. The existing vector paint
mask keeps grass areas from repainting the corrected bitmap.

The Piedade v8 test sampled 1,287 upward-facing terrain triangle centres from
three tiles at 0–1.5 m ASL within 30 m on the seaward side. None had a
green-dominant ground pigment. The same test checked the detached east stack.
The separate Piedade platform control emitted 895 rock and 538 mapped-beach
triangles. The fixture with both a beach and a sand polygon retained their
colour above the restored substrate and distinguished unmapped raster sand.
Espichel ran on v5–v8 and the submerged cliff-foot pigments passed on v3–v5.

The national audit selected L0 tiles from the prepared coast shards in all five
zones, using a 160 m search envelope. It measured the unlit base bitmap at 4 m
spacing, checked 7,911 existing v8 tiles and found 1,464 omitted tile positions.
This yielded 1,302,609 nonnegative samples in the eligible rock footprint,
excluding mapped beach, sand and protected areas. An affected patch is a
four-connected group of green or sand-coloured samples, including across tile
edges. These counts describe the sampled bitmap, before vector paint, lighting
and full-resolution rendering.

| Zone | Affected patches before → after | Green samples before → after | Sand-coloured samples before → after |
|---|---:|---:|---:|
| Mainland | 3,757 → 0 | 79,908 → 0 | 19,639 → 0 |
| Madeira | 886 → 0 | 16,746 → 0 | 0 → 0 |
| Western Azores | 169 → 0 | 6,269 → 0 | 0 → 0 |
| Central Azores | 1,885 → 0 | 48,951 → 0 | 0 → 0 |
| Eastern Azores | 719 → 0 | 21,012 → 0 | 0 → 0 |
| Total | 7,416 → 0 | 172,886 → 0 | 19,639 → 0 |

### Regional waterfront

The ground builder reads the regional waterfront survey through
`prepareWaterfront(tile, signal?)` and synchronously consumes available shards.
`waterfrontCells(tile, cells, step, sample)` and
`coastalSurveyAt(tile)(x, y)` retain their existing geometry and substrate
contracts. See [the regional notes](../../shared/REGIONAL.md#wave-19-w132).

The comparison against the old eager module at `64abe44` matched complete
terrain and bank buffers, packed waterfront collision and all draped area
buffers for the five v7 controls and the marine control at Espichel
(`0/0/-186/-271`). The independent data comparison matched 944 distinct
directed quay segments, 290 slipway segments, 3,795 beach segments, 11,635
marine banks and all 620 managed L0 coastline sequences.

### Waterfront timing

The paired High p95 used 80 elapsed samples per version after 16 warm-ups
and alternated versions on each control. The budget test uses 360 builds per
control and reports the median of three batch thread-CPU p95s. Both cover
terrain, roads, areas and mesh merging. Decode, shard I/O, bitmap paint and
GPU rendering are outside the timed interval.

| v7 control | Paired elapsed p95 before → after | First isolated CPU p95 | Focused repeat CPU p95 | Serial suite CPU p95 | After-suite CPU p95 |
|---|---:|---:|---:|---:|---:|
| Ribeira | 28.90 → 29.82 ms | 23.50 ms | 31.33 ms | 31.33 ms | 33.83 ms |
| Ribeira das Naus | 24.18 → 25.26 ms | 20.83 ms | 31.17 ms | 28.67 ms | 31.17 ms |
| Cais do Sodré | 21.27 → 18.95 ms | 18.33 ms | 26.00 ms | 20.83 ms | 26.17 ms |
| Gaia | 6.02 → 5.74 ms | 5.33 ms | 7.83 ms | 7.83 ms | 7.83 ms |
| Aveiro | 23.33 → 22.55 ms | 20.83 ms | 26.00 ms | 28.67 ms | 31.17 ms |

The serial repository run finished in 444.34 s with 2,011 passes, two skips
for unavailable raw Copernicus TIFFs and two failure entries for the same
Ribeira timing limit (the child and its parent test). The other four v7
controls and the Ground and Regional functional checks passed in that run.
In a later paired repeat under heavier machine load, the baseline elapsed
p95 itself exceeded 30 ms at Ribeira (35.20 ms), Ribeira das Naus (34.04 ms)
and Aveiro (30.04 ms). Experiments with grid gradients and diagonal clipping
gave inconsistent p95 changes and were discarded. The 30 ms budget was met
across the five sites in the first isolated run and exceeded for some sites
on subsequent runs. The benchmark remains enabled with its original threshold.
The final Ground and Regional rerun excluded that one timing test and passed
all 149 selected checks in 10.01 s.

### Reproduction

```powershell
node pipeline/regional/export.mjs data/features-v4 waterfront data/terrain-v5
node pipeline/regional/measure-waterfront.mjs 64abe44
node client/ground/benchmark-waterfront.mjs 64abe44
node client/ground/audit-sea-level-pads.mjs data/tiles-v8 64abe44
node --test --test-concurrency=1 'test/ground/*.js' 'test/regional/*.js'
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Integration requests

Replay [the five camera poses](../../tools/qa/cameras/wave19-W132.json) on v8
in High with the isolated QA browser on the render host. Inspect the terrain
beside the Piedade platforms and under the detached stacks, the mapped beach
in Arrábida, and the two quay silhouettes. All camera records passed the QA
schema and measured 14–60 m above the v6 terrain or mean sea level.
Rendered frames and GPU cost remain pending.

### Enum requests

None.

## Wave 22 (W147)

Terrain shares one program per bitmap mode. Written uniforms control the landscape and coastal effects, while sand and implicit platforms share their coastal program within each surface family.
See [Render NOTES](../render/NOTES.md#wave-22-w147) for interfaces and validation.

### Integration requests

See Render NOTES.

### Enum requests

None.

## Wave 23 (W151)

Granite regions use a filtered rock and vegetation finish in the existing
terrain program. Ground suppresses the opaque rock-polygon underpaint where
the granite region already has baked rock cells. The alpine finish blends
through the new weight. The stable coastline fallback index also supplies
Madeira's sea-cliff proximity field. The worker interfaces, compatibility
sweep, program counts and camera poses are in
[Landscape Wave 23](../landscape/NOTES.md#wave-23-w151).

### Integration requests

See Landscape Wave 23.

### Enum requests

None.

## Wave 24 (W153)

Area draping shares the intersection calculations for both sides of a
terrain-cell diagonal. Interior terrain probes keep the same interpolation
and skip boundary clamping. The waterfront test verifies the pre-change
SHA-256 digests of the merged mesh and collision payload at five v7 sites.
The 30 ms timing assertion is unchanged.

Ground's granite finish uses irregular pockets, two interrupted fracture
sets and region- and slope-dependent exposure in the existing terrain
program. The tests measure pocket cover, joint width and straightness and
the increase in soil retention near hollows and grounded tors.
[Landscape Wave 24](../landscape/NOTES.md#wave-24-w153) records the interfaces,
render controls and benchmark results.

### Integration requests

See Landscape Wave 24.

### Enum requests

None.

## Wave 25 (W154)

The v8 survey found a paved multipolygon with nine holes at Praça do Bocage
(`0/0/-130/-248`, way relation `-17787144`). It has mapped grass planters and a
water feature. All 340 sampled cells within its paved rings were already
baked as plaza or road. The previous renderer used the plain paving preset.
At Portas da Cidade (`4/0/-47/41`, way `126832410`), all 75 sampled cells within
the mapped plaza were paved. Outside the polygon, the view also crosses
unmapped DEFAULT ground in the gaps around the pedestrian network, which the
terrain palette painted green. The bake contains no park polygon in that plaza.

The L0 bitmap fills these gaps from mapped pedestrian paving and nearby
building frontages. The inference reaches up to 18 m from known paving and
requires a building frontage within the 22 m search bounds. The source raster
and geometry stay intact. Mapped green polygons protect the gaps, plaza holes
preserve the planters and water, and the colour raster filters the boundary
where paving meets green terrain. Mapped paved polygons take precedence
over pedestrian strokes in the underpaint. Road surfaces keep their baked
asphalt and granite setts.

The existing calçada shader uses its filtered 6.25 cm cube pitch and
frontage bands on pedestrian ribbons. Large local polygons with at least
500 m² of outer area and a 12 m short span use waves in the Lisbon region,
diagonal bands on the rest of the mainland and the Azores, and checkerwork
in Madeira. Existing historic presets and the northern granite fallback
keep priority. Island stone uses the existing local pebble and basalt
palette, with wider dark bands for the Azores. The generic patterns are
procedural choices. The Rossio keeps its aligned Mar Largo pattern.
[Visit Portugal, Rossio](https://www.visitportugal.com/pt-pt/NR/exeres/593A5FF5-F137-4A23-8205-B7CB56D11FE4)
· [Setúbal municipal pavement works](https://www.mun-setubal.pt/ruas-do-bocage-tenente-valadim-e-luis-de-camoes-manutencao-de-pavimento-em-calcada-faixa-de-rodagem/)
· [Setúbal pavement field survey](https://www.lpn.pt/pt/noticias/descobrindo-a-geodiversidade-urbana-em-setubal)
· [Ponta Delgada competition programme](https://ordemdosarquitectos.org/backend/uploads/SRAZO_PROGRAMA_ANEXO_IV_CENTRO_HISTORICO_DE_PONTA_DELGADA_3f0d582632.pdf#page=4)
· [Atelier Baum paving study](https://atelierbaum.com/project/ponta-delgada/)

Sidewalk and kerb runs stop at same-grade carriageway footprints. Road
class followed by OSM ID selects the winner in a sidewalk overlap. The
same cut sections drive the pavement top and both kerb faces, including
lit strips. Bridge approaches can share cuts across layer tags when a
mapped node or two endpoints within 1.5 m meet within 0.65 m of grade.
Tile-local grade separation keeps flyovers independent. The method uses
square-ended cuts. Junction outlines depend on the carriageways present
in the decoded tile.

The only yellow road-paint shader mode is now the exact taxiway selector.
The v8 Santa Catarina way `385795773` is pedestrian calçada with zero lanes.
The tile has zero taxiways. Ten centre-view probes from the survey camera
to 36 m hit the calçada mesh and found no asphalt marking attributes. The
previous terrain bitmap could draw a beige pedestrian stroke above its
square fill. The new underpaint order removes that source of a contrasting
stripe. Identifying the original screenshot's yellow pixels still needs a
render pass inspection.

Rua da Conceição has separately mapped tram ways with baked gravel surface,
including `480306591` and `460588087`. Where they share the street, the existing
carriageway supplies the bedding. Any visible shoulders on a parallel,
nearby street borrow its asphalt or stone, and independent track retains
its own finish. Embedded rail tops follow the matched street's grade.

### Interfaces

```js
buildRoads(tile, opts = {}) // MeshBuffers[]
buildAreas(tile, opts = {}) // MeshBuffers[]
groundPaintLayers(tile) // ordered fill commands in tile-local metres
urbanPavingCover(tile, grid) // replacement { n, cls } or undefined, render only
selectPavingPattern(zone, feature, region) // existing byte-sized material selector
```

### Measurements

The v8 mapped-paving probes found 0/340 green samples at Bocage and 0/75 at
Portas da Cidade. On the Portas tile, 2,657 of 6,744 other green samples
were recoloured. At 2 m and 30 m the CPU stone reference measured an RMS
of 0.02655 and 0.00000 over 1,024 samples per view. The level all-way and
T-junction fixtures measured 20 → 0 kerb edges crossing the carriageway
and 260 → 0 duplicated sidewalk samples. Sampling kerb edges every
0.20 m within 40 m of the v8 camera counted 79 → 0 crossing edges for Faro
and 31 → 0 and 37 → 0 for the two Aveiro tiles. The v8 Rua da Conceição
probe counted 13 → 0 local ballast triangles and retained 5 asphalt and
130 rail triangles in its search box. The Wave 24 terrain, area drape and
collision digests still match at the five waterfront controls.

The Node program audit (`client/render/program-audit.mjs`) measured two
terrain variants before and after, one per bitmap mode. Calçada and sett each
measured one variant before and after, across mainland and island material
inputs. These are program signatures from the audit, excluding native
browser linking and frame timings.

The paired High p95 timing uses 80 alternating elapsed samples after 16
warm-ups per version on Node 24.19.0. Geometry includes terrain, roads, areas
and mesh merging. Decode, texture painting, water and GPU work are excluded.

| v8 L0 control | Total p50 before → after | Total p95 before → after | Road p95 before → after |
|---|---:|---:|---:|
| Baixa `0/0/-171/-207` | 16.93 → 22.93 ms | 24.18 → 36.56 ms | 11.31 → 20.42 ms |
| Ribeira `0/0/-79/319` | 23.67 → 24.35 ms | 34.18 → 35.90 ms | 12.67 → 15.56 ms |
| Setúbal `0/0/-130/-248` | 9.45 → 10.79 ms | 11.78 → 13.59 ms | 5.07 → 6.58 ms |
| Ribeira das Naus `0/0/-171/-208` | 20.33 → 22.27 ms | 24.22 → 27.45 ms | 4.13 → 7.30 ms |

The isolated v7 waterfront test passed at 23.50, 26.17, 26.00, 10.33 and
23.50 ms median batch thread-CPU p95 at Ribeira, Ribeira das Naus, Cais do
Sodré, Gaia and Aveiro. Its original 30 ms limit is unchanged.

The sequential repository run passed 2,104 entries, skipped two and reported
seven failures in 524.34 s on the shared machine. Two entries exercised the
same island-bridge finish regression, which the focused rerun passed after
retaining baked bridge decking. The waterfront budget produced four failing
controls and their parent entry. Full-suite CPU p95 was 33.83 ms at Ribeira,
Ribeira das Naus and Cais do Sodré, 10.50 ms at Gaia and 31.33 ms at Aveiro.
A second suite was active on the same host during the run. The first
auto-discovery attempt was stopped during the recursive scan of the national
data directories. Explicit source globs ran the repository tests.

The final Ground and island integration rerun passed all 165 entries in
49.23 s. Its waterfront CPU p95 measurements were 26.00, 26.00, 28.67,
10.50 and 28.67 ms in the same site order. All five met the 30 ms limit.
Integrated screenshots and GPU timings remain pending.

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 test/ground/street.test.js test/buildings/wave10.test.js
node --test --test-concurrency=1 --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
node client/ground/benchmark-street.mjs ea7963d
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Integration requests

Replay [the Wave 25 street cameras](../../tools/qa/cameras/wave25-W154.json)
with the isolated QA runner in High. Check the junction from both Aveiro
poses and inspect the trackbed and Santa Catarina while preserving the
survey lighting, dates and camera settings. Generic motifs are selected
from the polygon portion available in each tile. A large plaza clipped
into small unnamed fragments can have a simpler finish on those fragments.
The bitmap inference has the same tile-local data limit.

### Enum requests

None.

## Wave 26 (W156)

Street queries use dense L0 bins with a sparse overflow, retain the original
candidate order, and defer constructing clip planes until a caller uses them.
Full sidewalk occlusion ends the union query early. Square clipping indexes
edges by row. Ribbon emission reuses vertex records within each lighting run
and writes attributes directly. Ground areas skip runs of intact terrain cells,
use axis-specific polygon clipping, and access cut cells through dense
build-local lookups. The waterfront uses smaller ray bins and reuses heights
at shared bank anchors and lowered terrain faces within the build.

At the west approach to Rotunda das Pontes, Rua do Clube dos Galitos ways
`31865796` and `135440079` overlap each other and the roundabout's asphalt way
`541716001` at 5.669 m ASL. On the east approach, roundabout way `541716004`
and Rua Viana do Castelo way `541716005` share a plane at 4.670 m ASL. The
lower OSM ID owns the shared footprint of connected same-class carriageways
at the same baked grade and layer, with both carriageways at least 7 m wide.
A shared ribbon has at least one metre of overlap at the narrower carriageway
width. The winning way also owns smaller overlaps at its adjoining ends.
Ribbons clip their positions, paving coordinates, normals and lamp attributes
together. The rule uses the decoded tile geometry and is independent of its camera and
location. It is scoped to the connected flat spans available in a tile.

The regression samples the two affected bands in the v8 camera control with
0.12 m spacing. The west band went from 8,027 duplicate probes to zero over
15,340 covered probes. The east band went from 2,093 to zero over 3,519.
Every covered probe still finds a carriageway, and reversing decoded way
order gives the same coverage. These are geometry measurements. The visual
check still requires the isolated host replay.

### Interfaces and payload parity

`buildTerrain(tile, opts = {}) → { meshes, heightAt, waterfrontCollision? }`,
`buildRoads(tile, opts = {}) → MeshBuffers[]` and
`buildAreas(tile, opts = {}) → MeshBuffers[]` retain their signatures and
material attributes. There are no material, codec, bake or worker changes.

The SHA-256 controls serialize the worker-merged terrain, road and area
meshes and packed waterfront collision at High, with collision enabled.
The five v7 controls and v8 Baixa were measured before production edits and
independently reproduced from the exact `8da4819` sources. A read-only
ablation of junction ownership in the optimized builder matched all six
complete digests. With junction ownership active, five complete digests still
match. The Aveiro v7 and v8
control files are byte-identical and include the west approach. Its original
complete digest is `35304788ae00a0ed628e0586bb62f3d5d6e9af76a8ac90cc10cb44982bde3f81`.
The repaired digest is `cefb1a5b3758ca74fedbeb03cd08efd2c77a41a88122bb1c8df2cfb649fec5b2`.
Its terrain, area and packed-collision digest still matches the baseline.
The L0 tiles containing the Rossio, Setúbal and Faro cameras also match their
complete Wave 25 payload digests. The width guard was applied after detecting
road changes on narrower streets in the Faro control.

### Measurements

The paired Windows Node 24.19.0 run used the same decoded tiles and High
preset. It compared the workspace with `8da4819`, alternating run order
for 80 measured builds after 16 warm-ups per version. The CPU column
uses the p95 of 30 batches of six builds and the elapsed columns use
individual builds. Tile decode, bitmap painting, water, graphics and
network costs are outside the timed interval. The paired run preceded
the final reuse of land-cap probes.

| v8 L0 control | Total wall p50 (ms) | Total wall p95 (ms) | Road wall p95 (ms) | CPU batch p95 (ms) |
|---|---:|---:|---:|---:|
| Baixa | 28.79 → 26.05 | 38.36 → 32.28 | 23.58 → 19.29 | 33.83 → 28.67 |
| Ribeira | 33.21 → 30.76 | 47.35 → 38.12 | 19.24 → 13.64 | 36.50 → 33.83 |
| Ribeira das Naus | 31.77 → 29.22 | 37.28 → 34.09 | 10.09 → 8.85 | 33.83 → 31.17 |
| Cais do Sodré | 30.90 → 26.17 | 36.85 → 31.88 | 19.32 → 16.22 | 39.00 → 36.50 |
| Gaia | 11.47 → 10.83 | 15.19 → 14.18 | 8.84 → 7.40 | 10.50 → 10.50 |
| Aveiro | 30.67 → 29.60 | 34.81 → 34.86 | 12.73 → 11.17 | 36.33 → 36.33 |

The first profile ran before production edits. The paired Inspector
profile sampled every 250 µs over 120 warmed builds per version. The
entries below are the top three Ground functions by sampled self time,
in ms/build. Garbage collection and Inspector overhead are omitted
from the ranking.

| Control | Baseline | Paired workspace |
|---|---|---|
| Baixa | `drape` 2.200, `vertex` 2.104, street bin `scan` 1.897 | `drape` 2.629, `vertex` 1.798, area `emit` 1.728 |
| Ribeira | `vertex` 2.962, `drape` 2.798, area `emit` 2.183 | `drape` 3.398, `vertex` 2.380, area `emit` 2.099 |
| Ribeira das Naus | area `emit` 3.394, `drape` 3.250, `vertex` 1.962 | `drape` 3.277, area `emit` 3.221, terrain sampler 1.963 |
| Cais do Sodré | `vertex` 2.788, `drape` 2.720, street `subtract` 2.704 | `drape` 3.082, area `emit` 2.515, `vertex` 2.058 |
| Gaia | `vertex` 0.931, street bin `scan` 0.593, `buildTerrain` 0.574 | `vertex` 0.695, `drape` 0.685, `buildTerrain` 0.547 |
| Aveiro | waterfront `contains` 1.990, `vertex` 1.450, `refineTriangle` 1.441 | waterfront `contains` 2.254, `drape` 1.759, `waterfrontCells` 1.604 |

The unchanged v7 budget test measures the median of three thread-CPU batch
p95s over 360 builds per site. It uses a fresh options object per build.
The dense L0 budget measures elapsed time and emitted 72,825 triangles.
The final serial Ground suite had 171 passes and two failure entries in
52.70 s. Aveiro exceeded 30 ms and its parent test recorded the second
failure. The dense test passed at 24.15 ms p95. It measured 36.17 ms p95
in the full run, which preceded the final carriageway width guard.
The full run used 133 test entry points and took
510.37 s. It had 1,963 passes, two skips and six failure entries. The
failures comprised the dense L0 budget, the same four v7 budget controls
and their parent.

| v7 control | Final Ground CPU p95 (ms) | Final Ground wall p95 (ms) | Full CPU p95 (ms) | Full wall p95 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 28.67 | 31.63 | 33.67 | 39.03 |
| Ribeira das Naus | 28.67 | 29.57 | 31.33 | 34.62 |
| Cais do Sodré | 26.17 | 30.86 | 33.83 | 65.76 |
| Gaia | 10.50 | 14.05 | 13.17 | 22.21 |
| Aveiro | 31.17 | 34.98 | 36.50 | 43.21 |

Gaia meets the Wave 26 CPU margins of 24 ms isolated and 27 ms in the full
run. The other four waterfront controls exceeded both margins. The timing
assertions retain their original thresholds.

The final timing-only run measured 24.58 ms elapsed p95 on dense L0. The v7
CPU batch p95s were 31.17 ms at Ribeira, 28.67 ms at Ribeira das Naus,
28.67 ms at Cais do Sodré, 10.50 ms at Gaia and 31.33 ms at Aveiro.

A separate paired Baixa run compared `ea7963d` (the Wave 24 integration
base) with the workspace before the width guard. It measured 23.52 → 28.34
ms total wall p95, 11.15 → 15.71 ms road wall p95 and 20.83 → 25.83 ms CPU
batch p95. On the final code, the same comparison measured 19.45 → 25.56
ms total wall p95, 9.79 → 13.00 ms road wall p95 and 20.83 → 23.50 ms CPU
batch p95. The final paired wall increase of 31.4% exceeds the 10% allowance.

`client/render/program-audit.mjs 8da4819` counted one painted terrain
program both before and after at Cabo Girão (50 tiles), Calheta (59), Baixa
(123) and Ribeira (127). The Ground test's painted and neutral modes count
two terrain signatures in total, one per bitmap mode. The audit measures
program signatures in Node.

### Reproduction

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern '30 ms' test/ground/index.js test/ground/waterfront.test.js
node client/ground/benchmark-street.mjs 8da4819 --profile
node client/ground/benchmark-street.mjs ea7963d --site=Baixa
node client/render/program-audit.mjs 8da4819
$tests = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$tests += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @tests
```

### Integration requests

Replay [the four Wave 26 cameras](../../tools/qa/cameras/wave26-W156.json)
with the isolated QA runner at High. Aveiro uses 30 m ASL, yaw −2.621,
pitch −0.9 and 16:00 on 21 June 2026 in Clear Nortada. Compare the formerly
doubled asphalt and calçada at the west junction and the opposing approach.
The other records preserve the `rossio-eye`, `setubal-bocage` and
`faro-cidade-velha` poses from Wave 25 as visual controls.

### Enum requests

None.

## Wave 27 (W158)

The L0 area builder retains the existing triangulation and vertex order. It
clips both column sides in one traversal when the source spans them, carries
shared diagonal vertex indices into the second face, and rejects disjoint
shoreline supports before half-plane clipping. Intact interior spans carry
their run ends directly. Exact regular-grid corners share elevation and
packed normal samples across area layers within one build. Area writers
fill feature-constant style bytes as a range and reserve buffer space for
large interior spans.

The terrain builder computes position and UV coordinates once per axis and
validates each grid height once before assembling regular normals. Grid
edge normal probes reuse the interpolation along that edge. Road quads
outside paved-square bounds can write their original two faces directly,
and each lamp's packed pool coordinates are computed once.

The waterfront builder indexes nearby water and frontage shapes, skips
coincident directed water rings behind their first owner, and limits
long diagonal shoreline segments to the columns they can intersect in
each row. All added workspaces are scoped to one tile build.

`buildTerrain(tile, opts = {}) → { meshes, heightAt, waterfrontCollision? }`,
`buildRoads(tile, opts = {}) → MeshBuffers[]` and
`buildAreas(tile, opts = {}) → MeshBuffers[]` are the existing worker entry
points. For work-count probes, pass an empty object as `opts.areaWork` to
`buildAreas`. It receives counts of clipped cells, intact interior cells,
fused column clips, reused diagonal indices, grid sample hits and misses,
and clipped and rejected shoreline support faces.

### Work counts

The v8 Baixa L0 control `0/0/-171/-207` emits 25,999 area triangles. It
visits 7,321 source-triangle cells and emits 1,924 intact cells. Of the cell
visits, 1,239 perform one column traversal in place of two. It clips 1,138
of 4,672 candidate shoreline supports and rejects the remaining 3,534 by
bounds. Across both faces of each regular-grid diagonal it reuses 9,750
vertex lookups. Exact corners need 2,100 grid samples and reuse those
results 840 times across area layers. The regression test sets bounds on
these counts. A seeded comparison of 12,000 column clips matched the
two-pass implementation bit for bit.

The 129 × 129 regular terrain grid rounds 129 axis UV values, down from
33,282 per-vertex UV values. The remaining cut and skirt geometry retains
its original coordinates.

The v8 area meshes contain the following counts. Buffer bytes include
positions, normals, indices and material attributes before worker merging.

| L0 control | Vertices | Triangles | Buffer bytes |
|---|---:|---:|---:|
| Baixa | 16,438 | 25,999 | 498,250 |
| Ribeira | 19,450 | 30,423 | 579,530 |
| Ribeira das Naus | 33,004 | 54,271 | 991,207 |
| Cais do Sodré | 21,450 | 33,380 | 648,703 |
| Aveiro | 7,010 | 10,284 | 225,599 |

### Reproduction

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern '30 ms' test/ground/index.js test/ground/waterfront.test.js
node client/ground/benchmark-street.mjs b0ae6e5 --v7 --profile
node client/ground/benchmark-street.mjs ea7963d --site=Baixa
node client/render/program-audit.mjs b0ae6e5
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The paired harness reads changed baseline modules with `git show` and
loads them through a separate module graph in the same Node process. It
alternates build order on the same decoded tiles after 16 warm-ups per
variant. The geometry pass uses High at 11:00 and measures terrain, roads,
areas and worker mesh merging. Decode, texture painting, water, transfer
and GPU rendering are outside the measured interval. The wall quantiles
use 80 individual builds. The CPU quantiles use 30 batches of 12 builds,
with thread CPU time divided by the batch size. GC measurements sum Node's
GC event durations in those timed batches. The Inspector profiles sample
120 additional builds at 250 µs. Reported allocation bytes per build are
V8 heap sampling estimates from a separate 30-build pass.

### Paired results under load

Node 24.19.0 on Windows. The Baixa uses v8 and the waterfront controls
use v7. Ratios divide the workspace quantile by the `b0ae6e5` quantile.

| L0 control | Thread CPU p50 / p95 (ms) | CPU ratios | Wall p50 / p95 (ms) | Wall ratios |
|---|---:|---:|---:|---:|
| Baixa `0/0/-171/-207` | 20.83 / 23.42 → 19.58 / 20.83 | 0.940 / 0.889 | 23.83 / 30.67 → 21.89 / 29.22 | 0.919 / 0.953 |
| Ribeira `0/0/-79/319` | 29.92 / 32.58 → 27.33 / 30.00 | 0.913 / 0.921 | 30.06 / 34.48 → 27.25 / 31.99 | 0.907 / 0.928 |
| Ribeira das Naus `0/0/-171/-208` | 27.33 / 28.67 → 23.50 / 28.67 | 0.860 / 1.000 | 26.24 / 32.47 → 23.08 / 33.34 | 0.880 / 1.027 |
| Cais do Sodré `0/0/-172/-208` | 24.75 / 31.25 → 23.42 / 27.33 | 0.946 / 0.875 | 27.20 / 32.78 → 25.25 / 29.85 | 0.928 / 0.911 |
| Aveiro `0/0/-87/211` | 29.92 / 32.58 → 27.25 / 30.00 | 0.911 / 0.921 | 28.75 / 35.22 → 25.65 / 32.20 | 0.892 / 0.914 |

The CPU p50 improved at all five controls. The CPU batch p95 fell by
0–12.5%. The 25% target remains open at all five controls.

In the separate paired Baixa comparison with `ea7963d`, thread CPU
p50/p95 moved from 19.50/22.08 to 20.83/23.42 ms (ratios 1.068/1.061).
Wall p50/p95 moved from 19.15/25.92 to 21.96/28.92 ms (ratios 1.147/1.116).
The CPU p95 meets the 10% stretch comparison with the Wave 24 build.

| L0 control | Estimated V8 allocation bytes/build | GC ms/build |
|---|---:|---:|
| Baixa | 27,110,113 → 25,896,481 | 0.513 → 0.498 |
| Ribeira | 32,925,649 → 33,484,345 | 1.022 → 0.898 |
| Ribeira das Naus | 30,566,462 → 26,033,855 | 0.659 → 0.595 |
| Cais do Sodré | 30,980,571 → 30,080,421 | 0.817 → 0.662 |
| Aveiro | 43,539,494 → 41,397,473 | 2.119 → 2.295 |

Before editing, the Inspector attributed the Baixa's leading baseline
self times to area `drape` (3.811 ms/build), mesh `vertex` (2.541) and area
`emit` (2.182). In the final paired run the largest self times, in
ms/build and excluding GC, were as follows.

| L0 control | `b0ae6e5` | Workspace |
|---|---|---|
| Baixa | `drape` 2.462, `emit` 1.523, mesh `vertex` 1.461 | area `vertexAt` 1.532, mesh `vertex` 1.087, `drape` 1.011 |
| Ribeira | `drape` 3.598, mesh `vertex` 2.228, `emit` 2.221 | area `vertexAt` 1.941, mesh `vertex` 1.624, `drape` 1.549 |
| Ribeira das Naus | `drape` 3.176, `emit` 3.093, terrain sampler 1.691 | area `vertexAt` 3.052, `drape` 1.970, `emit` 1.879 |
| Cais do Sodré | `drape` 2.526, `emit` 2.032, mesh `vertex` 1.787 | area `vertexAt` 2.156, `drape` 1.305, `emit` 1.277 |
| Aveiro | `drape` 2.323, waterfront `contains` 1.854, `refineTriangle` 1.518 | `refineTriangle` 1.496, `buildTerrain` 1.434, cut-face `height` 1.384 |

Reduced area traversal and emission account for much of the Baixa and
Ribeira gain. Regular area vertex lookup now leads four of the profiles.
Aveiro's water containment fell from 1.854 to 1.284 ms/build, while
terrain and bank refinement and GC still account for much of the build.

### Ground budgets under load

The final serial Ground run took 55.18 s and passed 173 of 175 checks.
The Aveiro budget and its parent were the two failure entries. The
unchanged nine-control hash test and the five Wave 24 v7 terrain, area
and collision comparisons passed. The dense L0 budget passed in 22.56 ms
p95 in isolation, 26.25 ms p95 with Ground and 27.32 ms p95 in the full
suite. It emitted 72,825 triangles.

| v7 waterfront control | Isolated CPU / wall p95 (ms) | Ground CPU / wall p95 (ms) | Full CPU / wall p95 (ms) |
|---|---:|---:|---:|
| Ribeira | 31.33 / 32.91 | 28.67 / 30.88 | 33.67 / 36.30 |
| Ribeira das Naus | 28.67 / 29.75 | 28.67 / 29.28 | 28.67 / 32.00 |
| Cais do Sodré | 31.17 / 31.93 | 26.17 / 30.41 | 31.17 / 34.49 |
| Gaia | 10.50 / 15.65 | 10.50 / 10.29 | 10.50 / 15.85 |
| Aveiro | 31.33 / 35.10 | 31.33 / 35.34 | 31.33 / 37.57 |

The Node program audit counted one painted terrain signature per camera
on both versions at Cabo Girão (50 tiles), Calheta (59), Baixa (123) and
Ribeira (127). The Ground test also checked the neutral mode and counted
one signature per bitmap mode. The comparison covers Node-built
signatures. Native GPU linking and rendering were outside this run.

The full serial suite ran 136 entry points in 489.06 s. It passed 1,976
checks and skipped two checks for missing Copernicus TIFFs. The four
failure entries were the Ribeira, Cais do Sodré and Aveiro waterfront
timings and their parent. A separate read-only comparison against
`b0ae6e5` matched all five merged mesh and packed collision payloads on
each of the v5, v6, v7 and v8 bakes (20 comparisons).

### Integration requests

Re-measure the 30 ms waterfront budget on an idle host. Defect 96 remains
open on the paired CPU results. The remaining hotspots are area vertex
lookup and Aveiro shoreline refinement.

### Enum requests

None.

## Wave 27 (W164)

### Settled terrain and yard vegetation

The L0 and L1 ground bitmap can carry a 64 by 64 map of settled-ground
weights below the colour image. The material uses the existing map
sampler and a uniform to enable the pass. A 16-pixel colour gutter
separates the two images. The weights derive from baked residential and
built-up landcover, street proximity and the bounds of mapped buildings.
Mapped vector areas suppress the effect at mask samples. On L0 tiles,
the existing road and area meshes still supply the actual surface
boundaries. On other landcover the material uses its existing pigment.

Open lots blend seasonal grass, darker cultivated soil and short,
filtered rows. The frontage weight blends compacted earth and paving.
The mainland style determines the summer dry-grass weight, and the
islands use the wetter palette. Placement and colour are procedural.
The 64 by 64 map approximates coverage, especially at L1. The render
bitmap grows by 80 rows on tiles that carry the map. At a 512-pixel
width this is 163,840 additional RGBA bytes before mipmaps. The
worker paints the base directly into the canvas ImageData. Mesh
emission, collision, tile codec and the bitmap transfer field are unchanged.

Props accepts the owner-local plan from W162. It places small oranges,
lemons, figs and olives in the planned village yards, plus vine ramadas
in the Minho and adjacent Vinhos Verdes styles. It looks for a clear
rear edge relative to the nearest street for mapped residential buildings.
The planting footprint must fit in settled cells and clear footprints,
road and sidewalk envelopes, mapped vector areas and existing mapped
trees. Neighbouring L0 tiles and surveyed landmark footprints can be
included in the clearance check. Caps are 48, 28 and 16 by settlement
rank per owner tile. Species weights and caps are authored placement
parameters. The sources establish regional species and construction
forms. [DGADR, Algarve citrus](https://tradicional.dgadr.gov.pt/pt/cat/frutos-frescos/688-citrinos-do-algarve)
· [DGADR, Algarve fig orchards](https://tradicional.dgadr.gov.pt/pt/cat/frutos-frescos/303-figos-do-algarve)
· [DGADR, Douro figs](https://tradicional.dgadr.gov.pt/pt/cat/frutos-secos-secados-e-similares/301-figo-seco-do-douro)
· [CVRVV, vine-training systems](https://www.vinhoverde.pt/pt/a-vinha/implantacao/sistemas-de-conducao/)

### Interfaces

```js
settledSurfaceMask(tile, grid, size) // Uint8ClampedArray | undefined, north-first RGBA8
paintGroundTexture(tile, size = 512) // ImageBitmap, with optional settled weights
createTerrainMaterial(ctx, bitmap) // THREE.MeshStandardMaterial
planYardVegetation(tile, { infillPlan?, neighbours?, landmarkFootprints? } = {})
  // -> { model, x, y, z, yaw, scale, source }[]
buildYardProps(tile, opts = {}) // { instances }, yard vegetation only
buildProps(tile, opts = {}) // { instances }, optional yards: false for extensions
```

An explicit empty `infillPlan` means the owner has no inferred houses.
Omitting the plan disables this vegetation pass, since a local reconstruction
can disagree with the owner plan used by the building geometry and collision.
The frozen worker currently omits the plan when it calls Props. The
Ground finish is wired through the existing bitmap path. Yard vegetation
is verified with the production Props builder and exact planner result
and needs the worker handoff below to appear in the integrated game.

### Measurements

```powershell
node --test --test-concurrency=1 'test/props/*.test.js' test/ground/index.js 'test/ground/*.test.js'
node client/props/benchmark-yards.mjs 24994b3
node client/ground/benchmark-street.mjs 24994b3 --quick --site=Baixa
node client/ground/benchmark-street.mjs 24994b3 --quick --site=Ribeira
node client/render/program-audit.mjs 24994b3 baixa-noon ribeira-quay
```

Glória has 2,938 of 2,947 settled mask samples at full replacement
weight, leaving 0.31% at the original base. The acceptance bound is at
most 15% left at the base. The active samples include 592 hard frontages
and 2,346 open lots. The nine ground and collision digests match.
The program audit reports one mapped terrain program at each of Baixa
(123 tiles) and Ribeira (127 tiles), against one each at `24994b3`.
A mixed mapped and neutral fixture preserves the existing two programs,
one per bitmap mode, with an identical signature for both mapped modes.

The v8 High Props replay uses decoded owner and halo inputs, plus the same
W162 result for both sides. It excludes planner time, view culling,
shadows and GPU time. It alternates 24 pairs of 32 builds after warmup.
The counts are the owner tile's instance batches and geometry triangles
before culling.

| Site | Yard placements | Draws before → after | Triangles before → after | Wall p50 / p95 before → after (ms) | CPU p50 / p95 before → after (ms) |
|---|---:|---:|---:|---:|---:|
| Glória do Ribatejo | 48 | 12 → 15 | 174,258 → 184,146 | 0.866 / 1.048 → 1.648 / 2.060 | 0.969 / 1.000 → 1.469 / 1.969 |
| Santarém | 1 | 17 → 18 | 147,140 → 147,362 | 0.672 / 0.868 → 1.486 / 1.629 | 0.500 / 0.969 → 1.469 / 1.938 |

Ervedosa has 26 placements. The three v8 controls passed the deterministic
and mapped/inferred footprint, road and mapped-area centre checks.
A Minho fixture verifies the ramada instances. The Glória eye camera
stands 1.65 m above baked terrain, 4.85 m horizontally from a planned lemon.

The v8 Ground benchmark alternates the same decoded inputs against
`24994b3` in one Node 24.19.0 process. It covers terrain, roads, areas
and mesh merging. Bitmap painting is a separate worker stage. Absolute
times were measured under shared desktop load.

| Site | Wall p50 / p95 before → after (ms) | Wall ratios p50 / p95 | Thread CPU p50 / p95 before → after (ms) | CPU ratios p50 / p95 |
|---|---:|---:|---:|---:|
| Baixa `0/0/-171/-207` | 27.46 / 36.31 → 26.79 / 39.07 | 0.976 / 1.076 | 23.50 / 31.17 → 26.00 / 28.67 | 1.106 / 0.920 |
| Ribeira `0/0/-79/319` | 25.34 / 40.55 → 25.71 / 36.08 | 1.015 / 0.890 | 26.00 / 31.33 → 26.00 / 28.67 | 1.000 / 0.915 |

The geometry builders are unchanged. The isolated suite passed 206 checks
and failed the four waterfront timings and their parent. Their CPU batch
p95 values were 33.83 ms at Ribeira, 31.33 ms at Ribeira das Naus, 31.33 ms
at Cais do Sodré and 33.83 ms at Aveiro against 30 ms. The W162 baseline
had the same four controls exceed the budget. The focused run of the
eight new tests passed.

The full source suite ran once at concurrency one in 750.86 s, using
`node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}'`
plus the two Wave 7 landmark tests under `client/landmarks/`. It
passed 2,178 checks and skipped two. The five failure entries were the
same four waterfront timings and their parent. Their final CPU batch p95
values were 31.33, 31.33, 31.33 and 33.83 ms, respectively. All new
placement, shader signature, camera and byte-parity checks passed.
Separate read-only runs on v5, v6 and v7 produced the same counts of
48, 26 and 1 finite placements and valid settled masks at all nine
edition and site combinations.

### Integration requests

- At the L0 full-build call, pass the already resolved `buildingOpts`
  (including `infillPlan`, `neighbours` and `landmarkFootprints`) to
  `buildProps`. For L0 base-only jobs, load Props and include
  `buildYardProps(tile, buildingOpts).instances` with the houses. The
  ordinary extension can then use `buildProps(tile, { ...opts, yards: false })`.
  This transfers the same placements in both paths and can leave an
  additional draw in the staged path when a model appears in both stages.
- Capture the [six poses](../../tools/qa/cameras/wave27-W164.json) with
  the isolated host runner at High on v8 after the props handoff. Browser
  screenshots, live GPU cost and real canvas paint duration remain unmeasured.

### Enum requests

None.

## Wave 27 (W166)

The W164 weight atlas now leaves the wave 26 base pigment visible on
unmapped settled ground in dense street blocks. An eligible sample gets
zero RGB weight when the local coverage rule passes. Mapped areas retain
their existing protection, and samples outside the gate keep their W164
garden, yard and frontage weights.

### Density rule

Footprints are rasterized as a union on the landcover grid, with holes
respected. Coverage is the share of residential and built-up cells occupied
by mapped footprints in a square extending 120 m along each axis from the
sample. The square must contain at least 25% settled cells and 6% street
cells. A street cell must also lie within 64 m in both axes. Street evidence
uses the baked road surfaces and surface pedestrian and living streets.
Where the raster has no road surfaces, the decoded primary through
residential streets can also supply evidence. The vector pass excludes
bridges, tunnels, area edges and nonzero layers.

The nearest supported centre within its reach supplies the coverage
threshold. The existing W159 catalogue rank takes precedence over a baked
`PT.PLACE_LABEL` at the same position, including rank 0 towns classified
as villages by W162.

| Nearest centre | Reach | Minimum mapped coverage of settled cells |
|---|---:|---:|
| Rank 2, or a city label | 400 m | 18% |
| Rank 1, or a town, suburb, neighbourhood or quarter label | 300 m | 23% |
| Rank 0, or a village or hamlet label | 300 m | Garden finish retained |
| No qualifying centre | — | 45% |

W159 uses a 38% mapped-block protection threshold and 67% planning
target. The earlier W129 coverage table it cites measured 55.05% at
Óbidos, 64.93% at Guimarães, 74.25% at Évora and 76.92% at the Rossio.
Rural references included 22.0–31.7% in the granite villages and
25.5–38.2% in the schist region. W159's separate 300 m audit measured
0.38% at Glória do Ribatejo, 0.76% at Murtosa and 0.06% at Ervedosa do
Douro. The 45% fallback sits between the ordinary rural band and the
historic cores. The lower labelled thresholds combine that context with
street evidence and allow the sampled window to contain a large square or
lot. The street-share metric measures raster area and the figures from
the W159 audit measure street length per hectare.

Neighbourhood queries use summed-area tables built once per mask, with
windows clipped to the decoded tile. Neighbouring footprints and most
place labels on adjacent tiles are outside that context. This can shift
the decision near tile borders. A poorly mapped urban centre can also
fall below the footprint threshold. The footprint grid is coarser and
the baked labels are absent at L1. The existing atlas format and material
entry points apply at both levels.

### Interfaces

```js
settledSurfaceMask(tile, grid, size) // Uint8ClampedArray | undefined, north-first RGBA8
rasterStreet(road, mask, n, step) // void, burns coverage into the supplied tile-local grid
paintGroundTexture(tile, size = 512) // ImageBitmap with optional settled weights
```

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 test/ground/settled-surface.test.js
node client/ground/benchmark-settled.mjs 0454a9c
node client/render/program-audit.mjs 0454a9c baixa-noon ribeira-quay
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}' client/landmarks/lisboa/wave7-registry.test.mjs client/landmarks/sul/wave7.test.js
```

On v5–v8, all 17 selected open, settled samples have zero replacement
weight, for 68 checks across the four bakes. The v8 paired probe measured
full-mask active sample counts of 2,606 → 650 at Boavista, 2,717 → 947 at
Braga, and 1,536 → 955 at Nazaré. Glória's full mask is byte-identical,
with 2,938 of 2,947 settled samples active (99.69%, above the 85% bound).
The Glória, Murtosa and Ervedosa masks also matched W164 on each of
v5–v8, for 12 matching masks. At the four v8 camera tiles, the 512 × 512
base RGBA buffers match the pre-W164 source at `6c8d9e2^` byte for byte.
The nine W156 terrain, road, area and collision digests match.

The Node program audit reports **one mapped terrain program** per replay
before and after, over 123 tiles at Baixa and 127 at Ribeira. In the
mixed-mode fixture there is one mapped program and one neutral program.
The Node counts are shader signatures. Native GPU linking and browser
images remain unverified in the sandbox.

The mask benchmark alternates 24 pairs of 160 builds after warmup, with
the same decoded v8 inputs in both variants and Node 24.19.0 on Windows.
Times are milliseconds per build under shared desktop load. The timing
includes the density calculation and weight emission. Landcover repair
and canvas painting run outside the timed interval. Each ratio divides
the workspace quantile by the baseline quantile.

| L0 tile | Wall p50 / p95 before → after | Wall ratios p50 / p95 | Thread CPU p50 / p95 before → after | CPU ratios p50 / p95 |
|---|---:|---:|---:|---:|
| Boavista `0/0/-83/323` | 0.368 / 0.402 → 1.234 / 1.307 | 3.356 / 3.253 | 0.388 / 0.394 → 1.175 / 1.363 | 3.032 / 3.460 |
| Braga `0/0/-49/408` | 0.313 / 0.350 → 1.033 / 1.143 | 3.298 / 3.265 | 0.294 / 0.394 → 1.069 / 1.175 | 3.638 / 2.984 |
| Nazaré `0/0/-159/-13` | 0.138 / 0.164 → 0.584 / 0.651 | 4.220 / 3.967 | 0.100 / 0.194 → 0.588 / 0.688 | 5.875 / 3.548 |
| Glória `0/0/-86/-136` | 0.094 / 0.106 → 0.435 / 0.486 | 4.646 / 4.573 | 0.100 / 0.100 → 0.394 / 0.494 | 3.937 / 4.938 |

The isolated Ground suite passed 186 checks in 53.23 s. The dense
geometry p95 was 24.87 ms and the slowest waterfront CPU batch p95 was
28.67 ms against the 30 ms budget. The focused run after adding the
vector-road fallback passed all 11 checks in 0.50 s.

The full serial source suite ran in 685.26 s and reported 2,193 passes,
two skips for unavailable Copernicus TIFFs and four failed entries.
The dense geometry p95 was 25.89 ms. The Ribeira waterfront subtest
measured 31.33 ms CPU batch p95, and its enclosing test also failed.
That timing covers terrain, roads and areas. Both worker benchmarks
`measure-urban-infill.mjs` and `measure-urban-pool.mjs` also failed.
One-pair replays reproduced their strict whole-payload assertion against
an empty base `instances` array. The current parallel worker changes
populate this field with yard props.

### Integration requests

Replay the [four camera poses](../../tools/qa/cameras/wave27-W166.json)
at High on v8 with the isolated host runner. Compare the three urban
views against `0454a9c` for the pavement and the Glória aerial for the
garden control.

For the worker benchmarks, account for the yard instances in the
base-payload comparison when integrating the W167 handoff.

### Enum requests

None.

## Wave 28 (W168)

### Baseline allocation profile

The Ground working tree matched `98b2b5d` before production edits. On
Windows Node 24.19.0, 60 warmed builds preceded 45 sampled builds per
control, with an 8 KiB Inspector sampling interval and both GC classes
included. The build covers terrain, roads, areas and the worker merge at
High, 11:00. Values are estimated V8 heap bytes per build, including
short-lived objects. Built-in frames are attributed to their JS callers.

| Rank | Ribeira v7 (33,512,674 B total) | Aveiro v7 (41,561,919 B total) | Baixa v8 (26,646,508 B total) |
|---:|---|---|---|
| 1 | roads outsideSquareFaces 2,270,227 | terrain-breaks refineTriangle 4,778,921 | lines offsetPolyline 2,898,771 |
| 2 | terrain-breaks refineTriangle 2,187,100 | sort in supportEdge 2,692,388 | roads outsideSquareFaces 2,013,365 |
| 3 | lines offsetPolyline 2,079,015 | terrainBreaklines 2,535,905 | roads ribbonPair 2,001,607 |
| 4 | terrain sampler 1,394,366 | lines offsetPolyline 1,752,750 | street-layout laneBounds 1,449,344 |
| 5 | roads ribbonPair 1,303,884 | buildTerrain 1,674,262 | roads stripWall 1,020,681 |
| 6 | roads splitAtEdge 1,177,205 | terrain-breaks supportEdge 1,502,625 | street-layout subtract 1,012,163 |
| 7 | sort in supportEdge 1,130,191 | terrain-breaks splitShorePolygon 1,434,904 | terrain sampler 977,076 |
| 8 | areas areaSupport 1,105,169 | street-layout laneBounds 1,254,283 | roads clippedRibbon write 926,677 |
| 9 | roads stairs 1,031,630 | iterator in ringMean 1,210,514 | areas emit 722,512 |
| 10 | areas emit 1,024,636 | terrain-breaks insertShoreEnds 1,199,598 | roads ribbon 722,358 |

### Geometry workspace

The road clipper stores temporary vertices in a Float64 buffer and reuses
the face lists for each source triangle. A vertex index and its lighting
run travel together through a compact writer. The street index stores
strip bounds and lazy clip planes in contiguous buffers, with a reusable
query for carriageways, sidewalks and tram support. Lamp runs use packed
fixture indices. Stairs reuse two section records.

The shoreline refiner reuses its polygon, crossing and anchor workspaces
through both triangles of each cut cell. It writes accepted faces to one
Float64 stream using the existing collision face layout. Terrain emission,
area support and collision packing read that stream in the original order.
Water polygon row bins share their edge coordinates. Area draping reuses
scanline crossings and stores gradient samples in a caller-owned buffer.

### Baixa CPU regression

The first allocation pass put height-only and gradient probes through
one loop in the terrain sampler. Every interior gradient probe carried
extra dispatch and indexing through that loop, and the height-only case
lost its straight-line interpolation. The resumed build restores the
W158 sampler, including the grid-corner and grid-edge shortcuts.

The same pass staged each uncut ribbon pair in a typed array and loaded
it back into the mesh writer. Uncut pairs now go directly to the mesh
buffers. The clipper still stages vertices for interpolation. Unclipped
walls carry the previous section's offset coordinates forward and write
both vertices of each vertical edge together, using the packed normals
already computed for the joint test. The mesh writer initializes its
road fields in its constructor so the emission path uses a stable object
shape.

### Interfaces and storage

The public entry points retain their signatures:

```js
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
buildRoads(tile, opts = {})   // MeshBuffers[]
buildAreas(tile, opts = {})   // MeshBuffers[]
terrainSampler(tile)         // (x, y, gradient?) => number
```

Road and shoreline scratch storage lives within one build. New module-scope
scratch retains **0 bytes**. The pre-existing options-scoped cut plan
still shares the rendered cut grid with area draping. The benchmark
uses new options on every build. The worker merge and settled bitmap
pass keep their existing entry points.

### Reproduction

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 test/ground/allocation.test.js
$controls = @('Baixa', 'Ribeira', 'Aveiro', 'Ribeira das Naus', 'Cais do Sodré')
foreach ($round in 1..3) {
  foreach ($site in $controls) {
    $flags = @('--v7', "--site=$site")
    if ($round -eq 1) { $flags += '--profile' }
    node client/ground/benchmark-street.mjs 98b2b5d @flags
  }
}
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The allocation regression uses 60 warm-up runs followed by 45 builds
with Inspector heap sampling. It asserts 20,000,000 sampled V8 bytes per
Ribeira build (the architect widened it from 16,000,000: heap sampling
varies, and the full suite measured 15,991,585; `98b2b5d` allocates about
33 MB, so the bound still catches a regression). The independent order test alternates Ribeira and Aveiro
and serializes all retained meshes and collision arrays after the
sequence. It compares each result with its separate tile build. The
existing nine SHA-256 controls and the Wave 27 work bounds cover the
unchanged output. The allocation and paired runs include the worker merge. Inspector
sampling estimates V8 heap allocations and does not measure native
ArrayBuffer backing-store allocation volume. The output sizes are the
actual typed-array byte lengths.

### Paired results under load

Each of three runs per control alternated `98b2b5d` and the workspace in
a single Windows Node 24.19.0 process on the same decoded inputs. Detail
was High at 11:00, with v8 Baixa and v7 waterfronts. Wall quantiles use 80
builds after 16 warm-ups per variant. Thread CPU quantiles use 30 batches
of 12 builds per variant. The timed path includes terrain, roads, areas
and the worker merge. Host load ranged from 50.1% to 58.8%.

The absolute values are median quantiles across runs. Each ratio is the
median of three within-run workspace/baseline ratios.

| Control | Host CPU load by run | CPU p50 / p95 before → after (ms) | CPU ratios | Wall p50 / p95 before → after (ms) | Wall ratios |
|---|---:|---:|---:|---:|---:|
| Baixa `0/0/-171/-207` | 58.8 / 55.7 / 51.1% | 22.08 / 24.75 → 19.50 / 22.17 | 0.883 / 0.896 | 22.06 / 29.61 → 18.09 / 27.89 | 0.873 / 0.922 |
| Ribeira `0/0/-79/319` | 57.3 / 52.2 / 50.1% | 27.25 / 28.67 → 23.42 / 26.00 | 0.859 / 0.907 | 25.68 / 34.98 → 22.16 / 30.01 | 0.863 / 0.867 |
| Ribeira das Naus `0/0/-171/-208` | 54.9 / 57.9 / 55.4% | 24.67 / 27.33 → 22.17 / 24.75 | 0.889 / 0.903 | 23.97 / 31.98 → 21.84 / 29.95 | 0.911 / 0.937 |
| Cais do Sodré `0/0/-172/-208` | 58.4 / 53.3 / 56.7% | 26.00 / 28.67 → 23.42 / 26.08 | 0.898 / 0.910 | 25.05 / 33.03 → 22.12 / 29.18 | 0.878 / 0.883 |
| Aveiro `0/0/-87/211` | 53.3 / 58.6 / 50.2% | 27.33 / 29.92 → 20.83 / 23.42 | 0.762 / 0.783 | 25.53 / 36.38 → 20.70 / 28.02 | 0.806 / 0.762 |

| Control | CPU p50 / p95, run 1 | CPU p50 / p95, run 2 | CPU p50 / p95, run 3 |
|---|---:|---:|---:|
| Baixa | 0.932 / 0.947 | 0.883 / 0.896 | 0.883 / 0.842 |
| Ribeira | 0.859 / 0.904 | 0.857 / 0.907 | 0.898 / 0.907 |
| Ribeira das Naus | 0.899 / 0.903 | 0.853 / 0.861 | 0.889 / 0.906 |
| Cais do Sodré | 0.901 / 0.907 | 0.853 / 0.951 | 0.898 / 0.910 |
| Aveiro | 0.762 / 0.783 | 0.805 / 0.792 | 0.762 / 0.783 |

All five controls meet the resumed CPU goal. The Ribeira and Aveiro
also meet the tighter 0.92 threshold for both quantiles.

V8 heap allocation is estimated from the first run's separate 30-build
sample. GC durations are measured inside the CPU batches and summarized
as medians across the three runs.

| Control | Output bytes | Estimated V8 bytes/build before → after | Heap reduction | After / output | GC ms/build before → after | GC reduction |
|---|---:|---:|---:|---:|---:|---:|
| Baixa | 2,623,575 | 26,268,538 → 14,157,862 | 46.1% | 5.40× | 1.454 → 0.876 | 39.8% |
| Ribeira | 3,432,082 | 32,723,708 → 14,736,924 | 55.0% | 4.29× | 1.384 → 0.983 | 29.0% |
| Ribeira das Naus | 2,376,327 | 25,427,759 → 13,943,757 | 45.2% | 5.87× | 1.077 → 0.529 | 50.9% |
| Cais do Sodré | 2,751,736 | 30,133,776 → 15,618,820 | 48.2% | 5.68× | 1.355 → 0.860 | 36.5% |
| Aveiro | 2,458,996 | 41,896,338 → 15,745,813 | 62.4% | 6.40× | 2.869 → 0.904 | 68.5% |

The original 2× output and 70% heap-allocation goals remain open at
all five controls. The largest GC reduction is 68.5% at Aveiro,
short of the original 70% goal. At the Baixa the final Inspector
sample assigns 0.834 ms/build to the restored
sampler frame, against 0.898 at the baseline and 1.605 in the resumed
working tree before the fix. In that earlier sample `ribbonPair` and
`stripWall` were at 1.264 and 1.250 ms/build, respectively. Both drop
out of the top six in the final sample.
The paired runs measure the combined sampler and emitter changes.

### Verification

The serial Ground suite ran 188 checks in 51.59 s. It passed 187.
The synthetic dense L0 elapsed p95 was the sole failure, at 33.13 ms
against 30 ms. The v7 waterfront budget passed at all five controls.

All nine street and waterfront hashes and the five Wave 24 terrain,
area and packed-collision digests matched. Baixa emitted 25,999 area
triangles with 7,321 cell visits, 1,924 intact cells, 1,239 fused column
clips, 9,750 diagonal reuses, 840 grid sample hits and 2,100 misses.
Its 1,138 shoreline clips and 3,534 bounds rejections match the Wave 27
counts. The alternating-tile test matched all six payloads byte for byte.
The Ground allocation test measured 15,253,097 sampled V8 bytes per
Ribeira build against its bound. A direct writer
comparison matched individual vertex writes across growth and
32-bit index promotion for eight road material and origin combinations.

The synthetic timing case was also paired with `98b2b5d` in one process
at 52.7% host load using the test's fixture, build path and warm-up.
The three baseline elapsed p95 values were 23.73, 29.12 and 25.87 ms.
The workspace values were 22.31, 18.33 and 25.71 ms. The test in the
Ground suite samples wall time over 35 builds, where scheduling and
GC pauses can affect the result.

The v7 waterfront budget checks measured the following median CPU batch
p95 and elapsed p95 in milliseconds per build under desktop load.

| v7 control | Ground CPU p95 | Ground wall p95 | Full CPU p95 | Full wall p95 |
|---|---:|---:|---:|---:|
| Ribeira | 26.00 | 28.41 | 23.50 | 25.88 |
| Ribeira das Naus | 26.00 | 26.64 | 21.00 | 24.47 |
| Cais do Sodré | 23.50 | 27.17 | 23.50 | 24.95 |
| Gaia | 10.50 | 12.78 | 10.33 | 11.93 |
| Aveiro | 23.50 | 25.07 | 20.83 | 23.75 |

The full serial suite ran 150 entries in 458.42 s with 2,045 passes,
one failure and two skips for missing raw Copernicus TIFFs. The
synthetic dense L0 budget was the sole failure, at 35.21 ms elapsed
p95. The nine hashes, W158 work counts, alternating-tile check and all
five v7 waterfront budgets passed. The full-suite allocation test
measured 15,991,585 sampled V8 bytes per Ribeira build. Verification
ran in Node 24.19.0.

### Integration requests

Retain the 30 ms budget checks. The resumed paired CPU targets are met.
The original heap-allocation and GC targets remain open.

### Enum requests

None.

## Wave 28 (W170)

### Diagnosis and implementation

The old road ribbon assigned both carriageway edges the interpolated baked
centreline height plus 0.05 m. On a cross-slope one edge buried into the DEM
and the other rose clear of it. Kerbs and sidewalks inherited the same
centreline datum. Life used that datum after offsetting pedestrians from the
centreline to a sidewalk, which explains the buried pedestrians.

The chosen treatment is draping. The terrain and the collision grid stay in
place. Local, unlayered roads and paths up to 7 m wide are candidates on tiles
with at least 16 m of sampled relief and at most 300 mapped buildings. The
existing Lisbon paving region retains its engineered street layout. Decks,
tunnels, tram tracks, mapped area borders and roads whose edges intersect
managed shoreline cuts retain their grade. Each section checks the baked
centreline against the rendered DEM within 0.18 m and checks the landcover
under its centre and edges. A dry section stays cross-level below 7% crossfall
and blends up to full draping at 13%. Baked sections and span midpoints take
part in the blend. The existing sidewalk bands of a draped lane are flush
with the carriageway and keep their paving material.

The clipped pieces share the terrain grid's cell boundaries and face
diagonals. On a fully draped face, its vertices sit at rendered DEM height
plus 0.05 m. The existing render-resolution choice and terrain sampling
continue to feed player contact. There are no new shoulder or wall colliders.
Station, offset, material, square clipping, junction clipping and lamp data
continue through the road writer. Ground adds no material or terrain
program. The existing program audit passes with two terrain variants
corresponding to bitmap presence.

In affected tiles Ground supplies index ranges for the ordinary carriageway
and sidewalk surfaces. Life indexes these triangles in 8 m bins, uses the
higher of walkable pavement and collision ground at the final position, and
queries it again after crowd separation changes the position. Each shoe's
stance target is sampled at its own position. Moving cars sample the same
surface for height, pitch and roll. The staged stream transfers the ranges
with the base meshes and Life uses them when the extension arrives. Flat
control tiles carry zero additional range bytes.

### Interfaces

```js
buildTerrain(tile, opts = {}) // existing { meshes, heightAt, waterfrontCollision? }
buildRoads(tile, opts = {}) // MeshBuffers[], optionally carrying laneSurface
// mesh.laneSurface is a Uint32Array of [firstIndex, endIndexExclusive) pairs.
// The ranges address ordinary road and sidewalk faces in mesh.indices.
// When the mesh merger appends areas, the road buffer is its first input.
renderedTerrainInput(tile, opts) // { tile: renderResolutionTile, plan? }
terrainFacetSampler(tile) // (x, y, gradient) => height; writes dH/dEast and dH/dNorth
laneSurface(payload, world?) // (east, north, fallbackHeight) => number, or undefined
LifeGraph#add(key, data, surface?) // optional surface callback with the same signature
WalkerSpace#place(at, yaw, seed, group, surface?) // { e, n, h, next }
LifeModels#putWalker(at, yaw, seed, gait, speed, look, surface?) // void
```

### Edge measurements

The v8 camera tiles are Linhares `0/0/111/189`, Piódão `0/0/51/121`,
Monsaraz `0/0/128/-266` and Ervedosa `0/0/108/325`. Four stations per
baked span within 70 m of the eye pose sampled both carriageway edges.
The signed baseline is the old ribbon height minus DEM height. A negative
gap is buried and a positive gap is raised. Candidate heights are
independently ray-tested 1 mm inside the Float32 mesh edge. The post-build
bound at Linhares is 0.30 m across all sampled edges and 0.15 m on sections
with at least 15% crossfall.

| Camera | Edge probes | Max absolute gap before / after (m) | Candidate max at ≥15% (m) |
|---|---:|---:|---:|
| Linhares | 868 | 0.816 / 0.218 | 0.050 |
| Piódão | 1,148 | 1.562 / 0.530 | 0.530 |
| Monsaraz | 1,254 | 1.346 / 0.393 | 0.063 |
| Ervedosa | 820 | 1.047 / 0.220 | 0.050 |

Baseline signed distributions in metres, as count and p05 / median / p95.

| Camera | <10% | 10–<20% | 20–<30% | ≥30% |
|---|---|---|---|---|
| Linhares | 144 (−0.180 / 0.044 / 0.275) | 502 (−0.404 / −0.177 / 0.491) | 222 (−0.632 / −0.357 / 0.760) | 0 |
| Piódão | 214 (−0.140 / 0.047 / 0.272) | 226 (−0.443 / 0.007 / 0.494) | 234 (−0.668 / −0.081 / 0.795) | 474 (−1.314 / −0.155 / 1.411) |
| Monsaraz | 622 (−0.111 / 0.050 / 0.312) | 286 (−0.425 / −0.059 / 0.566) | 220 (−0.578 / −0.184 / 0.730) | 126 (−1.122 / −0.405 / 1.312) |
| Ervedosa | 108 (−0.198 / 0.068 / 0.265) | 146 (−0.444 / −0.188 / 0.511) | 378 (−0.697 / −0.405 / 0.785) | 188 (−0.845 / −0.664 / 0.924) |

The Piódão residual is on way 1002985436. The baked water class touches
one edge and excludes those cross-sections from draping. Gentle transitions
and shoreline approaches can retain a visible difference. L0 ribbons use
the available tile DEM at clipped line ends. Cross-tile miter fitting and
reconstructing retaining walls are outside this treatment.

### Validation and reproduction

The nine SHA-256 controls actually live in
`test/ground/waterfront.test.js`. All nine match the existing digests.
Terrain, roads, areas and packed waterfront collision match at each
control. No digest changed. The synthetic lane test crosses grid
diagonals and verifies terrain/collision agreement, a flat control,
and structural road exclusions.

The High worker replay used the final transferred base and extension
payloads, at 11:00 on 21 June 2026. A second vertical ray query checked the
drawn triangles at the actual submitted pose. Shoe measurements are the
centres of planted soles. Swing shoes retain their animation lift.

| Camera | Legacy poses >0.10 m buried | Submitted poses | Render crowd shifts | Planted soles | Max sole gap (m) | Car base probes |
|---|---:|---:|---:|---:|---:|---:|
| Linhares | 228 of 778 | 947 | 6 | 1,109 | 0.026 | 234 |
| Ervedosa | 428 of 892 | 2,453 | 53 | 2,848 | 0.026 | 447 |

Both car base maxima round to 0.000 m and both walker root maxima are
0.022 m. The tests exercise side offsets before and after the render
separation pass. The geometry probes use the physics terrain sampler
where the pavement does not cover the point.

### Budgets under desktop load

The paired benchmark alternates the same decoded tiles in one Node 24.19.0
process against the starting commit `6389aa0`, which has the same Ground
code as W168's `5421614`. It includes terrain, roads,
areas and worker merge at High, 11:00. Ratios divide candidate by baseline.
Thread CPU p95 is over 30 batches of 12 builds per variant. Wall p95 uses
80 warmed builds. Heap figures are sampled V8 bytes per build and exclude
native ArrayBuffer backing stores. The legacy controls use v7 except Baixa.
The host was at 44.7–52.6% CPU load during those paired runs.

| Control | CPU p50 / p95 before → after (ms) | CPU ratios | Wall p50 / p95 before → after (ms) | Wall ratios | Heap MB before → after (ratio) |
|---|---:|---:|---:|---:|---:|
| Baixa | 18.17 / 19.58 → 18.17 / 20.83 | 1.000 / 1.064 | 16.21 / 23.26 → 16.86 / 21.51 | 1.040 / 0.925 | 14.86 → 16.70 (1.124) |
| Ribeira | 20.83 / 24.75 → 22.08 / 24.75 | 1.060 / 1.000 | 21.74 / 27.83 → 22.10 / 31.83 | 1.017 / 1.144 | 14.69 → 17.13 (1.166) |
| Setúbal | 10.42 / 13.08 → 11.67 / 13.08 | 1.120 / 1.000 | 11.44 / 18.52 → 11.24 / 19.33 | 0.983 / 1.044 | 9.99 → 11.36 (1.137) |
| Ribeira das Naus | 22.08 / 23.42 → 22.08 / 23.50 | 1.000 / 1.003 | 21.12 / 25.69 → 21.25 / 25.50 | 1.006 / 0.993 | 14.05 → 16.08 (1.144) |
| Cais do Sodré | 20.83 / 23.50 → 20.83 / 23.42 | 1.000 / 0.997 | 21.48 / 24.90 → 22.24 / 29.50 | 1.035 / 1.185 | 15.42 → 18.12 (1.176) |
| Gaia | 7.83 / 9.17 → 7.83 / 10.42 | 1.000 / 1.136 | 7.91 / 16.45 → 8.42 / 16.56 | 1.064 / 1.007 | 6.66 → 8.30 (1.247) |
| Aveiro | 19.50 / 22.17 → 19.50 / 22.08 | 1.000 / 0.996 | 19.38 / 26.20 → 19.14 / 24.66 | 0.988 / 0.941 | 15.71 → 18.06 (1.149) |

The Ribeira pair stayed inside the W168 20,000,000-byte bound. The
independent Ground allocation regression measured 15,460,978 bytes per
build. The dedicated waterfront test passed at every site, with a CPU
batch p95 of 23.50 ms at Ribeira, Ribeira das Naus and Cais do Sodré,
10.33 ms at Gaia and 21.00 ms at Aveiro.

The v8 candidate lanes add DEM-aligned triangles in the four changed
camera tiles. Paired host load was 43.5–46.9%. Bytes include the index
ranges used by Life. The worker Ground budgets leave at least 14.8 ms
of wall p95 margin at these four tiles in this run.

| Camera | Triangles before → after | Output MB before → after | CPU p95 before → after (ratio) | Wall p95 before → after (ratio) | Heap MB before → after (ratio) |
|---|---:|---:|---:|---:|---:|
| Linhares | 42,868 → 66,790 | 1.06 → 2.08 | 5.25 → 13.08 (2.491) | 5.46 → 13.94 (2.553) | 3.24 → 7.61 (2.348) |
| Piódão | 40,366 → 51,545 | 1.01 → 1.45 | 5.17 → 7.83 (1.515) | 4.81 → 8.37 (1.740) | 2.72 → 5.44 (2.000) |
| Monsaraz | 40,819 → 56,221 | 0.98 → 1.61 | 6.50 → 11.75 (1.808) | 7.07 → 12.60 (1.782) | 4.05 → 7.11 (1.754) |
| Ervedosa | 39,552 → 55,670 | 0.96 → 1.64 | 5.25 → 11.75 (2.238) | 9.61 → 15.20 (1.582) | 3.50 → 7.78 (2.221) |

The combined Ground and Life run passed 233 of 234 tests in 56.456 s.
The synthetic dense L0 wall p95 was the sole failure, at 33.20 ms against
30 ms. Its isolated rerun passed at 17.61 ms wall p95. The full serial
run covered 152 entry points and 2,057 checks in 484.669 s. It passed
2,054, skipped two and reported the same sole timing failure, at
34.28 ms wall p95. The full-suite allocation test measured 15,166,436
sampled V8 bytes per Ribeira build. Full-suite waterfront CPU batch p95
was 23.50 ms at Ribeira and Ribeira das Naus, 20.83 ms at Cais do Sodré
and Aveiro, and 10.33 ms at Gaia.

The dense fixture was then replayed against `6389aa0` in one Node process,
alternating order for 35 measured builds per variant after 12 warm-ups
per round. Wall p95 baseline / candidate pairs were 24.06 / 21.92,
24.54 / 23.49 and 22.99 / 21.96 ms. Both paths emitted 72,825 triangles.
The timing assertion retains its 30 ms limit.

```powershell
node --test --test-concurrency=1 'test/ground/*.js' 'test/life/*.js'
node client/ground/benchmark-street.mjs 6389aa0 --v7 --allocations
node client/ground/benchmark-street.mjs 6389aa0 --villages --allocations
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The explicit test inventory keeps Node's discovery out of the national
data tree and includes the colocated module suites.

The [five QA poses](../../tools/qa/cameras/wave28-W170.json) validate against
the capture schema. The three Wave 28 eye poses retain their location,
yaw, pitch and time. Their fly altitudes come from the v8 camera-centre
terrain plus 1.73 m, and `clear_nortada` is the supported clear preset.
Ervedosa retains the W162 fly pose. The Linhares aerial looks down over
the same lane network from 907.29 m ASL. Integrated screenshots and GPU
timings remain for the architect's isolated capture environment.

### Integration requests

Capture the five QA poses at High. At Linhares compare the downhill edge
below the castle, and at Ervedosa advance Life until the local verge
walkers enter view.

### Enum requests

None.

## Wave 29 (W173)

The terrain bitmap infers settlement on unclassified ground in towns and
villages. It uses mapped footprint unions, respecting holes, and the same
street raster and summed-area queries as the existing settled-ground finish.
Only cells that are `LC.DEFAULT` both in the bake and after the coastal and
paving repairs can change. Mapped areas protect their interiors. The paint
pass owns its raster copy, including when a Node caller decoded from a
`Buffer`. Streaming data, mesh buffers, physics and shader source are
independent of this raster.

### Coverage rule

The gate requires building footprints on at least 8% of the square within
120 m on each axis, and street coverage on at least 4%. The footprint count
uses only settled or unclassified cells in that square. The sample also
requires a footprint within 32 m on each axis and a street within 64 m.
At 4 m cell spacing, the square is 61 by 61 cells before clipping to the
tile. Streets use the baked road surfaces, unlayered pedestrian and living
streets, and the W166 vector fallback where the bake has no road surfaces.

An eligible dense core uses the built-up base pigment. It applies the
same W166 test with unclassified cells included as candidates. It requires
25% eligible land, 6% street coverage and at least 18%, 23% or 45% of that
eligible land covered by footprints for a city, town or unlabelled core,
respectively.
The nearest village or hamlet keeps the garden finish. Native settled
cells use their original W166 denominator. Other inferred samples use the
residential base pigment and the existing yard and garden weights, with
compacted frontage where a street is within 12 m on each axis.

The following calibration samples are the L0 camera positions in the v8
island and national tours. They use the tile-clipped square and show the
baked classes before render repair. Footprint share includes all mapped
footprints, including those on classes excluded from the inference count.

| Camera | DEFAULT cells | Native settled cells | Footprint share | Street share |
|---|---:|---:|---:|---:|
| Velas | 84.4% | 5.2% | 24.3% | 10.3% |
| Porto Moniz | 66.3% | 7.6% | 10.3% | 11.9% |
| Furnas | 19.0% | 52.3% | 13.1% | 9.2% |
| Santa Cruz das Flores | 1.4% | 72.0% | 26.5% | 10.9% |
| Machico | 5.1% | 70.2% | 35.2% | 18.5% |
| Boavista | 0.0% | 74.1% | 41.2% | 9.8% |
| Sítio da Nazaré | 0.0% | 74.0% | 17.6% | 15.8% |
| Ribeira quay | 0.0% | 17.5% | 15.3% | 7.1% |

The v8 Ribeira camera tile contains zero baked `DEFAULT` cells. The
rule covers the same mechanism on mainland tiles where the class is
absent. Glória's 2,938 enabled native settled samples are retained.

### Interfaces

```js
settledSurface(tile, grid, size) // { cover: { n, cls }, mask: Uint8ClampedArray } | undefined
settledSurfaceMask(tile, grid, size) // Uint8ClampedArray | undefined, north-first RGBA8
rasterGroundColors(tile, size) // Uint8ClampedArray, north-first base RGBA
paintGroundTexture(tile, size = 512) // ImageBitmap with optional settled weights
```

The bitmap still uses the W164 gutter and 64 by 64 weight map. The added
summed-area tables use 133,128 bytes of temporary typed-array storage on a
128-cell grid with candidate land. Area protection on that grid adds
16,384 temporary bytes. A changed grid adds a 16,384-byte cover copy.
An L0 512-pixel bitmap that did not previously carry settled weights grows
by at most 163,840 RGBA bytes including the gutter, before mipmaps. L0 and
L1 can use the inference. The 16 m L1 cell spacing and missing baked
labels give a coarser finish. A tile boundary clips the evidence window,
and sparse mapping can leave otherwise urban ground unclassified.

### National audit

```powershell
node client/ground/audit-settlement-cover.mjs data/tiles-v8 data/caop
```

For each city, town and village in the place index, the audit verifies its
L0 `PT.PLACE_LABEL` or W159 catalogue entry. CAOP district and island
polygons identify Portuguese centres and group the islands. Within a 120 m
disk across L0 owners, a core is affected if more than half of the sample
centres with baked landcover outside sea and inland water are
`LC.DEFAULT`. The audit excludes eight labels outside CAOP. It measured
4,256 Portuguese centres, including 278 W159 entries, with zero missing
labels and 69 cores above 50%. The figures describe missing landcover,
which can also occur on a poorly mapped or peripheral place label.

| Region | Cities affected / total | Towns affected / total | Villages affected / total |
|---|---:|---:|---:|
| Mainland | 0 / 146 | 0 / 572 | 0 / 3,300 |
| Madeira | 2 / 6 | 2 / 8 | 10 / 64 |
| Porto Santo | 0 / 1 | 0 / 0 | 0 / 0 |
| Flores | 0 / 0 | 0 / 2 | 5 / 9 |
| Corvo | 0 / 0 | 0 / 1 | 0 / 0 |
| Faial | 0 / 1 | 0 / 0 | 3 / 10 |
| Pico | 0 / 0 | 1 / 3 | 9 / 14 |
| São Jorge | 0 / 0 | 3 / 3 | 6 / 8 |
| Graciosa | 0 / 0 | 0 / 2 | 0 / 2 |
| Terceira | 1 / 2 | 1 / 4 | 5 / 26 |
| São Miguel | 1 / 3 | 0 / 6 | 15 / 58 |
| Santa Maria | 0 / 0 | 1 / 1 | 4 / 4 |

The twenty largest affected centres are ordered by the baked OSM population,
with unclassified area as the tie-break. An em dash marks absent population.

| Centre | Island | Population | Core DEFAULT |
|---|---|---:|---:|
| Funchal | Madeira | 111,541 | 81.9% |
| Ponta Delgada | São Miguel | 40,661 | 84.3% |
| Camacha | Madeira | 7,991 | 66.6% |
| Santa Cruz | Madeira | 6,952 | 52.8% |
| Praia da Vitória (Santa Cruz) | Terceira | 6,690 | 75.0% |
| Praia da Vitória | Terceira | 3,958 | 76.5% |
| Água de Pena | Madeira | 1,759 | 52.1% |
| Faial | Madeira | 1,567 | 79.3% |
| Santo António da Serra | Madeira | 1,355 | 91.6% |
| Cedros | Faial | 907 | 96.3% |
| Pedro Miguel | Faial | 759 | 93.3% |
| Seixal | Madeira | 656 | 91.4% |
| Bandeiras | Pico | 650 | 82.5% |
| Água Retorta | São Miguel | 500 | 94.9% |
| Santa Luzia | Pico | 500 | 94.1% |
| Arco de São Jorge | Madeira | 416 | 66.4% |
| Salão | Faial | 401 | 78.5% |
| Ribeira da Janela | Madeira | 228 | 74.9% |
| Ribeiras | Pico | — | 100% |
| Rosais | São Jorge | — | 100% |

The two towns with the highest missing share are Calheta on São Jorge
(2,824/2,824) and São Roque do Pico (2,698/2,829). Their audit labels sit
away from the inferred street frontages. The Calheta eye pose is about
413 m from its label, between two inferred verges. The São Roque aerial
is 110 m above the regional road about 296 m from its label.
The audit uses [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright)
and the local CAOP 2025 inputs.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node client/ground/benchmark-settled.mjs c87b005 --islands
node client/render/program-audit.mjs c87b005 cabo-girao baixa-noon ribeira-quay
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

In the Velas eye tile (`3/0/-36/6`), 7,943 previously unclassified
cells get the residential finish. The clear verge sample between houses
is at tile-local (284, 332) m. Its ground bitmap changes from red/green
141/148 to RGB 165/157/138. The atlas sample measures 255 settled and
246 frontage, against bounds of 250 and 240, on each of v5–v8.
The Porto Moniz camera tile gains 5,568 residential cells. Santa Cruz
das Flores gains 157 residential and 24 built-up cells. The tests keep
mapped classes, a mapped garden, a field 200 m beyond the test settlement
and native dense paving at all 17 Boavista, Braga and Nazaré positions
in four bakes. The nine terrain, road, area and collision hashes match.
The existing Portas da Cidade test now measures W154's perimeter repair
in isolation and still checks the full bitmap for its paved footprint.

The isolated Ground suite passed 198 of 198 in 60.95 s on Node 24.19.0.
The dense L0 thread CPU batch p95 was 23.50 ms. Median waterfront CPU
batch p95 was 28.67 ms at Ribeira, 26.17 ms at Ribeira das Naus and
Cais do Sodré, 10.50 ms at Gaia and 26.00 ms at Aveiro, all below 30 ms.
Ribeira allocation measured 15,394,373 sampled V8 bytes per build
against the 20,000,000-byte limit. These geometry budgets do not time the
bitmap stage.

The v8 bitmap planning benchmark alternates the same decoded tiles
against `c87b005` in one Node process. It warms each variant and runs
24 pairs of 160 builds, reversing order each pair. The timed interval
includes the cover inference and mask construction. Preparation of
marine and paving inputs, colour rasterization and canvas calls are
outside the interval. Absolute times are milliseconds per tile under
shared desktop load. Ratios divide candidate by baseline.

| L0 control | Active samples before → after | Wall p50/p95 before → after | Wall ratios | Thread CPU p50/p95 before → after | CPU ratios |
|---|---:|---:|---:|---:|---:|
| Boavista | 650 → 650 | 1.419/1.508 → 1.464/1.551 | 1.032/1.028 | 1.369/1.563 → 1.463/1.563 | 1.068/1.000 |
| Braga | 947 → 947 | 1.229/1.292 → 1.295/1.372 | 1.054/1.062 | 1.169/1.269 → 1.175/1.369 | 1.005/1.079 |
| Nazaré | 955 → 955 | 0.627/0.724 → 0.682/0.828 | 1.088/1.145 | 0.588/0.688 → 0.588/0.681 | 1.000/0.991 |
| Glória do Ribatejo | 2,938 → 2,938 | 0.546/0.626 → 0.605/0.641 | 1.108/1.024 | 0.488/0.588 → 0.588/0.681 | 1.205/1.160 |
| Ribeira | 83 → 83 | 1.449/1.766 → 1.471/1.767 | 1.015/1.001 | 1.369/1.563 → 1.369/1.663 | 1.000/1.064 |
| Velas | 9 → 2,005 | 0.604/0.677 → 1.428/1.601 | 2.365/2.367 | 0.588/0.688 → 1.363/1.563 | 2.319/2.273 |
| Porto Moniz | 24 → 1,400 | 0.498/0.544 → 1.442/1.518 | 2.898/2.791 | 0.488/0.588 → 1.463/1.563 | 3.000/2.660 |
| Santa Cruz das Flores | 622 → 658 | 0.746/0.780 → 1.321/1.356 | 1.769/1.739 | 0.688/0.781 → 1.269/1.369 | 1.845/1.752 |

All five mainland masks are byte-identical. The island controls add
0.588–0.975 ms to the thread CPU batch p95 in this run.

The Node program audit reports one mapped terrain signature before and
after at Cabo Girão (50 tiles), Baixa (123 tiles) and Ribeira (127 tiles).
The atlas regression also compares exact mapped and neutral program
counts with the previous implementation.

The full serial source suite covered 154 entry points in 571.09 s.
It recorded 2,042 passes, two skips and one file-level failure in
`client/landmarks/lisboa/wave7-registry.test.mjs`, outside the Ground
paths. A focused rerun passed all 28 checks in that file. The cause of
the serial run's file-level failure is unconfirmed.
All nine payload hashes passed in the full run. Dense L0 CPU batch p95
was 23.50 ms. Waterfront median CPU batch p95 was 28.67 ms (Ribeira),
26.17 ms (Ribeira das Naus), 26.00 ms (Cais do Sodré), 10.50 ms (Gaia)
and 23.50 ms (Aveiro). The allocation check measured 16,033,024 sampled
V8 bytes per Ribeira build. The native ANGLE fixture linked the unified
terrain shader. Its Wave 21 comparison covered 32,768 pixels per bitmap
mode with a maximum absolute RGBA delta of zero for bare terrain and
2.98e-8 for painted terrain.

Visual confirmation of the camera views, live WebGL linking and native
canvas timings remain for the integration replay.

### Integration requests

Replay the [four camera poses](../../tools/qa/cameras/wave29-W173.json)
at High in the isolated host runner. Compare the Velas eye view along
Avenida da Gruta and the three other survey poses on v8 on 21 June
2026 at 11:00 with Clear Nortada.

### Enum requests

None.

## Wave 29 (W175)

### Street frontages

The former frontage weights used street raster proximity and a 3 m
building-box margin. A sample near a facade could miss the street test
and get the yard weight. Filtering the 8 m atlas samples spread that
weight into adjoining frontage. The same issue occurred on native
settled cells in Glória and inferred cells in Velas.

The L0 mask traces short rays from the baked and vector surface streets
to the first mapped footprint, giving the intervening settled samples
full compacted-ground weight. A second street ends a ray, and the total
setback is limited to about 24 m at 4 m raster spacing. Footprint holes
follow the existing union raster. The W166 density gate, the W173
inference gate and mapped-area protection still apply before atlas
weights are emitted. Coarse rasters retain the existing proximity rule.

The CPU probe decodes the atlas to linear light, interpolates the
adjacent texels, then applies the shader's smoothstep to recover the
garden contribution. Each site has five frontage and two yard probes.

| v8 L0 site | Peak frontage garden share, baseline → candidate | Yard share, baseline → candidate | Open atlas samples, baseline → candidate |
|---|---:|---:|---:|
| Velas | 39.8% → 1.8% | 39.8% → 39.8% | 143 → 143 |
| Glória do Ribatejo | 52.4% → 3.0% | 39.8% → 39.8% | 2,346 → 2,346 |

The tests bound the frontage contribution at 5% and the sampled rear
yards at a minimum of 39%. Open samples are active atlas texels with
green below 125. The 2,938 active Glória mask samples and the 2,005
active Velas samples match the baseline counts.

### Lane joins and stream edges

At Linhares, the pedestrian lane and Rua da Corredoura met at the same
centreline point, but their independent crossfall weights produced a
13.5 cm step in the overlapping footprints. Eligible narrow
carriageways and pedestrian streets at a shared baked endpoint now take
the same DEM facets and lift across their overlap. The existing ranked
street clipper gives fully draped overlapping strips one owner. A
273-point probe of the former overlap finds one pavement at each point,
with less than 0.03 mm of deviation from the common surface. The test
allows 0.01 m and checks for kerbs within 5 m of the join.

The wet cells in Piódão intersect OSM way 991688853, a culverted stream
with tunnel flag and layer −1. Its sampled baked elevations at the
affected road probes are below the road terrain. The wet-raster guard
now uses nearby baked water lines and rejects the exception near water
area bounds. A submerged surface remains protected. A mapped open stream
can qualify only at a lane edge with at least 0.35 m clearance over its
interpolated line datum. A centreline over a WATER cell needs a qualifying
below-ground waterway. SEA, unverified wet cells and managed waterfront
cuts keep their protection.

Among 1,148 isolated ribbon edge probes in Piódão, the worst absolute
gap fell from 0.530 to 0.210 m. The steep subset fell from 0.530 to
0.061 m. These have test bounds of 0.25 and 0.10 m, respectively.
The mapped square in the full build covers the old maximum and measures
0.035 m above terrain there, with no exposed water mesh at that point.

### Interfaces and limits

```js
settledSurface(tile, grid, size) // { cover: { n, cls }, mask: Uint8ClampedArray } | undefined
settledSurfaceMask(tile, grid, size) // Uint8ClampedArray | undefined, north-first RGBA8
buildRoads(tile, opts = {}) // MeshBuffers[], with the existing optional laneSurface ranges
```

The frontage rays use decoded footprints and streets in the owner tile.
Narrow features below the raster spacing and buildings across a tile
boundary can leave incomplete detection. The junction planner uses shared
decoded nodes, and covers locally supported approaches without shoreline
cuts or incompatible elevations. A way activated by a junction follows
the W170 flush-sidewalk policy along the way. Retaining walls and
unconnected roads fall outside the join treatment.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node client/ground/benchmark-settled.mjs 6f3be16 --islands
node client/ground/benchmark-street.mjs 6f3be16 --villages --quick
node client/ground/benchmark-street.mjs 6f3be16 --v7 --site=Ribeira --quick --allocations
node client/render/program-audit.mjs 6f3be16 cabo-girao baixa-noon ribeira-quay
```

The serial Ground suite passed all 203 checks in 55.58 s. All nine street
and waterfront payload hashes matched their existing digests. The dense
L0 CPU batch p95 was 23.50 ms. Waterfront median CPU batch p95 was
23.50 ms at Ribeira, Ribeira das Naus, Cais do Sodré and Aveiro, and
10.33 ms at Gaia. Ribeira geometry allocation was 15,260,486 sampled
V8 bytes per build against the existing 20,000,000-byte limit.

The paired timings use the same decoded inputs in one Node 24.19.0
process, alternating order against `6f3be16` under shared desktop
load. The bitmap planning benchmark measures cover inference and mask
construction over 24 pairs of 160 builds per site. It excludes pixel
painting and canvas operations. Times are milliseconds per build.

| v8 mask | Wall p50/p95 before → after | Wall ratios | Thread CPU p50/p95 before → after | CPU ratios |
|---|---:|---:|---:|---:|
| Boavista | 1.288/1.407 → 2.060/2.176 | 1.599/1.547 | 1.269/1.463 → 2.050/2.150 | 1.616/1.470 |
| Braga | 1.154/1.860 → 2.230/5.565 | 1.933/2.993 | 1.169/1.363 → 2.150/2.731 | 1.840/2.005 |
| Nazaré | 0.597/0.643 → 1.372/1.446 | 2.298/2.250 | 0.588/0.688 → 1.369/1.469 | 2.330/2.136 |
| Glória do Ribatejo | 0.510/0.573 → 1.061/1.153 | 2.080/2.012 | 0.488/0.588 → 1.075/1.175 | 2.205/2.000 |
| Ribeira | 1.357/1.455 → 1.885/2.007 | 1.388/1.379 | 1.363/1.469 → 1.856/2.050 | 1.362/1.396 |
| Velas | 1.310/1.377 → 2.091/2.196 | 1.596/1.595 | 1.269/1.369 → 2.050/2.150 | 1.616/1.571 |
| Porto Moniz | 1.278/1.373 → 2.192/2.287 | 1.715/1.665 | 1.269/1.369 → 2.150/2.250 | 1.695/1.644 |
| Santa Cruz das Flores | 1.161/1.828 → 1.731/3.808 | 1.490/2.083 | 1.169/1.463 → 1.663/2.150 | 1.422/1.470 |

The geometry benchmark covers terrain, roads, areas and mesh merge at
High, 11:00. The quick run has 12 pairs of six-build CPU batches and
24 warmed wall samples per variant. The host measured 46.9–75.0%
system CPU load. Ratios divide candidate by baseline.

| Geometry site | Triangles before → after | Wall p50/p95 before → after | Wall ratios | Thread CPU p50/p95 before → after | CPU ratios |
|---|---:|---:|---:|---:|---:|
| Linhares v8 | 66,790 → 68,307 | 10.82/15.72 → 12.77/17.32 | 1.180/1.102 | 13.00/15.67 → 13.00/15.83 | 1.000/1.010 |
| Piódão v8 | 51,545 → 51,813 | 7.47/8.85 → 8.36/9.51 | 1.119/1.075 | 7.83/10.50 → 7.83/13.00 | 1.000/1.238 |
| Monsaraz v8 | 56,221 → 56,712 | 10.95/13.22 → 12.77/14.17 | 1.166/1.072 | 10.50/13.00 → 10.50/13.00 | 1.000/1.000 |
| Ervedosa v8 | 55,670 → 57,224 | 10.38/12.33 → 10.20/13.67 | 0.983/1.109 | 10.33/10.50 → 10.33/15.67 | 1.000/1.492 |
| Ribeira v7 | 106,882 → 106,882 | 19.18/25.18 → 18.91/24.40 | 0.986/0.969 | 23.33/26.17 → 23.33/26.17 | 1.000/1.000 |

In the paired Ribeira run, sampled heap allocation was 14,978,188 →
17,211,797 bytes per build (1.149×). Observed GC time was 0.515 →
0.615 ms per geometry build. The geometry output was 3,432,082 bytes
for both builds.

The Node shader audit reports one mapped terrain program signature
before and after at Cabo Girão (50 tiles), Baixa (123 tiles) and Ribeira
(127 tiles). The mixed bitmap fixture still passes the one-signature
check for each of its mapped and neutral modes.

The full serial source suite covered 154 entry points in 487.74 s.
It passed 2,075 checks with zero failures and skipped two checks
that require raw Copernicus TIFFs. The dense CPU batch p95 was
19.50 ms. Waterfront median CPU batch p95 was 23.50 ms at Ribeira,
Ribeira das Naus, Cais do Sodré and Aveiro, and 10.50 ms at Gaia.
The full-suite allocation check measured 15,247,455 sampled V8 bytes
per Ribeira build.

```powershell
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

### Integration requests

Replay the [four camera poses](../../tools/qa/cameras/wave29-W175.json)
at High on v8 on 21 June 2026 at 11:00 with Clear Nortada in the isolated
host runner. Inspect the verge along Avenida da Gruta, the contrast
between frontage and yards in Glória, the lane beside Rua da Corredoura,
and the square above the culverted stream in Piódão. Browser captures
and live WebGL timings remain unmeasured.

### Enum requests

None.

## Wave 29 (W177)

### Diagnosis and implementation

The W175 junction planner marked the level Travessa do Alhinho as draped
to align its carriageway with an adjoining way. The sidewalk builder
interpreted that flag as applying to the whole street and took away the
kerbs. The road builder now distinguishes independent crossfall draping
from a junction promotion. The latter still gives the carriageway common
DEM facets at the join and keeps its kerbed sidewalk. The Mértola calçada
has a measured minimum of 0.155 m over terrain at the eye pose, and a
vertical kerb face is present within 6 m of the camera.

In Machico, ground sampling at the ends of the old island paving ribbons
left them free to cross higher terrain faces in between. Blended portions
of draped lanes could also retain a clearance deficit. At Alcoutim, the
buried sett and calçada belong to the carriageway and sidewalk ribbons
around Praça da República. The separately baked polygon already clears
the High terrain by at least 0.035 m at the sampled square. At Low, area
paving now uses the worker's rendered grid whenever it is available,
including tiles with no waterfront breaklines. This covers the case
where the coarser triangle crosses above a fine-grid area.

Ordinary road and sidewalk ribbons use shared cross-sections. First the
edges obtain the required support. Then the builder measures any remaining
shortfall at terrain nodes inside each paving triangle and at crossings of
its edges with grid lines or diagonals. A terrain height bound skips clear
spans, and a single-facet span needs only its corner samples. Each triangle
contributes
the remaining shortfall to its three corners. Using the maximum of the
incident contributions at each corner guarantees the supported triangle
and keeps its shared edges. The profile reuses each longitudinal,
cross-section and diagonal edge probe where two triangles share it.
A kerb shares its inner edge with the carriageway and keeps its 0.15 m
rise. Treads use a horizontal support plane and reuse the previous tread's
edge coordinates when emitting their mesh.
For already draped ways, the existing facet split fits lifted vertices on
the rendering grid, and the vertex reuse key includes the support mode.
A 0.008 m filter avoids moving a valid profile for sub-centimetre errors.
Corrections target 0.005 m above the local surface, with a 0.01 m audit
tolerance for the emitted Float32 geometry.

The worker still uses the W166 dense-core gate, W173 cover inference and
W175 frontage treatment. The support workspace is scoped to the tile
build and reused across ways. A span whose enclosing grid nodes are below
its lowest baked grade needs no corner probes. The remaining spans share
corner samples and edge probes, and their terrain facet sampler comes
from lane draping when one is already available. Road profiles, offset
paths and light subdivisions are rebuilt from the current input.
Guarded sea cells and existing cut or lowered waterfront cells keep
their engineered grade. The audit removes dedicated
transit beds, tunnels and negative-layer passages. It also removes
structural bridge decks, including the masked model segment on way
200678988 at Ponte de Lima. The test allows the surrounding ordinary
approaches to remain in the audit. The geometry calculation is local to
the owner tile's rendered grid. Independent terrain replacements by
later plugins and pavement overhanging a neighbour are outside that
coverage. Raised profiles follow the mesh and use the existing terrain
collision model.

### Interfaces

```js
buildRoads(tile, opts = {}) // MeshBuffers[], with the existing optional laneSurface ranges
buildAreas(tile, opts = {}) // MeshBuffers[]
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
pavementSupport(tile, opts) // per-build grid, facet sampler, bounds and support workspace
pavementRays(tile, api?, terrainTile?) // Promise<{ terrain, protectedCell, roads, areas }>
auditPavement(rays, west, south, east, north, step = 1) // { roads, areas, top }
```

### Geometry audit

Node 24.19.0, High, v8, baseline `677d3e8`. The two grids use 1 m
spacing across 24 m around each of the 44 street-survey cameras, and
2 m spacing across 99 unique L0 tiles from the street surveys and
national tour. Sampling compares vertical intersections of the final
indexed road and area buffers with the first rendered terrain mesh,
with regional waterfront data prepared. Counts are for the points with
eligible paving. The 56 and 8,355 protected points are recorded
separately. Road and area totals can overlap at the same XY position.

| Scope | Paving evaluated | Probes | Below −0.01 m before → after | Minimum gap before → after (m) |
|---|---|---:|---:|---:|
| 44 cameras | Roads | 10,958 | 1,181 → 0 | −0.72556 → −0.00165 |
| 44 cameras | Areas | 998 | 0 → 0 | 0.03497 → 0.03497 |
| 44 cameras | Top surface | 11,602 | 1,143 → 0 | −0.72556 → −0.00165 |
| 99 national tiles | Roads | 826,142 | 133,105 → 0 | −20.47750 → −0.00733 |
| 99 national tiles | Areas | 257,589 | 0 → 0 | 0.02098 → 0.02098 |
| 99 national tiles | Top surface | 1,036,679 | 126,202 → 0 | −20.47750 → −0.00733 |

The worst baseline camera point is Bragança Cidadela `0/0/223/464`,
`(301.876, 383.509)`, calçada. The worst baseline national point is
Angra Rua da Sé `3/0/132/1`, `(211, 99)`, calçada. The other two
largest baseline tile deficits are Câmara de Lobos, −20.219 m at
`(373, 365)`, and Mértola, −10.492 m at `(173, 107)`.
The repaired minimum is at Belmonte `0/0/129/150`, on asphalt at
`(479.453, 214.426)` in the camera audit and calçada at `(493, 103)`
in the tile audit. Comparisons are in tile-local metres.

| Camera | Road probes below −0.01 m before → after | Road minimum before → after (m) |
|---|---:|---:|
| Mértola, wave 30 | 25 → 0 | −0.06413 → 0.00500 |
| Machico | 69 → 0 | −0.25541 → 0.00500 |
| Alcoutim | 93 → 0 | −0.36986 → 0.01158 |
| Linhares da Beira | 0 → 0 | 0.04997 → 0.04997 |
| Piódão | 0 → 0 | 0.04997 → 0.04997 |

All nine combined payload digests change because their ordinary roads
contained buried pavement. On the same tiles, the old terrain, area and
packed-collision digests match the new output byte for byte. The street
tests still measure one owner per baked plateau sample at both Aveiro
junctions, including 8,027 duplicate probes before stitching on the west
bank and 2,093 on the east bank.

| Digest control | Eligible buried road probes before → after |
|---|---:|
| Ribeira | 1,997 → 0 |
| Ribeira das Naus | 1,424 → 0 |
| Cais do Sodré | 2,949 → 0 |
| Gaia | 3,324 → 0 |
| Aveiro | 1,176 → 0 |
| Baixa | 4,381 → 0 |
| Rossio | 4,982 → 0 |
| Setúbal | 1,661 → 0 |
| Faro | 705 → 0 |

### Verification

```powershell
node client/ground/audit-pavement.mjs 677d3e8
node --test --test-concurrency=1 'test/ground/*.js'
node client/render/program-audit.mjs 677d3e8 cabo-girao baixa-noon ribeira-quay
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The shader signature audit found one mapped terrain program per site at
Cabo Girão, Baixa and Ribeira. Tests check the five camera sites at 0.5 m
spacing, the restored kerb, an interior DEM peak, stairs, flat grade,
structural exclusions and Low render-grid support.

The initial paired geometry benchmark uses High at 11:00, with v8 Baixa and v7
waterfront controls. It alternates `677d3e8` and the candidate on the
same decoded tiles within each Node process. The quick mode uses 24
warmed wall samples and twelve six-build thread CPU batches per variant.
Times are milliseconds per build under shared desktop load. Ratios
divide the candidate by its paired baseline.

```powershell
node client/ground/benchmark-street.mjs 677d3e8 --v7 --quick
```

| Site | Host CPU load | CPU p50 / p95 before → after | CPU ratios | Wall p50 / p95 before → after | Wall ratios | GC ms/build before → after |
|---|---:|---:|---:|---:|---:|---:|
| Baixa | 52.7% | 18.17 / 20.83 → 23.50 / 28.67 | 1.293 / 1.376 | 19.76 / 29.60 → 27.48 / 44.00 | 1.391 / 1.486 | 0.642 → 0.824 |
| Ribeira | 47.5% | 20.83 / 23.50 → 26.00 / 31.17 | 1.248 / 1.326 | 22.06 / 26.27 → 25.92 / 31.88 | 1.175 / 1.214 | 0.592 → 0.527 |
| Setúbal | 47.8% | 10.33 / 13.00 → 15.50 / 18.33 | 1.500 / 1.410 | 11.13 / 16.68 → 14.18 / 19.97 | 1.274 / 1.197 | 0.603 → 0.774 |
| Ribeira das Naus | 46.3% | 23.33 / 26.00 → 23.33 / 28.67 | 1.000 / 1.103 | 21.82 / 25.68 → 23.13 / 26.66 | 1.060 / 1.038 | 0.472 → 0.657 |
| Cais do Sodré | 50.2% | 20.83 / 26.00 → 26.00 / 31.17 | 1.248 / 1.199 | 20.58 / 31.80 → 23.57 / 31.02 | 1.145 / 0.975 | 0.776 → 0.951 |
| Gaia | 45.3% | 7.83 / 7.83 → 10.50 / 13.17 | 1.341 / 1.682 | 7.17 / 10.85 → 10.12 / 13.41 | 1.411 / 1.236 | 0.402 → 0.372 |
| Aveiro | 45.1% | 18.33 / 23.50 → 20.83 / 26.00 | 1.136 / 1.106 | 18.43 / 24.39 → 21.17 / 26.07 | 1.149 / 1.069 | 0.546 → 0.724 |

The mesh deltas are 14 triangles at Ribeira, 12 at Baixa and 6 at
Cais do Sodré. The short paired run exceeds 30 ms at Ribeira and Cais
do Sodré. The budget fixture uses three rounds of 120 builds per tile.
In the serial Ground run it measured 33.83 ms at Ribeira and Ribeira das
Naus, 31.17 ms at Cais do Sodré, 13.00 ms at Gaia and 28.67 ms at Aveiro.
That run passed 208 checks and had four timing failure entries including
the parent test. The dense test passed at 19.50 ms p95. The allocation
test measured 17,405,519 sampled V8 bytes per Ribeira build against the
existing 20,000,000-byte bound.

The full serial run passed all five waterfront budgets. The table gives
the median of the three per-tile CPU batch p95 runs. Dense L0 measured
19.75 ms p95, and Ribeira allocated 17,035,936 sampled V8 bytes per build.
The short paired and serial Ground runs show that the extra CPU work
still reduces the margin under desktop load.

| v7 waterfront control | Ground suite CPU p95 (ms) | Full suite CPU p95 (ms) | Isolated rerun CPU p95 (ms) |
|---|---:|---:|---:|
| Ribeira | 33.83 | 28.67 | 28.67 |
| Ribeira das Naus | 33.83 | 26.00 | 26.00 |
| Cais do Sodré | 31.17 | 26.17 | 28.67 |
| Gaia | 13.00 | 13.00 | 13.00 |
| Aveiro | 28.67 | 26.00 | 26.00 |

The full serial run used 155 source test files and took 476.94 s. It
reported 2,087 passes, two skips for unavailable raw Copernicus tiles
and one failure. The native ANGLE fixture in
`test/render/program-audit.test.js` reported a fragment syntax error for
`flat` at line 140 in the concurrently edited Landscape marsh shader.
The bake, pavement audit and Base worker regressions passed in this run.
The isolated rerun of the waterfront budget passed all six checks in
46.00 s. After the parallel Landscape edit renamed the GLSL local to
`mudflat`, the isolated ANGLE test passed in 20.23 s. It linked five
shader pairs and compared 32,768 pixels per bitmap mode. The maximum
RGBA deltas were zero for bare terrain and 2.98e-8 for painted terrain.

### Repeated-tile measurements from the first resume

These historical measurements reused decoded objects. They measure
rebuilds and cannot establish the streamed first-build budget. The
benchmark and waterfront test now decode a new object for each build.

The resumed paired runs use Node 24.19.0, High at 11:00 and the starting
HEAD `bbeb583` as the baseline. Each site runs in its own Node process.
The quick mode alternates the same decoded tile, with 24 warmed wall
samples and twelve six-build thread CPU batches per variant.

```powershell
foreach ($site in @('Ribeira', 'Aveiro', 'Baixa')) {
  node client/ground/benchmark-street.mjs bbeb583 --v7 --site=$site --quick --profile
}
```

| Site | Host CPU load | CPU p50 / p95 baseline → candidate (ms/build) | CPU ratios | Wall p50 / p95 baseline → candidate (ms/build) | Wall ratios |
|---|---:|---:|---:|---:|---:|
| Ribeira | 54.6% | 23.33 / 26.17 → 23.33 / 26.17 | 1.000 / 1.000 | 21.05 / 33.75 → 20.08 / 27.62 | 0.954 / 0.818 |
| Aveiro | 59.0% | 20.83 / 23.50 → 18.33 / 23.33 | 0.880 / 0.993 | 18.39 / 21.84 → 18.46 / 20.94 | 1.004 / 0.959 |
| Baixa | 52.8% | 15.67 / 20.83 → 18.17 / 20.83 | 1.160 / 1.000 | 15.86 / 21.98 → 16.46 / 23.63 | 1.038 / 1.075 |

The standard paired run uses 80 warmed wall samples and 30 twelve-build
thread CPU batches per variant. This reduces the effect of the coarse
Windows thread CPU clock on the quick-run percentiles.

```powershell
foreach ($site in @('Baixa', 'Ribeira', 'Aveiro')) {
  node client/ground/benchmark-street.mjs bbeb583 --v7 --site=$site
}
```

| Site | Host CPU load | CPU p50 / p95 baseline → candidate (ms/build) | CPU ratios | Wall p50 / p95 baseline → candidate (ms/build) | Wall ratios |
|---|---:|---:|---:|---:|---:|
| Ribeira | 44.8% | 20.83 / 23.50 → 20.92 / 23.42 | 1.004 / 0.997 | 22.55 / 34.19 → 22.52 / 32.33 | 0.999 / 0.946 |
| Aveiro, first run | 55.0% | 18.25 / 24.75 → 18.25 / 26.00 | 1.000 / 1.051 | 17.76 / 22.69 → 16.93 / 20.94 | 0.953 / 0.923 |
| Aveiro, repeat | 44.4% | 18.25 / 20.83 → 18.25 / 20.83 | 1.000 / 1.000 | 17.76 / 22.15 → 17.22 / 20.56 | 0.970 / 0.928 |
| Baixa | 51.9% | 18.25 / 19.67 → 18.17 / 19.58 | 0.996 / 0.995 | 17.77 / 24.17 → 17.35 / 23.31 | 0.976 / 0.964 |

The initial candidate profile put grid-edge crossings at 1.07 ms/build
in Ribeira and 1.54 ms/build in Baixa. Triangle bounds took another
1.22 ms/build in Baixa. Profile fitting took 0.61 ms/build in Aveiro.
None of these functions appeared in the six highest self-time entries
after recovery. The Ribeira paired run sampled 13,040,369 V8 heap bytes
per candidate build. The separate W168 allocation guard measured
13,521,033 sampled bytes against the 20,000,000-byte bound. The profiles
cover warmed builds of a decoded tile.

The resumed geometry audit reproduced the same sample counts and minimum
gaps across all 44 poses and 99 tiles, with zero eligible probes below
−0.01 m. The payload check reproduced all nine non-road digests and all
nine complete W177 digests. A regression test rebuilds a tile after
editing its elevations, sea cover and baked road grade in place.

The standalone 30 ms test passed twice on the final candidate. The values
below are the median CPU batch p95, with the three individual rounds in
parentheses, in milliseconds per build. An intermediate candidate passed
once and reached 31.17 ms at Ribeira das Naus on its second standalone
run, before baked-path and lamp subdivision reuse.

| v7 waterfront control | Isolated run 1 | Isolated run 2 |
|---|---:|---:|
| Ribeira | 26.00 (26.00, 26.17, 23.50) | 23.50 (23.50, 23.50, 31.33) |
| Ribeira das Naus | 23.50 (23.50, 23.50, 23.50) | 23.50 (20.83, 23.50, 31.17) |
| Cais do Sodré | 21.00 (23.50, 21.00, 20.83) | 23.50 (23.50, 23.50, 23.33) |
| Gaia | 10.50 (10.50, 10.50, 10.50) | 10.50 (10.50, 10.50, 10.50) |
| Aveiro | 20.83 (20.83, 20.83, 20.83) | 20.83 (20.83, 20.83, 20.83) |

The serial Ground suite passed all 213 checks in 50.06 s. Its dense L0
test measured 15.75 ms/build CPU batch p95, and the waterfront medians
were 23.50 ms at Ribeira, 23.33 ms at Ribeira das Naus, 20.83 ms at Cais do
Sodré, 10.50 ms at Gaia and 20.83 ms at Aveiro.

The full serial run used 156 source files and took 451.69 s. It reported
2,045 passes, two skips for unavailable raw Copernicus TIFFs and five
file failures. The failures shared a Landscape module import error
while W178 was being edited. `client/landscape/build.js` requested
`marshShoreDistance` from `marsh.js` during that run. It blocked three
Props files, the QA index and the native render program audit. The
Ground tests passed in that run, including a maximum waterfront
median CPU batch p95 of 26.00 ms and 13,221,299 sampled V8 bytes per
Ribeira build. After the concurrent Landscape import was corrected,
a targeted rerun of those five files passed all 50 checks in 34.90 s.

### First builds measured under desktop load

The paired harness compares the workspace with the `bbeb583` checkout.
Its Ground sources match `677d3e8` and the starting HEAD. The harness
uses the same fixture bytes for both sides, decodes a fresh tile and
prepares waterfront shards before starting each timer, and alternates
the order over 100 pairs per site. The timed L0 High pass builds terrain,
roads and areas, then merges the output. The host ran Node 24.19.0.
Windows thread CPU increments are about 15.6 ms, so the comparison uses
wall p50. Each wall pair below is baseline to workspace in ms/build.

| Site | Tile bake | Host CPU load | Wall p50 | Wall p95 | p50 ratio |
|---|---|---:|---:|---:|---:|
| Ribeira `-79/319` | v7 | 53.5% | 24.88 → 26.70 | 36.37 → 43.79 | 1.073 |
| Cais do Sodré `-172/-208` | v7 | 46.4% | 23.90 → 25.70 | 36.45 → 42.47 | 1.075 |
| Aveiro `-87/211` | v7 | 58.2% | 23.54 → 25.94 | 33.99 → 39.09 | 1.102 |
| Baixa `-171/-207` | v7 | 84.4% | 26.82 → 30.76 | 127.79 → 140.38 | 1.147 |
| Baixa `-171/-207` | v8 | 79.2% | 26.36 → 30.55 | 67.57 → 61.65 | 1.159 |

The first-build target of at most 1.05 remains unmet. The fresh-decode
`--cpu-prof` on the initial Ribeira candidate put grid-edge crossings at
about 0.85 ms/build and pavement profile fitting at 0.82 ms/build.
Copying offsets into the baked-path cache and recording profiles took
another 0.43 and 0.38 ms/build respectively. The rework removes those
copies, gives each way its own build-local offset path, and avoids
probing pavement corners on spans rejected by the height bound. The
street layout reserves its strip buffers using the planned sections.
Road lighting bins the planned lamps for the build's repeated pool
queries. Area draping reuses finite grid values and shore-face slopes.
The nine non-road and nine complete W177 payload digests still match.
The final Baixa `--cpu-prof` sampled 1.79 ms/build in profile fitting,
1.43 ms/build in segment deficits and 0.70 ms/build in span bounds.
These are self times from 180 fresh-decode iterations.

The independent High audit covered all 44 poses and 99 tiles. Of the
826,142 eligible road probes on the tile grid, the lowest measured gap
was −0.00733 m. There were zero probes below −0.01 m on the pose or tile
samples. The Mértola regression still checks for a vertical kerb within
6 m of the eye pose and at least 0.14 m of calçada clearance.
Repeating the audit after the camera update in `95b9fc7` covered 44 poses
and 99 tiles again. It found zero probes below −0.01 m, including 823,974
eligible road probes on the tile grid with the same minimum gap.

The waterfront guard retains its 30 ms limit. It decodes and prepares
all six tiles of a CPU batch before starting the timer and builds each
tile once. Each isolated run timed 360 first builds per site. The values
below are the median CPU batch p95, in ms/build, with the three round
values in parentheses. Both runs exceeded the limit at Ribeira, Cais do
Sodré and Aveiro.

| v7 waterfront control | Isolated run 1 | Isolated run 2 |
|---|---:|---:|
| Ribeira | 33.83 (38.83, 31.17, 33.83) | 39.17 (33.83, 41.67, 39.17) |
| Ribeira das Naus | 28.67 (28.67, 33.83, 26.17) | 28.67 (28.83, 28.67, 28.67) |
| Cais do Sodré | 33.83 (31.33, 33.83, 33.83) | 36.50 (36.50, 39.17, 31.33) |
| Gaia | 15.67 (18.33, 15.67, 13.00) | 15.50 (13.17, 15.67, 15.50) |
| Aveiro | 31.33 (31.33, 36.50, 28.67) | 31.17 (33.83, 28.50, 31.17) |

The 19-file serial Ground suite reported 211 passes in 61.83 s. Its
waterfront budget failed at Ribeira with a median CPU batch p95 of
31.17 ms/build. The containing test accounts for the second reported
failure. The W168 guard measured 16,295,927 sampled V8 bytes per Ribeira
build over 45 builds, within the 20,000,000-byte limit.

The full serial suite ran 162 JavaScript files in 495.19 s. It reported
2,174 passes, two skips for unavailable raw Copernicus TIFFs and five
failures, all in the waterfront budget. The four failing controls were
Ribeira at 39.00 ms/build and Ribeira das Naus, Cais do Sodré and Aveiro
at 33.83 ms/build each. Their containing test accounts for the fifth
failure. The W168 allocation guard measured 15,592,031 bytes/build in
this run. Concurrent Landmarks edits entered the shared worktree late
in the suite run.

The separate first-build sampling pass in `benchmark-street.mjs` used
30 independently decoded Ribeira tiles per variant. It measured
20,441,709 bytes/build on `677d3e8` and 22,991,203 bytes/build in the
workspace. The W168 regression uses repeated builds of a decoded tile;
its 20,000,000-byte limit was exceeded by both variants in this separate
first-build experiment. In the quick timing run under 83.8% host CPU
load, wall p50 was 34.17 ms on `677d3e8` and 47.71 ms in the workspace.

### Integration requests

Replay the [four camera poses](../../tools/qa/cameras/wave29-W177.json) at
High on v8 on 21 June 2026 at 11:00 with Clear Nortada, using the Wave 5
isolated browser launcher on the integration host. Camera heights are
1.68 m above the locally sampled pavement. Visual verification of the
kerb and steep variants and native WebGL timings require that replay.

### Enum requests

None.

## Wave 29 (W181)

### Pavement profile work

The original minimum-height test still screens each band before corner
sampling. After corner support, sidewalks get a second conservative test
against the same enclosing grid nodes. A plane uses the longitudinal
slope of the band, then drops to the lowest intercept at its four
corners. It is below both pavement triangles throughout the band. If
every enclosing grid node is below the plane plus the existing
tolerance, affine interpolation within each terrain facet proves the
same inequality across the overlap. This skips the exact edge and
interior probes. The bound rejects more often on the kerbed bands, so
carriageways use the existing exact path after corner support.
Protected shore cells and structural exclusions keep their existing grade
policy.

The corner pass reuses the offset components from the section and the
edge pass reuses the endpoint facet classifications before reading
coordinates. The terrain pass shares its validated base elevation grid
with roads and areas through the existing options-scoped render entry.
Shore cuts and the area draper still apply their own floor and face
data. Lighting subdivision uses the original section array until a span
actually needs a split. The street index stores clipping planes only
for strips that are queried. There is no tile-keyed or road-keyed cache
added across builds and no bake or PTT1 change.

```js
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
buildRoads(tile, opts = {}) // MeshBuffers[], with existing optional laneSurface
buildAreas(tile, opts = {}) // MeshBuffers[]
terrainSampler(tile, stable = false, stableGrid?) // (x, y, gradient?) => number
pavementSupport(tile, opts, facet?) // build-scoped PavementSupport
// spanSupport(coords, a, b, tolerance) stores the enclosing grid bounds.
// spanClearsTerrain(coords, a, b, tolerance) uses those bounds for the same band.
```

Independent method counts on one fresh tile per variant compare
`b043cb5` with this tree. The test column counts sidewalk bands that
reach the second bound after corner and shoreline checks.

| Tile | Bands tested / rejected | Edge probes before → after | Interior triangle probes before → after |
|---|---:|---:|---:|
| Ribeira | 480 / 78 | 7,785 → 7,546 | 3,893 → 3,737 |
| Cais do Sodré | 1,258 / 365 | 12,861 → 11,759 | 6,756 → 6,031 |
| Aveiro | 666 / 294 | 7,986 → 7,026 | 4,051 → 3,464 |
| Gaia | 1,244 / 272 | 9,082 → 8,303 | 5,007 → 4,463 |
| Baixa | 1,751 / 444 | 17,730 → 16,431 | 9,398 → 8,514 |

### Pavement and payload audit

The High v8 audit with `b043cb5` produced identical reports for all 44
poses and 99 tiles, including the per-material counts and minimum gaps.
There were zero eligible road or area probes below −0.01 m. The 10,954
camera road probes had a minimum of −0.00164933 m. The 823,974 national
road probes had a minimum of −0.00732611 m at tile-local (493, 103),
on calçada in Belmonte `0/0/129/150`. The 257,234 national area probes
had a minimum of +0.02097666 m.

All nine full payload and nine non-road SHA-256 digests matched W177.
The regression fixture ray-tests 9,922 points within two rejected
sloping bands against the actual terrain mesh. Both bands clear every
sample by at least 0.04999 m. Adding an interior terrain peak makes
the bound fall through to the exact path.

### First-build measurements under shared desktop load

Node 24.19.0, L0 High, detail 1, 15:00. The QA harness alternates
`677d3e8` (the W177 baseline) and the workspace in the same process,
with a fresh decode and regional preparation before every timed build.
Each run uses 100 pairs after 16 warm-ups per variant. It measures
terrain, roads, areas and the worker merge. Wall figures are
milliseconds per build. The wall median is the brief's measure because
the Windows thread CPU clock advances in coarse ticks.

| Control and bake | Round | Host CPU load | Wall p50 before → after | Wall p95 before → after | Wall p50 ratio |
|---|---:|---:|---:|---:|---:|
| Ribeira `-79/319`, v7 | 1 | 45.9% | 24.23 → 26.62 | 36.85 → 35.74 | 1.099 |
| Ribeira | 2 | 53.8% | 25.72 → 28.63 | 39.19 → 42.04 | 1.113 |
| Cais do Sodré `-172/-208`, v7 | 1 | 51.0% | 24.74 → 26.48 | 38.37 → 36.49 | 1.071 |
| Cais do Sodré | 2 | 56.0% | 25.32 → 26.74 | 41.25 → 39.99 | 1.056 |
| Aveiro `-87/211`, v7 | 1 | 86.2% | 32.27 → 36.76 | 62.37 → 73.00 | 1.139 |
| Aveiro | 2 | 51.7% | 23.53 → 23.98 | 35.02 → 40.65 | 1.019 |
| Gaia `-79/318`, v7 | 1 | 51.0% | 9.50 → 11.43 | 16.96 → 17.36 | 1.203 |
| Gaia | 2 | 47.7% | 9.56 → 11.09 | 16.86 → 19.20 | 1.160 |
| Baixa `-171/-207`, v8 | 1 | 49.0% | 22.86 → 26.21 | 36.78 → 36.70 | 1.146 |
| Baixa | 2 | 48.9% | 22.20 → 25.02 | 33.77 → 40.10 | 1.127 |

The candidate missed the 1.04 target at four sites in both rounds.
Aveiro met it in round 2. A separate
80-pair run directly against integrated W177 (`b043cb5`) gave p50
ratios of 0.997 at Ribeira, 0.995 at Cais do Sodré, 1.008 at Aveiro,
0.926 at Gaia and 0.969 at Baixa, at 43.3–48.3% host CPU load.

The independent 30-build first-build allocation sampler at Ribeira
estimated 20,573,598 V8 heap bytes/build for `677d3e8` and
23,626,601 for W181. A separate paired sample measured 19,657,156
for `b043cb5` and 23,264,402 for W181. These are Inspector estimates
that exclude backing stores. The W168 repeat-build allocation
regression measured 14,607,655 bytes/build over 45 builds, within
its 20,000,000-byte limit.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node client/ground/audit-pavement.mjs b043cb5
$benchDir = Join-Path ([IO.Path]::GetTempPath()) ('ground-w181-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $benchDir | Out-Null
$archive = Join-Path $benchDir '677d3e8.zip'
$baseline = Join-Path $benchDir '677d3e8'
git archive --format=zip --output=$archive 677d3e8 client shared package.json
Expand-Archive -LiteralPath $archive -DestinationPath $baseline
foreach ($round in 1..2) {
  foreach ($tile in @('-79/319', '-172/-208', '-87/211', '-79/318', '-171/-207')) {
    $edition = if ($tile -eq '-171/-207') { 8 } else { 7 }
    node tools/qa/first-build-bench.mjs $baseline . $tile 100 $edition
  }
}
node client/ground/benchmark-street.mjs 677d3e8 --v7 --site=Ribeira --quick --allocations
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The serial Ground run took 66.45 s and reported 211 passes and
three failures including the containing waterfront test. Ribeira
and Cais do Sodré measured 33.83 and 31.17 ms CPU batch p95 against
the existing 30 ms limit. Ribeira das Naus, Gaia and Aveiro measured
26.17, 15.67 and 28.67 ms respectively. The dense test passed at
15.75 ms CPU batch p95.

The full serial source suite ran 159 entries in 528.39 s. It
reported 2,113 passes, two skips for missing raw Copernicus TIFFs,
and two failure entries, Ribeira and its containing waterfront
test. The five waterfront CPU batch p95 medians were 31.33 ms
(Ribeira), 26.00 ms (Ribeira das Naus), 28.67 ms (Cais do Sodré),
15.50 ms (Gaia) and 26.17 ms (Aveiro). The dense test again passed
at 15.75 ms and the allocation regression passed at 14,726,193
sampled V8 heap bytes/build. The budget limits and test method
were kept as in W177.

### Integration requests

The first-build target and waterfront timing margin remain open.
The numerical audit and digest comparisons cover the pavement changes
on the CPU. Native browser rendering was outside this verification run.

### Enum requests

None.

## Wave 30 (W188)

### Waterfront CPU budget

The five v7 High/detail 1 controls build terrain, roads and areas at 15:00
and merge the worker meshes. The test prepares the regional waterfront
data and decodes every tile outside the timer. Each timed build receives
a fresh tile and options object. Separate fixture tests verify the geometry
and collision digests.

The gate compares median elapsed time and total thread CPU time against
the same workload from pinned W181 commit
`a7d71b8423f2a63aeba6a02cc828ad536f521340`. The test extracts its tracked
client and shared files with local Git and tar into a temporary directory,
imports them into the same Node process and removes the directory after
the run. Each variant warms up for 16 builds, then performs 20 paired
batches of six builds per round. The order
alternates between reference-first and candidate-first. A site fails when
its wall p50 ratio exceeds 1.055 and its pooled CPU ratio exceeds 1.02.
The wall median limits scheduler outliers and the CPU floor requires
additional execution time. Clear passes can finish after one round. The
test takes a second round for possible failures or borderline results and
a third when the two measurements remain close to the limits. A clear
failure after two rounds requires each round's wall p50 to be over the
limit and the pooled ratios to exceed both limits by at least two points.

Diagnostics show the wall and CPU batch p50/p95 in milliseconds for both
variants. The 30 ms target remains the absolute reference for interpreting
these figures. The p95 is now pooled across 20 to 60 batches per variant.
Earlier notes use the median of three independent 20-batch p95 values.
The relative gate estimates sustained work and the p95 diagnostic tracks
changes in the tail. The pinned reference makes cumulative regressions
visible across waves.

**Baseline policy (architect).** The gate no longer enforces 30 ms by
itself; it enforces "no slower than W181 by more than about 5 %". Move
`WATERFRONT_BASELINE` forward only in a commit that states the accepted
cost and the absolute figures measured at the new reference, so that
deliberate increases stay visible and cannot accumulate silently.

Thread CPU records time spent executing on the thread. Contention for
shared core and cache resources, and lower boost frequencies under wider
load, can increase that time for identical work. Windows CPU accounting on
this host showed increments around 15.6 ms, about 2.6 ms per build in a
six-build batch. This makes the old absolute p95 sensitive to a one-tick
change. Pairing controls the shared load, while pooling averages those
increments. The runs measure the combined effect. Cache misses, core
residency and frequency remain unquantified.

[Node 24 thread CPU accounting](https://nodejs.org/download/release/v24.20.0/docs/api/process.html#processthreadcpuusagepreviousvalue),
[Windows thread timing](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-getthreadtimes)
and [AMD Precision Boost 2](https://www.amd.com/en/resources/support-articles/faqs/cpu-pb2.html).

### Run

```powershell
node --test --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
node test/ground/waterfront-budget-load.mjs
node --test --test-concurrency=1 'test/ground/*.js'
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The load runner performs five normal runs with each of 0, 2 and 4 busy Node
threads, plus a +10% and +20% injection at each load. It prints host CPU
load and the number of rejected controls. It requires the complete test to
pass at normal speed and fail the paired timing assertion for both
injections. `PORTUGAL_WATERFRONT_SLOWDOWN=10` or `20` busy-waits inside each candidate
build's timed interval for the requested fraction of its elapsed time.
Each site carries overshoot into subsequent builds and reports the wall
percentage actually added. The containing CPU batches include the spin.

The budget test skips when the v7 bake is unavailable. With v7 present,
a missing Git reference or extraction failure is reported as a test failure.

`withWaterfrontBaseline(benchmark)` calls and awaits `benchmark(api)`
before cleaning up its imported reference. `waterfrontBuild(bytes, api)`
returns `{ freshTile, run }`. `measureWaterfront(reference, candidate,
slowdown = 0)` returns a promise resolving to `{ cpuRatio, wallRatio,
builds, addedWallPercent, referenceStats, candidateStats }`. `slowdown`
is a fraction. The stats objects contain `cpuP50`, `cpuP95`, `wallP50`
and `wallP95` in milliseconds.

### Original absolute gate

Node 24.19.0 on Windows, Ryzen 7 7800X3D, 16 logical processors. The run
with zero added workers still shared substantial desktop load. A Node
process using about four cores was active while the v10 bake output
directory was populated. Counter-Strike 2 and BentoCam Studio were also
active in a process sample.

| Added busy threads | Host CPU | Ribeira | Ribeira das Naus | Cais do Sodré | Gaia | Aveiro |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 88.8% | 41.67 | 33.83 | 36.50 | 18.33 | 39.17 |
| 2 | 92.6% | 39.00 | 36.33 | 36.50 | 18.33 | 36.50 |
| 4 | 98.2% | 36.50 | 31.33 | 39.17 | 18.17 | 34.00 |

Values are median CPU batch p95 in ms/build over three rounds. The three
runs all failed the old assertion at four sites. The host workload changed
during the experiment. CPU p95 varied non-monotonically with the number of
added workers, while Ribeira's wall p95 rose from 57.09 to 76.29 ms at four
added workers. The unchanged-code comparison isolates timing noise.

A first prototype added 10% more complete builds to the timed candidate
work. The CPU ratio at Cais do Sodré was only 1.030 with 73.8% host CPU
load. Adding builds also changed the allocation and garbage collection
pattern. A direct timing injection made the added cost measurable while
keeping the same number of geometry builds. In a subsequent normal run at
87.1% host load, Gaia's first-round CPU ratio reached 1.110 with identical
code. At 91.4% host load, even two rounds of Cais do Sodré reached a CPU
ratio of 1.095 with identical code, while the wall median ratio was 1.032
(39.81 → 41.09 ms). Those measurements motivated using both ratios.

### Final load matrix

The benchmark completed all 21 runs with the final timing rule. The v10 bake
was running during the added-load groups and had published its manifest
before the group with zero synthetic workers. Process samples during the
last group still showed Counter-Strike 2, BentoCam Studio and a disk usage
scan. Every run therefore represents a busy machine. The zero-worker
group measures the desktop workload without synthetic load.

| Added busy threads | Host CPU during normal runs | Normal runs passed | Wall p50 ratio range | CPU ratio range |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 92.6–94.4% | 5/5 | 0.883–1.109 | 0.813–1.060 |
| 2 | 92.1–96.9% | 5/5 | 0.935–1.035 | 0.884–1.039 |
| 4 | 98.5–99.3% | 5/5 | 0.926–1.032 | 0.911–1.054 |

Absolute candidate timings below are the ranges over five normal runs at
each load. All timing columns are milliseconds per build.

| Added busy threads | Control | CPU batch p50 | CPU batch p95 | Wall p50 | Wall p95 |
| ---: | --- | ---: | ---: | ---: | ---: |
| 0 | Ribeira | 33.83–41.83 | 39.17–52.17 | 51.28–57.98 | 90.20–126.32 |
| 0 | Ribeira das Naus | 28.67–36.50 | 39.17–46.83 | 37.26–50.87 | 83.83–97.80 |
| 0 | Cais do Sodré | 33.67–36.50 | 47.00–49.50 | 37.54–51.81 | 83.17–121.84 |
| 0 | Gaia | 15.50–18.17 | 20.83–26.17 | 19.31–23.60 | 44.47–52.35 |
| 0 | Aveiro | 33.83–34.00 | 41.67–46.83 | 41.26–49.79 | 82.45–106.74 |
| 2 | Ribeira | 33.83–39.00 | 41.83–46.83 | 37.81–47.27 | 58.54–76.20 |
| 2 | Ribeira das Naus | 28.67–31.33 | 33.83–39.17 | 29.83–38.96 | 40.24–58.46 |
| 2 | Cais do Sodré | 31.33–34.00 | 39.17–44.33 | 34.64–44.78 | 52.31–75.79 |
| 2 | Gaia | 15.67 | 20.83–25.83 | 15.67–21.84 | 27.46–41.45 |
| 2 | Aveiro | 31.17–33.83 | 36.33–41.67 | 33.62–36.54 | 49.12–56.07 |
| 4 | Ribeira | 36.17–39.00 | 41.67–49.50 | 47.17–55.27 | 69.88–89.66 |
| 4 | Ribeira das Naus | 28.50–36.33 | 36.50–44.17 | 41.81–47.28 | 60.07–74.93 |
| 4 | Cais do Sodré | 33.83–36.50 | 41.67–46.83 | 44.32–51.88 | 68.32–89.32 |
| 4 | Gaia | 15.67–18.17 | 20.83–23.50 | 19.68–24.32 | 36.54–45.30 |
| 4 | Aveiro | 31.33–34.00 | 36.50–46.83 | 42.29–44.73 | 66.06–75.09 |

All six injected runs failed the waterfront assertion as intended.

| Added busy threads | Target | Host CPU | Measured wall delay | Wall p50 ratio range | CPU ratio range | Rejected controls |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 10% | 72.4% | 10.00–10.03% | 1.034–1.127 | 1.028–1.118 | 4/5 |
| 0 | 20% | 80.7% | 20.00% | 1.205–1.250 | 1.183–1.307 | 5/5 |
| 2 | 10% | 95.9% | 10.00% | 1.079–1.124 | 1.053–1.168 | 5/5 |
| 2 | 20% | 96.0% | 20.00% | 1.126–1.189 | 1.122–1.202 | 5/5 |
| 4 | 10% | 98.3% | 10.00–10.01% | 1.064–1.140 | 1.047–1.117 | 5/5 |
| 4 | 20% | 98.4% | 20.00% | 1.182–1.217 | 1.078–1.223 | 5/5 |

The five controls passed in all 15 normal runs. The injections were
detected in 29 of 30 site checks. With zero added workers, Cais do Sodré
accepted the 10% injection once after three rounds, with ratios of 1.034
wall and 1.028 CPU. The four other controls failed that same run. The
first load runner required all five controls to fail and reported that
miss at the end of the matrix. The current runner reports each count and
checks the entire budget test's exit status and assertion failures.

A separate Cais do Sodré run with the other four controls filtered out
detected the 10% injection after 240 builds per variant. The measured wall
delay was 10.00%, the wall p50 ratio was 1.163 and the CPU ratio was 1.136.
The focused test exited 1 with the expected ratio assertion.

### Ground suite

The serial Ground suite passed all 214 checks in 73.55 s across 19 entry
points. This includes the dense L0 budget, the Ribeira allocation bound and
the existing geometry and collision digests.

| v7 control | Wall p50 ratio | Pooled CPU ratio | Candidate CPU batch p95 (ms) | Candidate wall p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Ribeira | 1.009 | 1.040 | 39.17 | 48.95 |
| Ribeira das Naus | 0.982 | 1.039 | 31.33 | 44.58 |
| Cais do Sodré | 0.987 | 0.954 | 33.83 | 50.55 |
| Gaia | 1.006 | 1.002 | 18.33 | 22.70 |
| Aveiro | 1.034 | 1.023 | 36.50 | 42.86 |

### Repository suite

The serial source inventory covered 164 entry points and 2,147 checks in
616.75 s. It passed 2,145, skipped two raw Copernicus TIFF cases and recorded
zero failures. All five waterfront controls passed in the full run. These
figures are for the v7 candidate builds under desktop load.

| v7 control | Wall p50 ratio | Pooled CPU ratio | Candidate CPU batch p95 (ms) | Candidate wall p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Ribeira | 1.034 | 1.061 | 39.00 | 50.20 |
| Ribeira das Naus | 0.989 | 0.976 | 31.17 | 38.48 |
| Cais do Sodré | 0.940 | 0.961 | 36.33 | 43.78 |
| Gaia | 0.985 | 0.999 | 18.33 | 22.23 |
| Aveiro | 0.967 | 0.991 | 33.83 | 42.39 |

### Integration requests

Repeat five zero-worker runs on a quiet machine to validate the absolute
30 ms target and injection sensitivity at actual idle. The game and desktop
capture software still used CPU after the full suite ended. The automated
ratio gate has been exercised under shared load, including the case where
a single site missed one 10% injection.

### Enum requests

None.

## Wave 30 (W189)

Asphalt, setts and calçada share a weather-driven darkening and gloss
response. Procedural basins in projected metres gather puddles on nearly
flat paving, with footprint-filtered borders. The normal MeshStandard
environment reflects the existing Sky PMREM. A grazing sky sheen also
works when that environment is unavailable. Road meshes reuse the two
street-light positions in `aStreetPools` for directional glints. Area
meshes use `aPavingPool` for a broad sheen. The lamp response follows the
existing night lighting and needs only the already-shared `uNight`.

Soil, grass, sand and terrain receive diffuse darkening. Terrain retains
the roughness used by the existing Landscape and Ocean effects. A shader
marker lets the Sky material patch yield its generic wet finish to the
Ground one. `uWetness` drives both the wet and drying phases. A zero value
skips the new fragment shading. The mesh builders, tile formats, draws
and geometry attributes retain their existing contract.

```js
patchWetSurface(shader, uniforms, darkening, { paving = false, streetPools = false } = {}) // void
```

Call after the base fragment hooks have been installed. `darkening` is
the maximum fraction of linear albedo absorbed by the wet surface. Render
installs the pool patch during material registration and samples the area
weights when the tile is added. Ground enables wet lamp reflections at
compile time using Render's `aPavingPool` default as the indication that
the pool varyings and shared night uniform are available.

### Night paving regression

The eager call in `surfaceMaterial` consumed Render's one patch per
material before a later `streetSurface` flag or emissive hook could be
seen. The tile path still attached normalized area weights. With a late
emissive override, the pool term ran early and its contribution was reset
to zero. Ground and Render use separate shader chunks for the wet finish
and the diffuse pool. The regression test exercises Render's tile
registration on both an ordinary area and a flagged area, and the native
probe reproduces the lost dry contribution with the eager call.

With the fix, the ordinary calçada, sett and asphalt probes emit the same
pool GLSL, vertex bindings and cache keys as `4147fd7`. The local v10 tile
`0/0/-184/-211.bin.gz` yields 569 nonzero calçada vertex weights within
200 m of the tower, with a peak of 254/255. The native draw exercises the
same area input and roll-off. The captured Belém frame still needs a
comparison in the game.

### Measurements

The isolated ANGLE/D3D11 test on an RTX 5080 compiled seven material
families. It read 8,192 pixels per draw at eight wetness, slope and lamp
settings. `Front` here represents sustained wetness 0.72. Draining
wetness is 0.16. The wetness controller also passed the drying test
against its 115-second time constant.

| Material | Mean roughness dry / draining / front | Flat pixels below roughness 0.15 | Mean linear red front/dry |
|---|---:|---:|---:|
| Asphalt | 0.910 / 0.797 / 0.247 | 1,123 | 0.662 |
| Sett | 0.910 / 0.797 / 0.247 | 1,123 | 0.735 |
| Calçada | 0.870 / 0.763 / 0.242 | 1,133 | 0.779 |
| Grass | 1.000 / 1.000 / 1.000 | 0 | 0.870 |
| Sand or dirt | 1.000 / 1.000 / 1.000 | 0 | 0.770 |
| Terrain | 0.980 / 0.980 / 0.980 | 0 | 0.878 |

Paved surfaces at a plane-normal Y of 0.97 have zero pixels below
roughness 0.15. The road lamp produces a peak scene-linear red highlight
of 0.145 above the unlit wet draw. The weighted plaza sheen adds 0.098
mean red. The native fixture isolates the wet shading, including the
sky fallback. The main view additionally uses the integrated environment
and tone mapping.

At area weight 0.5 and full night, the minimum scene-linear luminance
gain on dry paving is 0.06207. The maximum absolute error against the
W176 area roll-off is 2.98e-8. At daytime the dry readback is byte-identical
with and without area weights.

The focused Sky, Ground and Render serial run passed all 285 checks.
The full serial run used 170 test entry points and finished in 588.38 s.
It passed 2,164 checks with zero failures and skipped two checks that
require the unavailable raw Copernicus TIFFs. Both runs passed all five
waterfront controls.

```powershell
node --test --test-concurrency=1 'test/sky/*.js' 'test/ground/*.js' 'test/render/*.js'
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
```

The original W189 focused serial run passed all 216 Ground checks, including the
payload hashes, the allocation bound and the five waterfront budget
controls. The paired gate also passed all five controls in the full
run. The table shows focused / full measurements under shared load.
Ratios are against the pinned W181 geometry baseline. The new shaders
operate outside the worker geometry builder timed by this gate.

| v7 control | Wall p50 ratio | Pooled CPU ratio | Candidate CPU batch p95 (ms) | Candidate wall p95 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.005 / 1.016 | 1.010 / 1.053 | 39.17 / 39.00 | 55.62 / 52.42 |
| Ribeira das Naus | 0.984 / 1.032 | 0.990 / 1.002 | 33.83 / 39.17 | 38.86 / 51.18 |
| Cais do Sodré | 1.012 / 0.947 | 1.042 / 1.021 | 39.17 / 41.67 | 53.14 / 57.78 |
| Gaia | 1.008 / 1.021 | 0.992 / 1.062 | 18.33 / 20.83 | 23.65 / 26.94 |
| Aveiro | 1.024 / 1.000 | 1.003 / 1.006 | 36.50 / 39.17 | 45.55 / 55.60 |

### Integration requests

Run the wet and clear pairs from [Sky NOTES](../sky/NOTES.md#wave-30-w189)
on the browser-capable host. At Rua Augusta and Ponta Delgada, inspect
asphalt and calçada in the lower frame for darkening and grazing sky
sheen. Allow the rainy scene to run longer for established puddles,
then select Clear Nortada to inspect drying. The lamp test models the
existing road light positions and area weights. Reflected facades and
local geometric depressions are outside this material model.

Recapture `belem-blue` against `4147fd7` with the same clock, preset and
13-second warm-up on both sides. The camera file's `time: 21.5` sets
21:30 local time. If the intended reference is 21:50, use `21.8333333333`
as the time in both captures. At the camera coordinates the calculated
lamp factor at the pool centre is about 0.678 at 21:30 and 1.000 at 21:50. Use
`alfama-night` as the road control. Render requires no code changes for
the material registration fix.

### Enum requests

None.

## Wave 30 (W197)

### Night reflections

Rossio is a `gnd.calcada` area. The W189 finish used its interpolated
`aPavingPool` for broad sheen; only road ribbons provided explicit pool
positions. At the Rossio survey pose the sun is −48.85° and the two
rainy presets already enter the wet finish. After 398 steps at 30 Hz
the clear, Atlantic front and storm cases have wetness 0, 0.319 and
0.427 respectively.

The first W197 pass ranked lights by distance with a viewport penalty.
It still uploaded lamps and facade proxies behind the camera or
obscured by geometry. Replaying the v10 tile payloads placed
the old Rossio lamp centres at x≈329, 431, 569, 725 and 869 in the
reported bands. Ribeira has an old selected lamp at x≈740, while the
nearest prominent lamp reported in the capture corresponds to x≈1077.
Nearby aperture clusters project mostly to the right in Rossio and
around x≈479–563 in Ribeira. The lens positions and the ground shader
use the same origin. The old world-space lobe widened towards the
camera and ran far down the frame. An offline L0 geometry check also
found blocked lamp rays at x≈954 and 1247 in Rossio and x≈505 and 573
in Ribeira. It tested opaque ground and building meshes.

Sky now associates the payload lamps with their mounted instance
batches and requires emissive glass on the current prop geometry. It
clips each head and facade aperture against the camera frustum before
ranking. It checks the ray to each ranked source against visible
opaque tile meshes, including landmark meshes, and reuses the result
until the eye moves 0.4 m or the tile membership changes. Facade
proxies follow the emitted frontage, bay offsets, pane height and
shop closing time. The shared list carries source positions and base
heights in the floating-origin render frame.

The wet shader mirrors the source about the receiving plane and uses
the source's projected x for the streak. The projected fixture base
anchors its start, the mirror sets its downward reach, and wetness
limits its maximum length. The width stays bounded in projection.
The lamp contribution is capped at 0.288 linear red before further
attenuation, against the lens's 3.6 at full night. Overlapping sources
take the stronger contribution. Filtered material noise and the
calçada tone attenuate the wet-film return in the joints. The fallback
pool sheen remains available while the live wet-night list is inactive.

### Verification

The 67° camera test reads the baked v10 tile payloads at the 1280 × 720
Rossio and Ribeira poses, with an offset render origin. It checks the
projected source and mirror x for every selected head and aperture to
within two pixels. The fixture tests exercise hidden and
occluded lamps, off-screen and near-plane rejection, and tile removal.
The native ANGLE probe also confirms that every above-threshold pixel
from the three projected right-hand Rossio lamps is within 4 px of a
lamp column. At wetness 0.72 the peak linear red gain is 0.054 on
calçada and 0.099 on asphalt in the separate 128 × 64 material probe.
Dry night and wet daytime readbacks match their paired controls exactly.
The focused High 1440p draw measured 0.201/1.342 ms p50/p95
with the local list cleared and 0.528/1.337 ms with 12 lamps and
12 apertures. The full-suite sample measured 1.285/1.343 ms and
1.294/1.338 ms respectively. These time an isolated full-target draw
under shared desktop load.

The 1280 × 720 Rossio probe draws a level calçada at 9.8 m ASL with
the actual camera and three right-hand v10 fixture positions. Its fixed
lighting and isolated material yield scene-linear mean luma in
x=814–1081, y=354–676, with a top-left origin. Streaks are measured
against the same wetness with the lamp term disabled, at a 0.0075
linear luma gain and a 12 px minimum vertical extent.

| Weather | Clear mean | Wet mean without lamp return | Wet mean with lamp return | Streak lengths | Mean length |
|---|---:|---:|---:|---|---:|
| Atlantic front | 0.56314 | 0.51275 | 0.51287 | 50, 22, 18 px | 30.0 px |
| Storm | 0.56314 | 0.49697 | 0.49725 | 68, 39, 35 px | 47.3 px |

The projected probe exercises shader placement under perspective.
The integrated ground statistics after tone mapping and auto-exposure
require paired game frames. The resumed task ran without a browser.
See [Sky NOTES](../sky/NOTES.md#wave-30-w197) for the air measurement
and the capture comparison command.

### Second resume

The architect's game captures confirmed aligned returns below the
Rossio fountain lamps and the Ribeira quay lamps. The clear controls
recorded mean absolute differences of 0.067 in Rossio and 0.010 in
Belém. The second resume focused on the lamp-lit rain shader and
reran the wet ground projection and material tests. The Rossio and
Ribeira mirror-column assertions passed, and the Rossio calçada probe
again measured 30.0 px and 47.3 px mean reflection lengths for Atlantic
front and storm respectively. All 257 focused Ground and Sky tests
passed.

### Enum requests

None.

## Wave 30 (W200)

`waterfrontDecks` shares a deck profile with Ground, Life and Props. The
water input uses the rendered regional reservoir datum where available,
vector polygons and channels inland, and marine landcover and coastline
near the ocean. Floating pontoons and wooden piers use a 0.50 m
freeboard. Quays and stone decks use 1.00 m where their type is available.
A higher source profile is preserved. Linear lifts blend along their
approaches and meet at the shared vertices of the gangway and deck. Deck
polygons apply the floor during drape. Existing material and paving
selection applies to the corrected heights.

Legacy PTT1 encodes many piers as wooden footways or pier polygons. A
paved feature can also match a quay segment from the waterfront survey.
Standalone quay lines without a baked paving surface and material tags
discarded by PTT1 limit how much geometry the client can identify.

The rendered Pinhão reservoir is 73.20 m. These centreline heights come
from Road mesh triangles at the profile vertices. The before heights use
the pre-resume Ground renderer. The route counts compare the first W200
filter with the resumed filter and include both travel directions.

| Deck | OSM way | Before, m | After, m | Directional routes before / after | Lamps before / after |
|---|---:|---:|---:|---:|---:|
| Cais 4 | 322992820 | 73.751–73.833 | 73.751–73.833 | 4 / 4 | 0 / 0 |
| Cais 5 | 322992815 | 73.050–73.130 | 73.700 | 0 / 4 | 1 / 1 |
| Cais 6 | 322992810 | 73.110–73.430 | 73.700 | 2 / 4 | 1 / 1 |

Cais 5 and Cais 6 gangway profiles meet the deck at the same elevation.
Their maximum centreline grades are 7.5% and 4.6%, respectively. The
higher Cais 4 ramp retains its source profile. The v7 waterfront fixtures
keep the original terrain and collision hashes and track the adjusted
deck surfaces and light pools separately.

The paired v7 cold-build benchmark still exceeded its wall p50 ratio
limit of 1.055 in Ribeira (1.075), Gaia (1.085) and Aveiro (1.113) in the
serial suite. The detailed dense L0 budget and the waterfront geometry
checks passed.

### Third round

Dry connections and clipped tile endpoints keep the baked elevation. The
ramp limits the lift to the grade available at those pins. Both fragments
of a clipped road inherit its seam height, even when their water polygons
give different datums. Coincident ramp joins match the source elevation
and layer as well as the plan position. Ground, Life and Props share this
profile.

A required lift over 1.50 m rejects the inferred correction for the
entire feature. The deck plan exposes separate road and area counts.
Rio Tua tile `0/0/121/350` rejects one road and one area. Footway
`1215816768` keeps its baked elevations of 162.76, 169.04 and 175.88 m.
Douro polygon levels come from the baked area height when it is present.
The Rio Tua control carries 169.95 m. The first ring vertex is the fallback
for an area with a missing height.
Douro tile `0/0/129/320` rejects nine road lifts. These controls retain
their baked steep grades.

The original W181 first-build benchmark passed both isolated runs. The
paired ratios below give wall p50 and pooled thread CPU, respectively.

| Site | Run 1 wall / CPU | Run 2 wall / CPU | Full suite wall / CPU |
|---|---:|---:|---:|
| Ribeira | 0.981 / 0.986 | 1.002 / 1.028 | 1.032 / 1.018 |
| Ribeira das Naus | 0.999 / 1.023 | 1.018 / 1.062 | 1.002 / 1.040 |
| Cais do Sodre | 1.021 / 1.056 | 1.010 / 1.005 | 1.019 / 1.005 |
| Gaia | 0.985 / 0.967 | 0.968 / 1.025 | 0.992 / 0.978 |
| Aveiro | 1.045 / 1.017 | 1.035 / 1.019 | 1.039 / 1.038 |

These runs retain the same timing assertions, W181 revision and triangle
counts. The terrain, area and collision fixtures retain their hashes.
The street-and-light-pool fixtures reflect the revised deck support and
lighting.

## Wave 30 (W209)

### Pool terraces

The pool bitmap now uses light stone (`#c5c2b5`). The pool keeps its
original water material and triangulated footprint. The terrace planner
clips the rendered terrain facets against that triangulation to find the
exact elevation extrema, including interior grid peaks and pool holes.
Water on sloped ground sits 0.15 m below the highest point. A footprint
with less than 0.30 m of relief keeps its baked water level when it clears
the ground, and can move by up to 0.04 m when needed. Terrain inside the
outline is capped 0.02 m below the chosen level. The existing terrain
breakline plan carries the cut into the render mesh and its sampler.
An existing regional kerb material closes the perimeter with outward
retaining faces on the downhill side and inward faces on the cut side.
The downhill faces overlap the ground by 0.02 m.

For clipped pools, a shared tile edge supplies the midpoint of its height
range. An enclosed tile corner supplies the datum where present. Flat
fragments still clamp to within 0.04 m of their own baked level. A fragment
clamped away from the seam datum gets a retaining face on the clipped
edge. The bake stores the mean of each fragment independently. Some
flat fragments can therefore retain a step across the seam. A footprint
crossing multiple edges without covering their common corner can also get
different datums on its different fragments.

The worker's triangle grid supplies the heights at the selected quality.
The basin cap represents visual clearance rather than a surveyed pool
depth. A steep mapped footprint can require a tall retaining face, since
the surrounding ground keeps its baked grade. Pools entirely inside the
footprint of a building in the same decoded tile keep their original water
geometry and elevation. The tile format does not identify a pool's floor
or podium level or associate it with buildings assigned to a neighbouring
tile.

### Interfaces

```js
buildAreas(tile, opts = {}) // MeshBuffers[], including gnd.water and gnd.kerb for pools
flatWaterArea(writer, area, sample, type, terrace?) // void
poolTerraces(tile, cells, size, sample, shore) // { pools, patches } | undefined
writePoolWalls(writer, terrace, style) // void
```

`poolTerraces` and `writePoolWalls` are Ground internals. The existing
terrain breakline contract and PTT1 payload layout remain compatible with
the old bakes.

### Mainland audit

The deterministic one-in-ten sample read 64,160 of 641,595 mainland L0
tiles from v10 in 50.09 s. It found 4,314 pool records, including 23
contained in a building and excluded from levelling. The baseline uses
bilinear terrain at the ring vertices and on a 1 m interior grid. The
candidate checks the rendered-terrain sampler, adding 1 m perimeter
samples. The open-edge test checks the physical downhill perimeter
and excludes artefacts of clipping at a tile border.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Burial over 0.05 m | 3,967 | 0 eligible |
| Burial over 0.50 m | 1,083 | 0 eligible |
| Burial over 1.00 m | 254 | 0 eligible |
| Float over 1.00 m with no wall | 266 | 0 eligible |
| Open edge with a gap over 0.10 m | 3,519 | 0 eligible |

All 1,138 eligible flat records kept their levels within 0.05 m. There
were 317 eligible clipped records. The baseline column includes all
records, including 22 building-contained records with a baked-terrain
gap over 0.05 m.

### Native ANGLE readback

Node 24.19.0, High geometry, 1280 × 720, RTX 5080 via ANGLE D3D11. The
fixture renders the ground bitmap, pool geometry and shipped water shader
with fixed daylight inputs. The ground pass uses a pixel-centre raster
reference for the canvas commands. The composite adds the pool water.
Both frames use the same union of the before and after footprints
projected with a 3 m buffer. The metric counts HSV hue 170–200°, saturation
over 0.35 and value over 0.45.

| Camera | Water level before → after (m ASL) | Pixels in mask | Ground cyan before → after | Composite cyan before → after |
|---|---:|---:|---:|---:|
| Albufeira, way 170192994 | 27.872 → 29.068 | 40,487 | 19,061 → 0 | 19,579 → 11,227 |
| Way 436738569 | 42.740 → 46.663 | 35,244 | 16,075 → 0 | 16,985 → 12,606 |
| Way 1465823501 | 149.930 → 153.503 | 19,250 | 4,646 → 0 | 5,154 → 3,813 |

Paired builds of terrain and areas on `0/0/-21/-560`, with 16 warm-ups
and 80 alternating pairs against `f53bcdf`, measured wall p50
37.73 → 40.04 ms (+2.31 ms, 6.1%) and p95 62.18 → 52.96 ms under shared
desktop load. Thread CPU p50 was 32 → 46 ms and p95 47 → 47 ms, with
coarse thread CPU samples. Geometry grew from 55,733 to 57,104 triangles
for the whole tile. This fixture measures terrain and areas, including the
large draped beach polygons, and excludes road and bitmap build time.

### Reproduction

```powershell
node --test test/ground/pools.test.js
node test/ground/pool-audit.mjs
node test/ground/pool-angle.mjs f53bcdf
```

For integrated review, use High, fly mode, FOV 67°, and 11:00 on
10 August 2026. Use exact teleportation and 25 s to stream and warm up.

| Camera | Latitude | Longitude | h (m ASL) | Yaw | Pitch | Weather |
|---|---:|---:|---:|---:|---:|---|
| `algarve-levante` | 37.0890 | −8.2500 | 39.231 | −1.5700 | 0 | `levante` |
| Way 436738569 | 40.1664066 | −8.8587331 | 66.740 | −0.9746 | −0.3408 | `clear_nortada` |
| Way 1465823501 | 41.6527424 | −8.6061679 | 173.930 | −0.9746 | −0.3408 | `clear_nortada` |

The browser capture remains for integrated review. The native harness
exercises the depth buffer and pool shader independently of other scene
objects, atmospheric LUTs and the game's post-processing.

### Ground suite

The eight pool tests passed, including all three decoded v10 controls.
The serial Ground run reported 232 passes and two failures in 136.47 s.
Both failure entries refer to one timing gate, the Ribeira das Naus
subtest and its parent. The pool-free v7 Ribeira das Naus control retained
its payload hashes and exceeded the W181 wall ratio limit by 0.001
(1.056 wall, 1.052 CPU). The dense L0 budget passed at a 23.25 ms CPU
batch p95. The other four waterfront timing controls passed.

| Waterfront control | Wall p50 ratio | Pooled thread CPU ratio |
|---|---:|---:|
| Ribeira | 1.017 | 1.075 |
| Ribeira das Naus | 1.056 | 1.052 |
| Cais do Sodré | 1.030 | 1.070 |
| Gaia | 0.977 | 1.024 |
| Aveiro | 1.021 | 1.028 |

The deterministic payload changes occur at Ribeira (way 1343498297),
Cais do Sodré (way 1562036777) and Rossio (way 1561006339). The tests pin
those revised payloads, and keep the original digests for the six other
controls. The paired test retains the W181 reference and its thresholds.

### Repository suite

The serial repository run reported 2,256 passes, seven failure entries
and two skips (Copernicus TIFF fixtures) in 1,019.25 s. The failures were
the Ribeira timing subtest and its parent, plus four coastal digest
subtests and their parent. Ribeira das Naus passed in this run.

The Ribeira gate measured a 1.107 wall p50 ratio and 1.075 pooled CPU
ratio against W181. A follow-up paired run of 120 builds per version
against the immediate W209 baseline (`f53bcdf`) measured 1.015 wall and
1.042 pooled CPU. Wall p50 moved from 30.55 to 31.01 ms and wall p95 from
43.75 to 48.30 ms under shared desktop load. The road meshes in the three
changed Ground digest controls matched the immediate baseline byte for
byte.

The four mainland cases in `test/landscape/wave19.test.js` hash the
complete retained terrain from each coastal tile. The unchanged
`f53bcdf` Ground produces the old expected digests. The candidate also
produces all four old digests when the pool records are removed from
the fixture input. The changed digests with pools enabled are:

| Fixture | New SHA-256 |
|---|---|
| Marinha | `d383cb5032626c5e9fd982e09f736f3d536bbcaa48424fca06668fba31f2e2ee` |
| Benagil | `47638865982ff215d50b44e4cf4288969838675abcb022a2d879939d9d675b52` |
| Peniche | `4ce640f85ad0f33b84d06bf4e14a500766d821025df1547d699770f2d09e5de9` |
| Piedade | `cb64640b161d04cac697eb763f6069e0c6bf5b68c7f911f6e84ae4dcf980ef97` |

### Integration requests

Capture the three listed poses in the integrated client to see the pool
edges with the surrounding scene and weather loaded.

### Resume

The L0 breakline plan caches pool decisions alongside the shoreline plan
for the tile build. Pool-free tiles only scan area classes. For a pool,
the planner uses its bounding box to index the relevant terrain cells.
It checks the grid nodes and any existing shoreline facets for a cheap
upper bound on the relief. When that bound is inconclusive, it clips the
facets against the triangulated footprint and uses the resulting extrema.
Terrain cuts require more than 0.05 m of relief inside the footprint.
Building bounds reject unrelated roofs before the containment test.

The excavation reuses the original grid corners on the dry side and
interpolates their normals at the cut. Where the pool intersects a facet,
its dry portion is retriangulated using the original vertices and the cut
boundary. The terrain sampler uses the original surface outside the basin.
The coastal audit compares against HEAD, checking exact vertex bytes and
whole triangles outside the footprints, and compares the complete cliff-face
buffers. The four expected digests now include the excavations.

The waterfront query uses 16 m index bands for tile-local coastline edges.
Marine deck queries build the vector shoreline on demand, after checking
whether the ground is low enough for it to influence the water level.

The seam audit pairs overlapping border spans by OSM ID, including the
counterpart from a neighbouring tile when only one tile is sampled. This
counts each shared border once. The sample found 310 distinct borders for
303 pools. There were 106 height differences over 1 mm across 100 pools,
including 18 borders over 5 cm. The largest difference was 0.177 m. The
same 64,160-tile sample found zero eligible pools buried by more than
0.05 m and zero open physical edges with a gap over 0.10 m. PTT1 stores
clipped rings and each fragment's own baked height. A full-footprint level
would need a datum shared by all fragments, which is unavailable within
this client-only pass.

The two isolated W181 runs used the original timing limits. These are
paired wall p50 and pooled thread CPU ratios, respectively.

| Site | Run 1 wall / CPU | Run 2 wall / CPU |
|---|---:|---:|
| Ribeira | 1.004 / 1.056 | 1.099 / 1.108 |
| Ribeira das Naus | 1.029 / 1.049 | 1.017 / 1.005 |
| Cais do Sodre | 1.032 / 1.009 | 1.020 / 1.014 |
| Gaia | 0.965 / 1.025 | 1.015 / 0.953 |
| Aveiro | 1.015 / 1.040 | 1.007 / 1.037 |

Aveiro passed both isolated runs and the Ground timing subtest. Ribeira
passed the first isolated run and exceeded both timing limits in the
second and in Ground. Ground reported 233 passes and two failure entries
for that subtest and its parent. Landscape passed all 134 tests.

The serial repository run on `7f921bc` plus W209 reported 2,258 passes,
six failure entries and two skips. The Ribeira timing subtest and its
parent accounted for two failures. Four native shader checks hit the
Windows path-length limit in the validation copy. All four passed when
repeated from a shorter path. Aveiro passed in the full run at 0.987 wall
and 0.993 CPU. Ribeira measured 1.080 wall and 1.096 CPU.

Against `7f921bc`, Aveiro measured 0.995 wall and 0.971 CPU over 240
paired builds. Ribeira measured 1.049 wall and 1.065 CPU over 360 builds
per variant. In a separate round, unmodified `7f921bc` against W181
measured 0.976 wall and 0.979 CPU at Ribeira. Albufeira terrain and areas
measured 26.82 to 29.27 ms wall p50 over 80 paired builds against `7f921bc`.

```powershell
node test/ground/pool-cliff-audit.mjs HEAD
node test/ground/pool-audit.mjs
```

### Enum requests

None.

## Wave 30 (W220)

### Square paving

Praça do Comércio uses buff aggregate with pale lioz diagonals, a pale
statue apron, a separate colour for the arcade-side apron and an axial
strip on the approach to Cais das Colunas. The material uses the existing
calçada program and shared metre origin. Large unmatched Lisbon plazas
use a pale field and a subdued inset border. Paving emits that border
through the existing ribbon attribute so it can follow the existing
area mesh. The references, estimated dimensions, five named controls
and 186 audit rows are in [PAVING.md](PAVING.md#wave-30-w220).

```js
selectPavingPattern(zone, feature, region) // existing byte-sized material style
pavingSquareAt(zone, e, n) // number | undefined, in zone metres
comercioLiozCoverage(x, y, dx, dy) // lioz coverage in [0, 1], square-frame metres
writePavingBorder(edges, positions, first, end, outer, size) // writes the area portion of aPavingEdges
```

`dx` and `dy` are the two screen-axis derivative vectors. The latter
helper reads tile-local mesh positions in X/up/south order and an open
tile-local outer ring in east/north pairs. `first` is inclusive and
`end` is exclusive. No codec or worker payload migration is required.

The four Lisbon payload digest updates cover style IDs and the optional
border attribute. The geometry-only v7 checks still use all five old
digests. The v7 Ribeira benchmark's merged mesh buffer SHA-256 is
`9670b36a2805f8c505078b48655a04d642810d12b4765f43cb28ff4d45c5c582` at
both HEAD and the candidate. The existing assertion that also includes
packed collision retains
`e6d0c04b6a996a35ca96a79ddd8984fa578f35dae7764a8b4376a89a681c4029`.

### First-build waterfront work

The benchmark now has an interleaved comparison mode against actual Git
revisions. It uses the same v7 Ribeira L0 terrain, roads, areas and merge
workload as the guard. Each warm-up and timed build uses a freshly decoded
tile and new options. Archive loading, decoding and regional preparation
run outside the measured intervals. One Node process, one build at a
time, `--v8-pool-size=1`, 60 interleaved batches of eight builds per
revision. CPU percentiles are on per-build batch averages because Windows
reports thread CPU in discrete increments.

Initial comparison, Node 24.19.0 on Windows under shared load. Numbers
are milliseconds per build. HEAD was `c2d8561`.

| Revision | Wall p50 | Wall p95 | CPU batch p50 | CPU batch p95 | Mean CPU |
|---|---:|---:|---:|---:|---:|
| Before W209 (`7546708^`) | 21.849 | 38.014 | 23.500 | 27.500 | 24.240 |
| W209 (`7546708`) | 23.520 | 43.099 | 25.375 | 29.375 | 25.652 |
| HEAD | 23.633 | 40.963 | 25.375 | 29.375 | 25.838 |
| W181 guard reference (`a7d71b8`) | 21.787 | 41.166 | 25.375 | 27.375 | 24.325 |

HEAD costs 8.2% more in median wall time and 6.6% more in pooled CPU
than the pre-W209 revision. Across five groups of twelve interleaved
batches, the wall medians ranged from 20.99 to 22.98 ms before W209
and 21.38 to 24.51 ms at HEAD. The ranges overlap and the pooled figure
shows a sustained increase. In separate `--cpu-prof` runs of 260
fresh builds per revision, the profiler attributed 0.57 ms per build
to pool planning at HEAD. Deck planning was 0.29 and 0.34 ms. GC samples
rose from 3.36 to 4.21 ms per build. These profile samples include warm-up
and are used for attribution. The interleaved figures measure the cost.

The pool roof broad phase now scans bounds without allocating candidate
tuples for every building. An isolated pool appends its faces to the
existing shore buffer and preserves the shore prefix, growing the buffer
only when needed. The terrain emitter avoids pool metadata lookups for
that prefix. Area drape reuses the plan's patch intervals and records
whether it has derived their supports in a byte array. It also retains
one bounded, reusable scratch workspace per worker. These changes
target the first-build work in `pool-terraces.js`, `terrain-breaks.js`,
`terrain.js` and `areas.js`. The latter also carries the paving
border attribute.

The revised guard interleaves and reverses the warm-up order, then
builds 66 matched batches of six per variant. It takes the median of
11 wall-median ratios across short six-pair groups, with pooled thread
CPU as corroboration. It keeps the W181 pin, wall ratio limit of 1.055
and CPU floor of 1.02. The group interquartile range stays in the test
diagnostic. Grouping limits the influence of load changes between
variants and the fixed sample count removes the old early exit, which
accepted a +6% injection at a measured wall ratio of 0.978 in one
120-build trial.

`measureWaterfrontBudget(reference, candidate, slowdown = 0)` returns a
promise resolving to `{ wallRatio, cpuRatio, wallRatioQuartiles, builds,
addedWallPercent, referenceStats, candidateStats }`. Each job supplies
`freshTile()` and `run(tile)`. The stats contain `wallP50`, `wallP95`,
`cpuP50` and `cpuP95` in milliseconds per build. The optional slowdown
is a fraction used by the local injection probe.

The test below used the same workspace build on both sides, with Windows
desktop load shared across the four runs. The global ratio is the
ratio of the same run's two overall wall-time medians. Both +6% delays
were confined to the candidate build interval and consumed 6.00% of
the candidate wall time before injection.

| Injection | Global wall ratio | Paired wall ratio | Paired IQR | CPU ratio | Guard |
|---|---:|---:|---:|---:|---|
| 0% | 0.956 | 0.971 | 0.919–1.025 | 0.962 | Pass |
| 6% | 1.026 | 1.066 | 0.910–1.153 | 1.039 | Reject |
| 0% | 1.014 | 1.005 | 0.948–1.044 | 1.005 | Pass |
| 6% | 1.148 | 1.138 | 1.119–1.210 | 1.121 | Reject |

### Ground suite

The serial Ground run took 141.85 s and recorded 238 passes, four
failure entries and zero skips. The four entries are the W181 guard
subtests at Ribeira, Cais do Sodré and Aveiro and their parent. All
paving, pool, mixed-tile byte parity and geometry digest tests passed.
The dense L0 budget passed at a 27.50 ms CPU batch p95 and the Ribeira
allocation guard passed with 18,074,184 sampled heap bytes per build
across 45 builds. The existing native ANGLE material fixture linked and
passed its readbacks on RTX 5080 D3D11. The Comércio filtering test
checks the per-axis cutoff in the CPU reference. Integrated image
comparisons are pending.

| Site | Candidate wall p50/p95 (ms) | Candidate CPU p50/p95 (ms) | Paired wall ratio | CPU ratio | Guard |
|---|---:|---:|---:|---:|---|
| Ribeira | 24.76 / 45.01 | 23.50 / 36.33 | 1.083 | 1.065 | Reject |
| Ribeira das Naus | 17.37 / 28.17 | 18.33 / 26.00 | 1.048 | 1.017 | Pass |
| Cais do Sodré | 20.67 / 36.03 | 20.83 / 28.67 | 1.145 | 1.094 | Reject |
| Gaia | 7.79 / 17.65 | 10.33 / 13.00 | 0.974 | 0.970 | Pass |
| Aveiro | 19.88 / 38.20 | 20.83 / 31.17 | 1.059 | 1.121 | Reject |

### Repository suite

The 275-entry serial run took 1,465.78 s and recorded 2,521 passes, seven
failure entries and two skips for unavailable raw Copernicus TIFFs.
Ribeira passed the relative limit by 0.005 in this run. Its spread
between runs leaves the first-build margin unconfirmed.

| Site | Candidate wall p50/p95 (ms) | Candidate CPU p50/p95 (ms) | Paired wall ratio | CPU ratio | Guard |
|---|---:|---:|---:|---:|---|
| Ribeira | 33.05 / 62.66 | 33.83 / 41.67 | 1.050 | 1.058 | Pass |
| Ribeira das Naus | 30.53 / 58.63 | 28.67 / 39.00 | 1.031 | 1.038 | Pass |
| Cais do Sodré | 32.51 / 57.39 | 33.83 / 44.17 | 1.096 | 1.096 | Reject |
| Gaia | 12.18 / 25.56 | 13.00 / 15.67 | 0.957 | 0.996 | Pass |
| Aveiro | 26.27 / 43.82 | 26.00 / 36.50 | 1.029 | 0.982 | Pass |

Failure entries:

- The Cais do Sodré timing subtest and its parent. The assertion was
  `Cais do Sodre: paired wall p50 ratio 1.096 exceeds 1.055 with CPU ratio 1.096 above 1.02`.
- `test/props/{island-fields,montado,rossio}.test.js` each encountered
  `SyntaxError: The requested module './canopy.js' does not provide an export named 'arrabidaCanopyHeight'`
  from the concurrent Landscape tree.
- `test/workers/measure-urban-infill.mjs` reported
  `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal`.
  `test/workers/measure-urban-pool.mjs` reported
  `AssertionError [ERR_ASSERTION]: 0/0/-94/-94`. Both failed comparisons
  against their baseline payloads. W218 also recorded these failures.

After the full run, the three Props files passed all 22 tests in 6.19 s
with the current Landscape exports. The full-suite result above records
the actual shared checkout state at the time of each test.

A separate interleaved comparison against the original W220 HEAD
(`c2d8561`) used 396 first builds per variant. The scope was the same
terrain, road, area and merge workload. The instrumentation also timed
the new distance writer on the candidate. Times are milliseconds per build.

| Site | HEAD wall p50/p95 | W220 wall p50/p95 | HEAD CPU p50/p95 | W220 CPU p50/p95 | Paired wall / CPU ratios | Border wall p50/p95 |
|---|---:|---:|---:|---:|---:|---:|
| Ribeira | 24.03 / 42.47 | 24.14 / 43.47 | 26.00 / 33.83 | 26.00 / 33.83 | 1.050 / 0.991 | 0.00 / 0.00 |
| Cais do Sodré | 21.80 / 35.92 | 22.47 / 36.22 | 23.50 / 28.67 | 23.50 / 31.33 | 1.026 / 1.051 | 0.95 / 1.22 |

The local changes partly recover pool-planning allocations. The Ribeira
first-build wall measurements still depend on run conditions. The Cais
border work is measurable and its cumulative cost relative to W181
still exceeds the guard in the repository run.

```powershell
node --v8-pool-size=1 client/ground/benchmark-waterfront.mjs --first-build '7546708^' 7546708 HEAD a7d71b8 workspace
node --v8-pool-size=1 --cpu-prof --cpu-prof-dir=logs client/ground/benchmark-waterfront.mjs --profile-first-build HEAD
node --v8-pool-size=1 --test --test-concurrency=1 'test/ground/*.js'
$entries = @(rg --files test -g '*.js' -g '*.mjs' -g '*.cjs') + @(rg --files client pipeline shared tools server -g '*.test.js' -g '*.test.mjs' -g '*.test.cjs')
node --v8-pool-size=1 --test --test-concurrency=1 @entries
```

### Integration requests

Capture High at 1280 × 720, DPR 1 and 67° vertical FOV with v10 tiles.
All listed heights are metres above sea level. The overview, grazing and
eye cameras check the same plate and monument from different angles.
Comércio is the largest audited square. The final camera checks the next
largest named square and its pale paved paths.

```json
[
  {"name":"comercio-eye","lat":38.7080,"lon":-9.1365,"h":4.74,"yaw":0,"pitch":-0.18,"time":17,"wait":45,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"comercio-60m-cais","lat":38.70836,"lon":-9.13673,"h":60,"yaw":-2.88,"pitch":-0.58,"time":17,"wait":45,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"comercio-grazing","lat":38.7073,"lon":-9.13730,"h":8.85,"yaw":-1.6,"pitch":-0.055,"time":17,"wait":45,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"},
  {"name":"rossio-eye","lat":38.7139,"lon":-9.1394,"h":11.6,"yaw":0,"pitch":-0.35,"time":12,"wait":40,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"afonso-de-albuquerque-audit","lat":38.69647,"lon":-9.20040,"h":52,"yaw":0,"pitch":-0.81,"time":17,"wait":40,"mode":"fly","date":"2026-05-15","weather":"clear_nortada"}
]
```

### Enum requests

None.

## W220 round 2

The paired CPU profile used 52 alternating eight-build batches at Ribeira.
Each build received a fresh decoded tile. The Inspector sampled every 250 µs
after warm-up and excluded tile decode from the profile windows. HEAD moved
wall p50 from 25.266 to 27.073 ms against `7546708^` within that run.

| Self-time location | `7546708^` ms/build | HEAD ms/build | Delta |
|---|---:|---:|---:|
| `mergeTileMeshes`, its group callback, `concatenate`, and `layout` | 0.064 | 0.689 | +0.625 |
| `addPoolCuts`, `poolTerraces`, `lowerFacets`, `addDryPoolVertex`, and the other pool functions | 0.000 | 0.330 | +0.330 |
| `ShoreRefiner.height`, `bankAt`, `direct`, `anchorHeight`, and `landCap` | 0.965 | 1.100 | +0.135 |
| Deck functions | 0.177 | 0.196 | +0.019 |
| V8 garbage collector | 3.050 | 3.477 | +0.427 |
| Total shown | | | +1.536 |

The listed self-time changes account for about 85% of the observed 1.807 ms
wall p50 increase. The GC row measures V8 time separately from JavaScript
self time. The merge callback combines the additional kerb geometry emitted
by the pool walls. A separate Cais do Sodré profile measured 1.038 ms/build
in the round 1 `writePavingBorder` function.

The build now reuses mesh, area drape and road-light workspaces. Meshes keep
their own exact-length buffers. Pool planning skips tiles without a pool,
filters roof candidates by their ring extents and bounds basin height queries
to the changed cells. Deck matching rejects probes outside the surveyed-quay
envelope. A reusable spatial index provides metre distances for each bordered
plaza once, and the distance writer keeps the existing tile-seam rules.

The four-way timing run used 24 batches of eight first builds per revision and
site. The candidate and the round 1 paving payloads have identical digests at
the three controls. The nine full and non-road digests with packed collision
also pass. Times are milliseconds per build. Each paired ratio compares the
candidate with the revision on the same row.

| Site | Revision | Wall p50 / p95 | CPU batch p50 / p95 | Mean CPU | Paired candidate/reference wall |
|---|---|---:|---:|---:|---:|
| Ribeira | `7546708^` | 25.519 / 52.002 | 27.375 / 31.250 | 27.047 | 1.004 |
| Ribeira | `a7d71b8` | 24.510 / 71.817 | 25.375 / 39.125 | 26.839 | 1.083 |
| Ribeira | HEAD | 26.367 / 52.945 | 27.375 / 37.125 | 28.552 | 0.961 |
| Ribeira | Round 2 | 25.244 / 51.921 | 27.375 / 37.000 | 28.156 | |
| Ribeira das Naus | `7546708^` | 21.274 / 44.101 | 21.500 / 31.250 | 23.094 | 0.979 |
| Ribeira das Naus | `a7d71b8` | 20.303 / 43.986 | 21.500 / 29.375 | 22.063 | 1.023 |
| Ribeira das Naus | HEAD | 20.323 / 55.497 | 21.500 / 29.375 | 22.771 | 1.031 |
| Ribeira das Naus | Round 2 | 21.449 / 56.781 | 21.500 / 31.250 | 23.302 | |
| Cais do Sodré | `7546708^` | 22.067 / 51.858 | 21.500 / 31.250 | 24.167 | 1.017 |
| Cais do Sodré | `a7d71b8` | 22.097 / 39.991 | 23.500 / 29.250 | 23.292 | 1.016 |
| Cais do Sodré | HEAD | 21.782 / 41.715 | 23.375 / 29.375 | 23.500 | 1.004 |
| Cais do Sodré | Round 2 | 23.357 / 49.130 | 23.375 / 35.125 | 25.068 | |

Each isolated guard run used 396 first builds per variant and site against
W181. All three commands passed all five sites. Each table entry gives the
paired wall p50 ratio and the pooled thread CPU ratio.

| Site | Run 1 wall / CPU | Run 2 wall / CPU | Run 3 wall / CPU |
|---|---:|---:|---:|
| Ribeira | 1.041 / 1.054 | 1.013 / 1.032 | 1.015 / 1.015 |
| Ribeira das Naus | 1.033 / 1.047 | 1.043 / 1.053 | 1.045 / 1.042 |
| Cais do Sodré | 1.017 / 1.053 | 1.025 / 1.026 | 1.029 / 1.040 |
| Gaia | 0.939 / 0.956 | 0.959 / 1.008 | 0.953 / 0.964 |
| Aveiro | 0.994 / 0.988 | 1.000 / 0.996 | 1.014 / 1.011 |

The 1.040 margin varies across runs, particularly at Ribeira in the four-way
benchmark and at Ribeira das Naus in the isolated guard. Both same-code control
repeats accepted the unmodified builds. They also accepted the 6.00% injected
delay with wall and CPU ratios of 1.049 / 1.048 and 1.038 / 1.073. This is a
measured false negative at the injection threshold under those run conditions.

With `PORTUGAL_WATERFRONT_SLOWDOWN=6`, the W181 comparison rejected all
three target sites. Gaia and Aveiro passed. The command recorded two passes
and four failures, including the parent entry for the three intended failures.

| Site | Paired wall p50 ratio | Pooled CPU ratio | Guard |
|---|---:|---:|---|
| Ribeira | 1.057 | 1.105 | Reject |
| Ribeira das Naus | 1.074 | 1.074 | Reject |
| Cais do Sodré | 1.126 | 1.114 | Reject |
| Gaia | 1.030 | 1.030 | Pass |
| Aveiro | 1.051 | 1.057 | Pass |

A second Ribeira profile ran before the street-table follow-up with 18 batches per revision.
The paired wall ratios against `7546708^` were 1.057 at HEAD and 0.991 for
round 2. Pool functions still accounted for 0.234 ms/build in the candidate.
`poolTerraces` accounted for 0.049, `mayCoverPool` for 0.042, `addPoolCuts` for
0.039, `lowerFacets` for 0.034 and `addDryPoolVertex` for 0.023 ms/build.
Mesh merge self time was 0.608 ms/build compared with 0.060 before W209, and
the required merged payload still includes the pool wall buffers. Mesh writer
self time fell from 1.761 at HEAD to 1.289 ms/build and V8 GC fell from 3.369
to 2.896 ms/build. A Cais do Sodré profile measured 0.920 ms/build in the
optimised border writer before the follow-up simplified segment projection.

### Serial suites before the street-table follow-up

Both suites ran from an isolated copy of `8f76b2f` with the W220 files.
The Ground suite recorded 239 passes and three failures in 111.94 s.
The repository command recorded 2,422 passes, four failures and two skips
in 639.22 s. Each suite counted the waterfront parent among its failures.
Every other reported failure was a waterfront timing assertion.

| Site | Ground wall / CPU | Repository wall / CPU |
|---|---:|---:|
| Ribeira | 1.068 / 1.060 | 1.088 / 1.062 |
| Ribeira das Naus | 1.052 / 1.065 | 1.066 / 1.056 |
| Cais do Sodré | 1.062 / 1.055 | 1.091 / 1.051 |
| Gaia | 0.935 / 0.966 | 0.990 / 1.023 |
| Aveiro | 1.007 / 1.025 | 1.005 / 1.012 |

### Street-table follow-up

The follow-up reuses the carriageway and sidewalk strip tables, road points
and cross-sections, and the per-road paving-height buffer. Disjoint pool cuts
append to the existing patch map. The original shore sampler still uses only
its original faces. The border loop skips projection division at segment
endpoints. The nine full and non-road payload digests still match.

The four-way measurement used 18 eight-build batches per revision and site
after the follow-up. The p50/p95 times and pooled mean CPU use milliseconds
per first build. Paired ratios compare the follow-up with the reference.

| Site | Reference | Ref wall p50 / p95 | Follow-up wall p50 / p95 | Ref → follow-up mean CPU | Paired wall |
|---|---|---:|---:|---:|---:|
| Ribeira | `7546708^` | 18.042 / 29.304 | 18.612 / 35.300 | 20.188 → 20.514 | 1.039 |
| Ribeira | `a7d71b8` | 17.999 / 29.710 | 18.612 / 35.300 | 19.958 → 20.514 | 1.043 |
| Ribeira | HEAD | 19.513 / 35.096 | 18.612 / 35.300 | 21.049 → 20.514 | 0.968 |
| Ribeira das Naus | `7546708^` | 19.081 / 30.510 | 18.547 / 34.155 | 20.507 → 20.743 | 0.989 |
| Ribeira das Naus | `a7d71b8` | 18.686 / 31.498 | 18.547 / 34.155 | 20.396 → 20.743 | 1.032 |
| Ribeira das Naus | HEAD | 18.908 / 30.036 | 18.547 / 34.155 | 20.486 → 20.743 | 1.015 |
| Cais do Sodré | `7546708^` | 19.318 / 30.849 | 19.149 / 27.100 | 20.396 → 20.181 | 0.999 |
| Cais do Sodré | `a7d71b8` | 18.377 / 27.276 | 19.149 / 27.100 | 19.417 → 20.181 | 1.003 |
| Cais do Sodré | HEAD | 19.207 / 29.875 | 19.149 / 27.100 | 21.056 → 20.181 | 0.996 |

| Site | Follow-up isolated run 1 wall / CPU | Run 2 wall / CPU | Run 3 wall / CPU | +6% against W181 wall / CPU |
|---|---:|---:|---:|---:|
| Ribeira | 1.002 / 1.034 | 0.990 / 0.998 | 1.033 / 1.045 | 1.088 / 1.069 |
| Ribeira das Naus | 1.054 / 1.060 | 1.012 / 1.011 | 1.039 / 1.023 | 1.067 / 1.105 |
| Cais do Sodré | 1.039 / 1.036 | 1.019 / 1.032 | 1.057 / 1.055 | 1.053 / 1.077 |
| Gaia | 0.902 / 0.919 | 0.938 / 0.967 | 0.960 / 0.963 | 0.992 / 0.964 |
| Aveiro | 0.995 / 1.014 | 0.994 / 0.977 | 0.987 / 0.985 | 1.010 / 1.029 |

The first two isolated runs passed. The third rejected Cais do Sodré at
1.057 wall and 1.055 CPU. The final injected comparison rejected Ribeira and
Ribeira das Naus. Cais do Sodré passed that injected comparison at 1.053 wall.
The first Ground suite after the follow-up passed all five waterfront timing
checks and failed with one V8 process error. `test/ground/inland-shore.test.js`
reported `FATAL ERROR: NewSpace::EnsureCurrentCapacity Allocation failed - JavaScript heap out of memory`.
All 18 tests in that file passed when run again in isolation.

The next Ground run passed all 242 tests in 105.36 s, with no skips. All
non-documentation W220 files in the clean test copy were checked against
the working tree with SHA-256 before the repository run.

The repository command on the follow-up recorded 2,425 passes, one failure
and two skips in 624.91 s. The raw Copernicus test fixtures were unavailable.
All five W181 checks passed. The one failure was `RangeError: Array buffer
allocation failed` in `test/workers/urban-pool.test.js` at the Santarém
24-order payload check.

The isolated repeat reproduced the failure. The original source at `8f76b2f`
passed all three sites. Comparing mesh digests before Node formatted the full
payload diff identified non-finite road heights in the first Santarém order.
Reused polyline sections carried `canDrape` and `canDrapeFromPrevious` from the
previous road into lane-junction fitting. Resetting both fields restored the
exact cold and pooled payloads. The original test then passed all three sites
with the fix in place.

| Site | Ground paired wall / CPU | Repository paired wall / CPU |
|---|---:|---:|
| Ribeira | 1.006 / 1.007 | 1.025 / 1.041 |
| Ribeira das Naus | 1.044 / 1.068 | 1.037 / 1.028 |
| Cais do Sodré | 1.024 / 1.021 | 0.999 / 1.056 |
| Gaia | 0.939 / 0.902 | 0.919 / 0.913 |
| Aveiro | 0.992 / 1.008 | 0.981 / 1.006 |

The final Ribeira profile used 16 eight-build batches per variant and placed
the remaining pool self time at 0.113 ms/build. `poolTerraces` accounted for
0.029, `mayCoverPool` for 0.026, `lowerFacets` for 0.017, `addDryPoolVertex`
for 0.013, `clipToTriangle` for 0.008 and `addPoolCuts` for 0.004 ms/build.
The merge path measured 0.462 ms/build against 0.060 before W209, including
0.226 in the group callback, 0.173 in `mergeTileMeshes`, 0.038 in
`concatenate` and 0.025 in `layout`. The mesh writer and GC rows fell from
1.562 and 2.151 ms/build to 1.076 and 1.478 ms/build respectively in that pair.

### Recheck after resetting the lane flags

All three `urban-pool.test.js` controls passed the original 24-order test
in 22.39 s. The four-way timing run used 12 batches of eight first builds
at each site. All three paired ratios against W181 were below 1.040.

| Site | Wall p50 / p95 (ms) | CPU batch p50 / p95 (ms) | vs `7546708^` | vs `a7d71b8` | vs HEAD |
|---|---:|---:|---:|---:|---:|
| Ribeira | 18.509 / 37.339 | 19.500 / 25.375 | 0.975 | 0.996 | 0.909 |
| Ribeira das Naus | 15.836 / 25.082 | 15.625 / 21.500 | 0.990 | 1.023 | 0.988 |
| Cais do Sodré | 16.724 / 27.451 | 17.625 / 21.500 | 0.996 | 0.972 | 0.960 |

All three isolated W181 runs passed after the lane fix. The Ribeira run at
1.041 passed the 1.055 guard and exceeded the requested 1.040 margin by 0.001.

| Site | Run 1 wall / CPU | Run 2 wall / CPU | Run 3 wall / CPU |
|---|---:|---:|---:|
| Ribeira | 1.011 / 1.023 | 1.041 / 1.033 | 1.009 / 1.000 |
| Ribeira das Naus | 1.024 / 1.025 | 1.033 / 1.029 | 1.029 / 1.052 |
| Cais do Sodré | 1.017 / 1.057 | 0.993 / 1.002 | 1.038 / 1.055 |
| Gaia | 0.941 / 0.909 | 0.928 / 0.900 | 0.942 / 0.952 |
| Aveiro | 0.974 / 0.960 | 0.941 / 0.946 | 1.002 / 0.990 |

With a measured 6.00% wall injection on the corrected code, the unchanged
guard rejected Ribeira at 1.073 wall and 1.070 CPU, Ribeira das Naus at
1.065 and 1.097, Cais do Sodré at 1.073 and 1.092, and Aveiro at 1.066
and 1.047. Gaia passed at 1.000 and 1.047. The injected command therefore
reported one pass and five failures, including the parent entry.

The Ground suite with the lane fix passed 242 of 242 tests in 104.32 s.
The paired wall and CPU ratios were 1.017 / 1.038 at Ribeira, 1.001 / 1.011
at Ribeira das Naus, 0.990 / 1.030 at Cais do Sodré, 0.930 / 0.931 at Gaia,
and 1.006 / 0.996 at Aveiro.

The repository command completed in 635.20 s with 2,424 passes, two failures
and two skips. The Santarém 24-order test passed. The two skips were for raw
Copernicus TIFFs. The only failing assertion was at Cais do Sodré and its
parent counted as the second failure entry.

| Site | Candidate wall p50 / p95 (ms) | Candidate CPU batch p50 / p95 (ms) | Paired wall / CPU |
|---|---:|---:|---:|
| Ribeira | 19.45 / 33.12 | 20.83 / 26.17 | 1.050 / 1.066 |
| Ribeira das Naus | 17.13 / 27.65 | 18.17 / 23.50 | 1.031 / 1.018 |
| Cais do Sodré | 18.86 / 30.99 | 18.33 / 26.00 | 1.074 / 1.021 |
| Gaia | 7.40 / 12.88 | 7.83 / 10.50 | 0.915 / 0.925 |
| Aveiro | 17.41 / 31.43 | 18.17 / 23.50 | 1.015 / 1.034 |

```text
Cais do Sodre: paired wall p50 ratio 1.074 exceeds 1.055 with CPU ratio 1.021 above 1.02
```

```powershell
node --v8-pool-size=1 client/ground/benchmark-waterfront.mjs --profile-paired --site=Ribeira --batches=52 '7546708^' HEAD
node --v8-pool-size=1 client/ground/benchmark-waterfront.mjs --first-build --batches=12 '7546708^' a7d71b8 HEAD workspace
node --v8-pool-size=1 client/ground/benchmark-waterfront.mjs --check-injection --site=Ribeira
node --test --test-concurrency=1 --test-name-pattern='30 ms L0 budget' test/ground/waterfront.test.js
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

## Wave 30 (W226)

### Frontage finish

The W175 raster already traces short, ground-level street-to-footprint rays.
Successful rays now retain their two endpoints as underpaint margins and their
interior as frontage evidence. The L0 worker packs the town subset at the
native landcover resolution in an optional, north-first strip below the
settled-ground weights. R carries coverage, G selects granite and B selects
basalt. Pale calçada uses coverage alone. Mapped areas, wet cells and unrelated
landcover keep their existing treatment. The render-only bitmap still accepts
the previous square and settled-atlas layouts.

The town gate uses the existing mainland historic catchments, island town
polygons, audited city and town ranks, and nearby mapped city walls. A mapped
town in the lowest audited rank also qualifies near its label when the tile
supports it with at least 24 mapped footprints. With no label, built-up cover
or a 240 m neighbourhood with both street and footprint coverage supplies
evidence. The compact test uses 22% footprint coverage and 6% street coverage.
The open-block test uses 6% and 7%, respectively, with at least 24 footprints
on the tile. The sparse, low-rank Glória control and labelled hamlets retain
their compacted-earth weights outside the historic catchments.

At the join, the terrain finish overlaps the existing raised or draped
sidewalk and runs into the mapped footprint. It uses the paving shader's cube
phase, filtered joints and granite or basalt palette. The physical geometry
still comes from the existing sidewalk and kerb emitter. This adds zero meshes,
draw calls, collider changes or kerb faces. Named square patterns still come
from their mapped polygons. Raster interpolation gives an approximate
frontage outline, especially around narrow diagonal gaps and where an
adjacent tile owns the first façade.

A street-adjacent urban sample without frontage evidence takes the open-lot
finish. The 64² settled weights remain coarse. A metre-scale perturbation
breaks up transitions at eye height while fixing their fully settled and
fully open endpoints. Gravel, weed patches and worn ground use the blade,
crumb and mineral channels in W205's existing detail texture, with explicit
gradients and a distance fade. Ground still has one terrain shader family
with its pre-existing painted and unpainted modes. The patched painted
fragment program uses 16 texture units, unpainted uses 15, and every other
Ground fragment program uses at most 11. The tests count declarations in
both stages, including shadow arrays and Three's material maps.

### Interfaces and repeatability

```js
settledSurface(tile, grid, size)
  // -> { cover, mask, paving?: { side, pixels: Uint8ClampedArray } } | undefined
settledSurfaceMask(tile, grid, size) // -> Uint8ClampedArray | undefined
paintGroundTexture(tile, size = 512) // -> ImageBitmap, north-first
createTerrainMaterial(ctx, bitmap) // -> THREE.MeshStandardMaterial
```

The optional field uses 64 KiB of RGBA8 cells at L0. A 512 px bitmap gains
128 rows (256 KiB before mipmaps) on tiles with detected town frontage.
The bitmap and its original sampler carry both masks. The terrain material
selects the strip via a scalar uniform. Standalone previews without
Landscape use the filtered terrain grain and the shared paving functions.
The paving phase uses the live zone origin plus the tile's model translation.
The source keeps the original five-argument GLSL chunk for archived material
replays, including the neutral-snow regression.

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
node test/ground/town-frontage-angle.mjs 9bd21f8
node test/ground/town-frontage-angle.mjs 9bd21f8 --cpu
node test/ground/town-frontage-angle.mjs --cameras
```

Use the v10 tiles with the 1280 × 720 High preset and 67° vertical FOV.
The Node/ANGLE replay projects the production L0 terrain shader with road,
area and mapped-building depth occlusion. It uses the survey bearings and
an eye offset of 1.7 m for poses without a height. The controls retain their
published heights. The replay measures the sum of compacted-earth material
weight divided by all frame pixels below the geometric horizon. Mesh pixels
and sky make zero contribution. Grain energy is the squared luma residual
against two horizontal samples about 0.12 m away, on depth-consistent terrain
between 2 and 15 m. The replay uses the same base raster inputs and geometry
in both variants. It excludes Canvas vector underpainting, live vegetation,
traffic, landmark meshes, post-processing and atmospheric light.

### Measurements

V10 street survey at 11:00 on 21 June 2026 in Clear Nortada, before at
`9bd21f8` and after in the workspace. Earth values are percentages of the
frame below the horizon, weighted by the compacted-earth contribution.
The terrain replay counts only pixels visible after the depth prepass.

| Survey pose | Earth weight before → after (%) | Ground luma energy before → after | Detail samples after |
|---|---:|---:|---:|
| Miranda do Douro | 0.000 → 0.000 | — | 0 |
| Bragança Cidadela | 6.249 → 4.917 | 0.609 → 14.988 | 18,974 |
| Chaves | 0.136 → 0.000 | 0.357 → 0.357 | 46,074 |
| Montalegre | 7.043 → 0.139 | 0.699 → 25.278 | 37,102 |
| Vinhais | 2.125 → 0.000 | 0.928 → 48.915 | 20,391 |
| Mogadouro | 0.000 → 0.000 | 0.748 → 17.079 | 33,128 |
| Serpa | 0.000 → 0.000 | — | 0 |
| Mértola | 0.000 → 0.000 | 0.596 → 0.477 | 37,465 |
| Moura | <0.001 → <0.001 | 0.923 → 0.017 | 35,811 |
| Castelo de Vide | 0.000 → 0.000 | 0.958 → 0.004 | 12,618 |
| Marvão | <0.001 → <0.001 | 0.837 → 0.006 | 37,192 |
| Barrancos | 7.381 → 0.000 | 0.540 → 0.000 | 25,116 |
| Alcoutim | 1.531 → 0.101 | 0.585 → 0.315 | 13,332 |
| Vila Viçosa | 7.164 → 0.000 | 0.983 → 46.066 | 64,745 |

Bragança still has 5.935% of pixels with more than half compacted-earth
weight, down from 7.289%. It is below 5% by weighted coverage. The Glória
rural control remains at 8.077% weighted earth. The Rossio and Comércio
controls are covered by explicit meshes in this replay and contribute no
terrain samples. The nine existing geometry digests, including Rossio,
passed in the repository run. Filtered plain paving can reduce the
measured high-frequency energy. The Chaves bank showed no increase at
2–15 m, and the dense city-core gate remains in effect there. Miranda
and Serpa yielded no depth-consistent terrain samples in that band.

Paired thread CPU means under desktop load, in milliseconds per first
build, including terrain, roads, areas and the Ground bitmap's CPU
raster. The two sides use separate fresh decoded buffers, gap-free
alternation and 84 builds per variant. The test canvas stages the bitmap;
native Canvas drawing and bitmap transfer are outside these times.

| V10 tile | Before → after CPU ms | Ratio |
|---|---:|---:|
| Chaves | 32.01 → 33.27 | 1.039 |
| Castelo de Vide | 21.95 → 21.19 | 0.965 |
| Glória | 17.11 → 16.75 | 0.979 |
| Ribeira | 34.98 → 36.64 | 1.048 |
| Cais do Sodré | 30.13 → 31.43 | 1.043 |
| Aveiro | 29.45 → 29.18 | 0.991 |

On the RTX 5080 with ANGLE/D3D11, Castelo de Vide's 720p terrain replay
measured 0.010/0.011 ms p50/p95 before and 0.059/0.059 ms after.
The difference between p95s is +0.048 ms, with a paired-delta p95 of
+0.050 ms over 24 alternating pairs. A run overlapping a native snow
test reached +0.207 ms paired p95 under shared GPU load. The isolated
replay is the budget comparison.

### Validation

The final serial Ground run passed 247 of 247 checks in 139.12 s on
Node 24.19.0. It includes the nine geometry hashes, the W220 paving
fixtures, all five waterfront comparisons, atlas layout, regional
style selection, sidewalk overlap, the live floating origin, and
the 16-unit sampler guard. The separate waterfront run also passed.

| V7 waterfront tile | Final Ground wall ratio vs W181 | CPU ratio | Candidate CPU batch p95, ms |
|---|---:|---:|---:|
| Ribeira | 1.043 | 1.031 | 34.00 |
| Ribeira das Naus | 1.050 | 1.034 | 28.67 |
| Cais do Sodré | 1.001 | 1.005 | 28.67 |
| Gaia | 0.936 | 0.933 | 13.00 |
| Aveiro | 1.000 | 1.016 | 28.67 |

The one repository-wide run completed in 781.34 s with 2,453 passes,
four failures and two skips. The skips cover missing raw Copernicus
TIFFs. The failures were:

- Velas's decoded-landcover equality check. Calling Ocean's
  `marineLandcover(tile)` alone reproduced four modified cells in
  each of v5–v8 at the time. The final Ground run passed Velas.
- Cais do Sodré and the parent waterfront test.
  `Cais do Sodre: paired wall p50 ratio 1.057 exceeds 1.055 with CPU ratio 1.067 above 1.02`.
  The isolated and final Ground comparisons passed.
- Landscape's neutral-snow replay initially failed compilation of its
  archived baseline with `'lsDetailEnabled' : undeclared identifier`
  and `'groundSettledSurface' : no matching overloaded function found`.
  The restored original GLSL chunk fixed compilation. The follow-up
  linked both programs and reached its summer byte-equality assertion,
  where the large Buffer diff reported `RangeError: Array buffer allocation failed`.
  A bounded comparison measured exactly 17,050 differing float components,
  with maximum difference 2.98e-8. Loading the pre-W226 Ground material
  from `9bd21f8` with the same shared dependencies reproduced the exact
  count and maximum. The repository-wide run was kept to one pass.

### Round 2 — neutral snow readback

At `59a70ad`, the native snow replay passed on clean HEAD. With only
W226 over that revision, ANGLE linked both programs and produced the
readbacks. A bounded diagnostic reached the summer buffer equality
and found 17,050 differing float components, with a maximum absolute
delta of 2.98e-8. Node 24.19.0's assertion formatter inspects both
14,745,600-byte buffers and keeps a copy of the Myers diff state at
each edit depth. That failure report accounts for the large allocations.
The 2 × 2 bitmap does not have atlas rows. The regression came from
emitting the atlas shader even when its uniforms disabled settled ground.

The plain shader now excludes the settled, frontage and paving-frame
code. Terrain with a settled atlas uses a distinct program cache key
and retains the round 1 shader source, both with and without frontage
rows. That gives three standard programs across bare, colour-only and
atlas terrain. The atlas still uses the existing colour sampler.
The original snow test passed with exact summer and lowland readbacks
on ANGLE/D3D11. The tests used a temporary checkout of the same HEAD
and the architect's tile data because the sibling worktree was read-only
from the sandbox.

The final serial Ground run passed all 247 checks, including the five
waterfront comparisons and the 16-unit sampler guard. The single
full-suite run recorded 2,456 passes, two failures and two skips. The
skips cover missing Copernicus TIFFs. The two byte-equality
failures in the landmark surveys came from Git's CRLF conversion in the
temporary checkout. Both passed in isolation after the fixture files
were restored to the exact HEAD bytes in that checkout.

### Integrated replay

Capture these v10 views at High and DPR 1. Heights are metres above sea
level. The `--cameras` option prints all 14 survey poses and the three
controls.

```json
[
  {"name":"castelo-de-vide-eye","lat":39.416022,"lon":-7.455811,"h":574.823,"yaw":-1.201,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"marvao-eye","lat":39.393967,"lon":-7.376857,"h":825.110,"yaw":0.647,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"chaves-eye","lat":41.740322,"lon":-7.469544,"h":364.352,"yaw":0.816,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"moura-eye","lat":38.140397,"lon":-7.450468,"h":183.622,"yaw":3.138,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"vinhais-eye","lat":41.83503,"lon":-7.002516,"h":681.611,"yaw":0.074,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"montalegre-eye","lat":41.823474,"lon":-7.791655,"h":999.500,"yaw":-2.947,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":70,"mode":"fly"},
  {"name":"rossio-eye","lat":38.7139,"lon":-9.1394,"h":11.6,"yaw":0,"pitch":-0.35,"time":12,"date":"2026-06-21","weather":"clear_nortada","wait":40,"mode":"fly"},
  {"name":"comercio-eye","lat":38.7080,"lon":-9.1365,"h":4.74,"yaw":0,"pitch":-0.18,"time":17,"date":"2026-05-15","weather":"clear_nortada","wait":45,"mode":"fly"},
  {"name":"gloria-yard-eye","lat":39.04412679624603,"lon":-8.640361722769628,"h":69.0285979690768,"yaw":1.7796998566458355,"pitch":-0.16,"time":11,"date":"2026-06-21","weather":"clear_nortada","wait":60,"mode":"fly"}
]
```

### Integration requests

Replay the nine cameras above to check the pavement boundary at the
physical kerb, the flat-light cases and the existing Rossio and Comércio
patterns. The visual check is pending in the integrated client. The
projection replay gives a reproducible mask and albedo comparison for
that review.

### Enum requests

None.

## Wave 30 (W247)

### Promenade paving

The existing Mar Largo wavelength, amplitude, period and duty cycle now
drive a second, world-aligned style for mainland seafront paving. The
45-degree field stays in phase across ways and tile edges. Matching is
limited to the named routes in Cascais, Figueira da Foz, Póvoa de Varzim
and Nazaré. A clipped way or area must approach an indexed coast edge
or a mapped beach polygon within 60 m. Coarse coast geometry is the
fallback when the regional coast is unavailable. The test stays lazy
until a known name matches in its town. The v10 spellings include
`Avenida de 25 de Abril` and `Largo do Passeio Alegre`.

The Road builder applies the style to paved pedestrian ways or the
existing sidewalks of ordinary carriageways. The Area builder applies
it to named plazas or footway areas that pass the same check. Clipping,
kerbs, carriageway materials and geometry retain the existing paths.
The selection uses the minimum distance of the clipped feature. Where
the only nearby evidence is a beach, the beach polygon must be present
on the tile.

The public worker interfaces `buildRoads(tile, opts = {})` and
`buildAreas(tile, opts = {})` return `MeshBuffers[]`.
`seafrontPaving(tile)` in `seafront-paving.js` returns
`(feature) => boolean`, or `undefined` outside the four catchments.
It reads tile-local `feature.pts` or `feature.rings[0]`.
`PAVING_MOTIF.SEAFRONT_WAVES` and `PAVING_MOTIF.LIMESTONE_NOSING` are
Ground-local style bytes in the existing attribute.
Named square and ID lookups use indexes. `pavingName(name)` returns
the normalized OSM name and `calcadaPattern(feature, region, name?)`
accepts it to avoid normalizing the same name twice.

### Alfama stairs

Ground-level mapped stone stairs in the Alfama part of the shared
Alfama/Mouraria style use level calçada treads and 7.5 cm limestone
nosings, reduced on very short treads. The west and north limits
approximate the district around the Sé and Santa Luzia. Flights keep
the baked endpoints, grade breaks and corners and schedule a landing
every 11 risers in either direction, lengthening that tread by up to
0.75 m. Shorter or flatter segments keep their mapped constraints.
The plan restarts at a clipped way boundary or a sustained change in
grade direction. Terrain support raises the entire tread or landing
if needed, including its nosing. Adjacent supported tops determine the
riser faces. Existing light pools illuminate the finished surface.
Life uses the baked pedestrian lane profiles in Lisbon.

On ways at least 2 m wide, a 0.92 m iron handrail runs above the
centreline, with posts no more than 2.2 m apart. The audit's long Beco
da Cardosa flight is 1.80 m wide in v10. The full tile and the
width-threshold test cover the rail. Player footing follows the
terrain sampling used by the movement model. The Monte landmark mask and the
runway and stair subgrade paths in Madeira retain their earlier geometry.

### Azores palette

All three Azores zones choose basalt-dominant sidewalk and plaza calçada.
The existing geometric inlays at Portas da Cidade and Praça Velha keep
their shapes and take the pale limestone colour. Ordinary ribbons have
pale edging with a dark field. The PTT1 format, material list, shader
family and sampler counts stay the same.

### Geometry and shader measurements

`node test/ground/w247-audit.mjs` compares with pre-W247 revision
`e1d00f5` on v10, detail 1, High, 21 June at 15:00. Draw counts are
the number of merged Ground submissions per tile, measured in Node.

| Alfama scope | Triangles before → after | Draws before → after |
|---|---:|---:|
| Beco da Cardosa, OSM 179091828 | 312 → 452 | 1 → 1 |
| Roads on 0/0/-170/-207 | 29,761 → 32,539 | 6 → 6 |
| Terrain, roads and areas on 0/0/-170/-207 | 75,260 → 78,038 | 12 → 12 |

The same harness compiled and linked the before/after paving shaders
through native ANGLE (D3D11, RTX 5080) without a browser. These are dry
linear albedo samples at 37.73926, −25.66824, before lighting, filtered
to the mapped square footprint for the plaza and using a representative
1.6 m ribbon for the sidewalk. Dark uses linear luma below 0.28 and
pale uses luma above 0.48.

| Ponta Delgada probe | Pixel samples | Mean luma before → after | Dark share before → after | Pale share before → after |
|---|---:|---:|---:|---:|
| Ordinary sidewalk | 65,536 | 0.462 → 0.244 | 29.7% → 70.3% | 69.5% → 29.7% |
| Portas da Cidade square | 61,813 | 0.405 → 0.301 | 39.4% → 58.5% | 57.8% → 38.7% |

The seafront motif probe returned 47.5% dark and 51.0% pale across
65,536 samples. The exact nine v7/v8 street and waterfront payload
hashes passed. The Madeira tests retained all three ordinary road
hashes and the six runway fallback meshes. Monte kept all 1,512
tread clearance probes at 1.5 cm or more. The sampler audit measured
seven fragment units for calçada and sixteen for painted terrain.

### Waterfront timing

A preliminary set of three isolated executions of
`node --test test/ground/waterfront.test.js` ran under shared desktop
load, with 396 first builds per variant and site.
The installed gate uses paired wall ratio 1.055 or CPU ratio at most
1.020 against W181 (`a7d71b8`). Columns show wall/CPU ratios.

| Site | Run 1 | Run 2 | Run 3 |
|---|---:|---:|---:|
| Ribeira | 0.986 / 1.010 | 1.004 / 1.031 | 1.050 / 1.024 |
| Ribeira das Naus | 0.996 / 0.982 | 1.014 / 0.983 | 1.019 / 0.988 |
| Cais do Sodré | 1.077 / 1.054 | 1.004 / 1.045 | 0.972 / 0.973 |
| Gaia | 0.982 / 0.997 | 0.958 / 0.925 | 0.951 / 0.923 |
| Aveiro | 1.012 / 0.989 | 1.004 / 0.982 | 0.984 / 0.991 |

Pass counts were 29/31, 31/31 and 31/31. Run 1 exceeded the historical
gate at Cais do Sodré and also failed its parent test. Under load the
candidate Lisbon wall medians ranged from 28.47 to 33.95 ms at Ribeira
das Naus and 32.00 to 33.01 ms at Cais do Sodré.

A three-way comparison with the historical reference and the
immediate pre-W247 revision measured +3.40% CPU at Ribeira das Naus and
+2.88% at Cais do Sodré, relative to `e1d00f5`. The output digests
matched the immediate reference. The candidate then indexed square
overrides, normalized each name only once, and moved the Alfama and
Lisbon seafront exclusions ahead of feature work.

The repeat against `e1d00f5` used 42 alternating batches of eight first
builds per variant and site. The same digests matched again.

| Site | CPU mean before → after | CPU ratio | Paired wall p50 ratio |
|---|---:|---:|---:|
| Ribeira das Naus | 27.661 → 27.497 ms | 0.994 | 1.007 |
| Cais do Sodré | 30.330 → 30.461 ms | 1.004 | 0.991 |

```powershell
node client/ground/benchmark-waterfront.mjs --first-build e1d00f5 workspace '--site=Ribeira das Naus' --batches=42
node client/ground/benchmark-waterfront.mjs --first-build e1d00f5 workspace '--site=Cais do Sodre' --batches=42
```

After the paving lookup optimisation, three isolated executions
against W181 each passed 31/31.
They used the same 396 first builds per variant and site under shared
desktop load. Values are paired wall/CPU ratios.

| Site | Final run 1 | Final run 2 | Final run 3 |
|---|---:|---:|---:|
| Ribeira | 1.030 / 1.006 | 1.001 / 1.000 | 1.054 / 1.005 |
| Ribeira das Naus | 1.030 / 1.036 | 1.018 / 1.018 | 1.012 / 1.032 |
| Cais do Sodré | 1.041 / 0.978 | 1.006 / 0.981 | 1.042 / 1.048 |
| Gaia | 0.953 / 0.920 | 0.958 / 1.021 | 0.997 / 0.998 |
| Aveiro | 1.001 / 1.008 | 0.991 / 0.985 | 1.014 / 1.033 |

Candidate wall medians ranged from 34.76 to 38.45 ms at Ribeira
das Naus and 35.96 to 45.08 ms at Cais do Sodré. The remaining Ground
files passed 215/215 with one test process at a time, for 246 distinct
Ground results. The native audit is a separate ANGLE link and readback
run.

The single full repository run returned 2,627 passed, 10 failed and 2
skipped in 1,434.08 s. The W181 gate failed at the Porto Ribeira
(1.075 wall, 1.048 CPU) and reported a second failure for its parent.
A follow-up at Ribeira against the immediate pre-W247 revision kept
the exact mesh digest and measured 28.417 → 28.967 ms mean CPU
(1.019) and 1.008 paired wall ratio, with 42 alternating batches of
eight first builds.

The other full-run failures were two landmark survey audits, the Cabo
Girão cliff budget (60.52 ms p95 against 55 ms), the national route
fixture, and three High walker replays and their parent. With the four
pre-W247 Ground source files loaded into the same workspace, the
three walker digests matched their original controls. W247 had started
publishing stair heights to Life even on Lisbon tiles without draped
lanes. The final change restores the prior lane-surface gate and keeps
the modelled stair treads, nosings and handrails.

The final targeted run passed 256/256 in 282.02 s, including all 246
Ground results and all 10 Life walker results. The six v10 High camera
replay digests passed, including the three Lisbon views above. This
run's W181 wall/CPU ratios were Ribeira 1.007/1.074, Ribeira das Naus
0.983/0.986, Cais do Sodré 1.027/1.003, Gaia 0.945/0.909 and Aveiro
1.012/1.002. The native ANGLE audit reproduced all counts and albedo
statistics after the compatibility fix. The requested full run was
performed once, before the fix. The other full-run failures remain in
the corresponding module audits.

```powershell
node --test --test-concurrency=1 test/ground/index.js 'test/ground/*.test.js'
node --test --test-concurrency=1 test/life/walker-lod.test.js test/ground/index.js 'test/ground/*.test.js'
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Source references

- [Cascais 360: Praia de Santa Marta and Avenida Rei Humberto II de Itália](https://360.cascais.pt/pt/visitar/praia-de-santa-marta)
- [Figueira da Foz municipal plan: seafront calçada inventory](https://www.cm-figfoz.pt/cmfigueiradafoz/uploads/document/file/2671/2020pdm_regulamento_versao_integral.pdf#page=130)
- [Póvoa de Varzim municipality: Passeio Alegre and the seafront](https://www.cm-pvarzim.pt/municipio/juntas-de-freguesia/povoa-de-varzim/)
- [Nazaré municipality: wave paving on Avenida da República](https://app.cm-nazare.pt/cmnazare/uploads/document/file/12754/230__relatorio_final___ot3_ot4__ot5_praia_nazare_2025_2027.pdf#page=166)
- [Lisbon municipality: Alfama street boundaries](https://www.lisboa.pt/fileadmin/info_administrativa/normativas/regulamentos/mobilidade/Altera%C3%A7%C3%A3o_ao_Regulamento_Geral_de_Estacionamento_e_Paragem_na_Via_P%C3%BAblica.pdf#page=151)
- [Ponta Delgada municipal integrated plan: local basalt paving](https://www.cm-pontadelgada.pt/cmpontadelgada/uploads/writer_file/document/2018/plai_pontadelgada_vfinal.pdf#page=31)

### W247

The camera heights use the client's `sampleTerrain` on the rendered
High grid and an independent ray through the final Ground mesh faces.
Eye heights take the higher surface plus 2.20 m and round up to a
centimetre. The aerial is 30 m above the promenade.

```json
{
  "W247": [
    {"name":"cascais-rei-humberto-eye","lat":38.69196456,"lon":-9.42110729,"h":10.56,"yaw":-0.624,"pitch":-0.2,"time":15,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
    {"name":"cascais-rei-humberto-30m","lat":38.69196456,"lon":-9.42110729,"h":38.36,"yaw":-0.624,"pitch":-0.93,"time":15,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
    {"name":"figueira-25-de-abril-eye","lat":40.15119352,"lon":-8.86664604,"h":14.67,"yaw":0.096,"pitch":-0.24,"time":15,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
    {"name":"alfama-beco-da-cardosa-foot","lat":38.71130888,"lon":-9.12902642,"h":23.05,"yaw":0.679,"pitch":0.08,"time":15,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
    {"name":"ponta-delgada-portas-da-cidade-eye","lat":37.73926,"lon":-25.66824,"h":7.24,"yaw":0.6,"pitch":-0.2,"time":15,"wait":45,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
  ]
}
```

### Integration requests

Replay the five W247 poses with the integrated High client.

### Enum requests

None.

## Wave 30 (W258)

### Paving joins and open lots

Inland limestone towns in the Alentejo and Algarve now use the same W226
frontage coverage for the sidewalk edge distances and the terrain atlas.
The worker passes the prepared surface from the roads pass to the bitmap
pass. It suppresses the façade-side border course in continuous ordinary
calçada, while leaving the carriageway-side course and kerb geometry in
place. The plain limestone pigment, world-aligned cube phase and stone
filter are shared with the frontage. The 160 m coastal exclusion keeps
promenades and mapped waterfront paving on their existing paths. Named
paving designs, including W247's Mar Largo and Alfama nosings, keep their
own geometry and styles. The Azores bands still use the basalt field and
pale stones at close range. The island edging and Azores ordinary road
paint fade at subpixel stroke widths. The Sete Cidades hillside roads include
two-lane concrete stretches, so both centre paint and edge courses can fade.

The settled atlas has a zero-green weight for open ground in L0 town and
city tiles. It selects mapped school courts and unpaved settled slopes of
at least 14% away from mapped footprints and façade-facing gaps. W205's
soil and mineral channels, filtered procedural grain and small weed patches
give those surfaces structure below 40 m. This uses the existing atlas,
sampler and terrain program family. Mapped gardens, squares and other
protected areas retain their finish. Flat residential ground retains the
existing settled-ground rules.

### Coimbra and the Cubo

The Coimbra strip was rendered terrain within the Mondego polygon. At two
probes in the reported strip it occluded the existing water surface at
18.11 m ASL. Ground now cuts protruding facets inside the mapped river
footprint, including clipped fragments, using the existing convex
terrain-terrace machinery. The river surface retains the Mondego profile,
the mapped polygon and the planar reflection path. The dry facets and
baked collision use their original heights.

At the Praça da Ribeira, the mapped hole around the Fonte do Cubo extended
about 1.5 m outside the basin footprint. The square now uses the basin
outline for that hole, continuing the same granite sett mesh and underpaint
up to the coping. The top of the coping follows the plaza at 15 cm above
grade. The existing Basin optics render the level water above the recessed
interior floor. Both corrections are derived from baked geometry and use
the same input on older tile editions. The Cubo adds 26 triangles to the
v7 Ribeira terrain control (35,686 → 35,712), with byte-identical packed
waterfront collision. The Ribeira digest reflects the changed surface.
The remaining eight street and waterfront payload digests match baseline.

### Interfaces

```js
buildRoads(tile, opts = {}) // MeshBuffers[] with the existing aPavingEdges layout
buildAreas(tile, opts = {}) // MeshBuffers[]
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
buildWater(tile, opts = {}) // MeshBuffers[] with the existing aWater layout and optics
paintGroundTexture(tile, size = 512) // ImageBitmap with existing atlas layout
pavingRegion(tile) // { lisbon, style, calcada, sett, kerb }
```

The helpers use the current enums, codec, material keys and worker protocol.
Frontage overlap follows the four-metre coverage raster. Each tile's
existing baked plane supplies the Mondego water level. Asphalt runway and
taxiway marking rules retain their dedicated branches.

### Visual and geometry measurements

Native ANGLE/D3D11 on an RTX 5080, v10, High L0, 1280 × 720, using
`node test/ground/town-frontage-angle.mjs dbec3af --w258`. The table gives
display-scale luma standard deviation after removing the local mean of two
samples about 12 cm to either side. It uses depth-consistent terrain pixels
between 2 and 15 m, with Ground, area and mapped building occlusion.
Lighting, shadows and post-processing are outside the replay.

| Survey crop | Samples | Before → after local deviation | Ratio |
|---|---:|---:|---:|
| Mértola | 34,660 | 0.718 → 4.807 | 6.70× |
| Vila Viçosa | 27,742 | 4.330 → 11.778 | 2.72× |
| Chaves | 46,074 | 0.597 → 3.668 | 6.14× |

Baixa noon, Rossio eye and Alfama golden produced byte-identical terrain
readbacks. The five v10 geometry checks found joined outer-edge vertices
beyond the ink band and retained inner-course vertices in the forward 32 m.

| Pose | Joined outer vertices | Retained inner vertices |
|---|---:|---:|
| Castelo de Vide | 10 | 9 |
| Moura | 14 | 14 |
| Alcoutim | 47 | 45 |
| Barrancos | 50 | 35 |
| Marvão | 21 | 25 |

The visible surface at both Coimbra probes reports `gnd.water` /
`WATER_PROFILE.MONDEGO`. The highest underlying terrain is 34.2 cm
and 6.0 cm below the plane at the respective probes. At the Cubo all 16
top-face vertices are 15 cm above the sampled plaza grade, and granite
paving covers three dedicated probes inside the former apron hole.

### Verification

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Ground passed 271 of 271 tests in 213.28 s. The Ribeira allocation test
measured 15,393,633 sampled V8 heap bytes/build over 45 builds, against its
20 MB limit. Both isolated waterfront runs passed all seven tests in
151.83 s and 116.15 s. Each run paired 396 fresh builds per variant and
site against the W181 archive (`a7d71b8`). The gate uses paired wall
and CPU ratios. Absolute batch p95 timings reflect shared desktop load.

| v7 tile | Run 1 wall/CPU ratio | Run 1 CPU p95 (ms) | Run 2 wall/CPU ratio | Run 2 CPU p95 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.038 / 0.986 | 39.17 | 1.008 / 1.005 | 36.50 |
| Ribeira das Naus | 0.993 / 0.980 | 34.00 | 1.027 / 1.010 | 31.33 |
| Cais do Sodré | 1.007 / 1.029 | 39.17 | 1.017 / 1.008 | 34.00 |
| Gaia | 0.953 / 0.953 | 18.33 | 0.945 / 0.972 | 15.67 |
| Aveiro | 0.965 / 0.986 | 36.50 | 1.001 / 1.006 | 36.33 |

The full serial run took 1,034.20 s and reported 2,657 passes, eight
failures and two skips. All Ground tests passed, including the waterfront
gate. Full-run wall/CPU ratios were 1.023/1.051 at Ribeira, 1.014/1.045 at
Ribeira das Naus, 1.047/1.053 at Cais do Sodré, 0.927/0.916 at Gaia and
0.996/1.012 at Aveiro.

Six Life walker replay digests and their parent assertion differed from
the fixture loaded during the serial run. The updated workspace fixture
contains those exact six reported digests. Both the current Ground code
and the pre-W258 code loaded from `dbec3af` pass all six replays with
that fixture. The remaining failure, `test/landmarks-lisboa/w252.test.js`,
reproduces with both Ground versions. Its Three.js test double lacks
`geometry.boundingBox.expandByPoint` when Props constructs the adapter.
Both targeted rechecks ended at 12 passes and one failure.

### Integration requests

Replay the eight listed street views from
[`wave30-street.json`](../../tools/qa/cameras/wave30-street.json) at the
published bearings and 11:00 on 21 June 2026 in Clear Nortada, High/DPR 1.
The native eye heights are 574.823 m (Castelo de Vide), 183.622 m (Moura),
16.832 m (Alcoutim), 340.537 m (Barrancos), 825.110 m (Marvão), 57.906 m
(Mértola), 396.747 m (Vila Viçosa), and 364.352 m (Chaves). All are metres
above sea level.

Use the `coimbra`, `ribeira-quay`, `sete-cidades`, `rossio-eye`,
`baixa-noon` and `alfama-golden` records in
[`tour-national.json`](../../tools/qa/cameras/tour-national.json).
The archived Ribeira shot's HUD also identifies a nearer Cubo pose
at 41.14028, −8.61311, 14 m ASL. Use the same yaw 0, pitch −0.10,
12:30 and fly mode to match the cited crop. The integrated browser
captures are pending.

### Enum requests

None.

## Wave 30 (W262)

### Square surfaces

Large mainland plazas formerly selected the same crossing 3.6 m bands
where no matched motif was available. Alentejo and Algarve styles now
select pale stone with two dark edge courses and diamond insets.
Centro selects granite courses, with curved fan courses on Minho,
Trás-os-Montes and Beira Granite palettes. Porto's original plain sett
keeps its existing apron and street joins. Named geometry is keyed by
OSM ID. Its motif phase follows the projected square axis across tiles.
The existing Lisbon and island selections, the W247 seafront selection
and stair geometry, and the W258 sidewalk-edge rule still apply.
The mapped Largo da Devesa takes Centro-style rows because it sits in
Castelo Branco, while its tile centre uses the Alentejo style palette.

| Square | OSM control | Paving evidence and treatment |
|---|---|---|
| Praça do Bocage, Setúbal | [relation 17787144](https://www.openstreetmap.org/relation/17787144) | Bowed dark courses on a pale field fan around the monument axis. The broad geometry follows the radial paving in the photo. The crest beside City Hall remains outside the procedural detail. [Setúbal Mais photograph](https://setubalmais.pt/protesto-contra-restricoes-nas-praias-da-arrabida/praca-de-bocage/), [Liga para a Protecção da Natureza field survey](https://www.lpn.pt/pt/noticias/descobrindo-a-geodiversidade-urbana-em-setubal). |
| Praça da República, Elvas | [way 1157887866](https://www.openstreetmap.org/way/1157887866) | A three-tone geometric field in limestone, ochre and dark stone. The motif follows the paving colours and axes visible in the photograph. The Ground mesh also provides the underlying pavement for W263's survey overlay when it is loaded. [Photo of paving and Casa da Cultura](https://sumfinity.com/pt-pt/fotos/portugal-pt/elvas-pt-pt/praca-da-republica-em-elvas/), [photo with the cathedral and tricolour field](https://sumfinity.com/pt-pt/travel/elvas/). |
| Ponte-Praça, Aveiro | [relation 15917864](https://www.openstreetmap.org/relation/15917864), [way 1257577543](https://www.openstreetmap.org/way/1257577543) | Pale small-block deck with two restrained curved courses around the pedestrian island. The road approaches and canal remain separate surfaces. [Municipal project photos](https://www.cm-aveiro.pt/municipio/comunicacao/obras-municipais/noticia/obra-de-requalificacao-do-rossio-aproxima-se-do-fim-com-inicio-de-nova-fase-de-trabalhos), [municipal minutes on the paving choice](https://www.cm-aveiro.pt/cmaveiro/uploads/document/file/18508/ata_24_publica_07dez2023.pdf#page=32). |
| Praça da República, Viana do Castelo | [way 1097840527](https://www.openstreetmap.org/way/1097840527), [way 1098378804](https://www.openstreetmap.org/way/1098378804) | Grey granite rows on the square axis with a darker edge course. The original survey pose is at Largo 9 de Abril, west of the square. [Ground-level photograph](https://commons.wikimedia.org/wiki/File%3APraca_da_Republica_in_Viana_do_Castelo.jpg), [photographic survey](https://repositorio.ulusiada.pt/bitstream/11067/1630/1/mia_licinio_torre_dissertacao.pdf#page=72). |

Regional courses use the existing shared calçada program and per-vertex
style and edge-distance attributes. Square borders omit clipped tile
edges. The motifs share analytic filter functions and use no sampler.
Existing regular granite fields in Porto, the Cubo and named or tagged
seafront paving keep their prior material.

On mainland L0 tiles outside central Lisbon, hardscape writes opaque
vector coverage on the colour bitmap. Lawn and garden polygons have
opaque edges, and paved polygon holes retain their mapped finish. Grass
and sand meshes are clipped only where they overlap mapped hardscape.
The baked landcover is unchanged. The render-only class raster also
replaces sand under plazas. Faro's Jardim Manuel Bívar park outline
includes the paths. The current mapped garden beds supply their own
planting pigment over a paved park underpaint.

The reported Guarda pose faces the Augusto Gil school grounds by
Largo João de Deus. The fixture has a school boundary there and no
paved square polygon. The Castelo Branco pose faces Rua Cardeal da Mota
and a construction parcel. The corrected plaza controls use Guarda's
mapped Sé hardscape and Castelo Branco's mapped Largo da Devesa.
[Largo da Devesa project](https://www.publicspace.org/en/works/-/project/e063-praca-largo-da-devesa),
[current municipal works](https://www.cm-castelobranco.pt/municipe/noticias/detalhe-noticia/?id=20562).

### Grade and marina

Travessa da Fonte (OSM way 224176987) has street elevations near 4 m
ASL at the reported camera while the adjacent DSM crown climbs above
the low frontages. Ground caps only the excess grade on the L0 render
grid, carrying the mapped centreline grade across the pavement and
frontage apron. The tapered tie-in preserves the hill and the separate
covered passage. Terrain, area drape and road support use that grid.
The tile bytes and baked player collision remain on the old grid.

Faro's Ria Formosa relation (-17744685) duplicates the northern
marina footprint (450048112) at the clipped polygon's 2.603 m DEM mean.
That exceeds the Ocean mask cutoff of 2.5 m and draws a flat inland
surface above the W254 water. The two marina tiles now put the generic
fallback at 0 m ASL, where it cedes covered pixels to Ocean. The
existing marine atlas classifies the basin as sheltered (240) and the
ria as tidal (248). Ground also clears terrain above low tide within
the exact marina polygon, keeping exterior faces and packed waterfront
collision.

### Interfaces

```js
selectPavingPattern(zone, feature, region) // Ground-local motif byte
buildTerrain(tile, opts = {}) // { meshes, heightAt, waterfrontCollision? }
buildAreas(tile, opts = {}) // MeshBuffers[]
buildWater(tile, opts = {}) // MeshBuffers[]
paintGroundTexture(tile, size = 512) // ImageBitmap
```

### Verification

The Node coverage audit uses v10 L0 bounds and the same even-odd vector
coverage consumed by the painter. At two-metre spacing it found zero
grass or sand samples inside 1,362 paved positions at Bocage, 603 at
Faro, 1,844 in Castelo Branco and 421 at Guarda. A separate mesh case
keeps the sand outside a plaza and inside its hole while removing it
from the hardscape. The actual Leiria and Beja tiles resolve to granite
rows and bordered limestone respectively.

At Tavira, the largest reported shoulder probe drops from 6.527 to
4.726 m ASL. The two low frontages compare 4.117 m paving to a 4.009 m
storefront datum and 4.199 m paving to a 4.029 m datum. The adjoining hill
control is unchanged at 11.039 m. The two Faro tiles have 1,874 sheltered
basin probes and 3,046 tidal ria cells. Every sampled basin point has its
terrain at or below -1.09 m and no raised inland water fragment.

The Faro native readback uses ANGLE D3D11 on an RTX 5080, High ocean
geometry and atlas, 21 June at 15:00, clear weather, 100 m ASL. Mean
linear RGB was converted to CIE Lab for the two water classes in each
five-metre view-distance bin. Across 26 matched bins from 100 to 225 m
the colour distance ranged from ΔE76 0.71 to 3.18. This checks the
water shader before post-processing. The geometry test covers the
separate depth regression. The W247 ANGLE paving replay linked the
shared program with the new motifs and passed its Azores, seafront and
Alfama controls.

The Ground suite passed 287/287 on Node v24.19.0 in 166.34 s. Both
isolated waterfront runs passed 7/7, in 106.39 and 103.69 s. The W181
reference is `a7d71b8`. Each isolated run used 396 first builds per
variant at each site. Times were measured on the shared desktop.

| Site | Run 1 wall p50 / CPU ratios | Run 2 wall p50 / CPU ratios | Candidate wall p50, run 1 / 2 (ms) | Candidate CPU batch p95, run 1 / 2 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 0.989 / 1.046 | 1.024 / 1.025 | 26.62 / 25.42 | 33.83 / 31.33 |
| Ribeira das Naus | 1.015 / 0.992 | 0.996 / 1.011 | 24.84 / 22.50 | 28.67 / 26.17 |
| Cais do Sodré | 1.044 / 1.046 | 0.984 / 1.005 | 28.75 / 25.78 | 36.50 / 33.83 |
| Gaia | 0.959 / 0.968 | 0.915 / 0.920 | 11.75 / 11.07 | 18.17 / 15.67 |
| Aveiro | 0.997 / 0.981 | 0.997 / 1.041 | 24.70 / 25.33 | 28.67 / 31.33 |

The v7 neutral-colour terrain, collision and area digests all matched.
The full digests changed at Gaia, Aveiro and Setúbal for the expected
paving attributes, and at Faro for the terrain cut as well as paving.

The full run exposed an integration regression at the Tomar plaza.
Its surveyed paving overlay uses nonzero `aPavingEdges` as a ribbon
exclusion. The mapped source polygon (1353712023) now omits the generic
border because the landmark supplies the checker itself. The focused
v8 overlay test passes after the fix, with 219 exposed probes at 15 mm
clearance and 106 lit samples out of 226 total. The fix is scoped to the
existing landmark source way.

The one serial full suite recorded 2,735 passed, five failed and two
skipped out of 2,742 in 855.89 s. The failures were the Ribeira W181
timing control and its parent, two landmark survey fixture checks
(`placement-audit.test.js` and `survey-generation.test.js`), and the
Tomar overlay test above. The full run reached Tomar before the
compatibility fix. The final focused run of `w262.test.js` and
`tomar-paving.test.js` passed 27/27 in 3.02 s, including the Castelo
Branco style-boundary case added after the initial Ground suite.

The Ribeira follow-up against the starting revision `d05ab85` used 42
alternating batches of eight first builds per variant. The mesh digest
matched exactly. The candidate-to-parent paired wall ratio was 0.991
and mean thread CPU was 31.199 → 31.524 ms/build (ratio 1.010) under
desktop load. The isolated W181 runs passed, and the full-run W181
timing failure remains recorded above.

The native Ground replay against `d05ab85` returned byte-identical
images for `baixa-noon`, `rossio-eye` and `alfama-golden`.
The 12 camera records below passed the QA camera validator. An
integrated browser replay is still pending.

```powershell
node test/ground/w262-faro-optics.mjs
node test/ground/w247-audit.mjs
node test/ground/town-frontage-angle.mjs d05ab85 --w258
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
node client/ground/benchmark-waterfront.mjs --first-build d05ab85 workspace --site=Ribeira --batches=42
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Use the following fly-mode poses for integrated High verification.
Eye heights use the highest emitted ground or pavement triangle
plus at least 1.85 m, with distance checked against mapped building
footprints. The Faro aerial is the archived view from the 20-town
survey. Use the existing national tour for `rossio-eye`, `baixa-noon`
and `alfama-golden`.

```json
[
  {"name":"setubal-bocage-paving","lat":38.5241335,"lon":-8.8929568,"h":7.16,"yaw":-3.11,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"aveiro-ponte-praca","lat":40.6412767,"lon":-8.6538090,"h":7.73,"yaw":-1.23,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"leiria-rodrigues-lobo-paving","lat":39.7444303,"lon":-8.8078002,"h":34.91,"yaw":0.399,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"beja-republica-paving","lat":38.0151648,"lon":-7.8646559,"h":290.63,"yaw":0.918,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"elvas-republica-paving","lat":38.8805874,"lon":-7.1635984,"h":334.95,"yaw":3.8,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"viana-republica-paving","lat":41.6935002,"lon":-8.8281211,"h":15.67,"yaw":0.24,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"castelo-branco-devesa","lat":39.8232229,"lon":-7.4909235,"h":400.42,"yaw":3.8,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"guarda-se-square","lat":40.5384200,"lon":-7.2698500,"h":1034.82,"yaw":0.20,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"tavira-travessa-da-fonte","lat":37.1263508,"lon":-7.6504744,"h":5.97,"yaw":1.363,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"faro-bivar-paving","lat":37.0155437,"lon":-7.9353301,"h":4.91,"yaw":3.14,"pitch":-0.20,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"faro-bivar-air","lat":37.0157,"lon":-7.9350,"h":93.7,"yaw":0.6,"pitch":-0.55,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"faro-marina-ria-matched-distance","lat":37.0143839,"lon":-7.9368612,"h":100,"yaw":0,"pitch":-0.85,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

For Tavira player footing and mesh-based facade props to use the same
grade as the Ground mesh, apply the vetted frontage grade to the
bake of L2 cell `0/5/-35`. The affected L0 tile is `0/0/83/-551`.
The change is local to the mapped segment west of the covered passage
and preserves tile-edge elevations. If baked, propagate the corrected
terrain through any dependent LODs in that cell and regenerate the
frontage's feature elevations against it. The render change ships on
the current v10 tiles. No other rebake is required.

### Enum requests

None.

## Wave 30 (W270)

### Historic streets

The L0 road builder and the ground bitmap resolve local streets against the
same twelve historic cores. Residential, living street, pedestrian, service
and unclassified road fragments use regional stone inside the core. Roads
crossing a gate change finish at the boundary, with interpolated elevations
and both edges of the original bevel or mitre retained. Major roads, bridges,
tunnels, roads on a separate layer and the engineered waterfront decks keep
their previous surface rules. The existing asphalt shader remains the only
material that draws lane markings. OSM sett and cobblestone map to SETT, and
paving_stones maps to CALCADA.

Monsaraz, Marvão, Óbidos, Castelo Rodrigo, Sortelha, Idanha-a-Velha and Almeida
use outlines traced from the town-wall ways in the local OSM features-v4
archive. The outlines join gates or missing curtains and classify road
centrelines. The Monsaraz outline includes the strips of local lanes between
the medieval circuit and eastern bastions. It preserves the EM 514 and the
EN 256. The remaining cores use explicit radii in PT-TM06: Monsanto 160 m,
Castelo Novo 140 m, Linhares da Beira 182 m, Piódão 105 m and the Judiaria in
Castelo de Vide 90 m. These cover the inhabited cores, for which the mapped
castle walls are too limited or absent. The complete worker-safe module,
including the outlines, fits within 12 KiB. No road meshes are cached by site.

The existing `gnd.sett` shader uses dark rectangular schist for Monsaraz and
Piódão, granite cubes for the Beira and Marvão sites, and coarse cream
limestone inside Óbidos. Derivative filtering softens the joints with distance.
The mapped Rua Direita in Monsaraz and the Rua Direita and Porta da Vila
in Óbidos also carry a 42 cm central course of slabs with transverse joints.
Their road coordinates reuse the packed Ground attribute. The slab course is
a material detail; the crossfall and pavement support continue to control
footing. The shader adds no material key or sampler.

The Monsaraz municipality records medieval schist set on edge in the village
streets and on the walking approaches. The Óbidos rehabilitation survey
records coarse cream limestone with a central slab course on the Porta da
Vila and Rua Direita. The Aldeias Históricas guide records granite slabs in
Sortelha. The Castelo de Vide municipality locates the Judiaria around the
synagogue. [Monsaraz municipal minutes](https://arquivocmrm.cm-reguengos-monsaraz.pt/uploads/r/municipio-de-reguengos-de-monsaraz/9/5/d/95df0913a23678c7cb116680ba310b4043a06af05e2473ec506434027422d933/Ata_2012-07-25_C__mara_Municipal_015.pdf#page=10)
· [Óbidos municipal rehabilitation survey](https://www.cm-obidos.pt/cmobidos/uploads/document/file/627/09_aru_obidos.pdf#page=20)
· [Sortelha route and pavement survey](https://aldeiashistoricasdeportugal.com/aldeia/sortelha/)
· [Castelo de Vide municipal synagogue record](https://www.cm-castelo-vide.pt/servicos-municipais/area-cultural/uma-sinagoga-um-lugar-onde-a-memoria-se-mantem-viva)

### Interfaces

```js
historicStreetArea(tile) // matching L0 outline or radius, or undefined
historicStreetParts(tile, area, road) // replacement Line fragments, or undefined
offsetHistoricStreet(part, source, maxOffset, workspace?) // offset polyline with original bevels
buildRoads(tile, opts = {}) // MeshBuffers[]
groundPaintLayers(tile) // bitmap paint layers
```

### Verification

The v10 fixtures cover both fragments of Rua Direita on `0/0/128/-266`
and `0/0/128/-265`, three former asphalt lanes and one gate transition at
Monsaraz. The EM 514 on `0/0/128/-266` and EN 256 on `0/0/125/-273`
keep their asphalt batches and lane paint. Castelo Rodrigo's Rua do Relógio
and Rua da Misericórdia take granite, while the EM 605 stays asphalt.
Óbidos' Rua Direita takes limestone and the exterior Rua da Calçada retains
its mapped finish. The 1,254 v8 Monsaraz road edge probes stay covered;
the largest steep-section gap is 6.3 cm. At Linhares the 273 Corredoura
junction probes measure at most 0.02 mm error against the draped grade.
A decoded v10 audit across all twelve cores counted 445 distinct ways
and 513 fragments assigned a historic sett style.

The dry sett colour path linked in seven custom ANGLE D3D11 probes on the
RTX 5080, covering plain granite, schist and limestone, each slab variant,
and far-field schist. Across 6,144 centre pixels per finish, the slab raised
mean linear luma by 0.090 for schist and 0.098 for limestone. The area more
than 24 cm from the stripe was pixel-identical to plain setts. The 250 ×
750 m test footprint converged to a uniform schist colour. Integrated
lighting and the game camera remain for the visual replay.

The first Ground run recorded 290 passes and four failures in 149.89 s.
Two failures were the Monsaraz edge regression and the Corredoura check
that still selected asphalt. After retaining the original road offsets and
testing the same Corredoura grade on sett, the focused run passed 14 of 14.
The other two entries were the Ribeira das Naus timing check and its parent
(1.067 wall and 1.051 CPU ratios against W181).

Both isolated waterfront runs passed 7 of 7 in 101.89 and 101.45 s.
The nine street and waterfront payload digests also matched in the Ground
run. Under the shared desktop load, each isolated run measured 396 first
builds per variant at each site against W181 (`a7d71b8`).

| Site | Run 1 wall p50 / CPU ratios | Run 2 wall p50 / CPU ratios | Candidate wall p50, run 1 / 2 (ms) | Candidate CPU batch p95, run 1 / 2 (ms) |
|---|---:|---:|---:|---:|
| Ribeira | 1.031 / 1.029 | 1.006 / 1.025 | 27.75 / 26.47 | 31.33 / 33.83 |
| Ribeira das Naus | 0.997 / 1.024 | 0.985 / 0.998 | 25.14 / 21.35 | 28.67 / 28.50 |
| Cais do Sodré | 1.006 / 1.025 | 1.013 / 1.023 | 26.29 / 26.58 | 33.83 / 31.33 |
| Gaia | 0.933 / 0.930 | 0.971 / 0.975 | 10.28 / 11.85 | 15.67 / 15.67 |
| Aveiro | 0.968 / 0.994 | 0.987 / 1.009 | 23.14 / 25.88 | 28.67 / 33.83 |

The final serial repository suite passed 2,766 of 2,768 in 786.08 s
with zero failures. Both skips were missing raw Copernicus TIFF cases.
The waterfront guard passed within that run. Wall p50 ratios were
0.979–1.034 across the five sites and candidate CPU batch p95 was
15.67–33.83 ms per first build.

The direct comparison with the W270 starting revision (`da8dec1`)
used 84 alternating first builds per variant and site, at High detail
level 1. Times include terrain, roads, areas and mesh merge. The
waterfront outputs matched the starting revision byte for byte.

| Tile | Wall p50 before / after (ms) | CPU batch p95 before / after (ms) | Wall p50 / mean CPU ratio | Triangles before / after | Meshes |
|---|---:|---:|---:|---:|---:|
| Monsaraz south v10 | 14.09 / 15.60 | 15.67 / 15.67 | 1.107 / 1.084 | 57,158 / 57,257 | 8 |
| Castelo Rodrigo v10 | 10.64 / 11.42 | 13.00 / 15.67 | 1.073 / 1.075 | 57,607 / 57,695 | 8 |
| Ribeira v7 | 29.48 / 30.61 | 33.83 / 31.33 | 1.038 / 0.987 | 106,750 / 106,750 | 14 |
| Ribeira das Naus v7 | 25.70 / 24.78 | 28.67 / 28.67 | 0.964 / 0.963 | 102,704 / 102,704 | 12 |

Asphalt coverage in the altered batches dropped from 5,808 to 2,576
triangles in south Monsaraz and from 4,330 to 2,394 in Castelo Rodrigo.

```powershell
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The camera records below use a vertical ray against the emitted v10 terrain
and paving at each position. The eyes sit at least 1.80 m above the reported
surface. Distances to the closest mapped building edge or wall line were
4.74 m at the Monsaraz square, 45.02 m on the exterior lane, 13.45 m at Castelo
Rodrigo, 5.70 m at Óbidos, and 5.16 m at Sortelha. The EN 256 approach is remote
from mapped walls and buildings in its tile. Camera poses are for integrated
High verification at 15:00 on 21 June.

```json
[
  {"name":"w270-monsaraz-largo-eye","lat":38.44321447,"lon":-7.38074909,"h":322.41,"yaw":-0.495,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w270-monsaraz-outer-lane-eye","lat":38.44278076,"lon":-7.37950404,"h":302.31,"yaw":-0.112,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w270-castelo-rodrigo-relogio-eye","lat":40.87721724,"lon":-6.96487529,"h":817.03,"yaw":-2.151,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w270-obidos-direita-eye","lat":39.36306528,"lon":-9.15735328,"h":70.86,"yaw":3.035,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w270-sortelha-direita-eye","lat":40.32874829,"lon":-7.21590005,"h":764.90,"yaw":1.918,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w270-en256-approach-eye","lat":38.40852774,"lon":-7.39457445,"h":167.69,"yaw":1.197,"pitch":-0.18,"time":15,"wait":35,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Integration requests

The updated client renders the existing national tiles. No tile rebake is
required. Replay the eye-level poses above to check slab and sett appearance
with the integrated lighting and landmark geometry. Slab-joint phase can
restart on either side of a tile boundary because the baked way carries no
absolute chainage.

### Enum requests

None.

## Wave 30 (W272)

### Solar arrays

Ground builds a solar batch for mapped photovoltaic plants, generators and
explicitly solar-tagged land use. L0 uses south-facing rows at 25° with genuine
gaps between the strips. The floating rows add low pontoons and take their
elevation from the rendered lake datum. L1 and L2 use the same metre layout in a
box-filtered glass shader. The filtered alpha leaves the lake or terrain visible
between rows and converges to the mean cell coverage at distance. The material
uses ordinary scene lighting, with no solar-specific textures or samplers.
One batch and one material cover an affected tile. L3 omits solar geometry.

The Alqueva PBF contains `power=plant`, `plant:source=solar` and
`floating=yes` on way 810053185. The extraction kept `landuse=industrial` and
discarded the solar and floating tags. v10 therefore classifies it as an
industrial yard. A second way, 1059227611, duplicates its perimeter within
about 10 cm with `man_made=pier`. The latter produced the solid sett deck at
146.20 m ASL over the 145.70 m lake in `barragem-alqueva-air`. Ground suppresses
the industrial bitmap fill and the nearly coincident pier in both L0 fragments.
A pier only yields when both outlines and their areas match a confirmed
floating array. An unknown area class, a conventional industrial yard and
an ordinary water polygon cannot acquire the solar material.

The PBF-derived survey keeps source rings and centimetre coordinates. It uses
the regional loader and a 5,641-byte coverage index so tiles outside the
survey load no solar shard. The files live under `client/ground/solar-data/`
and carry OpenStreetMap ODbL attribution. The total is 564,407 bytes across
115 files, or 231,046 bytes gzipped individually. Source geometries in the
regional cache are limited to 2 MiB raw. The exporter folds individual
generator polygons inside a parent plant into the parent layout. Individual
standalone generators retain their own footprint.

### Source and v10 audit

The local raw OSM extract contains 72,693 qualifying polygon parts before
nested-generator removal. The sidecar contains 3,448 parts after removing
69,245 nested generator parts, including 15 floating parts. Summed source
area is 98.711 km². These figures are summed polygon areas, with holes
subtracted.

The audit decoded 3,409 v10 L0 tiles at the source polygon bounds. It found
**zero explicitly classifiable solar areas** in PTT1 and **510 OSM source IDs**
with surviving generic AREA records, comprising **1,464 clipped fragments
and 58.840 km²**. This count joins exact OSM IDs. Areas not retained by the
extractor or mappings are recovered from the original polygon survey.

| Site | OSM ID | Source area (m²) | v10 fragments |
|---|---:|---:|---:|
| Alqueva floating PV | 810053185 | 33,573.49 | 2 |
| Amareleja (Acciona) | −8455227 | 2,756,333.24 | 31 |
| Ourika!, Ourique | −10608606 | 775,482.81 | 0 |
| Ferreira do Alentejo | 504018147 | 565,098.43 | 6 |
| Hércules, Serpa | −9477967 | 366,309.91 | 12 |
| Vila Nova de Milfontes II | 665838397 | 146,965.07 | 3 |
| Mapped solar plant near Cercal do Alentejo | 1330501566 | 27,607.55 | 0 |
| Mapped solar plant east of Riachos | 1309079217 | 23,849.73 | 0 |
| Alto Rabagão floating PV | 1176388917 | 2,389.68 | 0 |

The local extract has no source-tagged polygon identified by name as APA's
large Cercal project. The Cercal and Riachos controls use nearby unnamed
source-tagged plants. EDP describes the Alqueva installation as about 12,000
modules over four hectares. That is the operator's reported installation
area rather than the area of its OSM polygon. [EDP technical account](https://edp.com/pt/media/historias-edp/tecnologia-fotovoltaica-flutuante-em-portugal)
· [APA Cercal project record](https://siliamb.apambiente.pt/anexo/?code=b65444600b784ce1aabd0468432472ac&extern=true#page=2)

### Interfaces and replay

```js
isSolarArea(tags) // boolean
prepareSolar(tile, signal?) // Promise<boolean> | undefined
solarTilePlan(tile) // { sites, suppressed: Set<Area> }
buildSolarMeshes(tile, sites, level, ground?) // MeshBuffers[]
createSolarMaterial({ THREE }) // THREE.MeshStandardMaterial
```

`buildAreas(tile, opts)` submits `gnd.solar` through the ordinary tile payload.
The existing Ocean preparation call prepares the solar shards through
`prepareCoast`. The bake and PTT1 schema are unchanged. The source survey can be
reproduced locally without touching the tile store.

```powershell
node test/ground/solar-survey.mjs data/raw/portugal-latest.osm.pbf data/tiles-v10
node --test --test-concurrency=1 'test/ground/*.js'
node --test --test-concurrency=1 --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

In High, clear Nortada, use exact teleport, fly mode and 25 seconds of
settling. The original `barragem-alqueva-air` in
`tools/qa/cameras/infra-w35.json` captures the previous slab. The new poses
below were checked against v10 DEM and the solar footprints. Integrated
images have not been captured under the no-browser rule.

```json
[
  {"name":"w272-alqueva-rows","lat":38.19862329,"lon":-7.49760658,"h":174,"yaw":0,"pitch":-0.325,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w272-amareleja","lat":38.18488394,"lon":-7.21220323,"h":331,"yaw":0,"pitch":-0.322,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w272-ourika","lat":37.66175647,"lon":-8.19399735,"h":358,"yaw":0,"pitch":-0.323,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w272-cercal-area","lat":37.78956893,"lon":-8.68394195,"h":268,"yaw":0,"pitch":-0.323,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w272-riachos","lat":39.44078345,"lon":-8.49737844,"h":104,"yaw":0,"pitch":-0.324,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"},
  {"name":"w272-ferreira","lat":38.03132695,"lon":-8.12400706,"h":227,"yaw":0,"pitch":-0.321,"time":15,"wait":25,"mode":"fly","date":"2026-06-21","weather":"clear_nortada"}
]
```

### Measurements

The south Alqueva L0 tile contains 18,819 m² of projected panel glass,
approximately 56% of the site footprint. The 1,637 solar triangles
include the pontoons. Panel vertices sit from 0.21 to 0.98 m above
the managed lake datum. The south tile loses 2,798 total triangles
after removal of the solid deck. Its L1 parent has 30 new triangles
including a separate land park in the same tile. No extra texture is
transferred by the panels.

The High, 15:00 v10 probe ran 64 alternating first geometry builds per
variant and tile, comparing `ec26187` with W272 in one process under load.
The timer includes terrain, roads, areas, water and mesh merge. Inputs
are decoded and regional data prepared before timing. The Lisbon, Porto
and Funchal meshes and bitmap paint commands have identical SHA-256 on
both variants. The full-suite v8 checks also cover the nine street and
waterfront payload digests.

| Tile | Wall p50 before → after (ms) | CPU batch p95 before → after (ms) | Total triangles before → after | Solar bytes |
|---|---:|---:|---:|---:|
| Alqueva south L0 `0/0/108/-319` | 12.91 → 12.82 | 13.75 → 13.63 | 44,839 → 42,041 | 109,209 |
| Alqueva L1 `0/1/27/-80` | 6.85 → 7.09 | 7.88 → 7.88 | 40,451 → 40,481 | 2,610 |
| Amareleja L0 `0/0/157/-321` | 1.88 → 3.08 | 2.00 → 3.88 | 34,913 → 38,162 | 282,663 |
| Ourika L0 `0/0/-11/-435` | 3.11 → 4.48 | 3.88 → 5.88 | 35,506 → 39,455 | 343,563 |
| Lisbon L0 `0/0/-172/-207` | 17.23 → 16.97 | 21.50 → 19.50 | 69,943 → 69,943 | 0 |
| Porto L0 `0/0/-79/319` | 27.73 → 26.63 | 29.25 → 27.38 | 107,152 → 107,152 | 0 |
| Funchal L0 `1/0/-20/-44` | 29.16 → 29.48 | 35.13 → 37.13 | 66,881 → 66,881 | 0 |

The isolated waterfront runs both passed seven tests in 100.74 s and
93.30 s. Each run paired 396 first builds per variant and site against
W181 under desktop load.

| Site | Run 1 wall p50 / CPU ratios | Run 2 wall p50 / CPU ratios | Candidate CPU batch p95 run 1 / 2 (ms) |
|---|---:|---:|---:|
| Ribeira | 1.023 / 1.038 | 1.054 / 1.041 | 33.83 / 28.67 |
| Ribeira das Naus | 0.986 / 0.988 | 1.014 / 0.984 | 28.67 / 26.17 |
| Cais do Sodré | 0.999 / 1.018 | 1.003 / 0.978 | 31.33 / 28.67 |
| Gaia | 0.953 / 0.992 | 0.966 / 0.979 | 15.50 / 15.67 |
| Aveiro | 0.994 / 0.989 | 0.978 / 0.968 | 28.67 / 26.17 |

The Ground run initially passed 297 of 300 tests. Its sampler snapshot
needed the new material entry. Cais do Sodré also failed the timing
gate in that run at 1.070 wall and 1.049 CPU against W181. Solar and
sampler checks passed in the focused rerun, and Cais passed both isolated
runs and the final full-suite waterfront benchmark. The native
ANGLE/D3D11 test linked the emitted solar vertex and fragment hooks
in 31 ms on the RTX 5080 using a minimal GLSL ES 3 harness. The regular
program audit reports 0 vertex and 7 fragment texture units with Sky
and cascaded shadows installed.

The full serial suite passed 2,780 of 2,782 in 788.53 s, with zero
failures and two skips for unavailable Copernicus TIFFs. The v7
waterfront check passed in that run in 94.77 s. A fresh extraction
from the local PBF reproduced all 115 survey files byte for byte
in 33.13 s.

### Limits

The generic row layout uses fixed pitch and orientation inside a mapped
plant perimeter. Tracking tables, access lanes and exact panel counts
depend on installation-specific surveys. Dry rows sample the rendered
terrain at up to 16 m intervals along their length. The PBF survey omits
rooftop and overhead generators and needs to be regenerated when the
project's OSM source changes.

### Integration requests

Replay the Alqueva dam aerial and the close PV camera in the integrated
client to check the water gaps, glints and depth ordering. Repeat the
land poses to check the distant filtering. The solar survey ships with
the client and works with the published v10 tiles.

### Enum requests

None.

## Wave 30 (W278)

### Inland exposed rock

The rendered hard edge comes from the categorical `C_ROCK` treatment in
`client/landscape/materials.js`. Ground now applies the continuous finish in
`client/ground/outcrop.js` through the existing `gnd.terrain` shader hook in
`client/ground/materials.js`. The hook reads the Landscape mask after its
categorical pass, feeds the existing bump path, and composes with the alpine,
drawdown, snow and coastal passes. It uses the two existing terrain program
keys and the existing mask sampler. Ground build data, textures, material
groups, geometry and collision are untouched.

The exposed bedrock uses 111 m macro variation, 36 m weathered sheets,
4.3 m weathered fragments and 0.75 m grain. Two staggered fracture sets use
approximately 8 and 12 m spacing, irregular widths and broken runs. Elevation
participates in the pattern so the same joint does not stripe an entire slope.
The pixel footprint attenuates fine grain, talus and fractures. Fine detail
also fades out where exposed rock blends into vegetation. Steep slopes
have darker pigment and stronger crack contrast. Lichen and retained scrub
interrupt the slabs. The granitic palette is strongest in the Gerês massif and
on the upper Estrela plateau. Other inland mapped rock uses a grey mineral
palette suitable for the Marvão quartzite. Estrela's open high ground also
receives broad rock and scrub variation where the tile carries scrub cover
without a rock polygon.

A cubic coverage filter converts the existing categorical mask to two weights
for rock and adjacent woodland. On the native 4 m L0 grid its support spans
16 m. A transition sampled at a tile's outer boundary uses clamped cover
samples. Coarser levels inherit their native landcover resolution. The shader
excludes mapped paving, cultivated cover, dunes, the shore, Sintra, Monsanto
and the Douro. Baked scree and bare rock share the same class and receive the
same underlying finish, with exposed fragments varying by slope. The baker
maps `shingle` to beach, whose existing finish remains in use.

```js
patchOutcropTerrain(shader) // Mutates a terrain shader after patchLandscapeTerrain.
sampleOutcrop({ e, n, h, slope, footprint = 0, coverage = 1, forest = 0, alpine = 0 })
// Returns { color: [r, g, b], bump, weight, cracks, lichen } before wetness and lighting.
sampleOutcropCoverage(side, size, x, y, classify)
// classify(column, row) returns 1 for rock, 2 for woodland or 0 otherwise.
// Returns { rock, forest } for tile-local metre coordinates.
```

### Berlenga diagnosis

The eye pose is at about 18.01 m ASL. Rays through the dark foreground hit a
steep coastal cliff triangle where the decoded Ground mesh has continuous
terrain. In v10 tile `0/0/-232/-54`, sample `(464, 428)` at
`(-118320, -27220)` in zone metres reads **16.31 m** in Ground and after
Ocean floor lowering. The Landscape reconstruction sends it to **0.56 m**.
The point lies outside Praia do Carreiro do Mosteiro (OSM way `410266749`)
but inside its 5.74 m survey padding. Removing that beach support shape from
the test input restores the sample to **16.27 m** while the unaffected cliff
faces still generate. This is a geometric cut in the terrain. The GeoTIFF
and baked mesh have the expected elevation.

### Verification

```powershell
node --test test/ground/outcrop.test.js
node --test --test-concurrency=1 'test/ground/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

On the CPU material reference, linear-luma standard deviation was 0.0821 on
6,212 Gerês rock probes, 0.0539 on 196 Marvão rock probes, and 0.0536 on
15,520 open Torre plateau probes. On the synthetic rock boundary the largest
linear RGB channel step in the 10 m band was 0.0794 across a 0.5 m sample
interval and 0.0613 across the central 1 m, against a limit of 0.11.
Mean linear luma on the same exposed rock field was 0.4290 on gentle slopes
and 0.3644 on steep slopes. Its steep-field luma standard deviation was
0.0656 at close range and 0.0336 at a 22 m pixel footprint.

On native ANGLE/D3D11, a 512 × 512 unlit Gerês pigment fixture split the
4 m landcover grid between scrub and rock. The only A/B switch was the
outcrop call in the Ground shader. With 104,640 interior rock pixels, luma
standard deviation rose from 0.0175 to 0.0727 and mean luma rose from 0.3399
to 0.4166. The mean adjacent-pixel luma step at the exact boundary was
0.0399 before and 0.0389 after. The maximum in any linear RGB channel
over the entire 10 m band was 0.0892 before and 0.0999 after, below the
0.11 limit. The compile-and-link measurements for this fixture were
15.33 s before and 15.94 s after.

Ground's 306-test run passed, including the nine street and waterfront
payload hashes, older-tile coast controls, the Pinhão terrace control and the
native ANGLE/D3D11 test on the RTX 5080. The terrain hook compiled and linked.
The audit counted 15 fragment samplers without the bitmap and 16 with it.
The synthetic dense L0 budget measured 15.75 ms/build at the CPU-batch p95.
The run sampled 15,357,637 V8 heap bytes/build in the Ribeira allocation test.

Both isolated waterfront runs passed all seven tests. These paired values
compare 396 fresh builds per variant with W181 (`a7d71b8`) under shared
desktop load. Times are candidate CPU-batch p95 in ms per build.

| Site | Wall p50 ratio, run 1 / 2 | CPU p95, run 1 / 2 |
|---|---:|---:|
| Ribeira | 1.053 / 1.029 | 31.17 / 31.33 |
| Ribeira das Naus | 1.008 / 0.983 | 28.67 / 26.17 |
| Cais do Sodré | 1.015 / 0.984 | 31.33 / 28.67 |
| Gaia | 0.938 / 0.935 | 15.50 / 15.67 |
| Aveiro | 0.989 / 1.020 | 28.67 / 28.50 |

The full serial run finished in 748.45 s with 2,856 passes, zero failures
and two skips for missing raw Copernicus TIFFs. The included buildings
benchmark passed at a paired wall p50 ratio of 0.9925. The dense L0 Ground
CPU-batch p95 was 11.75 ms/build. Waterfront wall p50 ratios in table order
were 1.048, 0.993, 1.017, 0.951 and 0.996 and all met the paired gate.
The pigment lower bound and the final filtering of fine detail at the
vegetation transition followed the Ground entries in the serial run.
All five focused tests passed on the final implementation.

For visual review use High and the existing `tools/qa/cameras/land-w40.json`
poses `geres-portela-homem-air`, `geres-portela-homem-low`, `marvao-air`,
`marvao-low`, the three `serra-estrela-torre-*` poses and
`peniche-berlengas-eye` at 11:00 on 21 June 2026. Preserve their eye,
clearance, yaw and pitch settings. At Berlenga, the diagnostic rays meet the
dark patch around pixel (640, 610) in the 1280 × 720 reference. Compare the
Pinhão poses in the same file and `sintra-overcast`, `monsanto` and
`marinha` in the national tour. Integrated camera captures and GPU
frame cost are unmeasured.

### Geological references

- [University of Minho, geology and fracture networks of Peneda-Gerês](https://www.dct.uminho.pt/pnpg/enq_geol.html)
- [Municipality of Marvão, physical characterisation and quartzite ridges](https://www.cm-marvao.pt/wp-content/uploads/2021/08/002_caracterizacao-fisica.pdf#page=17)
- [Estrela Geopark, geodiversity and the Torre plateau](https://www.geoparkestrela.pt/geopark/geodiversidade)

### Integration requests

The streamed Berlenga cut remains in `client/landscape/cliffs.js`, outside
W278's write scope. In `prepareCliffPatch`, replace the generic beach
predicate inside the shared `beachAt` closure with the following expression.
The closure already covers the regular grid and the extra ground vertices.
Retain the existing Marinha and Sagres branches.

```js
nationalBeach(e, n, padding) &&
  (padding === 0 || sampleGround(e - originX, n - originY) <= 8 || nationalBeach(e, n, 0))
```

In a read-only replay of that predicate at High, `0/0/-232/-54` recovered
the diagnostic vertex to 16.27 m and changed 15 regular-grid heights.
All 80 vertices within the precise beach stayed at the original grade.
Marinha `0/0/-49/-560` and Peniche `0/0/-214/-65` kept all regular-grid
heights and their cliff triangle counts. The Ground regression reproduces
the same cause using an isolated counterfactual. Run the existing integrated
Berlenga, Marinha and Peniche camera checks after the Landscape owner applies
the guard.

Rebake cells: none. This is a render-path issue.

### Enum requests

None.

### Round 2 (W278)

The round-one comparison is in `logs/w18-evidence/`. The Estrela images
showed the result of extending the exposed-rock pass into mapped heath.
Round two removes that extension. Landscape's existing alpine granite,
grus, scrub and tree paths still run. At the summit, the outcrop hook
applies only to rock and eases in on the rock side of a protected alpine
boundary. Elsewhere the 16 m L0 fringe preserves the soft transition from
round one. The filter uses the raw `LC.ROCK` channel. Cultivated, paved and
other protected cover keeps its existing treatment.

The new joint field uses the two nearest seeded points in a rotated,
domain-warped cellular domain. Seed locations vary in both directions
inside each 19 m search cell. There are no independent parallel strip sets.
The planar rotation, unequal warp bands and varying seed offsets change
local edge headings and spacing. Fissures fade to zero at a 2.3 m screen
footprint and also fade near cover boundaries. Broad pigmentation uses
separately rotated noise for the sheets and the weathering field.

The exposed pigments are lower and warmer in scene-linear RGB. Distance
filtering takes grain, joints and fine lichen toward an averaged mixture
of the same material. Coarse terrain reads native land cover where the
Landscape mask provides it. A native 16 m cell uses a 16 m transition and
a native 64 m cell uses an 18 m transition. The latter can widen to cover
one larger projected pixel at grazing angles. The material uses the existing
terrain program keys and reads the existing mask sampler.

The blue-grey patch near the centre of `marvao-air` is several existing
rock surfaces lit through atmospheric haze. Rays were reconstructed from
the High pose, with the HUD altitude of approximately 1,123 m ASL. Pixel
coordinates below are relative to one 1,280 × 720 half of the capture.

| Pixel | Ray distance | v10 tile | Native cell | HEAD → round-one sRGB |
|---|---:|---|---|---|
| (536, 172) | 5.4 km | `0/1/29/-13` | `ROCK` | (122, 129, 150) → (144, 151, 167) |
| (656, 156) | 7.5 km | `0/2/7/-3` | `ROCK` | (125, 136, 160) → (141, 152, 172) |
| (492, 144) | 9.3 km | `0/2/7/-3` | `ROCK` | (128, 141, 171) → (145, 157, 182) |
| (552, 136) | 11.2 km | `0/2/6/-3` | `ROCK` | (132, 146, 176) → (145, 158, 185) |

At (492, 144) the representative Landscape cell says grass and the native
cell says rock. The round-one shader increased red more than blue in each
sample. The lift exposed the existing atmospheric blue instead of adding
a blue pigment. Round two reduces that lift at the source. Normal atmospheric
perspective still cools the terrain along a long sightline.

```js
sampleOutcropJoints(e, n, h, footprint = 0) // Scalar fracture coverage.
sampleOutcrop({ e, n, h, slope, footprint = 0, coverage = 1, forest = 0, alpineProtected = false })
// Returns { color: [r, g, b], bump, weight, cracks, lichen } before wetness and lighting.
sampleOutcropCoverage(side, size, x, y, classify, footprint = 0) // { rock, forest }
```

In the 512 m fracture regression, the most populated orientation bin
contained about 12.5% of the weighted gradients. Peak autocorrelation
across 12–54 m lags was 0.014. A 24 m square-grid control had 46.5% in the
leading bin and a 1.0 repeat peak. The L0 mixed-cover test measured a
maximum linear RGB step of 0.0398 across 0.5 m and 0.0211 across the
central metre. It also checked that 15,520 Torre scrub samples have zero
outcrop weight.

The June midday reference uses the production direct-sun and hemispherical
light functions at a 70° sun elevation and EV 0, with an ACES display fit.
Mean 8-bit RGB was (137.4, 130.3, 115.1) at Gerês and
(134.9, 128.9, 114.0) at Marvão. The maximum pre-bloom exposed channel was
0.283 and 0.267, below the 0.65 daytime bloom threshold. The difference in
mean linear pigment luminance at pixel footprints of 0.45 m and 72 m was
0.0078 and 0.0002 respectively.

The native ANGLE/D3D11 test on the RTX 5080 linked the composed terrain
shader in 20.02 s, then read 104,640 interior pixels per fixture through
the production Filmic curve. The only A/B switch was the outcrop call.
Gerês changed from RGB (163.6, 158.7, 137.9) to (131.8, 125.2, 112.9).
Marvão changed from (150.4, 146.8, 125.0) to (130.2, 124.9, 111.9).
Peak HDR channels were 0.281 and 0.272. The all-heath Torre fixture,
with the alpine granite pass active, was pixel-identical. These are
isolated shading fixtures. The round-two integrated camera images, actual
scene exposure and GPU frame cost remain unmeasured.

The round-two serial Ground run took 165.39 s and passed all 309 tests,
including the nine street and waterfront payload hashes, the sampler audit
and native terrain compilation. The dense L0 CPU-batch p95 was
15.75 ms/build. The Ribeira allocation audit sampled 15,498,911 V8 heap bytes
per build over 45 builds.

Both isolated waterfront commands passed all seven tests with 396 fresh
builds per variant against W181. Timings were measured under shared desktop
load. The paired wall p50 guard passed at every site.

| Site | Wall p50 ratio, run 1 / 2 | CPU batch p95, run 1 / 2 (ms/build) |
|---|---:|---:|
| Ribeira | 1.003 / 1.028 | 33.83 / 36.33 |
| Ribeira das Naus | 0.978 / 0.999 | 28.67 / 31.33 |
| Cais do Sodré | 0.999 / 1.003 | 33.83 / 31.33 |
| Gaia | 0.935 / 0.959 | 15.67 / 15.67 |
| Aveiro | 0.998 / 1.006 | 31.17 / 31.17 |

The full serial run took 977.03 s and reported 2,900 passes, seven failures
and two skips for unavailable raw Copernicus TIFFs. The failures were
outside Ground. Landmarks reported the Arouca deck grate assertion and
two survey checks (680 controls against 687 registry entries). Landscape
reported an over-budget scatter model and changed cliff geometry digests
at Benagil and Piedade, plus the parent of those two digest checks.
The full-run dense L0 CPU-batch p95 was 15.75 ms/build. Waterfront wall
p50 ratios in table order were 1.040, 1.022, 1.002, 0.933 and 1.015, all
within the paired budget.

After the full run, the focused outcrop test file passed all eight tests
with the tightened Torre assertion. A focused rerun on the later shared
tree passed the Arouca grate assertion and reproduced the registry-origins
failure.

The reference camera poses and control sites above still apply. The actual
Berlenga cliff cut belongs to Landscape W290. Ground needs no tile rebake,
enum change or geometry-payload change for round two.

## Wave 30 (W291)

### Espichel intertidal shelves

The two dark ramps were generated rock shelves following narrow projections of
OSM coastline way 691253428. The low rock area (relation 9601836) shares that
outline. In v10 L0 tile `0/0/-186/-271`, all 12 W277 camera hits were on
`gnd.platform`, at 0.40–0.55 m ASL. All 12 were baked as `LC.SEA`. The
underlying edition-7 DSM was −0.05 to 0.00 m and the water mask was ocean.
The nearest decoded samples above 1.5 m were 15.29–79.99 m away. The tile
contains paths, one wall and natural areas. The ramps came from treating every
low patch inside the vector outline as a dry, raised rock shelf.

The prepared L0 coast now lowers artificial rock relief where the baked sea
cover and an unresolved DEM agree. A positive DEM sample within 12 m supports
the adjacent shelf. The transition varies in zone metres around the supporting
samples, intersects the original vector outline and ends at 0 m ASL. The
ocean signs, distance edges and rendered platform use the same contour. Shelved
areas still have the existing rock bedding and irregular edge. Ground keeps
the 1.5 m ceiling and its protections for mapped beaches, built areas and
surveyed engineered surfacing. The coastal correction preserves the original
coast on port and marina tiles and in known sheltered waters.
The municipality documents marine abrasion surfaces at the cape. The runtime
height and waterline come from the local DEM and mapped coast.
[Sesimbra geological circuit](https://www.sesimbra.pt/cmsesimbra/uploads/writer_file/document/7571/geobrochura.pdf#page=10)

### Interfaces and replay

```js
coastForTile(tile, { raw = false } = {})
// { index, ox, oy, precise?, shelfWaterline? } | undefined
platformWaterline(tile, size)
// ((x: number, y: number) => number) | undefined, synthetic rock lowering in tile-local metres
platformCoast(index, tile)
// Coastline index, with unsupported shelf projections removed from the render coast
buildCoastalPlatforms(tile, size, cells, sample)
// MeshBuffers[] with gnd.platform clipped at mean sea level
```

`coastForTile(tile, { raw: true })` exposes the original geometry for survey
comparison. Decoded tiles, collision heights, the tile wire format and shader
programs are unchanged. The correction needs a prepared, precise L0 coast,
4 m terrain and the decoded area records needed to protect mapped frontage.
Address and terrain-only payloads use the source coastline. The Landscape
cliff renderer therefore keeps its surveyed coast for streamed terrain.
Legacy coarse fallback, implicit sea tiles and L1–L3 keep
their established reconstruction. The outer native cell keeps its original
winding so adjacent L0 tiles and their ghost samples see the same land/sea
boundary. Farther offshore signed distances still depend on the tile's
local support data.

The existing `d52-espichel` camera in
[wave30-old-defects.json](../../tools/qa/cameras/wave30-old-defects.json)
is the replay. Use High, clear nortada, 21 June 2026 at 13:00, h 79 m,
yaw −1.05 and pitch −0.06. The CPU rays use the recorded post-teleport
coordinates (38.41398, −9.22203) from the supplied image. All 12 rays now
reach sea at datum with the live Landscape reconstruction and ocean bed
lowering. Ten probes that were raw vector land now admit water. The same
tile retains 1,948 shelf triangles at 0.000–1.500 m ASL. Browser frames and
GPU cost were not measured.

### Measurements

The national audit checked every v10 L0 tile touching the prepared regional
coast. It found 6,215 tile addresses, decoded 6,119 existing tiles, and
reclassified 556,105 four-metre sample centres in 2,535 tiles. These are
render-side sea admissions relative to the original vector winding.

| Zone | Coastal addresses | Decoded v10 tiles | Tiles with revised coast | Sample centres admitted to sea |
|---|---:|---:|---:|---:|
| Mainland | 3,633 | 3,613 | 1,100 | 220,224 |
| Madeira | 667 | 625 | 320 | 86,555 |
| Western Azores | 206 | 196 | 126 | 56,248 |
| Central Azores | 1,117 | 1,103 | 633 | 105,591 |
| Eastern Azores | 592 | 582 | 356 | 87,487 |

The prepared v10 A/B used baseline `24b1834`, six cold-tile warm-ups
per implementation and six alternating pairs of four fresh builds. The
timed interval is Ground terrain and Ocean geometry preparation, with
decode, shard reads, ground painting and GPU work outside it. All times
below are thread CPU milliseconds under shared desktop load. Shelf area
is the horizontal projection of natural rock triangles whose lowest
vertex is at least 0.1 m ASL.

| Tile | Exposed rock before → after (m²) | CPU p50 before → after (ms) | CPU p95 before → after (ms) |
|---|---:|---:|---:|
| Espichel `0/0/-186/-271` | 10,194.1 → 1,801.5 | 19.50 → 27.25 | 23.50 → 39.00 |
| Peniche `0/0/-215/-66` | 129.9 → 129.9 | 11.75 → 11.75 | 15.75 → 19.50 |
| Ericeira `0/0/-218/-151` | 10,123.0 → 7,834.6 | 35.25 → 50.75 | 46.75 → 62.50 |
| Ponta da Piedade `0/0/-93/-561` | 2,220.6 → 1,929.8 | 15.75 → 19.50 | 23.25 → 23.50 |

The four harbour controls (Leixões, Nazaré, Peniche and Sines) preserve
the SHA-256 digests of the terrain, areas, roads, platforms and ocean
fields. So does the Peniche natural shelf. Espichel and Piedade preserve
terrain, areas and roads while changing the platform and ocean field.
At Ericeira the terrain digest also matches. The asphalt and calçada
buffers change alongside the water footprint, which supplies the existing
surface clearance calculation. The nine street and waterfront payload
hashes pass. The contour scan restricts work to native cells containing
raw land or a vector edge. The audited national counts matched the
unrestricted scan and the audit elapsed time decreased from 26.63 to
14.11 s under shared load.

### Test commands

The Ground suite passed 317 checks in 185.80 s. The two focused coastal
files passed 21/21 checks in 3.86 s with the final guard for terrain-only
payloads and the Espichel replay using the streamed cliff worker's input.
The final two isolated `v7 waterfront terrain` runs each passed 7/7 checks in 120.92 s
and 115.57 s, respectively, against W181. Figures are measured under desktop
load. The guard uses paired wall and CPU ratios.

| Site | Wall p50 ratio, run 1 / 2 | CPU batch p95, run 1 / 2 (ms/build) |
|---|---:|---:|
| Ribeira | 1.011 / 1.023 | 39.00 / 33.83 |
| Ribeira das Naus | 0.999 / 1.022 | 33.67 / 31.33 |
| Cais do Sodré | 1.008 / 1.001 | 36.33 / 34.00 |
| Gaia | 0.956 / 0.978 | 15.67 / 15.67 |
| Aveiro | 0.993 / 0.998 | 34.00 / 31.17 |

```powershell
node --test --test-concurrency=1 'test/ground/**/*.js'
node client/ground/platform-waterline-audit.mjs 24b1834
node client/ground/platform-waterline-audit.mjs --national
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The full serial command finished in 1,363.73 s with 2,959 passes, eight
failure entries and two skips. The Ribeira das Naus timing check and its
parent failed with wall and CPU ratios of 1.059 and 1.024. That v7 tile
retains the source coast and emits no platform. The two registry failures
were in the Landmark placement and survey-generation tests. The Pico L1
Props timing check passed in isolation at 8.30 ms median and 12.62 ms p90.

The other three entries were the Landscape tests for visible Espichel
ramps, Roca/Espichel toe continuity, and cliff worker/synchronous parity.
The last two pass with the pre-W291 Ground modules. They also pass with W291
and an in-memory replay that requests the source coast explicitly for the
cliff guides and the shore transects. It recovers 20/20 cut contacts at each
headland, and the synchronous and worker cliff digests agree at Sagres,
Roca and Espichel. This replay made no changes to the Landscape files.
The full run preceded the final guard for terrain-only payloads. The
focused replay and the national audit were repeated with that guard.

### Integration requests

This client change has no rebake cells.

- Use `coastForTile(tile, { raw: true })` in
  `client/landscape/headlands.js` and
  `test/landscape/headland-audit.mjs` so standalone cliff generation and
  mapped-shore transects use the same survey geometry as the streamed cliff
  worker. The Ocean pass keeps using the reconciled shoreline.
- In `test/landscape/island-artefacts-round2.test.js`, update the W277
  diagnosis that expects the 12 visible `gnd.platform` hits, or pin that
  diagnosis to its baseline. The W291 ground test checks the same screen
  positions against the streamed cliff input and live ocean occupancy.

### Enum requests

None.

### Round 2

The first profile showed that Ericeira spent most of the extra time
classifying substrate against the tile's complete shape list. At Espichel
the largest costs were the shelf-cell loop and the ocean distance field.
Contour construction and the individual datum queries were smaller.

Ground now indexes substrate shapes in 32 m bins. It scans shoreline
influence as horizontal spans and rejects fully high, offshore or
submerged cells before triangulation. The shelf mesher uses raw coast
edges and the 4 m terrain cells as its occupancy grid. In a partially
submerged cell it clips each patch against one linear datum plane per
terrain triangle. It reuses that plane for vertex grading. Ground no
longer splits shelf polygons against the generated render-coast contours.
The sample is shared with the Ocean coast reconciliation, where only
synthetic distance segments are simplified, within 0.5 m. The wet/dry
sign still comes from the exact waterline field. The per-tile cache keeps
the prepared raw index and reuses the native raster with the contour scan.

```js
platformCoast(index, tile, sourceRaster?) // reconciled Coastline index
coastalPlatform(tile, size, footprint = 0, mesh = false) // platform queries
// mesh selects the raw boundary, with the shared datum still applied to the mesh.
```

The Inspector profile used 96 fresh decoded tiles after 24 warm-up
builds per site, with a 200 µs sampling interval. Samples in the
construction stacks were scaled to the measured thread CPU time.
The phase figures below are approximate milliseconds per build. Other
terrain and ocean work is included in the total. The Ericeira substrate
stack fell from 19.70 to 1.00 ms. At Espichel, self time in
`coastalCells` fell from 2.97 to 0.43 ms.

| Phase | Ericeira, round 1 → round 2 | Espichel, round 1 → round 2 | Piedade, round 1 → round 2 |
|---|---:|---:|---:|
| Coast construction, eligibility scan and support grid | 2.27 → 1.80 | 1.84 → 1.23 | 0.82 → 0.64 |
| Render-coast contour clipping | 0.26 → 0.24 | 0.18 → 0.36 | 0.24 → 0.30 |
| Shelf polygon clipping | 0.65 → 0.49 | 0.32 → 0.69 | 0.37 → 0.41 |
| Shelf datum and sea-support queries | 0.72 → 0.05 | 0.60 → 0.13 | 0.25 → 0.06 |
| Shelf substrate, emission and remaining shelf work | 32.08 → 8.10 | 10.99 → 6.55 | 8.33 → 5.82 |
| Ocean signed-distance field | 4.31 → 3.69 | 6.47 → 5.39 | 4.52 → 4.58 |
| Measured total thread CPU | 52.07 → 25.06 | 27.50 → 20.68 | 20.51 → 17.91 |

Two paired `--budget` runs each built 216 fresh tiles per variant and
site, in 18 alternating pairs of 12, after 24 warm-ups per variant.
Both runs met the +10% p50 and +15% p95 targets against `24b1834`.
The historical Round 1 column is for context. Ratios use the Round 2
baseline measured alongside the candidate under the same desktop load.
All timings are CPU milliseconds per build.

| L0 tile | Historical round 1 p50 / p95 | Paired baseline p50 / p95 | Round 2 p50 / p95 | Change p50 / p95 |
|---|---:|---:|---:|---:|
| Ericeira `0/0/-218/-151` | 50.75 / 62.50 | 37.75 / 44.25 | 23.50 / 27.33 | −37.7% / −38.2% |
| Espichel `0/0/-186/-271` | 27.25 / 39.00 | 18.25 / 20.83 | 19.50 / 22.17 | +6.8% / +6.4% |
| Piedade `0/0/-93/-561` | 19.50 / 23.50 | 15.67 / 18.25 | 16.92 / 19.58 | +8.0% / +7.3% |

The preceding paired run reported p50/p95 ratios of 0.620/0.636 at
Ericeira, 1.004/1.110 at Espichel and 1.080/1.064 at Piedade.
The national audit still admits the same 556,105 cells in 2,535 v10 L0
tiles. All 12 Espichel rays reach water. The Espichel shelf has
1,311 triangles at 0–1.5 m. Peniche, Ericeira and Piedade retain
129.9, 8,511.2 and 1,935.6 m² of rock above 0.1 m in the paired controls.
The four harbour controls preserve terrain, road, area, shelf and Ocean
digests against the pre-W291 checkout.

```powershell
node client/ground/platform-waterline-audit.mjs --budget
node client/ground/platform-waterline-audit.mjs --national
node --test --test-concurrency=1 'test/ground/**/*.js'
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Both isolated Ground runs passed 318/318 checks in 200.57 and 153.00 s.
The two isolated waterfront runs each passed 7/7 checks in 138.55 and
138.83 s. Paired wall p50
ratios against W181 were 0.971–1.034 and 0.909–1.032 on those runs.

The source-coast integration requests above still apply. The streamed
cliff job already uses the source coast through its terrain-only input.
When both the Ocean builder and a synchronous Landscape caller receive
the same decoded tile, their shore selection needs the explicit
`{ raw: true }` argument on the Landscape side. This round leaves the
Landscape module and its tests to their owner. Rebake cells are empty.

The full serial suite took 1,021.63 s. It reported 2,966 passes, five
failures and two skips. The waterfront guard passed within that run.

| Failing check | Cause |
|---|---|
| Landmark registry origins (`test/landmarks/placement-audit.test.js`) | The fixture contains 688 surveyed controls for 695 registered landmarks. The count assertion fails before the origin-distance checks. |
| Landmark placement fixture reproduction (`test/landmarks/survey-generation.test.js`) | Generation aborts because the seven missing catalogue records lack survey controls: `elevador-do-bom-jesus`, `ponte-516-arouca`, `mosteiro-de-arouca`, `capela-de-nossa-senhora-da-rocha`, `loios-e-palacio-cadaval`, `mosteiro-de-flor-da-rosa` and `ponte-romana-de-vila-formosa`. |
| Roca/Espichel toe continuity (`test/landscape/headlands.test.js`) | The diagnostic samples the reconciled shoreline. At Roca, five transects miss the surveyed cliff toe within the probe radius. With the source shoreline it measures 20/20 contacts at each cape. |
| W277 Espichel ramp diagnosis (`test/landscape/island-artefacts-round2.test.js`) | The assertion still requires above-water `gnd.platform` hits on the 12 former ramp pixels. The corrected rays reach water. |
| Cliff worker and synchronous parity (`test/landscape/w257-cliffs.test.js`) | The synchronous decoded-tile call uses the reconciled coast. The worker's terrain-only input uses the source coast, so the Roca cliff digest differs. |

An in-memory replay requested the source index in
`client/landscape/headlands.js` and `test/landscape/headland-audit.mjs`.
Toe continuity and cliff-worker parity both passed in 4.35 s. The W277
diagnosis still needs the assertion update described above. No Landscape
files were changed.

## Wave 30 (W302)

Ground uses Ocean's read-only `smallRiverPlan(tile)` to select the river
polygons and centrelines. The bitmap paints those features with damp
sediment (`#746852`). The base bitmap keeps W299's inland raster recovery.
Only the selected polygons leave the legacy flat waterfront-cut path.
All other water profiles keep their original terrain, material, and
shoreline paths.

The render bed follows W299's signed bank and graded surface. Broad
underwater cells keep the native lattice. Around banks and on tiles with
several centrelines, Ground samples at two metres and splits the terrain
triangles on the zero-bank contour. Dry-bank heights ease into the cut
across the two-metre signed-distance band. The nominal bed clearance is
0.36 m, with a reserve for the interpolation differences between terrain
and water. Existing pool and other managed shoreline patches take
precedence. The worker continues to transfer the baked collision grid.
Ground does not send the new faces through the collision sampler.

The public signatures do not change. The new internal builder is
`smallRiverBreaklines(tile, n, size, sample, previous)`, which returns a
render breakline plan or the original `previous` reference when no work
is needed. It takes tile-local metres and reuses the terrain's mesh key,
attributes and material. Terrain preparation limits searches to spans
of the mapped polygon and line corridor, and the river patch shares
vertices across its subdivided faces. Point-in-water probes on long
tile-local rings use an eight-metre row index with the same parity test.

The audit compares Float32 terrain triangles with the W299 water triangles
after the interpolated bank discard. The four Ribeira de Seda tiles went
from 22 emergent points to zero on W299's one-metre interior replay. A
separate half-metre test, including water-triangle centroids and samples at
the shore, measured 440,347 wet probes across nine v10 tiles at the Ribeira
de Seda, Ribeira Grande and Ribeira de Odivelas. All had at least 0.317 m
of clearance. A one-metre dry-side survey found deformation no farther
than 2.353 m from the rendered water. Seda's two camera tiles contain no
water pigment in their base texels or admitted vector paint layers. The
Tagus at Belém, Douro at the Ribeira and Alqueva checks reproduce the
pre-W302 terrain and paint digests. Both W291 platform test files pass.

Replay `vf-air-close` and `vila-formosa-air` in the existing
`tools/qa/cameras/vila-formosa-w43.json` and
`test/landmarks-sul/w287-cameras.json`. Use High on 21 June 2026 at 15:00
WEST with clear Nortada. The fixed-height poses in `seda-replay.mjs`
use the positions and elevations from the reference frames. At the cyan
wedge in `vf-air-close`, five CPU rays at (468,567), (473,587), (479,606),
(482,613) and (486,616) hit exposed Ground on `d4fe53b`. All five now hit
the W299 water first. The facets behind the water carry sediment paint
instead of `#386e73`. The terrain and paint checks are CPU evidence.
There is no browser screenshot or GPU timing for this change.

```powershell
node --test --test-concurrency=1 'test/ground/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
node --test --test-concurrency=1 '--test-name-pattern=Vila Formosa v10 submits' test/ocean/small-rivers.test.js
node client/ocean/tools/seda-replay.mjs
node test/ground/small-river-budget.mjs
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The focused river and platform run passed 29/29 checks. The Ground suite
passed 325/325 in 213.780 s. Both isolated v7 waterfront runs passed 7/7,
in 138.174 s and 129.208 s. Each waterfront run measured 396 first builds
per variant and site against `a7d71b8` under shared desktop load.

| v7 waterfront control | Wall p50 ratio, rounds 1 / 2 | CPU batch p95, rounds 1 / 2 (ms/build) |
|---|---:|---:|
| Ribeira | 1.000 / 1.049 | 39.17 / 44.17 |
| Ribeira das Naus | 1.008 / 0.982 | 33.67 / 33.83 |
| Cais do Sodré | 1.032 / 0.994 | 36.50 / 36.50 |
| Gaia | 0.968 / 0.925 | 18.33 / 15.67 |
| Aveiro | 0.995 / 1.007 | 34.00 / 33.83 |

The requested full serial run on Node 24.19.0 with a 4,096 MB heap
finished in 1,808.421 s. It passed 3,019 of 3,021 tests with zero failures.
The two skips need local raw Copernicus TIFFs. The waterfront guard passed
with paired wall p50 ratios of 1.041, 1.031, 0.971, 0.954 and 1.036 in
the site order above. Both the buildings benchmark and Ocean's W299
interior replay passed in that run.

### Tile preparation budget

The paired High base-worker replay interleaved 96 fresh v10 builds per
variant and site against `d4fe53b`, after 12 warm-ups per variant. It
includes terrain, roads, areas, buildings, yard props, Ocean and merge.
Decode and regional preparation run before each timed batch. Browser
bitmaps and GPU work are outside the Node replay. All figures below are
milliseconds per build under shared desktop load.

| v10 L0 key | CPU p50 / p95 before → after | Wall p50 / p95 before → after | CPU p50 ratio |
|---|---:|---:|---:|
| Seda `0/0/58/-99` | 31.25 / 39.00 → 45.00 / 58.63 | 38.00 / 65.23 → 57.05 / 78.44 | 1.440 |
| Ribeira Grande `0/0/80/-130` | 37.13 / 46.88 → 54.63 / 64.50 | 40.76 / 68.03 → 62.89 / 80.42 | 1.471 |
| Odivelas `0/0/-5/-325` | 23.50 / 29.25 → 33.25 / 41.00 | 28.59 / 45.16 → 40.78 / 70.98 | 1.415 |
| Belém `0/0/-185/-211` | 37.13 / 45.00 → 39.13 / 45.00 | 41.12 / 69.84 → 42.01 / 74.22 | 1.054 |
| Douro `0/0/-79/319` | 119.13 / 128.88 → 117.13 / 129.00 | 142.16 / 254.45 → 153.82 / 237.30 | 0.983 |
| Alqueva `0/0/116/-308` | 17.50 / 21.50 → 13.63 / 21.50 | 19.15 / 43.57 → 18.19 / 45.79 | 0.779 |

The +5% tile preparation target is unmet on the carved reaches. The
CPU median rises by 41.5–47.1%. Ground and Ocean share the plan identity,
but evaluate its bank field independently. The final Ocean hook also
checks the additional terrain vertices through its legacy bed pass.

### Integration requests

There are no rebake cells. Before accepting the performance criterion,
allow Ground to grade the bed from the same sampled water faces that
Ocean submits. Apply the terrain refinement before merge and skip Ocean's
vertex-only bed pass for terrain already refined by Ground. This requires
an interface change in Ocean or the worker. Verify the existing `vf-air-close`
and `vila-formosa-air` poses in the integrated renderer.

### Enum requests

None.

### Round 2 (W302)

Ground now rasterizes the rendered Ocean water triangles once per decoded
tile source. The existing zero-bank shader contour clips each triangle
before it contributes to one-metre row spans. For each wet cell, the
four raster corners retain the lowest adjacent water plane minus 0.305 m.
Since the planes and terrain faces are linear inside the cell, this also
covers the space between the samples. Ground refines only native cells
where the ceiling lowers the terrain. The outer dry cells join the
original slope and the fine vertices share normals based on their final
neighbours. The bake and collision arrays are unchanged.

`smallRiverTerrain(tile, n, size, sample, previous)` uses constant-time
raster lookups within the padded footprint and exits immediately when
Ocean returns no river plan. The cache is keyed by Ocean's tile plan,
which identifies the origin and immutable decoded vector source across
render resolutions. `smallRiverSurfaces(tile, plan)` gives Ocean a copy
of the same prepared geometry for transfer. The single dispatch change
in `client/ocean/build.js` keeps the legacy lowering for fallback meshes
and skips that scan for terrain already seated by Ground.

The focused checks again measure zero emergent points at the 440,347
wet probes across nine v10 tiles. Minimum clearance is 0.30499 m. The
farthest changed dry sample is 2.45108 m from the rendered water. Seda
keeps sediment paint and the Belém, Ribeira and Alqueva digests match.
The two-resolution regression transfers one payload's water buffers,
then verifies the other payload's water and bed from the same source.

The exact water surface already comes from the current v10 data. A
bake-time field would only be worth considering if measured client
startup or memory justified encoding another tile section. This pass
needs no rebake or shader change.

#### Paired timing

The paired High base-worker replay again used `d4fe53b` and identical
fresh v10 decodes, with AB/BA ordering in one Node 24.19.0 process.
It used 12 warm-ups per variant and 12 alternating pairs of 24 first
builds, for 288 timed builds per variant and site. The larger CPU batch
reduces Windows thread-clock quantisation. As in round 1, decode and
regional preparation ran outside the timed interval. Browser bitmaps
and GPU timings are outside this Node replay. All figures below are
milliseconds per build under shared desktop load.

| v10 L0 key | CPU p50 / p95 before → after | Wall p50 / p95 before → after | CPU p50 change |
|---|---:|---:|---:|
| Seda `0/0/58/-99` | 34.50 / 38.42 → 30.58 / 35.13 | 41.27 / 76.78 → 39.70 / 75.90 | −11.4% |
| Ribeira Grande `0/0/80/-130` | 35.83 / 40.29 → 32.54 / 39.67 | 41.34 / 89.31 → 39.79 / 69.40 | −9.2% |
| Odivelas `0/0/-5/-325` | 23.46 / 25.38 → 22.79 / 25.38 | 26.33 / 46.64 → 24.27 / 48.27 | −2.8% |
| Belém `0/0/-185/-211` | 41.67 / 46.83 → 38.42 / 42.29 | 45.70 / 91.62 → 49.34 / 106.32 | −7.8% |
| Douro `0/0/-79/319` | 115.88 / 125.67 → 116.54 / 132.17 | 142.34 / 240.45 → 140.91 / 226.92 | +0.6% |

All three affected tiles meet the +5% CPU-median limit. Neither control
selects the river field. Control variability is still visible, with
opposite CPU and wall changes at Belém. The payload digest checks isolate
the unchanged terrain and paint from this timing noise.

#### Verification

The serial Ground suite passed 326/326 tests in 266.543 s. The separate
v7 waterfront run passed 7/7 in 152.205 s. The Ground run includes the
W291 platform fixtures and their unchanged coastal controls.

The requested full serial suite passed 3,033 of 3,035 tests in
2,629.032 s with zero failures. Both skips require raw Copernicus TIFFs.
It includes the waterfront and building budgets and the W299 Seda
interior replay. In the repeated CPU camera replay, all five wedge
pixels in `vf-air-close` still hit the water first.

The cost shifted from repeated geometric queries to a denser local mesh.
Relative to `d4fe53b`, the three timing fixtures emit 34,116 → 52,362,
34,268 → 63,678, and 33,806 → 38,544 terrain triangles, respectively.
The Node timing includes their preparation. GPU frame cost and a new
browser capture were outside this round.

#### Integration requests

The read-only water geometry reuse from the first round's integration
request is implemented. No rebake cells are required.

#### Enum requests

None.

### Round 3 (W302): Seda bank footprint and Batch 38 replay

The Batch 38 `vf-air-close` capture shows the north-facing skirt behind
`0/0/58/-98`. At the rounded HUD camera pose, the worker's High terrain
occludes that skirt. Four rays through the dark band and wedge hit
upward faces on `58/-98` first, at 137.26–143.36 m ASL. Dropping that
terrain mesh from the replay exposes the skirt of `58/-99` on all four
rays. The pale-patch ray also hits `58/-98` first, at 139.14 m ASL.
The regression now checks these hits on a transferred worker payload.

The archived Round 2 `58/-98` buffers also covered all five dry probes
in a front-face-culling ANGLE D3D11 draw on the RTX 5080, using the
original 65,538 triangles and Uint16 indices. The final 48,258-triangle
candidate covered all five probes in the same pass. This rules out a dropped
draw from that count in the isolated native pass. CPU rays and this
pass do not reproduce the integrated renderer's loss of terrain with
the foreground mesh present. A transposed raster, flipped north axis
or collision between the replayed tile origins is unsupported by the
evidence. The in-game cause remains open. Both the Batch 38 baseline
and the candidate select a 512 × 592 settled terrain atlas for
`58/-98`. The three neighbouring Seda test tiles select ordinary
512 × 512 images. A second native replay exercised the settled atlas
material with both paint paths at the camera. It covered the same
650,739 terrain pixels for both and returned identical colour and
depth at the five dry probes. The native harness reported 38.016 s
to compile/link the baseline atlas program and 34.846 s for the
candidate. This timing is for the harness's material fixture.
The game's capture preset waits 30 s, and the ordinary capture path
can save a frame with programs still pending. A deferred foreground
draw is consistent with the Batch 38 evidence.

#### Round 1 exact versus Round 2 raster

The replay restored both implementations from their final patches in
`logs/W302.log` and `logs/W302.r2.log` in temporary archives of
`d4fe53b`. It compared the highest upward terrain face at the union of
both meshes' vertex coordinates, after the Ocean worker adjustment.
The tested v10 L0 sources used terrain grids at 4, 8 and 16 m spacing.
Boundary vertices at 0 and 512 m were included. All compared
coordinates had a surface in both meshes. The per-vertex report has
129,642 rows across the four tiles and three resolutions.

| Tile | Count with absolute delta > 0.05 m at 4 / 8 / 16 m | Local east × north bounds (m, rounded out) | Largest 4 m delta and local vertex |
|---|---:|---|---|
| `58/-98` | 16,594 / 16,546 / 17,260 | 293–397 × 0–512 | −2.612 m at (298, 307) |
| `58/-99` | 9,118 / 9,204 / 9,485 | 371–512 × 0–512 | −3.388 m at (396, 180) |
| `58/-100` | 8,105 / 8,268 / 8,722 | 439–512 × 0–512 | −1.843 m at (485, 471) |
| `59/-100` | 8,418 / 8,569 / 9,353 | 0–63 × 86–474 | −1.356 m at (62, 384) |

Most changed vertices are wet. Round 2 used 0.305 m of clearance versus
0.36 m in Round 1, which accounts for about +0.055 m on matching
submerged planes. The largest negative deltas are dry-bank corners,
where Round 2 applied a full wet-cell ceiling and Round 1 eased into
the bed. Some differences near the clipped east edge of `58/-100`
have analytic signed bank distances below −3 m. The W299 seam blend
affects those signed values. The physical distance to the source
polygon and the rendered wet contour are checked independently.

#### Ground changes

Clip both raster axes to a tile-local east/north lattice and discard a
plan whose size disagrees with that lattice. Keep the 1 m conservative
wet ceiling, and restore the Round 1 grade clearance and a smooth
shoulder from adjacent raster nodes. The shoulder reads Ocean's
existing samples and evaluates a missing sample only during field
construction. The field is cached by the decoded vector source and
tile origin through Ocean's plan identity. Terrain LODs share it and
retain constant-time node lookups. Native cells are selected from the
finished field. Each changed native grid vertex is written once.
Occupied row spans bound the field scan and both axes of each
interpolation lookup. The existing polygon index caches crossing
coordinates for integer northings reused during source sampling.

An interior native 4 m cell keeps its original two facets when all 25
lowered 1 m samples are within 4 cm of those facets. The native
diagonal follows the fine mesh edges, so the 4 cm bound also holds
between nodes and preserves at least 0.32 m of the 0.36 m wet
clearance. Shared edges interpolate the same two corner heights.
The bank and tile joins keep their one-metre sampling.
`58/-98` now submits 48,258 triangles, down from Round 2's 65,538.

The regression compares the native lowered-vertex sets against the
Round 1 exact signed-bank profile with a one-native-cell tolerance
on the footprint boundary, in both directions. It checks every
indexed top vertex, including added and boundary vertices, against
the admitted vector footprint padded by 3 m and the independent
rendered wet contour. It also checks the clearance across all
three terrain spacings. The nine High-resolution tiles have zero
emergent points across 440,347 wet probes. The minimum clearance
is 0.32968 m and the farthest changed dry probe is 2.99889 m from
the rendered water. The three pre-W302 control digests still match.
The existing Seda CPU replay hits the water before Ground at all
13 probes across `vf-air-close` and `vila-formosa-air`.

#### Paired timing

`node test/ground/small-river-budget.mjs` compares with pre-W302
`d4fe53b` using fresh v10 decodes and the High base-worker builders.
Decode and regional preparation run outside the timed interval.
The 12 warm-ups per variant and 12 AB/BA pairs of 24 first builds
give 288 timed builds per variant and tile. Figures are milliseconds
per build on Node 24.19.0 under shared desktop load.

| v10 L0 key | CPU p50 / p95 before → after | Wall p50 / p95 before → after | CPU p50 change |
|---|---:|---:|---:|
| Vila Formosa `0/0/58/-98` | 22.79 / 24.75 → 23.46 / 26.67 | 21.84 / 30.56 → 22.70 / 33.44 | +2.93% |
| Seda `0/0/58/-99` | 28.63 / 29.29 → 26.04 / 27.38 | 27.33 / 35.62 → 25.35 / 36.55 | −9.02% |
| Ribeira Grande `0/0/80/-130` | 31.92 / 33.21 → 29.96 / 31.92 | 30.47 / 42.63 → 29.04 / 39.53 | −6.14% |
| Odivelas `0/0/-5/-325` | 20.83 / 23.42 → 20.88 / 22.79 | 19.83 / 28.49 → 20.14 / 30.70 | +0.20% |
| Belém `0/0/-185/-211` | 35.83 / 38.38 → 33.88 / 38.42 | 35.29 / 55.63 → 34.88 / 53.73 | −5.47% |
| Douro `0/0/-79/319` | 111.33 / 115.88 → 110.00 / 114.58 | 117.04 / 170.57 → 112.41 / 154.97 | −1.20% |

All four affected CPU medians meet the +5% gate. The Vila Formosa
CPU p95 rises by 7.7%. The controls skip the river raster.

#### Verification

The final validation uses a temporary snapshot of `c4f4ae8` plus the
W302 working changes and the existing v10 fixtures. This isolates it
from concurrent changes in other modules. The Ground suite passed
328/328 in 230.567 s. The two isolated v7 waterfront runs passed
7/7 in 142.083 s and 140.219 s. An earlier Ground run missed the
Ribeira wall/CPU gate in the embedded W181 benchmark. Both
standalone waterfront runs of that earlier version passed 7/7.

The final serial full suite, including `test/buildings/benchmark.mjs`,
passed 3,035 of 3,037 tests in 1,948.774 s with zero failures.
Both skips require unavailable raw Copernicus TIFFs.

#### Integration requests

Repeat the two Batch 38 cameras in the integrated game before
accepting the patch. Gate the frame on an idle stream and program
readiness. If the band recurs, capture whether the
`gnd.terrain` draw of `0/0/58/-98` is submitted and whether its
actual program links. The world-pass draw gate in
`client/engine/frame.js` can defer a mesh without hiding its tile.
No rebake is required. A baked distance field
could avoid the first-build sampling cost if profiling warrants a new
tile section. It would need to retain the W299 water contour and
grade, including the clip-edge samples.

## Wave 30 (W305)

### Cascais marine mask and grade

The bake maps `leisure=marina` (way `155209387`) to `AREA.MARINA` and
`LC.WATER`. Its polygon covers the marina precinct as well as the basins.
`client/ocean/build.js:waterCells` gives mapped harbour water priority over
the DSM guard. It also accepts `LC.SEA` at any height. It used the vector
coast for exposed shore only, leaving the connected land in these
classified tiles wet. L1 omits the marina polygon but retains the baked
wet raster, and its coarse `PORT_BASINS` classification accepts water at
up to 2.5 m ASL. These occupancy decisions precede W291's shelf datum
and the managed quay cut.

The v10 input for way `556173671` has 3,954 wet atlas probes out of 4,245
within its footprint, at a baked grade of about 1.4–3.0 m ASL. The two
smaller cases that W304 seated are on the landward side of coastline way
`11288184`. The open basin and floating finger piers are on its seaward
side. The Capitania identifies the Molhe Norte service building and the
exposed armour around the harbour entrance. The local v4 OpenStreetMap
extract supplies the directed coast and breakwater way `1190789462`.

- [Marina de Cascais plan](https://www.marinacascais.com/mapa-da-marina)
- [Capitania do Porto de Cascais, Edital 950/2024, section 13](https://diariodarepublica.pt/dr/detalhe/edital/950-2024-871585119)
- [OpenStreetMap coastline way 11288184](https://www.openstreetmap.org/way/11288184) and [breakwater way 1190789462](https://www.openstreetmap.org/way/1190789462) (ODbL)

### Implementation

The prepared regional coast is the geometric authority on both L0 and L1,
within the Cascais engineering survey extent. The inline survey is under
2 KiB and contains its query bounds and the source coastline vertices
that identify the armoured face. The coastline supplies the land winding
and all quay footprints. Paving is generated at run time, with the original terrain
preserving higher grades. The 2.40 m ASL floor supplies missing or eroded
grades and clears the maximum model tide of +0.90 m by 1.50 m. The floor is
a visual reconstruction because the bake has no surveyed crest elevation
on the technical spur. Sheltered faces use the existing masonry material.
The breakwater and the exposed arm use the existing rock material with a
seaward-sloping toe. Tile limits clip the paving without inserting walls
across the cut.

`renderLandcover` reports paved land to both Ground paint and the Ocean
worker for whole raster cells that agree with the source coast. It keeps
mixed cells available to the water surface on the seaward side. Opaque
paving above the tide resolves those cells on the landward side. The
source landcover remains available unchanged to other consumers including
W303 and W304. Outside the survey extent or without its precise coast the
normal path applies. The implementation uses the existing materials, tile
format and regional coast preparation.

```js
marinaLandcover(tile, source) // { n, cls }, copy on first changed cell
buildMarinaQuays(tile, size, heightAt) // { meshes, heightAt } | undefined
renderLandcover(tile) // Existing API
buildTerrain(tile, opts = {}) // Existing API, heightAt includes the paved floor
```

### Validation and replay

The v10 test samples 8,445 interior one-metre probes across ways
`155209378`, `556173648`, `556173671`, `556173672`, and `556173675`.
All are covered by the L0 and L1 paving. Two probes at the technical
spur fall in a mixed cell and are physically dry at the restored
2.40 m floor. The other 8,443 have dry atlas cells as well. Ground
restores 3,422 whole 4 m dry cells across four L0 tiles and 147 whole
16 m dry cells in `0/1/-55/-53`. W304's foundation and roof elevations
are unchanged. All 369 W303 boat hulls remain afloat, with 3,321
centre, edge and corner probes wet in the candidate atlas and outside
the paved surface.

Use the High preset on 21 June 2026 at 15:00 local time. Heights are
above mean sea level and angles are in radians. The first pose is the
fixed-height replay of `cascais-marina-air` from `tour-w44.json`. The
second uses the position from the supplied low comparison image with
a north-facing bearing for the apron and the north mole. The third is
the W303 Vilamoura control. Browser rendering was excluded from the worker
validation.

| Camera | Lat, lon | Height | Yaw | Pitch |
|---|---|---:|---:|---:|
| Cascais aerial | 38.688805, -9.415123 | 90 m | 0.695 | -0.25 |
| Cascais low | 38.69126, -9.41644 | 12 m | 0 | -0.05 |
| Vilamoura aerial | 37.0738, -8.119 | 93 m | 0.52 | -0.29 |

```powershell
node --test --test-concurrency=1 'test/ground/**/*.js' test/life/marina-boats.test.js test/buildings/marine-support.test.js
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
node test/ground/marina-quays-budget.mjs
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

Ground with the W303 and W304 tests ran 343 entries in 241.90 s
on Node 24.19.0. There were 341 passes and two failure entries for
the Cais do Sodré timing comparison and its parent. All correctness
checks passed, including the W291 platform and W302 small-river tests.
Cais do Sodré reached a wall ratio of 1.068 and a CPU ratio of 1.043 in
that batch. The first isolated waterfront run passed all seven tests
in 131.61 s, with Cais do Sodré at wall 0.981 and CPU 0.963.
The second passed all seven tests in 131.49 s, with Cais do Sodré at
wall 1.002 and CPU 1.008. The final cache change passed all 47 targeted
tests in 12.35 s.

The full serial suite on the shared tree finished in 1,894.24 s with
3,060 passes, two failure entries and two skips. Both failures are the
same test in `test/engine/wave3.test.js:269`, collected twice. Its fake
renderer passes a null material to `renderBufferDirect`, where
`client/engine/frame.js:178` reads `material.map`. Ground is outside that
test's execution path. The skips require unavailable raw Copernicus
TIFFs. The final v7 waterfront budget passed all five sites in the full
run with paired wall ratios 0.956–1.039. The Buildings benchmark and
the W305, W303, W304, W291 and W302 regressions passed.

The comparison against pre-W305 `786b520` checked nine decoded v10
L0 tiles at each site. Ground and Ocean landcover, terrain mesh buffers
and marine fields matched in all 72 tiles. The last column is a
screening count of sheltered wet cells that the regional coastline
places on land with baked grade at or above 1.30 m ASL. Each site
would need an independent engineering survey to distinguish flooded
solid ground from water behind a shoreline closure or a DEM artefact.
The repair is confined to the verified Cascais extent.

| Site | Identical v10 tiles | Raised, sheltered wet cells |
|---|---:|---:|
| Belém | 9 | 0 |
| Ribeira | 9 | 0 |
| Culatra | 9 | 0 |
| Vilamoura | 9 | 2,181 |
| Lagos | 9 | 823 |
| Oeiras | 9 | 0 |
| Doca de Santo Amaro | 9 | 0 |
| Doca dos Olivais | 9 | 947 |

### Tile preparation budget

The paired High worker replay runs production base payload construction
against `786b520`, alternating fresh decoded inputs after eight warm-up
pairs. Regional preparation and decode occur before timing. The final
run used 144 pairs per tile with an estimated 63.6–76.3% external host
CPU share. It measures worker geometry, packing and bounds in Node.
Browser bitmap painting and GPU uploads are outside the timed interval.

| v10 tile | Wall p50 ms, before → after | Wall p95 ms, before → after | Wall p50 change | Thread CPU mean change |
|---|---:|---:|---:|---:|
| `0/0/-219/-211` | 45.82 → 47.73 | 65.84 → 67.52 | +4.17% | +4.92% |
| `0/0/-218/-210` | 16.77 → 17.31 | 23.91 → 27.82 | +3.21% | −0.54% |
| `0/0/-219/-210` | 63.45 → 63.52 | 99.65 → 99.99 | +0.10% | −3.69% |
| `0/0/-218/-211` | 15.11 → 15.11 | 24.77 → 20.87 | +0.05% | −4.15% |
| `0/1/-55/-53` | 90.07 → 92.51 | 128.31 → 129.48 | +2.71% | +4.10% |

The final wall medians and CPU means meet the 5% budget on all five
tiles. The north L0 wall p95 rose 16.35% under shared load even though
its CPU mean fell. The initial 72-pair run was within 5% on all wall
medians but the south L0 CPU mean rose 7.99%. Ground now reuses the
prepared vector raster and the per-tile dry-cell selection across
worker views of the decoded grid.

### Integration requests

The rendering repair uses the existing bake and affects L0 children
and L1 parent in work cell `0/-14/-14`.
Ground's local `heightAt` query includes the paved floor. To use the
new grade in walk and drive mode, carry a compact support and water
override through the L0 worker payload and the engine's ground query.
The live worker still transfers the decoded collision grid.

### Enum requests

None.

## Wave 30 (W310)

### Terrain colour shader

The terrain material still uses the plain and settled-atlas source
layouts. Frontage rows remain optional within the settled program.
Ground emits only the stone and frontage helpers used by that
program. The separate calçada material continues to use the square
motifs. Terrain applies its Fourier paving terms in the original
order from a constant coefficient table.

The Ground composition folds repeated coast and landcover taps into
loops. The order of coastline candidate selection, the bilinear
nesting, and the number of neighbour samples stay the same. A shared
zero-valued uniform keeps the stencil starts dynamic. The categorical
Landscape branch switches on the decoded cover byte, and the Alpine
and Monsanto finishes each have one call site. The Ground wrapper
matches those source expressions as complete units and leaves a
chunk's original code in place when its expression differs. The
source budget test checks that the current patch chain still matches.

The signatures of `createTerrainMaterial(ctx, bitmap)` and
`createGroundMaterials(ctx)` stay the same. The change runs in the
material compile hook. It adds one scalar integer uniform and keeps
the sampler count, program keys, worker payload and tile format.
Ground workers do not enter the material hook during tile preparation.

### ANGLE analysis

The W307 reproduction ran against the local v10 `0/1/-12/-140`
and `0/1/-11/-140` tiles. Both have a 256 × 336 atlas with zero
frontage rows. Tests used Windows ANGLE/D3D11, a GeForce RTX 5080,
driver 32.0.16.1088, and Node 24.19.0. Times are wall-clock under
shared desktop load, in separate ANGLE processes on the same host.
The reproduction takes no measurements from the game browser.

| Ground colour variant | Baseline compile + link | W310 compile + link |
|---|---:|---:|
| Plain painted | 43.989 s | 17.146 s |
| Settled atlas | 32.702 s | 16.482 s |
| Atlas, frontage branch disabled in the fixture | 31.414 s | 19.039 s |

The 5 s acceptance ceiling is still exceeded. The paired atlas
readback program translated GLSL in 88.3 → 79.6 ms and linked in
27.475 → 18.862 s. Translation is a small portion of this delay.
The effects interact in the compiler. An ablation delta measures
link latency for that program and cannot predict GPU draw time.

| Ablation | Native D3D11 link |
|---|---:|
| Baseline plain, coast disabled | 18.548 s |
| Baseline plain, cover filter disabled | 24.212 s |
| Baseline plain, granite finish disabled | 25.360 s |
| Baseline plain, outcrop disabled | 27.299 s |
| Baseline plain, near detail disabled | 29.758 s |
| Baseline atlas, frontage disabled | 31.916 s |
| Intermediate compacted plain, coast disabled | 14.167 s |
| Intermediate compacted plain, main Landscape mask gates disabled | 8.298 s |
| Intermediate compacted plain, both groups disabled | 4.292 s |

The biggest ablations are shared Coast and Landscape paths. The
swash evaluates adjacent coast tiles, a four-point surface stencil,
shore gradient and three exposure rays. The native landcover path
uses a dynamically indexed 32-entry class table. Cover filtering
and outcrops call it from several taps. The optimised source has
more loops because it rolls previously repeated calls. The source
body preserves sample count and ordering, including the 18 frontage
Fourier terms. The translated source shows the rolled bounds. The
native fixture has no DXBC inspection to count FXC unrolling.

The counts below refer to the neutral Ground patch fixture used by
W307. In each cell, values are fragment characters / lines / tokens /
loops. The profiler counts identifier and punctuation tokens after
removing comments.

| Patch applied | Plain | Settled |
|---|---|---|
| Base test fixture | 1,013 / 30 / 227 / 0 | 1,013 / 30 / 227 / 0 |
| Ground, with frontage-only helper inclusion | 4,679 / 110 / 1,367 / 0 | 17,500 / 373 / 5,179 / 3 |
| Coast | 17,761 / 387 / 5,154 / 4 | 30,582 / 650 / 8,966 / 7 |
| Landscape and snow | 83,739 / 1,693 / 25,525 / 5 | 96,560 / 1,956 / 29,337 / 8 |
| Outcrop | 90,055 / 1,805 / 27,612 / 9 | 102,876 / 2,068 / 31,424 / 12 |
| Volcanic | 101,917 / 2,012 / 31,099 / 9 | 114,738 / 2,275 / 34,911 / 12 |
| Wetness | 102,161 / 2,022 / 31,147 / 9 | 114,982 / 2,285 / 34,959 / 12 |
| Compacted | 103,457 / 2,097 / 31,443 / 13 | 116,314 / 2,360 / 35,257 / 16 |

The atlas baseline had 131,626 GLSL characters, 2,662 lines,
40,573 tokens and 11 loops in the paired draw. ANGLE's translated
atlas HLSL went from 321,640 characters, 8,142 lines, 86,629
tokens and 22 loops to 319,924 characters, 8,266 lines, 86,447
tokens and 32 loops. The shader receives the live mode flags in
both variants. Removing both main effects was an ablation only.

- [Microsoft HLSL loop attributes](https://learn.microsoft.com/windows/win32/direct3dhlsl/dx-graphics-hlsl-for)
- [ANGLE D3D11 compile configurations](https://chromium.googlesource.com/angle/angle/+/9d737966acdf628a7cb4e12e4781179ea3be5d7b/src/libANGLE/renderer/d3d/d3d11/Renderer11.cpp)

### Pixels and reproduction

The native test compares RGBA8 results against `683c3bc`. It
uses the local v10 terrain triangles, raster pigments, atlas
rows, Landscape textures, and coast mask data. The test samples
each tile top-down on a 256 × 256 target with a fixed basis and
the W307 colour fixture. The frame excludes browser lighting,
post-processing and neighbouring scene meshes. Drawn pixels exclude
those clipped by the existing coast discard. Every channel matched,
including alpha, across 326,479 drawn pixels.

| Site | Tile | Drawn pixels | Maximum channel delta |
|---|---|---:|---:|
| Belém | `0/0/-184/-211` | 64,431 | 0 |
| Rocha aerial | `0/1/-11/-140` | 65,536 | 0 |
| Vila Formosa aerial | `0/0/58/-98` | 65,536 | 0 |
| Culatra | `0/0/51/-580` | 65,440 | 0 |
| Pico do Arieiro | `1/0/-24/-25` | 65,536 | 0 |

Run on Windows from the repository root. The optional
`ANGLE_DIR` points to a locally installed ANGLE DLL pair.

```powershell
node test/render/rocha-atlas-link.mjs
node test/ground/terrain-compile.mjs --stages
node test/ground/terrain-compile.mjs --pixels
node test/ground/terrain-compile.mjs plain plain+no-coast plain+no-landscape settled settled+no-frontage
node --test --test-concurrency=1 'test/ground/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Node validation

The Ground run finished in 186.079 s with 329 passes and two
failure entries. Ribeira exceeded its paired W181 budget (wall
1.056 against a 1.055 limit and CPU 1.057), which also failed the
parent test. All Ground correctness checks passed.

The first isolated waterfront run finished in 109.519 s with
five passes. Ribeira das Naus exceeded the paired budget (wall
1.071, CPU 1.072) and its parent also failed. The second run passed
all seven tests in 105.349 s. For Ribeira das Naus, it measured
wall 1.009 and CPU 0.996. These tests time the worker build without
the terrain shader material. The shader change leaves the threshold
and test implementation intact.

The full serial run with a 4,096 MB Node heap completed in
1,253.334 s. It recorded 3,070 passes, two failure entries and
two skips out of 3,074 tests. Ribeira exceeded its W181 gate again
(wall ratio 1.055 rounded, CPU 1.053) and failed its parent test.
The skips require raw Copernicus TIFFs. The terrain source budget,
Ground correctness suite and Buildings benchmark passed.

A separate paired High v10 replay compared the live worker build
with `683c3bc`. It alternated 48 fresh decoded tiles per revision
and site in one process after 12 warm-up pairs. Timings cover
base-payload worker construction after regional preparation and
decoding. Bitmap painting and shader linking are outside this timed
interval. Mesh arrays matched on every control before timing.

| Tile | Wall p50 ms, base → W310 | Wall p95 ms, base → W310 | Thread CPU p50 / p95 ms, base → W310 | Thread CPU mean change |
|---|---:|---:|---:|---:|
| Rocha `0/1/-12/-140` | 24.57 → 25.73 | 34.14 → 32.38 | 23.50 / 35.00 → 23.50 / 35.25 | +1.48% |
| Rocha `0/1/-11/-140` | 20.13 → 20.27 | 24.53 → 24.82 | 19.50 / 23.50 → 19.50 / 23.50 | +1.76% |
| Vila Formosa `0/0/58/-98` | 25.27 → 25.09 | 35.57 → 34.86 | 23.50 / 35.25 → 23.50 / 35.25 | −2.53% |
| Belém `0/0/-184/-211` | 46.91 → 47.80 | 57.81 → 55.30 | 43.00 / 58.75 → 43.00 / 54.75 | +2.90% |

The p50 CPU batches were equal at all four controls on the shared
desktop. The small mean and wall differences vary by tile. These
runs do not establish an idle-machine distribution.

### Integration requests

The integrated cold-load time and full-frame pixel parity still
need review. Use High, v10, on 21 June 2026 at 15:00, with
`rocha-air` from `tools/qa/cameras/stall-w43.json`,
`belem-blue` from `tour-national.json` at 12:00,
`vf-air-close` from `vila-formosa-w43.json`,
`culatra-village-low` from `wave29-W280.json`, and
`pico-arieiro-eye` from `tour-w41.json`. The W307 program
telemetry can identify link times for the full sun, shadow and
atmosphere pass. A separate compiler development pass should
isolate the Coast sample graph and Landscape cover implementation
with their owners. No rebake is required.

### Enum requests

None.

## Wave 30 (W317)

The street-light fixture profiles use the lamp-head heights in the Props models.
Each direct contribution is proportional to the incidence cosine divided by
squared distance. A cubic taper brings it to zero between 2.2 and 4.2 head
heights from the projected beam centre. A separate density term sums
low-intensity contributions from adjacent fixtures within 36 m. The final
response applies a rational shoulder to the sum and multiplies it by the paving
albedo. The current three fixture models use warm-white tints. The modern
fixture uses the 4000 K Planckian chromaticity `x = 0.3805, y = 0.3768`
converted to linear sRGB and normalized by red. The catalogue has no fixture
explicitly identified as sodium. [Planckian chromaticity reference](https://www.gerardharbers.com/cie_book/illuminants/blackbody.html),
[W3C XYZ to linear sRGB conversion](https://www.w3.org/TR/css-color-4/#color-conversion-code).

The road worker adds two unnormalised byte profile IDs per vertex in
`aStreetProfiles` when it emits `aStreetPools`. IDs identify the existing pair
of projected centres and are constant on each triangle. Zero indicates an
absent light. Lamp positions, road geometry, wet glint inputs and tile bytes
retain their original formats. The placement plan uses unit scale for all three
street fixtures.

### Interfaces

```js
streetLampProfile(model)                            // frozen { id, height, power, tint } | undefined
streetLampDirect(distanceSquared, height, power)    // normalised direct irradiance
createStreetLightGrid(instances)                     // (positions, bounceOnly = false) => Uint8Array | undefined
streetPavingRadiance(albedo, irradiance, night)      // scene-linear RGB reference
patchStreetIrradiance(shader, anchor)                // void
```

The grid reads the streamed lamp instance matrices and accepts tile-local
three.js positions. Its three normalised byte channels store RGB in the range
0–2. The optional bounce-only mode supplies the road's broad component while the
shader evaluates the two direct terms from its road attributes. Receivers more
than 4 m above or below a lamp base do not pick up its sampled light. Sampling
is tile-local, matching the existing paving sampler. Lights across a tile
boundary and occlusion by walls are outside the current model.

### Verification

`node --test test/ground/street-irradiance.test.js` passed all six checks.
The 26 m, 4 × 4 fixture grid measured 7.13:1 centre-to-gap luminance with
ornate lanterns and 4.53:1 with modern poles, using the same limestone albedo
and zero ambient in both samples. The wall-lantern direct term measured a
gradient of 0.000006719 relative irradiance per metre over the 2 cm interval
centred at its cut-off.

The decoded v10 Comércio control (L0 `0/0/-171/-208`) had 33 lamps within
85 m of the probe and 30,741 lit calçada vertices in the tile. The mapped
square is 72.44 m from the nearest tile edge, beyond the 36 m fill radius.
Of the lit tile vertices, 8,374 had nonzero bounced light and the same
quantised red weight with the direct term removed. Existing nine-control
hashes compare the original fields and positions after omitting the new
profile attribute. The Props tests verify that attribute independently
against each fixture and triangle.

The native ANGLE/D3D11 test on the RTX 5080 linked both diffuse paths and
returned identical float RGBA for all 8,192 daytime calçada pixels. Its
paired 1440p GPU medians were 0.127 → 0.123 ms for paving with a sampled
field, and 0.128 → 0.135 ms for the ribbon shader with two model IDs. The
corresponding paired p95 deltas were −0.003 and +0.009 ms. The fixture uses
a single full-target draw, so integrated timing and the named daylight
camera still need an engine capture. No browser was started.

The Ground, Props and terrain source-gate run passed 411 checks in 168.075 s.
The composed plain and settled terrain source gates measured 102,827 and
115,684 characters, with 10 and 13 loops. The Landscape and Coast source
gates also passed. The full run measured 77,693 added characters and two
loops for Landscape, and 13,508 fragment characters and four loops for Coast.

The two isolated `v7 waterfront terrain` runs passed 7 of 7 checks each in
116.954 s and 128.227 s. Each control alternated 396 first builds per
variant against `a7d71b8` under shared-machine load. The highest paired
median wall/CPU ratios across both runs were 1.025 and 1.036.

The full serial suite with a 4,096 MB Node heap ran
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
It finished in 1,276.675 s with 3,081 passed, zero failed and two skipped
out of 3,083 checks. The largest waterfront wall median ratio in that
run was 1.051 at Ribeira, with CPU ratio 1.066. The control's absolute
candidate wall p50/p95 were 32.53/43.98 ms under load and its reference
wall p50/p95 were 30.89/44.25 ms. The gate passed.

### Integration requests

The active street diffuse hook and main-thread weight upload are both in
`client/render/`, outside W317. Apply the following wiring to activate the
prepared implementation. The legacy shader is still active until it lands.

1. In `client/render/night-lighting.js`, import `patchStreetIrradiance` from
   `../props/street-light-profile.js`. For materials named `gnd.asphalt`,
   `gnd.calcada` or `gnd.sett` without `userData.streetSurface === true`, add
   `aStreetProfiles: [0, 0]` and `aStreetIrradiance: [0, 0, 0]` to the default
   attributes. Build the existing vertex hook and fragment varying declarations
   as usual. On these three materials call `patchStreetIrradiance(shader, anchor)`
   in place of the existing diffuse-pool block and append `:w317` to the
   program cache key. Keep `uStreetPoolNight`, `vStreetPools`, `vStreetPosition`
   and `vPavingPool` declarations for Ground's wet surface shader. Other
   materials can continue through the existing branch.
2. In `client/render/plugin.js`, import `createStreetLightGrid` from the same
   module. Collect the geometries with the existing three `AREA_SURFACES`
   keys and a position attribute, including the road geometries with
   `aStreetProfiles`. Index `payload.instances` once per tile and bind a
   normalized `new context.THREE.BufferAttribute(values, 3, true)` as
   `aStreetIrradiance`, using
   `sample(geometry.attributes.position.array, Boolean(geometry.attributes.aStreetProfiles))`.
   Omit the attribute if the sampler returns `undefined`. Keep the W182
   `aPavingPool` pass and `PAVING_LIGHTS_CHANGED` event for wet glints and
   landmark overlays. Geometry replacements and staged tile attachments should
   follow the same invalidation rules as those weights.
3. Capture `n-baixa-augusta`, `n-coimbra`, `n-evora` and `n-alfama-eye` from
   `tools/qa/cameras/night-w54.json` in High on v10, clear Nortada, 21 June
   2026 at 21:30 and 23:30. Compare against `logs/tour-w54/nt2-sheet.png`
   and `logs/w53-evidence/k16-sheet0.png` / `k16-sheet1.png`. Repeat
   `day-baixa-augusta` at 15:00 for the integrated pixel comparison and
   measure the night scene GPU delta against the 0.1 ms target. Use the same
   day and night exposures for each pair.

The lamp plan and new attributes are built from the decoded tile. No cells
need a rebake.

### Enum requests

None.

## Wave 30 (W318)

### Wave 40 brief — Unpaved ground at eye height

The four survey cameras look across L0 settled terrain. Santarém hits the
urban-lot class, where the old mineral detail samples the horizontal plane
and stretches across the rising terrain. Bragança hits compacted earth.
Leiria and Castelo Branco also see exposed settled cells without active
yard weights. These cells previously received the coarse base pigment and
the generic terrain noise.

The Ground shader uses a hashed, rotated 0.277 m lattice with jittered
pebbles and a separate finer grit pattern. Pebble width on dirt is about
1.5–5.5 cm and the larger gravel reaches about 8.9 cm. The rendered facet's
3D derivatives give the rise from each stone centre, so its shading follows
distance along the surface. The projected pixel footprint in metres fades
unresolved grit and stone edges. Inland sand uses finer grit and irregularly
modulated ripples about 14 cm apart. The effect starts fading at 10 m and is
zero at 30 m. In that interval the settled terrain gives the new detail
priority over the older horizontal mineral modulation. The zone-metric
phase wraps every 8,192 m and is independent of the floating origin.

Ground's L0 bitmap puts exposed settled coverage in the existing mask rows,
immediately right of the 64 × 64 yard weights. The bitmap dimensions, colour
rows and frontage strip stay the same. The coverage respects mapped areas
and the frontage blend. It includes school lots already marked as exposed
by the settlement planner. Explicit dirt and gravel share the existing
`gnd.dirt` mesh and now carry style bytes. Inland sand polygons and sand
ribbons use the same style field on `gnd.sand`. The beach style keeps its
coastal shading. This adds no samplers, shader variants or draws.

```js
createGroundMaterials(ctx) // material map, including gnd.dirt and gnd.sand
createTerrainMaterial(ctx, bitmap) // independent terrain material
paintGroundTexture(tile, size = 512) // ImageBitmap with optional exposure beside settled weights
settledSurface(tile, grid, size) // { cover, mask, paving?, exposed? } | undefined
looseGroundGLSL(sand = false) // GLSL source for the material's aggregate or sand function
```

`exposed` is north-first RGBA8 and is present for L0 settled atlases.
Older painted atlases have black in those columns and still load. Roads
already carry `SURF.DIRT`, `SURF.GRAVEL` and `SURF.SAND`. PTT1 area records
have no per-area surface field, so the four survey views use the established
terrain classification. An otherwise generic mapped plaza keeps its paving
when the bake supplies only `AREA.PLAZA`. Dedicated sand lots use
`AREA.SAND`. No tile rebake is required.

### Native ANGLE verification

Native ANGLE/D3D11 on an RTX 5080, driver 32.0.16.1088, compared with
`530ae5a` on the same host. The fixture measures GLSL translation and native
link together under shared desktop load.

| Compile order | Program | Baseline | W318 |
|---|---|---:|---:|
| Candidate first | Plain | 7.434 s | 7.379 s |
| Candidate first | Settled | 9.281 s | 9.246 s |
| Baseline first | Settled | 10.935 s | 10.418 s |

The composed plain program remains at 102,827 characters and 10 loops.
The settled program uses 116,931 characters and 13 loops against the limit
of 117,000 and 16. Fragment sampler counts are 15 for plain and 16 for
settled. The compaction, Landscape and Coast code paths are shared with the
baseline. The inherited link times still exceed the earlier 5 s goal.

`town-frontage-angle.mjs --w318` replays v10 terrain and the mapped occluder
geometry at 1280 × 720, with High detail. It compares terrain display RGB
before lighting and post-processing. All 218,574 pixels farther than 30.1 m in the
paired readbacks were identical, including the 172,872 visible Mafra
terrain pixels. The bitmap fixture uses the worker's raster and atlas
weights and uses the vector meshes for occlusion.

| Pose | L0 tile | Eye height ASL | Visible near terrain pixels changed |
|---|---|---:|---:|
| `s-santarem` | `0/0/-94/-94` | 114.05 m | 261,515 / 272,339 |
| `s-braganca-cidadela` | `0/0/224/464` | 646.09 m | 622,762 / 624,743 |
| `s-castelo-branco` | `0/0/106/33` | 403.35 m | 227,200 / 290,370 |
| `s-leiria-castelo` | `0/0/-113/17` | 61.58 m | 179,148 / 193,344 |
| `lm-mafra` | `0/0/-203/-158` | 273.01 m | No terrain within 30 m |

The paired GPU p50/p95 deltas were +0.001/+0.004 ms at Santarém and
+0.003/+0.007 ms at Bragança. These numbers time the native terrain draws
with occlusion set up beforehand. They exclude the rest of the game frame.

At 2560 × 1440 the paired GPU p50/p95 deltas were +0.008/+0.010 ms in
Santarém and +0.014/+0.070 ms in Bragança. Mafra's 691,706 visible terrain
pixels matched exactly. Six other terrain pixels beyond 30.1 m differed
by at most 5.96e-8 on the 0–1 scale. The separate `gnd.dirt` and
`gnd.sand` programs linked in 52 ms and 491 ms in the same ANGLE run.

### Reproduction

```powershell
node test/ground/terrain-compile.mjs plain settled --compare=530ae5a --reverse
node test/ground/terrain-compile.mjs settled --compare=530ae5a
node test/ground/town-frontage-angle.mjs --w318
node test/ground/town-frontage-angle.mjs --w318 --1440p
node --test --test-concurrency=1 'test/ground/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Node validation

The first Ground suite recorded 339 passes and one failure among 340
checks in 180.973 s. The failing frontage test expected its existing
canvas upload order. The exposure mask now follows that upload and writes
the same disjoint bitmap rectangle as before. The targeted atlas and
material rerun passed all six checks in 0.549 s. The five waterfront and
four other street payloads retain their reference digests after stripping
the additional dirt and sand style bytes. The new road and area fixtures
test those bytes directly.

Both isolated v7 waterfront runs passed all seven checks, in 103.444 s
and 101.153 s. Each control alternated 396 first builds per variant
against `a7d71b8` under shared desktop load.

| Site | Wall p50 ratio, run 1 / 2 | CPU ratio, run 1 / 2 | Candidate CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.013 / 1.002 | 1.013 / 1.026 | 33.83 / 33.83 |
| Ribeira das Naus | 1.023 / 1.002 | 1.040 / 1.025 | 31.17 / 28.67 |
| Cais do Sodré | 0.992 / 0.969 | 1.002 / 0.969 | 28.67 / 31.17 |
| Gaia | 0.951 / 0.942 | 0.968 / 0.886 | 13.17 / 13.00 |
| Aveiro | 0.993 / 0.983 | 0.978 / 0.995 | 28.67 / 26.17 |

The full serial run with the 4,096 MB Node heap completed in 1,107.711 s.
It recorded 3,081 passes, one failure and two skips out of 3,084 checks.
The corrected Ground atlas test, the waterfront benchmark and the Buildings
benchmark passed. Concurrent Props edits caused the import of
`CROWN_LEAF_DEFORM` to fail when the runner reached
`test/buildings/shop-lighting.test.js`. After the Props files were consistent
again, rerunning that file passed all six checks in 0.306 s. Both skipped
checks require raw Copernicus TIFFs.

### Integration requests

Capture the four named poses from `tools/qa/cameras/eye-cities-w56.json` in
High on v10, 21 June 2026 at 10:30 in clear Nortada. Use the existing exact
eye-height tool with a 1.7 m clearance and the saved yaw and pitch. Compare
the first 10 m against `logs/tour-w56/nearfield-ground-sheet.png`. Use
`lm-mafra` from `tools/qa/cameras/landmarks-w53.json` at 16:00 for the aerial
control. The integrated render, lighting and final frame GPU cost await
that capture. No browser was started during W318.

### Enum requests

None.

## Wave 30 (W320)

### Wave 40 (W320)

Ground passes its existing frontage coverage to the close Landscape finish.
The shader uses one bounded atlas-sampling stencil across both detail scales
and their three ordered triplanar projections. The same loop skips unused
projections and drops the fine band when its pixel footprint is unresolved.
The two terrain program keys, texture slots and other W318 surfaces retain
their existing interfaces. The terrain bitmap, meshes and baked tile
records need no changes.

```js
createTerrainMaterial(ctx, bitmap) // existing terrain material factory
compactTerrainShader(shader) // replaces the composed detail stencil in place
```

### Terrain compiler measurements

The requested `node test/ground/terrain-compile.mjs plain settled` command
ran before and after the edit on native ANGLE/D3D11, RTX 5080, driver
32.0.16.1088. Times include GLSL translation and link, under shared
desktop load. Each paired run uses a single EGL context and the exact
Ground and Landscape sources from `71ca4bc` for the reference.

| Run | Plain reference → W320 | Settled reference → W320 |
|---|---:|---:|
| Separate before and after commands | 20.229 → 7.407 s | 14.281 → 9.619 s |
| Paired, W320 first | 9.534 → 8.094 s | 11.711 → 11.756 s |
| Paired, reference first | 6.972 → 8.326 s | 9.451 → 10.862 s |

The 0.5 s regression limit passed in the W320-first pair. The reference-first
pair measured regressions of 1.354 s and 1.412 s. A stable comparison under
shared load remains unresolved. The direct after link took 7.313 s and
10.031 s of process CPU time.
Rolling the entire cover phase and adding a second loop around the detail
pass were profiled and discarded.

The W310/W318 composed source caps passed with 102,675 characters and 11
loops for plain, and 116,796 characters and 14 loops for settled. The
standalone W312 Landscape source cap passed with 77,334 added characters,
23,967 added tokens and two loops. Frontage atlases reuse the settled
program. The paired terrain draw at 1440p added at most 0.090 ms at p95
across the six saved poses in the final replay.

### Test commands

```powershell
node test/ground/town-frontage-angle.mjs --w320 --1440p
node test/ground/terrain-compile.mjs plain settled
node test/ground/terrain-compile.mjs plain settled --compare=71ca4bc
node test/ground/terrain-compile.mjs plain settled --compare=71ca4bc --reverse
node --test --test-concurrency=1 'test/ground/**/*.js' 'test/landscape/**/*.js'
node --test --test-concurrency=1 '--test-name-pattern=v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

The combined Ground and Landscape run passed 550 of 550 tests in
291.484 s. It covered the sampler budgets of 15 fragment units for plain
and 16 for settled, the terrain source gates and the existing street
and waterfront payload checks.

The two isolated v7 waterfront runs passed all seven tests in 110.716 s
and 99.549 s. Each control alternated 396 first builds per variant against
`a7d71b8` under shared desktop load.

| Site | Wall p50 ratio, run 1 / 2 | CPU ratio, run 1 / 2 | W320 CPU batch p95, ms/build |
|---|---:|---:|---:|
| Ribeira | 1.034 / 1.035 | 1.013 / 1.043 | 36.50 / 31.33 |
| Ribeira das Naus | 1.004 / 1.008 | 1.003 / 1.011 | 28.67 / 28.50 |
| Cais do Sodré | 1.009 / 0.974 | 1.030 / 1.001 | 31.17 / 31.33 |
| Gaia | 0.931 / 0.952 | 0.976 / 0.953 | 15.67 / 15.67 |
| Aveiro | 1.002 / 1.006 | 1.023 / 1.018 | 31.33 / 31.33 |

The full serial command completed in 1,029.015 s. It passed 3,089 of
3,091 tests with zero failures and two skips for unavailable raw
Copernicus TIFFs. The full-suite waterfront gate passed, with paired
wall p50 ratios of 0.927–1.025 and CPU ratios of 0.897–1.048. The
W313 terrain coast cap passed with 13,508 fragment characters and four
loops. The Buildings benchmark passed in that run.

### Integration requests

The four eye poses, aerial controls and the ANGLE readback are documented in
`client/landscape/NOTES.md`, Wave 30 (W320). Capture the integrated terrain
with the same v10 cameras to check final lighting and frame time.

### Enum requests

None.

## Wave 40 (W354)

### Street audit, in priority order

1. **Crossings.** No paint on the asphalt at shared footway nodes. At L0 use a transverse interior footway vertex within 0.5 m vertically, reject overpasses and tunnels, and require 5 m of approach. The 3.2 m crossing has 0.50 m bars and gaps, inset at the kerb.
2. **Stopping position.** Interrupt the centre dashes and paint a 0.40 m approach line on the approaching half, full width on one-way streets.
3. **Lane paint.** The previous uniform 94 mm stripe now has a 120 mm urban or 150 mm motorway stroke and a 2/6 m or 4/12 m dash cycle. Suppress dividers below 2.45 m per lane.
4. **Motorway shoulders.** Two-lane motorways had no edge stripe. A darker shoulder and 200 mm continuous lines now fit inside the carriageway. Existing barriers remain outside this material.
5. **Bus stops.** The nearest eligible kerb to a mapped boarding point gets yellow end returns, a 12 m line and directional white BUS strokes. No evidence for reserving a complete road lane in the decoded flags.
6. **Asphalt wear.** Two broad wheel paths per lane replace the uniform grain-only finish. Wear fades with lateral pixel size.
7. **Resurfacing.** Deterministic short cuts in road coordinates use a dark sealed edge and filtered fill. The treatment stays off runways, taxiways and unmarked pedestrian surfaces.
8. **Drainage.** Kerbed streets get a 27 cm channel, transverse stone joints, a seam and alternating slotted grates. No new drain meshes.
9. **Kerbs.** The existing 15 cm raised faces are real geometry. The finish now breaks up continuous lengths with filtered joints, retaining the slope-drape exception.
10. **Tram grooves.** Lisbon and Porto already use supported heads 8 mm above the bed, with an inset channel at 2 mm. Increased the contrast of the steel and channel instead of adding another rail strip.
11. **Calçada.** Added a dark edge course to granite ribbons. Retained the 14 cm granite setts, named Lisbon motifs, Madeiran 4 × 5 cm pebbles and Azorean 5 × 6.25 cm stones. Existing patterns and antialiasing already distinguish the cities.

Roundabouts retain the junction cuts, with general lane wear and paint following the existing curves. Parking areas lack individual stall directions. Speed humps lack reliable locations and heights. Neither gains speculative markings or obstacles. At 100–300 m, the long shoulder lines and road tone carry most of the change. The small lettering and slots are close-range details. Dimensions are visual design choices, not a survey of posted controls.

### Interfaces and integration

Public interfaces unchanged. Internal `planPaint(entries, points) → void` annotates fresh road entries and `paintMode(entry, lanes) → number` encodes a single station per eligible road in the existing third component of the asphalt attribute. The shader decodes the mode in eighths. Pages encode 1–4 lanes, one/two-way crossings or left/right boarding and positions up to 479.75 m in quarter metres. Crossings take priority. No new attributes, batches, samplers, overlays or placement passes. The nine legacy street payloads still check the original hashes after reconstructing the lane count only. Separate tests check the packed events and identical positions and indices.

The parallel Landscape shader compactor stripped indentation and interned zero constants, breaking the terrain switch and granite rewrites. Ground now recognizes both layouts and reconstructs outer branches by brace depth to protect nested orchard cases. Unchanged limits and shader assertions. No files outside Ground, its tests and the W354 camera exception were edited.

### Reproduction and offscreen results

- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354.json --fix --out test/ground/w354-verified.json` (use a new output path). Final poses 8/8 clear with zero displacement after a 1 m correction in Ponte de Lima.
- `node --max-old-space-size=320 test/ground/w354-angle.mjs` uses installed native ANGLE DLLs and Git baseline d885414. No browser. NVIDIA RTX 5080 D3D11. The fixture projects a 36 m asphalt strip at 45 degrees with 60 degree vertical field of view, 640 × 360 float readback, counting a change of at least 2/255 in any linear RGB channel over the entire frame.

| Fixture | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Crossing | 19.130% | 1.938% | 0.078% |
| Bus stop | 17.669% | 1.889% | 0.070% |
| Motorway | 23.727% | 2.546% | 0.111% |

For the camera pass the probe projects decoded v10 High detail 2 asphalt from a 3 × 3 tile window. GPU timings use 24 alternating pairs of four draws at 2560 × 1440. Paired p95 changes in ms were Avenida da Liberdade +0.010, Odivelas +0.005, A1 +0.003, Funchal +0.001, Baixa, Porto, Ponte de Lima and Ponta Delgada +0.000. Avenida had the most asphalt pixels, 75,096 of 230,400, of which 43,831 changed. The 0.2 ms increment was met for this pass. This isolates albedo, with road-coordinate grain and no depth occlusion, lighting, wetness, buildings or other materials. It does not measure whole-frame cost or establish integrated visibility. Baixa and Porto had only 1,258 and 1,020 covered asphalt pixels respectively.

### Integration requests

No rebake or enum requests. Check the integrated views for occlusion, particularly footway ribbons over crossings, and full-frame High p95. The crossing and bus markings are inferred, can miss split ways and tile edges, and should not be used as traffic rules. Mapped control types and bus-lane geometry would allow more precise placement.

### Test and performance record

- Node 24.19.0. The first serial Ground run had 276 passes and 18 failures in 294 tests, including memory failures, the narrow-road mode assertion, the parallel Landscape change and the legacy payload hashes. Targeted reruns passed 68/68 and 10/10 after fixes. The initial native probe ran out of memory under concurrent load. The bounded invocation above completed.
- The two requested isolated runs of `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` passed 7/7 in 299.238 s and 3/7 in 271.764 s. The second missed the timing thresholds on Ribeira, Ribeira das Naus and Cais do Sodré. The group failure counts separately.
- The requested full run, `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`, ran once in 5,035.698 s. 3,533 tests, 3,526 passed, 5 failed, 2 skipped for unavailable raw DEM TIFFs. The five were Ribeira (wall 1.122, CPU 1.094) and its parent, two QA simulations blocked by Windows UserDataDir policy verification, and the 90 s native exposure timeout. The exposure replay passed alone in 51.927 s. The two policy checks still failed. No browser or security settings were changed.
- An intermediate isolated replay passed 4/7. In a separate alternating W354 vs d885414 road-only probe on the v7 Ribeira control, both produced eight batches and 39,443 triangles. Over 100 samples after 20 warm-ups, paint planning took 0.1545/0.3173 ms wall p50/p95. Mean thread CPU for the road build was 16.09 ms before and 16.87 ms after, including probe instrumentation.
- Kept stations integer until material emission, indexed eligible boarding ways, avoided subdivision for existing short road spans, skipped bins on small squares and used ordered two-row bins for larger square boundaries. The full suite preceded the last integer and road optimizations. `node --test --test-concurrency=1 "test/ground/*.js"` on the final code passed 341 of 343 tests in 360.890 s. Only Cais do Sodré (1.065 wall, 1.086 CPU) and its parent failed. All nine street payload controls, the 30 ms dense L0 test and the 20 MB allocation gate passed (18,633,727 sampled bytes/build over 45 builds).
- `node test/ground/terrain-compile.mjs plain settled` linked both variants in ANGLE. Plain had 102,720 characters and 11 loops, settled 116,841 and 14. `node client/ground/benchmark-platforms.mjs data/tiles-v8 d885414` preserved bytes and triangles on Espichel, Peniche, Arrábida, São Miguel and Ribeira (3,485 / 1,124 / 1,113 / 9,402 / 0 triangles). Terrain wall p95 varied in both directions, including 24.11 to 30.30 ms on Peniche. No limits or expected hashes were relaxed.
- Two further isolated runs on the final code passed 5/7 in 236.099 s and 4/7 in 216.990 s. Ribeira missed both (wall/CPU 1.080/1.041 and 1.079/1.074). Cais do Sodré missed the second (1.072/1.067). The other three controls passed both. The required wall ratio ≤1.055 or CPU ratio ≤1.020 is **not consistently met**. Repeat on an idle integration machine and profile the combined terrain, roads, areas and merge path against a7d71b8 before signing off the waterfront budget.

### Round 2

**Aliados.** The dark stripe followed a procedural 14 cm inset on a granite ribbon. In v10 the nearby tram way 165660770 runs behind the original observer (nearest distance about 15 m). The forward view has zero visible rail pixels. Removed the granite inset, excluded granite from the new kerb cap and matched the granite grid, colour and joints to adjacent setts. Preserved mapped rails. The pose and tile check is in `test/ground/w354.test.js`.

**Streets.** The [IMT technical guide](https://www.imt-ip.pt/wp-content/uploads/IMTT/Portugues/InfraestruturasRodoviarias/InovacaoNormalizacao/Divulgao%20Tcnica/MR_Caracteristicas.pdf) informed the marking dimensions (tables 2.1 and 3.1). Urban lane dividers use a 12 cm stroke, 3 m on and 4 m off. Motorway dividers use 15 cm, 4 m on and 10 m off. Edge lines use 15 and 20 cm respectively. Kerbed streets need 6 m of carriageway and 2.45 m per lane for the added edge treatment. Crossings have 4 m bars, 50 cm wide with 50 cm gaps, and 50 cm approach lines. The transverse walk is cut at the asphalt or concrete boundaries using the existing junction clipper. This prevents a second surface hiding the paint. Road geometry still owns the marking, with no transparent decals, extra draw keys or changes to point placement.

BUS markings are limited to a 12 m boarding segment at eligible mapped stops, with red surfacing, yellow perimeter, white dashed guide and directional lettering. PTT1 provides boarding points but lacks longitudinal reserved-lane restrictions. Continuous bus lanes would need that data. Crossing and stop treatments are inferred visual cues with one event per eligible road entry. Split ways, short segments and tile boundaries can miss events. No traffic rules, enum changes or rebake.

The existing 15 cm raised sidewalk face now has brighter stone, a dark gutter contact line and a pale lip on ordinary 1.60 m non-granite ribbons. Existing steep-slope and suppressed-side exceptions still apply. The shadow line is baked into the opaque material. Asphalt has staggered dark sealed patches, lengthwise variation and paired tyre wear. Mineral variation remains visible beyond the range of individual joints. Named Rossio waves and island motifs retain their local scales. Generic broad island walks get white waves in Madeira and a diagonal limestone lattice in the Azores. These fallback patterns are regional approximations.

**Camera proof.** All 14 poses in `tools/qa/cameras/polish-w354-r2.json` cleared `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r2.json --fix --out test/ground/w354-r2-final.json` with no further moves. The Baixa control is Rua dos Sapateiros. Run `node --max-old-space-size=1200 test/ground/w354-r2.mjs` with local v10 tiles and native ANGLE. Optional `--preview` writes fresh w354-preview PNGs with exclusive creation. The saved Round 1 shader strings and isolated pre-cut road builder allow replay without a checkout change.

The probe compares linear base colour over the entire 960 x 540 frame with depth testing, High detail 1 roads and a 265 m tile window radius. Terrain, other areas and detail 0 buildings without infill occlude the road pass. Grey occluders and black sky count in the denominator. This excludes lighting, atmospheric effects, wetness, traffic, vegetation and other scene props. A pixel counts when any RGB channel changes by at least 2/255. Strong changes require 0.04. A large fraction can include subtle stone variation. It does not prove that every marking is readable. GPU figures are paired p95 deltas for 24 pairs of four draws at 2560 x 1440 on RTX 5080 D3D11. Rossio was the busiest pass (p95 0.214 to 0.239 ms). The paired +0.027 ms is within +0.2 ms for this pass only. Whole-frame performance remains unmeasured.

| Camera | Changed % | Strong % | Paired p95 ms |
| --- | ---: | ---: | ---: |
| Baixa | 40.586 | 20.869 | +0.002 |
| Avenida da Liberdade | 54.108 | 30.294 | +0.013 |
| Aliados | 61.433 | 27.910 | +0.009 |
| A1 | 11.088 | 5.295 | +0.002 |
| Odivelas | 25.860 | 13.084 | +0.007 |
| Ponte de Lima | 30.424 | 9.648 | +0.008 |
| Funchal, Avenida do Mar | 38.455 | 8.176 | +0.007 |
| Ponta Delgada | 19.160 | 11.795 | +0.005 |
| Rossio | 67.169 | 44.428 | +0.027 |
| Crossing | 43.517 | 23.271 | +0.008 |
| BUS | 63.781 | 45.002 | +0.018 |
| Avenida at 85 m | 43.945 | 29.254 | +0.009 |
| Arriaga | 30.087 | 3.191 | +0.008 |
| Portas | 64.761 | 48.554 | +0.012 |

Contact sheets in `test/ground` show Round 1 on the left and Round 2 on the right, top to bottom.

- [Baixa, Avenida, Aliados, Ponte de Lima](../../test/ground/w354-streets-0.png)
- [Rossio, Arriaga, Ponta Delgada, Portas, Funchal](../../test/ground/w354-streets-1.png)
- [Crossing, BUS, Odivelas, A1, Avenida at 85 m](../../test/ground/w354-streets-2.png)

Synthetic 36 m strips at 45 degrees with 67 degree vertical field of view, same full-frame threshold and resolution. Projected coverage shrinks with distance.

| Fixture | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Crossing | 22.684% | 2.063% | 0.126% |
| BUS | 24.342% | 2.087% | 0.129% |
| Motorway | 27.761% | 2.603% | 0.163% |

**Validation.** The serial Ground run (`node --test --test-concurrency=1 "test/ground/*.js"`) passed 342/345 in 327.150 s during the visual iteration. Ribeira (wall/CPU 1.075/1.042), Cais do Sodre (1.055 rounded/1.053) and their parent failed. Dense L0 and allocation passed (17,663,999 sampled bytes/build). Focused checks after the crossing fix passed 11/11 and the extended W354 checks passed 5/5. Nine reference hashes remain pinned alongside the current outputs. Eight payloads change with crossing cuts and Gaia stays identical. The comparisons check batch keys. No thresholds were changed.

The full suite ran once with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`. In 3,034.093 s, 3,602 of 3,606 passed. Two raw Copernicus TIFF checks skipped for missing inputs. Ribeira (1.059 wall and 1.104 CPU against a7d71b8) and the enclosing waterfront group failed. The 30 ms dense L0 test passed and the allocation sample was 17,876,897 bytes/build over 45 builds. The two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` repeats followed the full suite to avoid overlap. The first passed 7/7 in 314.477 s. The second passed 5/7 in 389.049 s, missing Ribeira das Naus (1.088 wall and 1.042 CPU) and its parent. The waterfront budget remains inconsistent.

Two further ANGLE replays reproduced all changed and strong fractions. The replay during the suite generated byte-identical contact sheets. Its paired p95 at Rossio was +0.063 ms, with spikes above +0.2 ms at Ponta Delgada, Ponte de Lima, Portas and the crossing. After the suite, Rossio alone exceeded the limit (+0.253 ms paired p95, +0.026 ms paired median). The GPU budget is **not consistently met**. Repeat on an idle integration host with whole-frame profiling before performance sign-off. No browser, tile rebuild or commit.

### Round 3

**Scope and local evidence**

- The A1 control is way 158033879. The Coimbra control was moved from EN 341 to IC 2 (way 194607032, confirmed in `data/features-v4`). Both MOTORWAY and TRUNK now reserve the available shoulder inside the original width. Continuous white edges, a darker verge, weathering and a 32 cm milled pattern use the existing asphalt pass. Ribs require over 56 cm of shoulder. No outward widening of narrow ways. Class is a proxy for route type because the runtime road record lacks the ref. Ground has no crash barrier placement or post anchors. Bollards and their bases remain with infrastructure.
- The toll and cycle colour index comes from OpenStreetMap contributors, local `data/raw/portugal-latest.osm.pbf`. The two sides of the Via Verde control include ways 1049622403 and 1049622404. The booth view includes 890143334. Only one-lane motorway/trunk ways and their links sharing a surveyed gate node qualify. The green treatment requires explicit Via Verde exclusivity or Via Verde accepted with cash explicitly excluded. Shared booths use the regular arrow and hatching. The visual V, arrow and markings are procedural. The section stops 27 m either side of the mapped station or at the end of the way. Split ways, gates beyond 383 m on a tile fragment and merged multi-lane polygons can lack the treatment.
- Paved cycleways get white edge markings, a filtered bicycle stencil and centre dashes on wider ribbons. Only explicit red or green OSM colour tags select tinted surfacing. The green camera uses Alameda das Linhas de Torres 1103241535 and the red camera uses 1192046148. Existing sidewalks can hide a parallel ribbon. The first green pose covered only 1.665% of the frame with changes, so the final control looks down a separate stretch.
- Parking bays fit a centred rectangle inside a simple parking polygon, using its longest edge for orientation. Reject holes and unsuitable surfaces. A 2.5 by 5 m grid uses 5.5 m aisles between rows, numbered stencils, wheel wear and a blue accessible bay with striped transfer space when at least four columns fit. These are illustrative layouts. Individual spaces, access rights, stall counts and service aisles are not encoded. A mapped street can interrupt a row. Props and car placement remain unchanged.
- Near-circular grass and garden polygons surrounded in eight directions by at-grade one-way roads receive a raised stone ring and planted centre. The Odivelas control uses garden 1047927731 inside way 384226936. This geometric test also admits circular one-way squares. It rejects through roads and incomplete rings. The garden reuses the kerb material with five triangles per perimeter point (95 at Odivelas). No extra placement list or collision surface. Soil is rendered as part of the planting. The planted bed can introduce one kerb batch where none existed.
- Dirt and gravel TRACK ways 2.2–7.5 m wide use interpolated lateral distance in the existing style byte, in sixteenths of a metre around 64 and 192 respectively. Ruts, raised-looking dry margins and variable grass cover are material effects. Rails, loose areas and narrower paths retain the previous styles.
- Pier and deck areas already rendered with setts receive staggered 32 by 21 cm granite paving, joints and darker courses, with basalt colouring in island regions. This is a material approximation on the existing footprint. No new land, water, collision or prop geometry. The Lisbon riverside control is pier 1338621755.
- No new tile fields, runtime dependency, public API, asset downloads, tile rebuild or browser. The special modes use free portions of the existing packed asphalt attribute. The parking grid writes local coordinates into the area mesh. Reference tests strip only the new parking, pier and cycle encodings for legacy comparisons. Initial tests caught the pier tag being mistaken for a square border. Restricting border processing to calçada restored all eleven pinned controls without changing expected hashes.

**Validation and replay**

The five dedicated tests cover deterministic output, parking fit and exclusions, geometry and draw keys, cycle and toll encodings, a positive and negative island control, pier geometry and the camera schema. The final 14 poses passed `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r3.json --fix --out test/ground/w354-r3-checked5.json` without changes.

Run `node --max-old-space-size=1500 test/ground/w354-r3.mjs` from the repository root with v10 tiles and native ANGLE. The optional `--preview` writes contact sheets with exclusive creation. The shader reference was captured immediately before the Round 3 edits. The isolated reference imports retain the Round 2 crossing fix while omitting Round 3 markings, track attributes, island mesh and quay styling. The shared harness also replays the earlier comparison using its archived shader strings.

The linear RGB threshold is 2/255 in any channel over the full 960 by 540 image. Strong changes require 0.04. Depth testing includes grey terrain, other area surfaces and building meshes, with High detail 1 roads. This base-colour replay excludes scene lighting, weather, loose-grain post-modulation, traffic, vegetation and props. The synthetic controls compare the material on 36 m strips at 45 degrees. The bed fixture compares the new planting with bare kerb material, while the actual Odivelas view compares complete geometry.

| Material | 10 m | 50 m | 200 m |
| --- | ---: | ---: | ---: |
| Motorway | 32.171% | 2.854% | 0.144% |
| Via Verde | 17.409% | 1.607% | 0.094% |
| Toll booth | 17.407% | 1.607% | 0.094% |
| Parking | 8.206% | 1.131% | 0.074% |
| Cycle | 12.363% | 1.120% | 0.060% |
| Planting | 24.727% | 2.241% | 0.122% |
| Earth | 8.973% | 0.855% | 0.054% |
| Gravel | 12.363% | 1.120% | 0.060% |
| Quay | 41.212% | 3.735% | 0.207% |

The gate and colour audit passed using `node --import ./test/ground/w354-survey.mjs test/ground/w354-roadside-audit.mjs`. The PBF scan checked 19 red ways, 14 green ways, 79 Via Verde ways and 136 conventional toll ways. The audit extends tag selection in its own Node process only.

**Final camera results**

| Control | Changed % | Strong % | Paired p95 ms |
| --- | ---: | ---: | ---: |
| A1 | 13.090 | 2.933 | +0.060 |
| IC 2 | 32.368 | 25.687 | +0.007 |
| Via Verde | 22.785 | 22.698 | +0.004 |
| Booth | 21.573 | 21.479 | +0.001 |
| Parking | 17.587 | 3.031 | +0.002 |
| Accessible | 30.515 | 23.151 | +0.068 |
| Green cycleway | 17.977 | 17.977 | +0.037 |
| Red cycleway | 12.104 | 12.103 | +0.057 |
| Odivelas | 8.611 | 8.608 | +0.009 |
| Earth | 12.540 | 10.410 | +0.002 |
| Gravel | 17.429 | 17.424 | +0.042 |
| Quay | 79.150 | 67.586 | +0.004 |
| Parking at 55 m | 9.267 | 2.115 | +0.001 |
| A1 at 65 m | 5.784 | 2.197 | +0.002 |

The native ANGLE pass on the RTX 5080 used 24 alternating pairs of four draws at 2560 by 1440. The busiest final camera was the accessible bay (GPU median 0.108 to 0.109 ms, paired p95 +0.068 ms). All final deltas were within +0.2 ms. A prior run including EN 341 instead of IC 2 had outliers on the A1 (+0.259 ms) and red cycleway (+0.358 ms). The 13 retained views and 27 material probes reproduced their pixel fractions exactly. The second and third sheets were byte-identical. This measures the isolated pass only. The 5% goal counts all changed pixels, including small colour shifts.

Round 2 is on the left and Round 3 on the right, top to bottom.

- [A1, IC 2, Via Verde, booth, A1 overhead](../../test/ground/w354-r3-view-0.png)
- [Parking, accessible bay, green and red cycleways, parking overhead](../../test/ground/w354-r3-view-1.png)
- [Odivelas bed, dirt, gravel, quay](../../test/ground/w354-r3-view-2.png)

**Tests**

- `node --test --test-concurrency=1 "test/ground/*.js"` passed 347/350 in 656.590 s. The failures were Ribeira (wall/CPU 1.398/1.183), Ribeira das Naus (1.102/1.102) and their parent. Dense L0 and sampled allocation passed (17,899,604 bytes/build).
- The single full run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` passed 3,682 of 3,690 in 7,023.497 s. Two raw Copernicus TIFF tests skipped for missing inputs. Six failures were Ribeira (1.103/1.109), Cais do Sodre (1.070/1.089), their enclosing group, Landscape Cabo Girão (155.01 ms p95 against 55), Ocean Belém (1.178 ms mean against 0.4) and Shared dense tile decoding (46.074 ms p95 against 15). Dense Ground L0 and allocation passed (17,481,448 sampled bytes/build). No benchmark limit was changed.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs each passed 4/7 in 292.188 and 210.024 s. Ribeira (wall/CPU 1.115/1.066 then 1.099/1.031), Cais do Sodre (1.057/1.028 then 1.064/1.080) and their group failed both times. The combined waterfront CPU and wall targets against a7d71b8 remain unmet. The comparison spans multiple waves and does not isolate a Round 3 CPU delta.
- A separate serial replay of the three failures outside Ground passed Belém (0.389 ms mean). Cabo Girão (88.88 ms p95) and dense decoding (19.175 ms p95) still missed. Both modules are outside W354 ownership. No commit was made by W354.

### Round 4

**Madeira capture investigation**

- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r4.json --fix --out test/ground/w354-r4-verified.json` returned 15 valid poses. All 15 kept their coordinates and absolute heights. The check used the installed v10 tiles. The temporary duplicate was removed.
- The two named controls use Madeira tile 1/0/-21/-45. The W355 R2 viewpoint retains its latitude, longitude, yaw, pitch and target. Its 1.65 m relative eye above the 20.600 m surface is now an explicit **22.250 m ASL**. The pose checker understands `eye`, whereas the capture path uses `h` and falls back to 40 when absent. This difference alone does not explain a NaN.
- The architect's exact CR7 camera was unavailable locally. The replacement faces the registered statue from 9 m along its front axis, with absolute eye **5.621 m ASL** (terrain 3.921 m) and target 5.530 m. Both targets are on axis and unobstructed in the pose model. `w354-funchal.test.js` validates the two ground builds (13 finite meshes each), and separately instantiates the statue with 132 finite model vertices. This does not reproduce the original capture pipeline or diagnose the earlier black frames.

**Surface changes and limits**

- The [Lisbon pavement guide](https://www.visitlisboa.com/pt-pt/locais/calcada-portuguesa) and [Rua Garrett works](https://www.lisboa.pt/cidade-informa/dossies-tematicos/viva-a-rua/intervencoes/rua-garrett) inform the waves and reticular pattern. Chiado gets nested lozenges and Liberdade a second narrow wave. Rossio's wave field stays intact. [Terreiro do Paço](https://www.dn.pt/arquivo/diario-de-noticias/novo-terreiro-do-paco-menos-colorido-depois-da-polemica.html) keeps the central aggregate and 18 m diagonal lioz grid. Its pedestrian apron now uses a double edge and alternating blocks. Ribeira gets light stone and dark keys constrained to the granite plaza and quay strip. The inlays and their dimensions are visual interpretations, with no claim of surveyed stone positions.
- Mapped granite paving and historic granite streets use staggered 195 × 135 mm setts, recessed joints, lit arrises, individual faces and metre-scale mineral variation. The projected grid stays continuous across tiles. It does not rotate at every bend. Fine joints fade with pixel footprint.
- The mapped tram head and lip stand 2 mm above the supporting profile. The 40 mm groove sits 1 mm lower with a dark iron finish. Gauge, route and batch count remain unchanged. No invented rails on pedestrian ribbons. Independently triangulated roads and tram paths can still conceal short sections on uneven grades.
- Marked crossings split the raised sidewalk at ±2 and ±3.8 m. The 145 mm drop leaves a 5 mm reveal. The wall follows the ramp. Existing draped slopes and unmarked paths are excluded. Channel joints, dark inverts, slotted grates and ribbed 810 mm inspection covers use the opaque asphalt pass. Covers are procedural, spaced at 32 m on eligible segments, and suppressed near paint events.
- Northwest and southern gradients in projected metres affect asphalt colour and the paving film under live wetness. Direct sunlight and rainfall still come from the engine. There are no extra material batches, placement sources, tile format changes or rebake requests.

**Native proof**

`node --max-old-space-size=1500 test/ground/w354-r4.mjs --preview` replays v10 High detail 1 roads and areas against Round 3 shaders and geometry on ANGLE D3D11 (RTX 5080). The preview flag needs unused output names. Linear RGB readback at 960 × 540 counts the whole frame. A pixel changes at a maximum channel difference of at least 2/255, with a second threshold of 0.04. These are dry diffuse colours with terrain and buildings as depth occluders. Grey silhouettes and black sky are intentional. Lighting, props, landmarks, exposure and the browser HUD are outside this comparison. Both Madeira views have finite output and identical non-black fractions before and after (72.132% and 63.964% respectively, any channel above 0.001).

| Camera | Changed % | Strong % |
| --- | ---: | ---: |
| funchal-viewpoint | 0 | 0 |
| estatua-cristiano-ronaldo | 0 | 0 |
| r4-comercio | 63.063 | 60.747 |
| r4-comercio-80m | 93.602 | 92.204 |
| r4-chiado | 48.575 | 38.964 |
| r4-liberdade | 27.102 | 20.556 |
| r4-ribeira | 55.433 | 45.287 |
| r4-braga | 38.66 | 34.167 |
| r4-guarda | 46.155 | 32.189 |
| r4-lima | 42.716 | 37.608 |
| r4-tram-porto | 5.184 | 2.911 |
| r4-tram-lisboa | 1.965 | 1.943 |
| r4-minho | 27.409 | 18.97 |
| r4-faro | 30.002 | 15.827 |
| r4-zebra | 14.069 | 9.059 |

Eleven of twelve mainland street views exceed 5%. In the Lisbon tram view, mapped way 480306591, a pilot with just the lower rail profile had only 0.037% rail coverage. Street contact had raised the asphalt or stone independently of the baked rail path. Ground-level tram ways now sample the final supporting triangles per running head at up to 1.5 m intervals, omitting redundant planar samples. The final view has 1.927% rail coverage and 1.965% changed pixels. A 5% change in this view would extend well beyond the rails. Bridges retain the original grade policy. Tile boundaries and overlaps with area paving can still interrupt the profile.

[Madeira, Comércio, Chiado](../../test/ground/w354-r4-view-0.png) · [Liberdade, Ribeira, Braga, Guarda, Ponte de Lima](../../test/ground/w354-r4-view-1.png) · [Trams, Minho, Faro, crossing](../../test/ground/w354-r4-view-2.png). Round 3 on the left, Round 4 on the right, ordered as above.

The 36 m test strips are centred at the stated distance and seen at 45°. Percentages use the same full frame. The tram probe compares both heads, grooves and lips at 900 mm gauge. At 200 m these fall between pixel centres. The last two rows compare the **roughness channel** at 0.5 wetness, independently of colour. At 50 m mean roughness changes from 0.3097 to 0.2181 in Minho and from 0.3064 to 0.4683 in the Algarve.

| Probe | 10 m % | 50 m % | 200 m % |
| --- | ---: | ---: | ---: |
| comercio | 41.197 | 3.732 | 0.206 |
| chiado | 32.97 | 2.987 | 0.165 |
| liberdade | 32.97 | 2.987 | 0.165 |
| ribeira | 32.153 | 2.798 | 0.155 |
| granite | 24.727 | 2.241 | 0.122 |
| gutter | 2.291 | 0.249 | 0.02 |
| tram | 1.091 | 0.095 | 0 |
| minho | 25.002 | 2.297 | 0.134 |
| algarve | 25.931 | 2.351 | 0.136 |
| film-minho | 28.848 | 2.613 | 0.143 |
| film-algarve | 28.848 | 2.613 | 0.143 |

Paired GPU timers use 24 alternating pairs of four draws at 2560 × 1440. In the first final-geometry replay the busiest view by changed area (Comércio 80 m) had a paired p95 delta of +0.082 ms, and the Minho street had +0.012 ms. The Comércio street view had an outlier of +0.233 ms p95 (+0.035 ms p50), above the +0.2 ms goal. These are isolated pass costs.

**Validation**

- Serial `node --test --test-concurrency=1 "test/ground/*.js"` before the final tram contact correction passed 348/353 in 614.542 s. The dense ground CPU p95 was 31.25 ms against 30 ms. The remaining failures were Ribeira, Gaia, Aveiro and the waterfront group.
- Two subsequent isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs each passed 5/7 in 282.810 and 382.105 s. Ribeira missed both times (paired wall/CPU ratios 1.176/1.074 and 1.301/1.082 against a7d71b8) along with the group. The R3 and R4 street payload hashes agree in Ribeira. This benchmark spans earlier waves.
- After the tram correction the targeted crossing, tram, camera and street payload run passed 16/16. All nine legacy and R3 control hashes remain checked alongside the new profiles and unchanged non-road hashes. Across 12 distinct v10 camera tiles the High road build retained 5,550 source points and 66 batches. Triangles increased from 333,771 to 356,645. Repeated builds were identical and all positions finite.
- The single full run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` passed 3,746/3,759 in 4,600.286 s. Two raw Copernicus TIFF cases skipped. The suite started before the contact correction and reached Ground after it, including both new contact and v10 checks. Dense L0 passed at CPU p95 27.50 ms. Five v7 waterfront sites and their group missed, with wall/CPU ratios of 1.183/1.136 (Ribeira), 1.158/1.124 (Ribeira das Naus), 1.309/1.299 (Cais do Sodré), 1.094/1.138 (Gaia) and 1.083/1.065 (Aveiro). No threshold changed.
- The other five failures were the island field timing, three mock QA startup cases and the native v8 exposure replay timeout. A serial targeted repeat passed the native replay and two mock cases. Pico L1 timing and the mock early exit test still failed, the latter during Windows UserDataDir policy verification. No browser was opened.
- After the full suite, repeating ANGLE produced identical pixel fractions in all 15 views and all 33 probes. Paired p95 deltas were within +0.2 ms across the 15 views, peaking at +0.163 ms at Comércio street level (+0.057 ms overhead). Two further isolated waterfront runs after the contact correction passed 3/7 in 273.890 s and 2/7 in 373.267 s. Both missed Ribeira, Ribeira das Naus and Cais do Sodré plus the group. The second also missed Gaia.
- `node --max-old-space-size=4096 test/ground/w354-r4-budget.mjs` substitutes only the R3 road builder on the same v7 benchmark workload. The initial paired wall/CPU ratios relative to R3 were 1.045/1.021 in Ribeira, 1.171/1.072 in Ribeira das Naus and 1.377/1.196 in Cais do Sodré. After the suite, the rail sampler switched to sparse rows and a common station layout. Ratios were then 1.132/0.983, 1.105/1.019 and 1.196/1.121 respectively over 396 builds per variant per site. The Cais do Sodré cost is material. Its CPU p50 rose from 31.33 to 36.33 ms. The full suite was not repeated.
- All 16 targeted tests passed again after that optimization, including the same reference hashes. Final isolated waterfront checks against a7d71b8 passed 2/7 and 4/7 in 267.598 and 275.758 s. Ribeira das Naus (wall/CPU 1.196/1.130 and 1.091/1.142), Cais do Sodré (1.315/1.161 and 1.159/1.132) and their group missed both times. Gaia and Aveiro missed the first. The waterfront budget remains open.
- The optimized build reproduced all colour and roughness results. Mainland paired GPU p95 deltas peaked at +0.152 ms in Chiado. Comércio overhead was +0.100 ms. The unchanged CR7 control produced a timing outlier (+0.963 ms p95, +0.014 ms p50) despite identical pixels.
- A confirmation replay reproduced every pixel metric again and the same CR7 timing issue (+0.769 ms paired p95, 0.000 ms p50). The mainland maximum was +0.166 ms in Chiado and the 80 m view was +0.066 ms. The two high CR7 readings remain unexplained. No benchmark thresholds were relaxed, no tiles were rebuilt and no commit was made.

### Round 5

**Scope and placement**

- Ponta Delgada has nested limestone diamonds on dark basalt. Angra uses lobed panels with inset keys. In central Funchal, including Rua de Santa Maria, the paving resolves into staggered rounded pebbles about 74 × 102 mm across. Quarteira's limestone, black and ochre wave runs over the mapped square as well as the promenade line. These are local design interpretations. The motifs and individual stones have no survey-grade positions.
- Mapped wooden foot and cycle paths get cross-laid boards. Algarve timber footbridges without separate sidewalks or a structure owner use an open two-rail parapet, timber posts and a shallow deck in the existing kerb batch. The passable deck surface is unchanged.
- Single-lane one-way links use a tapered hatched nose and arrow when they share a node and grade with a motorway or trunk road. The taper stays within the mapped link. Portal paint and darker surfacing require an aligned exposed road and matching tunnel endpoint after the bake's 8 m lowering is undone. This covers the road at the mouth only. Clipped, disconnected and unmatched approaches can retain the ordinary surface.
- Lisbon uses the existing mapped track paths and gauge. Two strips previously used as buried side faces now carry dark sett courses either side of each rail. The bright head, recessed groove and setts sit 9, 3 and 5 mm above the support respectively. This reuses the rail material and triangle budget.
- Parking entry markings require a service endpoint within 2.5 m horizontally and 1.2 m vertically of a parking entrance. Loading hatching requires a service way ID and its specific endpoint. The 21 dock associations come from the local Portugal OpenStreetMap snapshot and v10 roads. Recheck with `node test/ground/w354-r5-survey.mjs` when the extract changes. Marking designs are inferred. There is no new entrance building, portal structure or traffic routing.
- All treatments are opaque. No tile format, placement list or dependency changes. No rebake or integration request.

**Native visual proof**

- All 13 absolute-altitude cameras passed the v10 pose check unchanged with `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r5.json --fix --out test/ground/w354-r5-checked.json`. The duplicate was removed.
- `node --max-old-space-size=3200 test/ground/w354-r5.mjs --preview` runs the Round 4 reference and Round 5 through native ANGLE D3D11. The preview option requires unused output names. Local contact sheets have Round 4 on the left and Round 5 on the right, in table order. [Islands](../../test/ground/w354-r5-view-0.png), [Algarve and roads](../../test/ground/w354-r5-view-1.png), [Carris, service roads and aerial](../../test/ground/w354-r5-view-2.png).
- Each camera has a depth-tested static scene pair with v10 terrain, water, areas, roads, buildings, infill, trees, street furniture and vehicles where present. The replay uses a 265 m neighbourhood, nearby props, High ground diffuse shading and a common simplified daylight material for context. It omits separate landmark and infrastructure streams, dynamic actors, client lighting, shadows, weather and post-processing. These are offscreen scene comparisons with a simplified sky. Client screenshots and total client frame cost remain unverified.
- Percentages use all 960 × 540 pixels. Changed means a maximum absolute linear RGB channel difference of at least 2/255. Strong means at least 0.04. The last column is paired GPU p95 change in ms at 2560 × 1440 on RTX 5080, 24 pairs of four draws. The highest increase was 0.099 ms against the 0.2 ms limit. The busiest candidate by p95 was the exit at 0.365 ms. The 12 street views all exceeded 5% changed. Carris reuses the Round 4 Lisbon pose.

| Camera | Changed % | Strong % | GPU p95 Δ ms |
| --- | ---: | ---: | ---: |
| r5-ponta-delgada | 62.382 | 35.932 | 0.023 |
| r5-angra | 60.759 | 16.794 | 0.025 |
| r5-santa-maria | 43.749 | 29.885 | 0.022 |
| r5-arriaga | 28.271 | 6.638 | 0.067 |
| r5-quarteira | 42.743 | 42.04 | 0.011 |
| r5-alvor | 37.131 | 37.13 | 0.026 |
| r5-exit | 26.725 | 8.816 | 0.082 |
| r5-merge | 22.272 | 5.603 | 0.080 |
| r5-portal | 18.166 | 12.786 | 0.016 |
| r5-carris | 8.04 | 7.81 | 0.054 |
| r5-garage | 18.332 | 8.24 | 0.052 |
| r5-loading | 9.109 | 3.05 | 0.005 |
| r5-junction-60m | 2.185 | 0.545 | 0.099 |

The controlled 45° probes below use distance to strip centre in metres. Percentages include empty background. Service strips are 12 m long and the others 36 m. At 10 m the Carris rails and bed cover 5.115% of the probe frame, with 4.775% changed. At 200 m the narrowest details approach subpixel coverage.

| Probe | 10 m % | 50 m % | 200 m % |
| --- | ---: | ---: | ---: |
| ponta | 32.817 | 2.969 | 0.143 |
| angra | 32.652 | 2.874 | 0.107 |
| madeira | 19.571 | 1.856 | 0.1 |
| quarteira | 20.606 | 1.867 | 0.1 |
| boardwalk | 12.363 | 1.12 | 0.06 |
| exit | 18.522 | 1.676 | 0.093 |
| merge | 18.523 | 1.676 | 0.093 |
| portal | 21.009 | 1.714 | 0.089 |
| garage | 12.747 | 0.384 | 0.026 |
| dock | 10.249 | 0.341 | 0.023 |
| carris | 4.775 | 0.456 | 0.009 |

**Validation**

- `node --test test/ground/w354-r5.test.js` passed 6/6. The concrete bridge control uses a fresh tile to avoid reusing the cached timber deck survey. Repeated v10 builds across 11 distinct cells retained 3,596 source points and 48 road batches. Road triangles rose from 251,692 to 259,944, mainly from the open timber structures.
- The waterfront regression fixtures retain earlier reference stages. The targeted payload run passed 14/14. No performance threshold was relaxed.
- Serial module run `node --test --test-concurrency=1 "test/ground/*.js"` passed 355/361 in 936.754 s. Dense L0 CPU p95 measured 35.00 ms against 30 ms. The v7 W181 comparisons missed at Ribeira (1.558 wall / 1.122 CPU), Ribeira das Naus (1.330 / 1.130), Cais do Sodré (1.252 / 1.214) and Gaia (1.119 / 1.068). The parent test also failed.
- Two isolated `node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js` runs passed 4/7 in 509.566 s and 3/7 in 438.922 s. Ribeira (1.221 / 1.063 then 1.313 / 1.079) and Cais do Sodré (1.404 / 1.264 then 1.130 / 1.228) missed both times. Ribeira das Naus (1.122 / 1.097) also missed on the second run.
- One full run with `NODE_OPTIONS=--max-old-space-size=4096 node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs` passed 3,831 of 3,845 in 5,425.145 s with 12 failures and two missing Copernicus TIFF skips. Dense Ground L0 passed at CPU p95 23.25 ms. Allocation was 17,838,935 sampled bytes/build. The W181 waterfront group and four sites failed again, Ribeira (1.146 / 1.094), Ribeira das Naus (1.146 / 1.126), Cais do Sodré (1.385 / 1.149) and Gaia (1.112 / 1.101).
- Seven failures outside Ground were four Buildings GLES PowerShell timeouts, Pico L1 props at 10.70 ms median against 10 ms and two QA fixture failures (CDP pipe timeout and Windows UserDataDir policy check). A targeted serial retry passed Évora, Pico L1 (7.72 ms) and the mock hand-off. Three GLES timeouts and the mock startup policy failure persisted. No browser was opened.
- Two standalone dense L0 checks measured 39.25 ms and 23.50 ms CPU p95. Two `node test/ground/w354-r4-budget.mjs --round-five` diagnostics compared Round 5 directly with the reconstructed Round 4 builders, 396 paired builds per site per run. Wall/CPU ratios were 0.987/1.008 then 1.011/0.978 for Ribeira, 1.040/1.050 then 0.998/1.006 for Ribeira das Naus and 1.072/1.049 then 0.979/0.980 for Cais do Sodré. The first Cais increase did not repeat. The historical waterfront gate remains red and dense CPU timings vary. No commit was made.

### Round 6

**Ribeira and road geometry**

- Removed the Porto riverside cross-band mask from the shared coursed granite shader. The exact Round 4 Ribeira eye now sees plain granite on the plaza and quay, including adjoining road and paving surfaces. The Chiado rail profile and named Lisbon paving treatments are unchanged.
- Generic L0 road bridges from motorway to unclassified, at least 14 m long and 4.8 m wide, get an opaque edge beam, open rails, intermittent reflectors, fascia, recessed soffit, transverse seals and steel lips. Twin piers have caps, bearings and footing blocks. Candidate stations check for roads below, with two alternate positions before omitting a conflicting pier. The existing lamp planner supplies columns for lit roads. The deck carries the outer lamp bases and the Ground builder adds no duplicate lamp placements. Named model owners, tram and rail structures, narrow bridges and timber boardwalks retain their previous paths.
- The mainland rural treatment targets sparse tertiary and unclassified paved roads. Explicit sidewalks, lit streets, elevated roads and built-up samples keep their previous treatment. Rural fragments lose the automatic raised walks and gain worn margins, grass shoulders and weathered centre paint where applicable. Short white stones follow approaches within 45 m of building footprints. Granite or schist field walls use the regional style, leave intermittent gaps and avoid intersecting road centre lines. These are visual inferences from the bake. Building proximity is only a village proxy. Wall courses, pier spans and expansion joints are procedural and can restart at clipped way ends. Collision data, OSM tags and terrain heights were not changed.
- Dirt and gravel track shading uses the existing signed transverse coordinate. The distinct earth and pale aggregate palettes, paired wheel ruts, irregular grass spine and overgrown edges preserve mapped asphalt and non-track loose surfaces.

**Visual proof**

- `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r6.json --fix --out test/ground/w354-r6-checked.json` supplied the validated positions. The 13 fly cameras use absolute elevations in metres. The A1 comparison uses the Mondego crossing near Coimbra after tree crowns concealed an earlier candidate near the same motorway. A4 and A24 include views below the deck, VCI includes the lit deck, and the Minho and Beira examples cover both wall materials.
- `node --max-old-space-size=3200 test/ground/w354-r6.mjs --preview` renders all 13 full static scene pairs with depth testing, native ANGLE D3D11 and v10 geometry. Left is Round 5 and right is Round 6. [Ribeira, A1 and valleys](../../test/ground/w354-r6-view-0.png), [VCI, decks, A24 aerial and Minho](../../test/ground/w354-r6-view-1.png), [Beira, village and tracks](../../test/ground/w354-r6-view-2.png). The preview files require unused output names.
- Replace `--preview` with `--ranges` for 39 further static scene pairs. Each uses the corresponding yaw and a 64.8° downward pitch at 10, 50 and 200 m slant distance from the local target in `w354-r6-targets.mjs`. These are separate distance controls. The authored cameras keep their own orientations and altitudes.
- The replay includes terrain, mapped water, areas, roads, buildings, infill, furniture, trees (including montado) and static vehicles where present. It uses High ground diffuse colour, nearby props, simplified context materials and sky. It omits separately streamed landmarks and infrastructure, animated actors, client weather, lighting, shadows and post-processing. Tree overlaps can remain on the mapped roads. No browser or live client was used.
- Values are whole-frame percentages at 960 × 540. The threshold is a change of at least 2/255 in any linear RGB channel. Strong uses 0.04. GPU delta is the paired p95 in ms from 24 pairs of four draws at 2560 × 1440 on RTX 5080. Camera timings cover the replay only.

| Camera | Changed % | Strong % | 10 m % | 50 m % | 200 m % | GPU p95 Δ ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| r6-ribeira | 46.979 | 22.263 | 90.685 | 8.176 | 1.09 | 0.043 |
| r6-a1 | 9.181 | 7.954 | 15.431 | 6.161 | 3.272 | 0.005 |
| r6-a4-marao-vale | 17.753 | 13.701 | 11.022 | 6.649 | 3.373 | 0.016 |
| r6-a24-vale | 22.906 | 19.419 | 10.22 | 9.786 | 2.666 | 0.016 |
| r6-vci | 9.128 | 7.493 | 17.606 | 4.316 | 1.191 | 0.013 |
| r6-a4-marao-tabuleiro | 12.586 | 9.708 | 10.637 | 2.921 | 0.522 | 0.014 |
| r6-a24-aerea | 7.652 | 6.348 | 12.374 | 5.001 | 1.261 | 0.022 |
| r6-a1-junta | 17.274 | 14.77 | 16.638 | 2.645 | 3.835 | 0.015 |
| r6-minho | 47.23 | 27.553 | 35.938 | 14.535 | 3.972 | -0.023 |
| r6-beira | 31.938 | 17.112 | 25.123 | 5.014 | 1.681 | -0.004 |
| r6-aldeia | 27.411 | 14.517 | 28.129 | 8.423 | 2.598 | 0.004 |
| r6-terra | 19.615 | 16.615 | 12.758 | 2.513 | 1.219 | 0.009 |
| r6-saibro | 17.645 | 16.125 | 12.745 | 6.535 | 2.944 | -0.001 |

**Checks and remaining risks**

- All 13 authored comparisons exceeded 5% changed. All 39 distance comparisons showed non-zero differences. Ribeira had the highest candidate GPU p95 (0.239 ms) and the largest paired p95 increase (+0.043 ms against the +0.2 ms limit).
- The five Round 6 tests cover granite, the retained roadway and lamps, pier clearance, rural tagging and repeatable v10 builds. All 13 final poses passed. Across ten distinct camera cells the source count stayed at 1,047 points. Road batches fell from 43 to 42, while road triangles increased from 161,267 to 215,172 (+33.4%). Additional rail posts, bridge supports and low walls carry a real geometry and streaming cost. The replay does not bound that cost across all dense tiles.
- The initial filtered module run passed 354/357. The two changed payloads and their parent corresponded to mapped bridges including Avenida da Ribeira das Naus (310530271) and the Aveiro motorway (135424828 and 135424829). All previous hash checks were retained through the Round 5 reference. Separate current checks pin the two changed payloads and the other seven intact fixtures.
- Final filtered module run passed 357/357 in 148.376 s, including the functional waterfront checks. Command was `node --test --test-concurrency=1 --test-skip-pattern="30 ms dense L0 budget|30 ms L0 budget against W181|Ribeira bounds sampled V8 allocation|baked Camões tile stays below" "test/ground/*.js"` with a 4096 MiB old-space limit. The full suite, dense and waterfront performance and allocation benchmarks were excluded per Round 6 override. No CPU budget claim, tile rebake or commit.

### Round 7

**São Bento and waterfronts**

- Removed the painted blue parking panel, P, arrow and transverse bar from garage approaches. The driveway keeps plain asphalt, a drain and 14 cm yellow and black edge strips. No new signs or placements. The loading bay path is unchanged.
- L0 masonry walls gain a 55.2 cm granite coping, a projecting lip, recessed joint and a darker apron of staggered 29 × 17.5 cm setts where the inner grade supports it. The bank material now shades lower masonry near sea level with a tide stain. Natural banks retain their earth finish. At Cascais the clipped coast plan supplies the solid marina perimeter and excludes exposed armour. Bollards and their bases remain with infrastructure.
- At Ribeira das Naus the mapped area 678786844 gates a promenade and 13 descending courses across two cells. Cais do Sodré, Gaia and two Aveiro canal landings use local v10 bank and step references with grade checks. Their dimensions and positions approximate the visible landings. Slipways follow connected straight regional ramp lines 5–55 m long, with raised margins, transverse grooves and a submerged toe. The builder rejects incompatible slopes, bends, tile cuts and missing water levels.
- The area pass appends at most one opaque `gnd.bank` batch, sharing the terrain material after worker merging. Terrain, water and collision surfaces are unchanged. The new steps and slipways are visual, with no individual tread collision. Existing low shoreline triangles are visible along the Cascais wall in both versions. Existing paving and water boundaries can still intersect the ramp margins in Afurada and on the Tagus. No rebake required.

**Native visual checks**

- Ran `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r7.json --fix --out test/ground/w354-r7-checked.json` and retained the checked absolute altitudes in the camera file.
- Ran `node --max-old-space-size=3200 test/ground/w354-r7.mjs --preview` and again with `--ranges`. The three sheets in `test/ground/r7/` contain the 14 full static scene comparisons in table order, grouped 4/5/5, Round 6 left and Round 7 right. Preview creation requires unused output names. Each target has three additional comparisons at exact slant distances with a 64.8° downward pitch. Only the main pairs are saved as PNGs.
- Native ANGLE D3D11 on RTX 5080, High, depth-tested terrain, water, street meshes, buildings, infill and static props including vehicles. The replay uses a 265 m local scene and 95 m prop range, simplified daylight, no dynamic traffic, separate infrastructure systems, live sky, weather or shadow passes. Percentage of all 960 × 540 pixels changing by at least 2/255 in any linear RGB channel, strong threshold 0.04. GPU column gives the paired p95 change in ms at 2560 × 1440 for the main views.

| Camera | Main % | Strong % | 10 m % | 50 m % | 200 m % | GPU Δ ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| r7-garage | 16.844 | 6.647 | 10.901 | 0.749 | 0.1 | 0.007 |
| r7-naus | 27.634 | 27.608 | 83.469 | 24.285 | 3.658 | 0.025 |
| r7-sodre | 12.459 | 11.807 | 25.529 | 3.447 | 1.727 | 0.052 |
| r7-gaia | 14.5 | 13.906 | 30.164 | 5.107 | 0.957 | 0.022 |
| r7-aveiro | 20.116 | 19.817 | 18.154 | 5.04 | 0.906 | 0.021 |
| r7-gaia-passeio | 12.985 | 11.854 | 8.205 | 1.64 | 0.816 | 0.043 |
| r7-naus-passeio | 48.576 | 48.564 | 73.287 | 16.712 | 3.279 | 0.095 |
| r7-aveiro-canal | 12.309 | 11.543 | 10.464 | 5.12 | 1.282 | 0.119 |
| r7-lagos | 17.699 | 17.005 | 13.954 | 2.702 | 0.564 | 0.086 |
| r7-cascais | 18.178 | 16.967 | 12.482 | 2.53 | 1.539 | 0.004 |
| r7-cascais-molhe | 12.649 | 9.899 | 8.206 | 2.375 | 1.165 | 0.009 |
| r7-afurada | 6.073 | 5.94 | 7.473 | 0.459 | 0.157 | 0.011 |
| r7-tejo-rampa | 18.064 | 18.064 | 11.254 | 0.452 | 0.053 | 0.092 |
| r7-gaia-aerea | 6.385 | 6.136 | 25.723 | 5.556 | 1.203 | 0.128 |

**Results and limitations**

- All 14 poses passed. All main views and 10 m probes changed over 5% of the frame. All 42 range pairs changed, though the Tagus ramp at 200 m accounts for only 0.053%. The busiest main view by candidate GPU p95 was Gaia (0.366 ms, paired +0.022 ms). The largest paired p95 increase was +0.128 ms for aerial Gaia, within the +0.2 ms allowance. This measures the replay only.
- Nine distinct v10 target cells produced 25,868 additional quay triangles, deterministic repeat builds, unchanged source point counts and identical pre-existing area meshes. The nine functional waterfront fixtures retain their prior payload hashes and also pin the new merged payloads with the bank detail.
- Ran `node --test --test-concurrency=1 --test-skip-pattern="30 ms dense L0 budget|30 ms L0 budget against W181|Ribeira bounds sampled V8 allocation|baked Camões tile stays below" "test/ground/*.js"` with 4096 MiB old space. 359/360 passed in 160.451 s. The v8 Baixa triangle assertion included the new bank batch. Split the exact checks into 25,999 original triangles and 134 quay triangles, retaining all work limits. Reran `node --test --test-concurrency=1 test/ground/work-reduction.test.js test/ground/w354-r7.test.js` with 5/5 passing in 2.964 s. No remaining known test failure. No second module run, full suite, dense or waterfront performance benchmarks, browser, rebake or commit. CPU performance remains unverified.

### Round 8

**Parking, fuel, roundabouts and bus stops**

- Removed automatic blue parking bays on untagged lots. A positive OSM `capacity:disabled` permits one illustrative accessible bay with a transfer aisle on the first row. The location is inferred from road clearance. The search tests a 3 × 3 sample grid on each candidate pair, up to 64 starting columns. If none fits the symbol is omitted. The Lisboa view moved the reserved pair one stall away from a garage entrance. The stall count and positions are illustrative. Unspecified parking is treated as surface parking. Known non-surface ways, buildings and indoor or underground parking are excluded. Multi-ring and loose surface lots keep their existing exclusions.
- Regenerate the way ID tables from the local OSM snapshot with `node --import ./test/ground/w354-r8-tags.mjs test/ground/w354-r8-survey.mjs`. Its stdout contains the source of `forecourt-tags.js` with sorted ID deltas for 412 positive parking ways, 28,273 exclusions and 1,201 fuel ways. The two extra tag keys are enabled only in that audit process and its workers. The runtime has no new fetch or tile field. Coverage depends on matching baked features. Relations and individual parking spaces are outside this lookup.
- 13.5 cm dividers, numbered bays, patchy seal, wheel wear and oil marks use the existing asphalt attributes. The fractional mode and width bits carry the accessibility flag and column. Bevelled wheel stops are 1.66 m wide and capped at 192 per L0 tile. A local road index keeps stops away from mapped traffic lanes.
- Fuel points and matching fuel ways drive concrete aprons. Compatible mapped roof footprints get darker concrete under cover. Simple pump islands and unbranded blocks avoid nearby mapped fuel prop centres and road centrelines. The existing Props models are untouched. A point without a matching roof gets a small apron where space permits. The shadow is an opaque footprint, independent of sun angle. Sloping sites can still show intersections with existing plinths or service paving, particularly at Porto.
- Roundabouts retain the enclosing one-way road and clearance checks. Added a dressed edge, shaded face, inset stone apron and a clean soil surface. Landscape can call `islandInterior(area, roads)` from `client/ground/roadside.js` for the local centre and usable radius. No plant instances were added. Existing sidewalk cuts can interrupt the apron. The bus stop shader keeps mapped boarding-point selection, uses a dark road surface, yellow zigzags and perimeter marks, and retains the white BUS legend. Shelter placement and overhead wires are unchanged.
- Geometry reuses the opaque kerb material and does not change traffic or collision. The 12 target cells retained 4,183 source points and gained 21,574 triangles and six area batches before worker merging. Each tested tile added at most one area batch.

**Headless evidence**

- All 14 absolute poses in `tools/qa/cameras/polish-w354-r8.json` passed after `node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r8.json --fix --out test/ground/w354-r8-checked.json` and the final independent pose checks.
- Ran `node --max-old-space-size=3200 test/ground/w354-r8.mjs --preview` and separately `--ranges`. Three sheets under `test/ground/r8/` show all main views in table order, 4/5/5 rows, Round 7 left and Round 8 right. The preview refuses to overwrite existing files.
- Native ANGLE D3D11, RTX 5080, High. Full static scene replay includes terrain, water, street meshes, buildings, infill, static vehicles and props, with simplified daylight, 265 m local extent and 95 m prop range. Dynamic traffic, separate infrastructure systems, weather, live sky and shadow passes are outside the replay. Values are whole-frame percentages at 960 × 540. Changed requires at least 2/255 in one linear RGB channel, strong requires 0.04. GPU changes are paired p95 in ms at 2560 × 1440 for the main views. Distances are target slant ranges. The standard 64.8° downward pitch at 10 m hid the ground behind the roofs at Porto and Braga. All four final close fuel probes use 2.4 m above target and a 10 m sightline under the canopy. The other probes retain the standard pitch.

| Camera | Main % | Strong % | 10 m % | 50 m % | 200 m % | GPU Δ ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| r8-lisboa-lugares | 47.949 | 10.344 | 56.825 | 12.55 | 0.567 | 0.077 |
| r8-lisboa-parque | 52.745 | 5.484 | 58.449 | 24.093 | 3.243 | 0.052 |
| r8-lisboa-acessivel | 58.978 | 11.575 | 54.383 | 21.983 | 3.292 | 0.007 |
| r8-lisboa-batentes | 56.691 | 4.658 | 59.051 | 10.168 | 0.595 | 0.076 |
| r8-lumiar-bombas | 46.908 | 46.527 | 55.877 | 2.295 | 0.568 | 0.192 |
| r8-porto-pala | 44.019 | 43.797 | 43.746 | 1.949 | 0.243 | 0.113 |
| r8-braga-posto | 55.521 | 55.321 | 56.013 | 1.843 | 1.57 | 0.072 |
| r8-braga-ilha | 54.21 | 53.964 | 52.466 | 10.619 | 6.006 | 0.072 |
| r8-odivelas-anel | 13.835 | 12.653 | 45.26 | 1.852 | 1.216 | 0.047 |
| r8-odivelas-lancil | 22.334 | 19.147 | 30.821 | 2.36 | 0.778 | 0.008 |
| r8-aveiro-rotunda | 27.212 | 23.208 | 92.482 | 7.258 | 1.195 | 0.019 |
| r8-lumiar-bus | 12.192 | 11.264 | 10.668 | 0.454 | 0.53 | 0.055 |
| r8-odivelas-bus | 12.073 | 11.052 | 9.577 | 0.685 | 0.905 | 0.099 |
| r8-lisboa-paragem | 24.837 | 6.135 | 24.516 | 26.601 | 3.527 | 0.077 |

**Validation**

- All 14 main views changed more than 12% of the frame. All 42 distance pairs changed. The busiest view by candidate GPU p95 was Lumiar fuel at 0.368 ms. Its paired p95 increase was +0.192 ms against the +0.2 ms limit, with little margin on the shared machine. These figures apply only to the native replay.
- The initial historical street hash comparison differed in six locations before the new area geometry was included. Replaying the previous street lamp planner restored all 15 selected tests. The test-only archived light policy keeps the prior hash assertions intact. Nine additional exact comparisons cover the current lights, full road attributes and new area geometry.
- Filtered module command with 4096 MiB old space was `node --test --test-concurrency=1 --test-skip-pattern="30 ms dense L0 budget|30 ms L0 budget against W181|Ribeira bounds sampled V8 allocation|baked Camões tile stays below" "test/ground/*.js"`. 362/364 passed in 164.747 s. The Setúbal subtest and its parent failed after the new clearance check removed an obstructed accessible pair on way 1210864311. Updated only that new digest and added offset and blocked-row tests.
- Final targeted rerun passed 39/39 in 8.107 s with `node --test --test-concurrency=1 --test-skip-pattern="30 ms L0 budget against W181" test/ground/w354-r8.test.js test/ground/w354-r3.test.js test/ground/w354-r7.test.js test/ground/waterfront.test.js test/ground/work-reduction.test.js`. No remaining observed failures. No second module run, full suite, waterfront or dense performance tests, browser, rebake or commit. CPU performance is unverified.

### Round 9

**Railway corridors**

- Dedicated track keeps the mapped alignment, gauge and 0.65 m sleeper spacing. Contrasting 0.27 m sleeper tops, a bright running surface over a dark rail profile, granular ballast and sloped shoulders use existing opaque Ground materials. Embedded tram profiles stay separate. A 16 m spatial index tests clearance for side drains. The darker 0.26 m invert and raised banks simulate relief without excavating terrain. Detail zero omits sleepers, drains, station and crossing detail.
- Source for `railway-sites.js` is the local OpenStreetMap extract `data/raw/portugal-latest.osm.pbf` (OpenStreetMap contributors, ODbL). `node --import ./test/ground/w354-r9-survey.mjs test/ground/w354-r9-survey.mjs` emits the catalogue to stdout. Mainland L0 cell references and centimetre coordinates retain 1,458 railway=level_crossing nodes and 1,192 potential platform ways (1,150 closed, 42 open). These are candidates, gated against v10 geometry at build time. No tile changes.
- Platform sections follow the mapped outline or assume 2.9 m width around an open line. Edges facing nearby parallel track within 3.35 m receive coping, a 17 cm yellow line and 45 cm tactile strip, scaled down on narrow sections. Low decks around mapped benches reduce furniture clipping. Heights are visual estimates. Collision and prop placement remain unchanged.
- Crossings need both road and rail within 1.8 m of a mapped node, sufficient crossing angle and grade agreement within 0.42 m. Seamed rubber, concrete and flangeways replace exposed sleepers there. Adjacent raised walks are cut for rail clearance, including Ovar. No signals or barriers added. Skew approaches can retain abrupt pavement ends, especially Ovar and Santarém. Terrain can still break through shoulder edges at Entroncamento. Narrow platforms, grade changes, nearby furniture and incomplete tile-edge matches remain limitations.

**Headless evidence**

- All 14 absolute poses in `tools/qa/cameras/polish-w354-r9.json` checked with `tools/qa/pose-check.mjs` and independently in the Ground test. Ran `node --max-old-space-size=3200 test/ground/w354-r9.mjs --preview` and separately `--ranges`. Three sheets in `test/ground/r9/` show Round 8 left and Round 9 right in table order (4/5/5 rows). The reference uses the saved Round 8 shaders and a test-only module hook for the previous rail profile.
- Native ANGLE D3D11 on RTX 5080, High. Full static scenes include terrain, water, streets, buildings, infill, static vehicles and props in simplified daylight (265 m scene, 95 m props). No live traffic, separate infrastructure systems, weather, live sky or shadow passes. Percentages cover the entire 960 × 540 frame, with a threshold of 2/255 in any linear RGB channel and 0.04 for strong changes. The 42 extra pairs look down 64.8 degrees at fixed targets with the stated slant ranges. GPU values are paired p95 differences in ms at 2560 × 1440 for the main views.

| Camera | Changed % | Strong % | 10 m % | 50 m % | 200 m % | GPU p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| r9-entroncamento-linha | 41.214 | 38.078 | 54.398 | 28.163 | 18.732 | 0.041 |
| r9-beja-balastro | 27.487 | 25.335 | 21.077 | 4.368 | 0.903 | 0.100 |
| r9-algarve-vala | 26.368 | 24.172 | 23.879 | 4.751 | 1.081 | 0.016 |
| r9-ovar-via | 23.411 | 21.284 | 46.917 | 9.107 | 2.065 | 0.024 |
| r9-aveiro-cais | 23.345 | 18.811 | 22.344 | 4.188 | 0.876 | 0.022 |
| r9-coimbra-cais | 29.204 | 22.534 | 36.812 | 8.092 | 1.618 | 0.080 |
| r9-gaia-cais | 57.655 | 56.413 | 60.371 | 38.981 | 14.817 | 0.063 |
| r9-faro-cais | 56.51 | 54.385 | 73.295 | 36.432 | 8.264 | 0.035 |
| r9-beja-cais | 41.845 | 39.757 | 44.506 | 29.287 | 6.943 | 0.122 |
| r9-aveiro-pn | 20.693 | 18.717 | 29.421 | 6.439 | 1.421 | 0.177 |
| r9-santarem-pn | 26.586 | 24.092 | 34.681 | 7.128 | 1.49 | 0.049 |
| r9-beja-pn | 12.149 | 11.535 | 29.894 | 6.86 | 1.745 | 0.015 |
| r9-algarve-pn | 22.461 | 20.311 | 19 | 4.562 | 1.026 | 0.129 |
| r9-ovar-pn | 43.147 | 38.915 | 42.963 | 11.405 | 2.946 | 0.048 |

**Validation**

- Peak sampled paired p95 was +0.177 ms at Aveiro crossing, inside +0.2 ms for this sample. The 12 distinct target cells went from 457,403 to 557,503 road mesh triangles with no extra batches and all 263 point records retained. This does not establish national worst-case performance.
- Added deterministic checks for sleeper spacing, gauge, clearance, level-crossing rejection, catalogue consistency, absolute poses, repeatable finite mesh output and expected styles on v10. Kept historical payload replay separate from the live digest.
- Filtered Ground tests with the Round 8 exclusions passed 367/368 in 118.24 s. The composed settled shader exceeded its 117,000 character limit by 117. Stripped leading whitespace once in the settled detail chunk, preserving shader line numbers and instructions. Rerunning terrain-shader, settled-surface, town-frontage and w354-r9 passed 27/27, including the original failure (116,491 characters, 14 loops). The captures predate this whitespace change. No second module run, full suite, CPU benchmarks, browser, rebake or commit.

### Round 10

**Generic road bridges and the client path**

- Replayed the exact Round 6 eyes at Ribeira de Frades and Gião through `listenForTiles`, the worker's `buildTilePayload`, mesh merge, bounds and structured clone with transfer. Local v10 bytes replace the HTTP fetch. Both L0 payloads already carried intact geometry. The original L0 view and the revised one are pixel-identical for both sites. There was no L0 exception, empty buffer or invalid bound in this reproduction.
- The reproducible loss was in the parent branch. All four v10 L1 and L2 parents retain the bridge lines and heights. Ground returned an empty road list at every nonzero level. The worker accepts this result. A High `selectTiles` and `planTiles` test with just one sibling pending confirms that the client can show that empty parent even when the target child is ready. This early return predates Round 6. The original capture's visible tile keys were unavailable, so the exact cause of the architect's before/after discrepancy remains unconfirmed.
- `roads.js` now builds a single opaque parent batch for eligible generic road bridges. The reduced path follows the baked profile with a road top, parapets, underside, piers and wider tall supports. Skips masked or landmark-owned lines, tunnels, invalid profiles and small fragments. L0 retains the more detailed structure. No collision or tile format changes. Coarse supports are approximate. The A1 approach still shows a change in grade near the far bank.
- `w354-r10.test.js` exercises both eyes and all six worker payloads. It checks finite bounds with positive extent on all axes, index ranges, non-degenerate horizontal deck and vertical pier triangles near each target, and the historical missing parent batch. Cells are A1 (-59,118), (-15,29), (-4,7) and A4 (24,343), (6,85), (1,21) in L0/L1/L2 order.

**Street surfaces**

- Garage hazard paint is restricted to the two 14 cm edges from 8 cm to 1.30 m along the mouth. The rest of the driveway stays clear. Loading bay lengths are unchanged.
- Carris and Porto tram heads retain their gauge, dark 40 mm groove and retaining lip. Brighter steel and staggered stone courses up to half the gauge surround them on existing host surfaces. Samples on both running lines also check the terrain before simplification, with a 40 cm grade rejection threshold. The Foz and Alcântara checks showed why fitting to road meshes alone was insufficient. Minor shoulder clipping and intermittent exposed asphalt can remain on uneven approaches.
- Dedicated surfaced cycleways use stronger red or green pigment and more frequent bicycle stencils. Untagged asphalt cycleways use a muted oxide red by design. On shared roads, 994 candidate way IDs with explicit lane tags from the local OpenStreetMap extract (OpenStreetMap contributors, ODbL) retain the designated side(s). Reproduce the catalogue on stdout with `node --import ./test/ground/w354-r10-survey.mjs test/ground/w354-r10-survey.mjs`. Narrow and complex streets, existing crossing or bus events and special approaches keep their original treatment. Actual paint colour is not surveyed for every way.
- The four Lisbon street digests changed with the tram courses and grade checks. Pinned the revised output separately and retained the previous exact hashes through a test-only reference import. Across 14 L0 target builds the same 3,457 point records and 71 road batches were retained. Terrain fitting added 9,600 triangles in aggregate.

**Evidence**

- `tools/qa/cameras/polish-w354-r10.json` contains 14 absolute poses checked with `tools/qa/pose-check.mjs --fix --out` to a separate file and independently in the Ground tests. All passed. A1 is over water. Run `node --max-old-space-size=3400 test/ground/w354-r10.mjs --preview` and separately `--ranges`, then repeat both with `--parents` for the two L1 controls. The four PNGs under `test/ground/r10/` compare Round 9 on the left with Round 10 on the right. The three L0 sheets follow table order in groups of 4/5/5, and the fourth shows L1. Preview output requires free filenames.
- Both geometry versions now use the client worker entry point with independent builder caches. Full static L0 comparisons include transferred terrain, water, roads and buildings plus nearby static props and vehicles. L1 compares the coarser parent content. Native ANGLE D3D11 on RTX 5080, High, 265 m local extent and 95 m props. Simplified daylight and terrain colour, without browser canvas textures, live sky, shadows, weather, traffic or dynamic extensions. This is a headless client build replay. It cannot verify the original browser frame.
- Whole-frame percentages at 960 × 540 use a difference of at least 2/255 in one linear RGB channel, or 0.04 for strong. Additional pairs use 10/50/200 m slant distance to the same targets, looking down 64.8 degrees. GPU data are paired p95 differences in ms at 2560 × 1440 for the main views. Maximum observed increases were 0.087 ms at L0 and 0.103 ms at L1, below 0.2 ms in this sample.

| Camera | Changed % | Strong % | 10 m % | 50 m % | 200 m % | GPU p95 delta ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| r10-a1 | 0 | 0 | 0 | 0 | 0 | 0.075 |
| r10-a4-marao-vale | 0 | 0 | 0 | 0 | 0 | 0.003 |
| r10-garage | 1.702 | 1.657 | 0.983 | 0.09 | 0.295 | 0.002 |
| r10-carris | 10.623 | 9.512 | 10.335 | 1.817 | 0.43 | 0.005 |
| r10-tram-porto | 10.746 | 10.746 | 7.25 | 1.462 | 0.507 | 0.004 |
| r10-foz | 9.852 | 9.822 | 6.901 | 1.511 | 0.299 | 0.071 |
| r10-alcantara | 12.825 | 11.791 | 11.489 | 2.435 | 0.44 | 0.009 |
| r10-cycle-green | 16.486 | 10.469 | 11.67 | 2.544 | 0.496 | 0.084 |
| r10-cycle-red | 10.862 | 9.05 | 7.534 | 1.573 | 0.331 | 0.087 |
| r10-porto-ciclovia | 8.579 | 8.519 | 7.717 | 1.6 | 0.311 | 0.004 |
| r10-lisboa-ciclovia | 11.475 | 11.417 | 8.665 | 0.898 | 0.376 | 0.002 |
| r10-pereira-silva | 26.62 | 17.018 | 26.764 | 5.452 | 0.719 | -0.003 |
| r10-laranjeiras | 28.648 | 18.326 | 27.928 | 3.275 | 0.631 | 0.051 |
| r10-aveiro | 29.744 | 16.075 | 42.256 | 9.489 | 1.81 | -0.006 |
| r10-a1 L1 | 8.483 | 8.483 | 63.643 | 21.693 | 2.881 | 0.103 |
| r10-a4-marao-vale L1 | 16.943 | 16.943 | 84.984 | 36.456 | 9.172 | 0.023 |

**Validation**

- Filtered Ground module run passed 375/375 in 174.596 s with `node --max-old-space-size=4096 --test --test-concurrency=1 --test-skip-pattern="30 ms dense L0 budget|30 ms L0 budget against W181|Ribeira bounds sampled V8 allocation|baked Camões tile stays below" "test/ground/*.js"`. The focused run of `test/ground/w354-r10.test.js` and `test/workers/index.js` passed 10/10 including the sibling readiness check.
- No full suite, waterfront or dense performance benchmarks, browser, rebake or commit. CPU performance and the aggregate cost across distant L2 parents remain unmeasured.

### Round 11

**Missing viaducts in the real client**

- The Round 10 parent fix addressed a separate streaming gap. It could not fix the missing L0 structure. The L0 decks and piers reached the main thread intact, but the shared `gnd.kerb` fragment program failed compilation. The station helper ended with a closing brace and no newline. Concatenating the r170 MeshStandardMaterial source directly produced `}#define STANDARD`. The Round 10 standalone colour harness inserted its own newline and missed this failure.
- Before editing production code, both camera materials showed the malformed directive after the real adapter and material hooks. Native ANGLE rejected `kerb.frag.glsl` at line 91 with `'#' : invalid character` and `'define' : syntax error`. The other Ground standard programs kept their directives on separate lines. Added an explicit line boundary in the surface shader assembler in `materials.js`. All affected surfaces use the same fix. No mesh, road, transparency, placement, streaming or clipping changes this round.
- `w354-r11.test.js` checks directive placement across Ground, the original Round 6 absolute poses, and visible opaque bridge faces in the camera frusta. `w354-r11-client.mjs` uses the real v10 worker entry, merged transferred buffers and main-thread `createTileAdapter` mount/show path with the repository's CPU Three adapter and minimal geometry types. It runs Ground, Sky, street lighting where applicable, and cascaded shadow compile hooks. The shader fixture preserves the first directive of the standard material without adding whitespace. This is the boundary that failed.
- Run `node test/ground/w354-r11-angle.mjs` on Windows with local ANGLE. Use `--preview` in a clean output directory for the six inspection PNGs in `test/ground/r11/`. Compiled and linked kerb, rail and asphalt on RTX 5080 D3D11, then drew with depth testing and back-face culling. The 960 × 540 float readback records triangle identity and diffuse opacity separately from RGB. Every counted target pixel was opaque and had finite colour. The RGB previews use simplified lighting, neutral depth occluders and no prop instances. These are material diagnostics, not a browser or production lighting capture.
- All six cameras in `tools/qa/cameras/polish-w354-r11.json` passed pose-check without movement. A1 is over water. Its existing far-bank grade discontinuity remains visible.

| Camera | Visible material pixels |
| --- | --- |
| r11-a1 | 33,401 deck and fascia, 3,398 pier |
| r11-a4-marao-vale | 31,691 deck and fascia, 42,248 pier |
| r11-garage | 95,084 driveway, 9 yellow at the mouth, zero yellow beyond 1.35 m |
| r11-carris | 8,929 head and lip, 2,835 groove, 46,661 inset stone |
| r11-tram-porto | 5,964 head and lip, 2,494 groove, 49,548 inset stone |
| r11-gaia-cais | 34,369 safety line and tactile strip in the same kerb program |

**Validation**

- Focused regression tests passed 3/3. The filtered Ground run passed 378/378 in 91.656 s with the same four benchmark exclusions as Round 10. Native material rendering and the garage distance check passed. No browser, rebake, commit, full suite, waterfront or dense performance benchmarks. No production frame timing measured.

### Round 12

**Praia das Adegas**

- Local PBF way 1242990213 is a closed 16-node outline tagged `natural=beach`, `surface=sand`, `name=Praia das Adegas`. The v10 area is a beach near Odeceixe in tile `0/0/-116/-483`. Both reported rays land in baked `LC.SEA` while the precise vector coast places them on the land side. The original sand platform hits are 1.393 m and 0.848 m ASL.
- `platforms.js` intersects the precise vector land side and the non-marine cells of the baked landcover for its sand surface. The native grid omits marine sand cells directly. Lower render resolutions split mixed faces along the actual landcover cell edges. The worker and direct terrain build both miss sand at 37.439370° N, 8.800363° W and 37.439236° N, 8.800376° W. A dry point inside the same beach at local (346, 55) retains its sand at 1.460 m ASL. The OSM way, landcover and terrain data remain as baked.
- Fixed the rock shelf control to use the declared style attribute stride. The former stride of two allowed sand into the rock area total. Peniche, Ericeira and Ponta da Piedade have identical rock triangle positions before and after the patch. Their true areas exposed above 0.1 m are 129.90, 700.23 and 939.24 m². The adjusted Ericeira and Piedade floors are 650 and 900 m².

**National geometry audit**

Run `node --max-old-space-size=3200 test/ground/platform-sand-audit.mjs data/tiles-v10 2d9343f`. It enumerates tile addresses along the precise regional shores and the coarse fallback in all five zones. It builds both versions independently at the baked L0 and L1 resolutions. Of 12,909 coastal addresses, 10,406 exist and 7,327 have marine cover and potentially exposed low terrain. The precise source is available on 7,325 of those tiles.

Sand triangles are counted when their centroids are in a baked marine cell. An affected polygon is a distinct OSM beach or sand ID covering such a centroid. This identifies disagreements between source layers, including intertidal beaches and partly seaward polygons. It is not a survey of land or water on a particular tide. Reported triangle totals and projected area include both LODs.

| Zone | Mapped polygons before | Mapped polygons after | Marine sand triangles before | Marine sand triangles after |
| --- | ---: | ---: | ---: | ---: |
| Mainland | 1,008 | 0 | 3,266,843 | 0 |
| Madeira and Porto Santo | 69 | 0 | 76,929 | 0 |
| Western Azores | 24 | 0 | 41,581 | 0 |
| Central Azores | 69 | 0 | 43,066 | 0 |
| Eastern Azores | 37 | 0 | 45,490 | 0 |
| Total | 1,207 | 0 | 3,473,909 | 0 |

Way 1242990213 accounts for 450 of the original triangles, totalling 1,755.29 m². The combined projected area of all marine sand triangles was 18,248,395.79 m² before the patch. It is zero at the audited resolutions after the patch.

The separate rock diagnostic flags 91 triangles before and after, spanning four mainland tile keys. Its condition combines marine landcover, source vector sea and a centroid outside the 0.82 m shoreline tolerance. Seven triangles intersect mapped rock way 655355432 near Moledo. The other cases are 31 L0 and one L1 terrain-derived faces near (-7.3273°, 37.1808°) and 52 L1 faces near (-8.5008°, 37.1006°). All four tiles had identical complete geometry and paint fingerprints in a direct pre/post replay. This leaves one mapped rock polygon flagged before and after. The aggregate expanded vertex-order hash across all rock faces differs, so this audit does not assert national byte equality for rock geometry.

Belém's historical narrow-river control loses 290 sand faces from the platform batch. Its 448 rock faces, all other meshes and both paint inputs match the original. The updated control retains an exact independent fingerprint for the original non-platform payload.

**Shader regression check**

- `node --test test/ground/ground-programs.test.js` covers the 15 Ground programs, including untextured, painted and atlas terrain, and the water and solar materials. It preserves stock directives beside the real Ground, Sky, street-light and shadow patches. It validates preprocessor line boundaries and expands includes before compiling both shader stages with local ANGLE. Joined directives, lost stock directives and unresolved includes fail the test. The regression fixture covers both the original `}#define STANDARD` and two directives on the same line.
- The assembly accepts the locally installed Three version from the client import map or a path to the same module via `PT1TO1_TEST_THREE`. It expands the actual `ShaderLib.standard` and `ShaderChunk` sources in that configuration. This workspace has no local copy of Three r170. The tests here used the repository's offline GLSL fixture with the real client hooks. With ANGLE absent, the directive and include checks still run.
- Set `PT1TO1_TEST_LINK_GROUND=1` for the additional native program link. All 15 linked successfully in the isolated diagnostic. Linking the three terrain variants can take several minutes on a busy machine, so the suite runs the GLSL compiler on the individual stages by default.

**Validation**

- All four absolute poses in `tools/qa/cameras/polish-w354-r12.json` passed the pose check. The original Odeceixe aerial is retained alongside the low Odeceixe, Piedade and low Sagres controls.
- The first filtered Ground pass reported 380/382. The two failures were the optional link workload hitting its earlier timeout under load and the pre-R12 full Belém fingerprint. The link was isolated from the default compile check and successfully validated on its own. The split Belém fingerprint and the two other river controls passed on rerun.
- The 24 focused coastal tests passed. The final focused run passed 4/4, including the two coastal regressions and the new native compiler path. ANGLE compiled all 15 vertex and fragment pairs in 12.46 seconds for the shader test. The validation without ANGLE passed 2/2. No browser, rebake, commit, full suite, waterfront benchmark or dense benchmark.

### Round 13

The detached offshore strip at Praia de Odeceixe is visible in the streamed
terrain bitmap. At the original 300 m absolute pose, pixels (123, 96) and
(145, 108) land on baked LC.SAND inside OSM natural sand 1242990215. The
neighbouring flat at (145, 126) is baked LC.WATER. The ground is within
4 mm of mean sea level in L0 tile 0/0/-116/-483. The prepared source
coastline places these rays 76–110 m seaward. Ocean previously packed zero
occupancy there. Its vector shore only overrides raster-dry cells up to
46 m seaward, so the opaque sea surface was absent where it would otherwise
pass the depth test. The pale pixels are ground texture hits. The Round 12
platform clip concerns a different beach polygon, 1242990213. The source
tags for those polygons and the retained Praia de Odeceixe-Mar (1242990216)
are in data/features-v4/0/-8_-31.ndjson.gz.

renderLandcover now repairs these two raster classes when a cell centre
is seaward of the precise source coast and all four terrain corners are
at or below 0.02 m. Ground paint and the Ocean worker use the repaired
cover. Mapped buildings,
inland water footprints and known sheltered estuaries retain their existing
classification. A mapped beach or sand outline can include submerged
sediment, so it alone does not block a verified sand repair. The decoded
tiles are untouched.

The other aerials also show the inverse conflict in places. Their mapped
beach is considered dry by the vector mask while the four adjoining cover
cells say sea and the native elevation is near datum. Only the fringe
within 12 m of the precise shoreline is eligible. The existing
triangle-interpolated intertidal contour eases the correction towards the
inland dry ground. The port, pier, marina and sheltered-estuary controls
protect engineering surfaces. A wider trial introduced a straight,
tile-aligned cut at Figueira and was discarded. In particular, a flat
raster-SEA cell deep inside a mapped beach gives insufficient evidence to
move the coastline there.

The left half of every 1280 × 360 PNG under test/ground/r13/ is the painted
scene. The right half shows the winning layer after depth and sea-mask
tests, with ocean blue, sand-area magenta, terrain sand orange, and platform
sand yellow. The replay uses the high-quality tile worker mesh transfer
and bitmap paint, Ocean's atlas sampling and seabed adjustment, and the
coastal Landscape mount patch. The base payload includes ground, roads,
water and buildings. CPU rasterisation uses fixed tide, opaque depth,
simplified shading and a flat water surface. It proves layer ownership
and occlusion at the specified poses. GPU lighting, waves, texture
filtering, instanced scenery and live LOD transitions are outside this
replay.

| Pose | Absolute altitude | Changed colour pixels | Recovered ocean pixels |
| --- | ---: | ---: | ---: |
| Odeceixe aerial | 300 m | 7,292 (3.165%) | 7,262 |
| Matosinhos aerial | 290 m | 343 (0.149%) | 342 |
| Figueira aerial | 280 m | 423 (0.184%) | 423 |
| Nazaré aerial | 275 m | 478 (0.207%) | 478 |
| Matosinhos low south | 22 m | 0 | 0 |
| Matosinhos low sea | 11 m | 0 | 0 |
| Odeceixe low sea | 18 m | 921 (0.400%) | 921 |
| Adegas low | 10 m | 4,798 (2.082%) | 3,429 |

The colour counts compare the 640 × 360 painted halves. Recovered ocean
counts use the layer halves and include only transitions from another
visible layer to ocean. Across the eight views zero previously visible
ocean pixels became land. All eight kept their dry-sand counts. The
Figueira and Matosinhos waterline witnesses at (445, 138) and (190, 327)
now hit the ocean while the adjoining dry sand remains. In Odeceixe
4,003 of the replaced pixels were previously sand-coloured terrain.
The 300 m view also verifies the core of the former strip at ebb
(−0.899 m) and on the L1 worker path. The default 15:00 tide is +0.712 m.
The edge pixel (223, 155) is ocean at flood and dark terrain at ebb. Its
Ocean raster is wet, and the atlas admits water at both tides. At ebb
the visible bed at −0.768 m protrudes 0.131 m above the water plane.
It no longer carries the erroneous sand pigment.

Some elevated blocks remain. In the 280 m Figueira view, points
(112, 159), (120, 158) and (136, 174) intersect terrain at exactly 1.50 m
on the mapped land side beside the north mole. The raw Wave 8 terrain
control has height 0 and marine mask 1 at all three points.
waterfrontTarget on the checked-in terrain-v7 profiles returns
height=1.5, weight=1, wetSide=false, capWet=true there. This is the
engineering profile minimum in pipeline/dem/waterfront.js. It is baked
into the terrain even though the pre-profile water mask marks sea.
At Leixões, points (344, 184), (390, 196) and (398, 200) hit elevated sand
at about 2.0–2.5 m. No waterfront profile applies there. The upstream open
terrain already reports 1.67–2.16 m, and its marine mask marks the middle
sample. Suppressing that geometry by altitude alone could cut through real
port or beach terrain.

For a future bake, keep the pre-profile marine classification through
sampleWaterfront in pipeline/dem/terrain-store.js, including when the
profile reports wetSide=false. Raise a marine sample only if its exact
footprint lies on a mapped pier, quay or other engineered platform. Apply
the beach protection as a per-sample guard for flattenWaterfront and the
baker's sub-lattice application, in addition to the existing profile
transect protection. At Leixões verify the wet pixels against the surveyed
seaward edge of the terminal, then use that edge to prevent upstream land
heights from interpolating across confirmed sea vertices in
pipeline/bake/terrain.js. Drive the 4 m terrain and landcover masks from
the same edge, and check both the wet-side points and the terminal crest.
This round used the existing bake.

To refresh the paired headless proofs on this revision after retaining the
baseline PNGs, run
`node test/ground/coastal-visibility-report.mjs after --compare before`.
Use `--camera r13-odeceixe --time 20` for the ebb view and
`--camera r13-odeceixe --level 1` for L1.
`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r13.json`
accepted all eight absolute poses. The Odeceixe aerial preserves the Round 12
position, orientation and target. The target metadata in the other views
selects visible points for the pose check. The replay uses the explicit
absolute height, yaw and pitch.

Validation passed 386 filtered Ground tests and the 77-test directed
Ground/Ocean run. The latter covers OSM vector occupancy, depth, terrain
coast, estuaries and enclosed water. The final Ground pass also includes the
ebb edge assertion. The repository-wide suite and dense/waterfront budgets
were excluded by the architect's override.

### Round 14

**Matosinhos diagnosis**

The large sandy wedge south of the Leixões breakwater is the mapped beach,
OSM way 338635402. The source feature in
`data/features-v4/0/-6_20.ndjson.gz` carries `natural=beach` and
`surface=sand`. The marine sand way 1475957894 is a separate shape.
The precise directed coast used by Ground puts the interior of the wedge
on land. APDL's environmental impact assessment describes the real beach
as a wedge that grows wider towards the south breakwater. Its Figure 30
shows the beach and the breakwater in context.
[APDL, EIA das Acessibilidades Marítimas do Porto de Leixões, pp. 104–105](https://leixoes.apdl.pt/media/2x0lnrmh/rs_eia_acessibilidades_vol_i_02201852814506-1.pdf#page=105)

`node test/ground/matosinhos-beach-transects.mjs` prints three normals to the
prepared OSM coastline. Anchors are in mainland zone metres and positive
offsets run inland. Each row gives the source open DEM, baked height and
landcover, corrected height and landcover, and the original water flag.
The three representative anchors are (−47378.08, 167834.86),
(−47269.60, 167750.96) and (−47181.40, 167685.41). At −40, −20 and −8 m,
all three transects have source water flag 1, near-zero height and sea
coverage. The same source flag extends onto the mapped land-side beach.
At +140 m, the north and south transects still have baked sea with heights
+0.005 m and −0.002 m. Both now show sand supported at 1.65 m. The central
flat already has sand pigment but baked height 0 m at +140 m. Within the
north transect, +8 and +20 m are inside the preserved port-side wet reach.
The earlier terminal control found 1.9–2.7 m rendered sand alternating
with sea cells at near-zero elevation inside the OSM beach footprint.

The error was a mix of elevation and occupancy. The old water mask and
DEM retained sea at near-zero elevation even inside the modern beach.
A tile that has a sheltered harbour cell uses raster occupancy throughout,
including its exposed beach. The adjoining exposed tile uses the directed
vector coast and can keep that same flat dry. Their seam cut a rectangular
water hole across the beach and left alternating elevated sand blocks
against the terminal. The surviving long corner in Matosinhos is at
(−47368, 167880) within the protected port basin. It retains occupancy
240 and its existing depth.

**Render correction**

Natural beach shape evidence and the precise coastline must agree on land
before a conflicting sea raster cell can contribute to the repair. A beach
fragment clipped at a tile edge can continue an adjoining beach when the
precise coastline lies within 384 m of its bounds. A profile starts only
when at least 144 m² of one beach feature meets the dry-side test. The
rule applies on the exposed side of mapped harbour transitions and on
long beach fragments beyond the vector atlas reach where the same old
raster takes over. The raw coast, source tile and WBM flags are unchanged.
Existing estuary water, port basins, quays, ramps, rock, buildings and paved
areas retain their authored treatment.

The native terrain and draped sand share a smooth shore profile anchored
to the source coast, with a dry floor that rises to 1.65 m over about 44 m.
Existing higher terrain is retained. The corrected sand grade blends into
engineering protections over 8 m. Both sides of a tile use the original
vertex coordinates for the profile and a sub-centimetre inset only for
membership in the tile-clipped polygon. At the two traced seams, the
worker now emits 1.650 m on both sides. A 28 m swash strip remains available
to the sea atlas. Raster-backed harbour tiles and the adjoining exposed
vector page both admit that strip, then the sloped sand depth determines
the visible tide edge. Existing Ocean swash supplies the wet-sand band.
The raw vector is unchanged and mapped pier tiles retain their existing
directed coast. The protected basin still emits occupancy 240. This reuses the native
ground mesh, existing sand material and coast atlas, with no new draw
pass. A check of
Landscape's `buildBeachPatch` across the five Matosinhos tiles found no
survey overwrite of the sand surface.

**Figueira quay-profile rebake**

The 1.50 m blocks next to the north mole predate the client correction.
At zone points (−63334.887, 53201.145), (−63334.332, 53218.422) and
(−63215.516, 53269.754), the pre-profile terrain control reports height 0
and marine mask 1. The engineered profile reports weight 1, height 1.50 m
and `wetSide=false` at each point. The current sub-lattice application
treats those points as the land side of the projected quay section and
raises the sea trough.

For the next bake, pass the sampled pre-profile water classification and
an exact point-in-footprint engineering predicate into the shared
waterfront application. In `pipeline/dem/waterfront.js` apply the predicate
in `flattenWaterfront`, and in `pipeline/dem/terrain-store.js` apply it in
`sampleWaterfront` after the normal elevation interpolation and before
`applyWaterfront`. If a marine sample lies outside a mapped quay deck,
pier or engineered ramp, a profile may lower it but cannot raise it,
regardless of `wetSide`. Check the mapped beach/sand guard at the sample
itself and leave its original surface in place outside an engineered
footprint. Keep the original sea classification through
`pipeline/bake/terrain.js` for both the 4 m terrain lattice and the cell
centre landcover. Use the same rule on the L1–L3 parent tiles. The bake
regression should assert sea cover and height at or below datum on the
three affected points plus preservation of the adjoining mapped quay
crest. This round used the existing bake.

**Source material and evidence**

PTT1 drops the natural surface tags when it emits AREA.BEACH. The local
feature bucket `data/features-v4/1/-2_-3.ndjson.gz` identifies 454234814
(Praia do Almirante Reis) and 164921949 (Praia de São Tiago) as
`natural=shingle`, `surface=pebblestone`. They and the other 444 coastal
features with explicit non-sand tags retain their original profiles. The
read-only extraction `test/ground/coastal-surface-tags.mjs` records those
tags across all five zones in the small client lookup. It does not rebuild
tiles. Unspecified natural beach surfaces still need the independent
coast and marine-raster evidence.

The painted half of each proof measures 640 × 360 pixels. The adjacent
half identifies the visible layer. At the 290 m Matosinhos pose,
12,722 pixels changed (5.522%). Of those, 11,589 formerly exposed ocean
pixels become dry terrain, sand or an opaque scene mesh. The largest
change is the water lobe that formerly split the documented beach. A
further 654 pixels become visible ocean as the continuous shore strip
admits water. With the same aerial pose and the same repaired geometry,
7,388 pixels in the shore window x=170–285, y=181–340 change from ocean at
+0.712 m tide to exposed bed or sand at −0.899 m tide. The basin retains
its separate sheltered classification.

| Camera | Absolute altitude | Changed pixels |
| --- | ---: | ---: |
| Matosinhos aerial | 290 m | 12,722 (5.522%) |
| Matosinhos low south | 22 m | 4,045 (1.756%) |
| Matosinhos low sea | 11 m | 35 (0.015%) |
| Vilamoura | 218 m | 1,115 (0.484%) |
| Póvoa de Varzim, Redonda | 203 m | 170 (0.074%) |
| Cascais, Praia da Ribeira | 184 m | 180 (0.078%) |
| Figueira da Foz, Claridade | 226 m | 5,741 (2.492%) |

All seven absolute poses passed pose-check. The Claridade example is
north of the approved fortress view. It shows the open-coast fallback
variant, where a square water lobe sat behind the shoreline. The
test/ground/r14/ proofs use the Ground bitmap and transferred worker
meshes, sampled Ocean occupancy and CPU depth. The Landscape sand
levelling check ran on the worker output. The replay lacks GPU shading,
waves and dynamic LOD selection. The two Matosinhos tides verify the
terrain and occupancy that the live swash shader receives.

To reproduce the captures, use the same seven-camera JSON for the baseline
and candidate.
`node test/ground/coastal-visibility-report.mjs before --cameras tools/qa/cameras/polish-w354-r14.json --directory test/ground/r14 --before-beach`
`node test/ground/coastal-visibility-report.mjs after --cameras tools/qa/cameras/polish-w354-r14.json --directory test/ground/r14 --compare before`
The additional ebb view uses `--camera r14-matosinhos --time 20`.

**National contour scan**

`node test/ground/coastal-stair-audit.mjs` visited 15,244 coastal L0
addresses across all five zones, within 400 m of the coastline including
the inspection halo. It decoded 11,079 available tiles. Of these, 2,367
had a mapped beach or sand, sea cover and a precise coast. A corner is
one native 4 m grid vertex with a sand/water turn of 90° and two
orthogonal arms each at least three cells (12 m) long. The scan classifies
the beach and the visible water at +0.712 m using the terrain cell centre,
sand lift and the Ocean occupancy code for the same tile. It uses
neighbouring sampled tiles at the edge and counts the vertex once on
its half-open tile. The same test applies to both revisions. This is a
national grid contour measurement, not a count of individual beaches or
a GPU pixel measurement.

| Region | Before | After | Removed | New |
| --- | ---: | ---: | ---: | ---: |
| Mainland | 1,309 | 1,258 | 53 | 2 |
| Madeira and Porto Santo | 10 | 10 | 0 | 0 |
| Western Azores | 19 | 19 | 0 | 0 |
| Central Azores | 16 | 8 | 9 | 1 |
| Eastern Azores | 5 | 5 | 0 | 0 |
| Total | 1,359 | 1,300 | 62 | 3 |

The verified basin-transition patch tiles contribute 55 → 4 corners
(52 removed, 1 new). The open-coast fallback contributes 7 → 0. Unmodified
open-control tiles contribute 189 → 188, and enclosed-control tiles
contribute 1,108 → 1,108. The control counts can move at their shared
boundary with a corrected tile. Enclosed controls include protected
estuary fronts and barrier islands such as Cacela Velha and Culatra.
Other control corners lack independent evidence of a wide, wrongly
flooded natural sand footprint. For example, Vasco da Gama in Sines has
13 → 13 at two monitored tiles. Its preliminary changes lacked the
28 m swash-band support and were discarded. A corner alone does not
establish an incorrect coastline.

The Matosinhos beach tiles count 3 → 1, with the remaining corner on the
protected basin edge. The camera samples Vilamoura 10 → 0, Redonda
6 → 2, Cascais Ribeira 3 → 0 and Claridade 7 → 0. The three newly counted
vertices are at Praia da Torre (−9.321590, 38.675576),
Redonda (−8.768630, 41.377093) and Praia da Riviera
(−27.061826, 38.715419). They are counted separately from the removed
vertices even where the same shoreline section improves. Two are on
adjoining control tiles. Funchal is unchanged after retaining the
explicit shingle beaches.

**Validation**

The final filtered Ground run passed 390 tests. The final directed
Ground/Ocean run passed 50 tests. The surface inventory regenerated
byte-for-byte, all seven absolute poses passed pose-check, and
`git diff --check` passed. The full repository suite, dense and waterfront
benchmarks were excluded. The round used headless captures and the
existing tile bake.

### Round 15

**Landmark road and rail profiles**

Ground reads the shared W341 profile in
`client/landmarks/bridge-line-profile.js` for explicitly catalogued
mainland ways. The authored datums are 82 m for the 25 de Abril road
and 73 m for its railway, 50 m for Vasco da Gama, 70 m for Arrábida,
62.5 m for the Luiz I upper deck and 10.5 m for its lower road.
The shared cut stations and linear approach blends keep the carriageways
and tracks separate. They retain the source way IDs, layer and flags.
Procedural pavement adds its existing 0.05 m lift where applicable.
Procedural 25 de Abril railheads are 0.175 m above the line datum.
Models can mask their owned pavement and structure with the existing
`modelSurface` policy. Grade-only sections carry no owner and are
kept visible. Authored sections bypass terrain and tram refitting, and
elevated ramp sections draw the unmasked deck edges and supports with
the local pier clearance checks. L1/L2 use the same profiles. Tunnel
handling and the legacy fallback for every other bridge stay in place.

`waterfrontDecks(tile).roads` shares a continuous sampling line keyed to
the untouched source road. In the native worker payload, both Vasco
carriageways reach 49.93, 47.23, 32.98, 19.48, 7.47 and 5.00 m at
east stations +414, +450, +640, +820, +980 and +1013 m. They are still
5.00 m at +1040 m. The real L0, L1 and L2 workers emit finite unmasked
ramp structure in +413 to +1013 m, including the supports seated
against the terrain. Procedural Props lamp bases follow the same grade,
for example 38.65 m at +565, 27.63 m at +712, 18.83 m at +829 and
10.07 m at +945. Explicit `PT.STREET_LAMP` points in
`client/props/street-lamps.js` still start at the stored point height.
The motorway-junction mast eligibility checks also read the baked
geometry.

`node test/ground/bridge-road-profile-audit.mjs` audited 2,838 v10 L2
tiles across the mainland, Madeira/Porto Santo and all three Azores
groups. The decoded tiles contain 6,773 structural `RF.BRIDGE`
fragments from 6,639 distinct zone/way pairs. All 6,747 unprofiled
fragments bypass the adapter. The 26 catalogued structural fragments
can take an authored grade within the station limits.
Across all road types, including connecting ways without the bridge
flag, 33 fragments in 33 catalogued ways take the authored line.
The L0 tests also cover the local tram levels and the old Ponte de
Lima mask policy. The directed tests retain both generic A1 and A4
viaducts.

**Integration request for W358 (Life)**

1. `cleanPaths` already reads `waterfrontDecks(tile).roads` from Ground.
   A matched road in that map now contains the once-graded joined line.
   Keep the existing map lookup, or use
   `profiledBridgeRoad(tile, sourceRoad)` from
   `client/ground/bridge-roads.js` with the original decoded road and
   take its `road` for graph construction. Applying `bridgeLineParts`
   to the map value would blend the ramp a second time. Retain the
   original way ID, direction, layer, flags and graph keys. Keep the
   existing 0.65 m cross-layer join tolerance. Exclude active authored
   ramp sections from ordinary `laneSurface` contact even on a layer-0
   connector. Use `parts` only to resolve grade and ownership at a
   sampled section without creating new graph junctions. The current
   `build` and `LifeGraph` path was tested at both Lisbon spans and
   through the Vasco ramp.
2. At road-vehicle submission, use the visible pavement datum
   (line plus 0.05 m for the Ground asphalt ribbon) or the model slab
   where an active landmark mask replaces it. Subtract the current
   0.067 m renderer origin offset from contact height at submission in
   `LifeModels.putVehicle`. Graph and routing values stay in physical
   metres. Check road traffic through both joins, at both Luiz I levels,
   and beneath the 25 de Abril and Arrábida decks.
3. In `collectTransit`, call
   `bridgeTransitDatum(zone, service.id, e, n, h, true)` once per
   sampled Alfa-Sul and Porto-D position before culling and submission.
   Use corrected elevations for carriage pitch at both tangent samples,
   with the existing 2 m tangent for single vehicles and
   min(0.42 × carriage spacing, 8 m) for consists. Preserve XY,
   timetable distance, hidden segments and rail/tunnel portal masks.
   Match the authored railhead at 73.16 m on 25 de Abril and blend to
   the procedural railhead convention (line plus 0.175 m) outside the
   model. Luiz I upper contact is 62.50 m on the model. Account for the
   0.067 m submission offset once for those exact contacts. Keep Carris
   15E/18E and Porto Tram 1/18 on their existing independent routes.
   Confirm moving cars, buses and scheduled trains in the client.

**Remaining W341 model integration**

The Vasco far-only `estuary` model in
`client/landmarks/bridge-spans.js` still starts at +414 m on a 5 m
deck. Start its low overlay at +1013 m by inserting the interpolation
between the `VASCO_VIADUCT` samples [942.8, 5, 27.3] and
[1139.8, 5, 63.8] (station / height / offset), at approximately
[1013, 5, 40.307]. Retain the existing low overlay from there to
+7235.7 m. The Ground lanes and supports cover +413 to +1013 m
including at L1/L2. In `client/landmarks/bridge-light-plans.js`, sample
the corrected height by station for the two lamp rows on both ramps
(±413 to ±1013 m), retaining their 8 m mount offset and the two
carriageways' independent placement. Preserve the low viaduct and
pylon lighting away from those ramps. The complete model merge and
scheduled rail-vehicle submission still require a client review.

**Cameras and verification**

The 12 absolute-height poses keep the original W341 camera objects
with three views per bridge. They include the April railway, both
Vasco joins, its east estuary, and the Luiz I upper deck. The source
set also contains the 25 de Abril Tagus, Vasco cable stays, Arrábida
approach and Luiz I Gaia bridge views. Their original poses are
validated by the fixture alongside the 12 selected cameras.
`node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r15.json`
checks the selected poses against the current bake.
`node test/ground/bridge-road-profile-scene.mjs before` and then
`node test/ground/bridge-road-profile-scene.mjs after` make static
before/after pairs in `test/ground/r15/`. The comparison uses the real
tile worker, terrain, water and building payloads, Landmarks model
geometry and fixed samples from Life's road lane graph. It uses a CPU
depth buffer and a reduced material palette. Left is the legacy
Ground path and right is the authored profile. Vehicle silhouettes
are deterministic lane witnesses. Scheduled trains are covered by
the separate rail datum tests.

At 640 × 360 per panel, the fraction of pixels with an absolute
difference greater than 8 in any RGB channel is:

| Camera (source distances) | Changed pixels |
| --- | ---: |
| 25 de Abril Alcântara, 79 m | 1.79% |
| 25 de Abril Almada, 79 m | 1.72% |
| 25 de Abril railway, 67 m | 2.17% |
| Vasco west join, 101 m | 3.52% |
| Vasco east join, 91 m | 10.16% |
| Vasco estuary, 60 m | 23.92% |
| Arrábida north, 84 m | 2.16% |
| Arrábida arch, 100 m | 1.45% |
| Arrábida south, 134 m | 1.13% |
| Luiz I Porto, 74 m | 0.33% |
| Luiz I upper deck, 76 m | 0.46% |
| Luiz I double deck, 102 m | 0.65% |

In the Alcântara pair, car and bus samples move from under the truss
onto the road. In the estuary pair, new approach supports and the
legacy low landmark slab are both visible. The 12 poses pass the
headless pose check (no terrain, wall or target failures).

The waterfront checksum fixture loads its earlier road builders with
the landmark grade disabled, including in the shared light sampler.
The Luiz I profile changes the current Ribeira and Gaia road digests.
Gaia's archived digests and the seven other sites retain the prior
values. Ribeira's archived road digests use the current independent
lamp input. The archived road digests also reproduce with the previous
splitter and the new profile path disabled. With the profile off, the
HEAD Props sampler changes Ribeira from 186 to 183 lamps and changes the
position/index hash as the road light sections subdivide the ribbons.
Gaia keeps 201 lamps and identical position/index hashes in these two
runs. Aveiro's payload and lamp plan are byte-identical between
profile-on and profile-off.

**Validation and notes recovery**

The final post-restart Ground run passed 396/396 tests with no
failures. The directed Ground/Landmarks run passed 30/30 and the
Life/Props consumer run passed 26/26. The updated verification
fixture passed its ten road-payload checks. All twelve proof PNGs
decode at 1280 × 360. The four additional source bridge poses also
pass pose-check. The repository-wide suite, dense and waterfront
performance benchmarks, browser capture and rebake were excluded.

After the interruption the notes file contained 531,133 NUL bytes.
This recovery preserves the exact
457,083-byte HEAD prefix and replays the original W354 notes writes
and tables for Rounds 5–15. The reconstructed text before this
validation section is 531,076 bytes. The recovered byte totals match
the recorded checkpoints through the Round 15 camera table.

### Round 16

**Ribeira allocation**

Batch 104 measured 25,113,647 sampled V8 heap bytes/build above the
20,000,000-byte limit. The isolated local reproduction measured
24,409,095 bytes/build. A paired profiler with the same v7 Ribeira
tile and the same downstream modules measured 13,905,442 bytes/build
with HEAD Ground and 20,708,357 with the unmodified integration
candidate. The candidate attributed about 2.58 MB/build to quay
details and 1.61 MB/build to railway details. The larger meshes also
increased the existing worker merge's allocations. The profiler is
an attribution aid. After the patch it sampled 15,149,160 bytes/build.
The regression gate is the original test process.

Coping spans reuse corner storage within each build. Railway formations
use two reusable rows, and coping, railway and forecourt faces write
packed normals and the style byte without per-face closures or spread
arguments. Road ribbons and stair treads reuse the writer's coordinate
buffer, and square clipping keeps the existing face order while
avoiding iterator and closure allocations in its inner loops. Stair
treads interpolate only the coordinates and station they consume.
Geometry is rebuilt on every invocation. Vertex ordering, mesh
partitioning, packed attributes, the 60 warm-up builds, the 45-build
sample and the 20 MB ceiling are unchanged.

The three isolated final samples were 17,601,999, 18,524,148 and
18,731,622 bytes/build. The all-Ground run measured 18,445,517
bytes/build. All samples pass the unchanged bound. The alternating
shoreline fixture checks independent output buffers, and the waterfront
payload fixture retains the existing digests.

**Belém quay control**

The R7 granite coping at 1.626 m blocks the line of sight to some
water-plane intersections at a tide of 0.889 m. Of the 20,298
foreground hits, 17,512 are landward of the surveyed edge. The 2,786
seaward hits stay within the designed 0.072 m coping overhang and
remain above the water surface. The broad seaward plane does not
intersect the cap. Omitting only the additional coping reproduces
the HEAD Ground ray counts using the current Ocean renderer.

| Same pose and 37,120 rays | Surface hits | Unmasked seaward gaps | Wall or paving | Bed with mask | Dry-side water |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original quay, additional coping suppressed | 25,843 | 9,122 | 11,277 | 0 | 0 |
| Current scene with coping | 16,822 | 2,987 | 20,298 | 0 | 0 |

The test replays both scenes. Its independent control retains the
original water coverage and unmasked-bed minimum. Both replays must
account for every ray, hit water on every eligible seaward ray, and
show zero bed and zero dry-side water with the mask enabled. Ocean
production code is unchanged.

**Validation**

- `node --test test/ground/allocation.test.js` passed both tests in
  all three isolated final runs, including the alternating-tile
  byte check.
- `node --test test/ocean/w295.test.js` passed 5/5 on the final code,
  including the native ANGLE readback.
- The serial Ground folder run passed 398/398. It excluded only
  the timed dense L0 and W181 waterfront benchmarks and included
  Ribeira's V8 allocation and the Camões footprint checks.
- The serial Ocean folder run passed 171/171 with no exclusions.
  Each complete folder run used a 4096 MiB Node old-space limit.
- The scoped Git whitespace check passed. The round used the existing
  bake and kept the working-tree changes uncommitted.

### Round 17

**Luiz I lower-deck junctions**

The original Life client replay measures 398 approach contacts across
the three source cameras, comprising 384 wheels and 14 feet. It
initially found 385 same-level contacts. The three Porto misses came
from pavement at 13.90–14.15 m over terrain at 13.17–13.75 m. Those
sections overshot the shared 12.69 m junction grade. At Gaia the
profiled way 98835848 ended at 6.97869 m. Both its connected branches
started at the 4.69 m baked junction, leaving ten wheels above the
surrounding paving at 4.44–4.99 m.

In Porto, the three ways sharing the end of 31572903 use the rendered
terrain facets across their immediate fork. The profiled approach
keeps its grade at the other end of the short transition. In Gaia,
the shared node of ways 683904567 and 1079535361 inherits the terminal
datum from the existing lower ramp. Each branch has a 4 m junction
landing measured on its outgoing axis and a 16 m transition back to
the baked elevations. Their retaining faces end at the carriageway
or footway, leaving the neighbouring turns free of parapets. Four
probes cover the former obstruction points in both exits. Ground's
road sampler reads the same continuous line as the pavement. Neither change adds ways, graph nodes, ownership
masks, or alterations to the upper deck. Site and topology checks
limit the two repairs to the mapped lower junctions.

The replay now finds 398/398 approach contacts. The maximum measured
residual is 0.224 m. At the three original Porto points, the top
lower roadway measures 13.220, 13.405 and 13.800 m. Each is 0.050 m
above the corresponding rendered terrain. The upper Metro surfaces
remain separate at 61.95–63.37 m. All ten original Gaia points have
sett paving at 7.0287 m. The existing archived waterfront digests
remain intact. Only the current digest for the affected Ribeira tile
changes in the nine-tile fixture.

**National bridge integration**

The existing Ground renderer consumes the R22 catalogue through the
shared Landmarks adapter. The live L0 worker test checks 51 running
surface samples on the eight active bridges and confirms the absence
of a mapped active railway on Maria Pia. Soffits and pier structures
keep their owner attributes. The road and rail surfaces remain
untagged. The v10 Freixo and Guadiana parents retain their elevated,
unmasked approach pavements at 26.658 m and 24.411 m respectively at
both L1 and L2.

`bridgeRoadParts` now returns the ownership runs from the common
cached profile for catalogued ways, preserving the original grouping
for collision callers. It keeps the legacy splitter for other ways.
The normal Ground renderer also cuts the same profile at the exact
terrain-fitting transitions. In the actual Norte proposal builder,
the Carmona variable profile supplies the model datum on owned
pieces and the 0.05 m procedural road lift on the unowned ramps.

Norte's existing `build.js` entry filter still requires
`bridgeForLine`. Its approach-only catalogue IDs therefore enter
Ground and Life's road graph but are absent from this collision
proposal pass. The follow-up in Landmarks is to validate the input
line, obtain `profiledBridgeRoad(tile, line)` and the optional legacy
deck, and skip only when both are absent. Route the graded ownership
runs through Ground's `bridgeRoadParts` and use the optional legacy
deck only for its boarding metadata and the owned variable-deck
height policy. Keep the 0.05 m lift for unowned parts. No change to
the shared Landmarks API is needed.

**Validation**

The 18 original `polish-w341-r22.json` poses passed the headless
pose check at their absolute heights. The final Ground folder run
passed 403/403 with only the timed dense and waterfront benchmarks
excluded. The directly relevant Landmarks Round 20/22, Life bridge
traffic and Props lamp checks passed 31/31. The waterfront payload
fixture passed 10/10 with unchanged historical digests.

The unchanged Ribeira allocation test measured 18,572,783 bytes per
fresh build in isolation and 18,568,024 in the final Ground run, below
its 20,000,000-byte limit. The independently built and alternating
tile outputs retain their byte equality. The scoped Git whitespace
check passed. Validation used the existing bake and headless tests.

### Round 18

**Edgar Cardoso pavement**

The original replay found 336 of 344 wheel contacts across the near
and far scenes. The eight holes were in the 8 m carriageway on way
`278457026`, at vehicle stations −128.77, −74.13 and −50.53 m. A search
of the containing tile `0/0/-118/103` and its eight neighbours ruled
out missing streamed tiles. The surveyed profile inserted knots within
0.31–3.38 mm of existing v10 way samples. The offset builder treated
those small segments as geometric turns. Its bevel clearance pinched
the inner road edge and, near the −74 m pose, the ribbon excluded wheels
on both sides of the lane centre.

Ground now removes sub-centimetre neighbours of surveyed samples from
the graded mesh line. The precise grade knots and part endpoints are
kept. Ownership ranges, height-sampling lines and the Landmarks
collision proposal still use their original profile samples. L0 worker
rays confirm all eight original spots hit unmasked pavement above
terrain, with a maximum wheel error of 0.021 m. Across the two mounted
scenes, the replay finds 344/344 physical contacts and a 0.288 m maximum
wheel error. The regression also checks the width on both sides of the
nearby surveyed knots at the original slope breaks and 0.5 m upstream
and downstream.

**São João distant railway**

Both unmatched Alfa-Norte wheels from the 06:55:48 timetable witness are
in `0/0/-76/318`. The far camera's 3×3 probe is centred on `0/0/-77/320`
and starts at row 319. The real medium, high and ultra tile plans select
the missing L0 tile. The transferred Ground rail buffer contains the
expected 64.975 m railheads in that tile, and a test confirms both
original wheel contacts within 0.3 m. It also checks both running rails
on each side of the row 318/319 seam. The contact search uses the local
OSM track tangent and W358's original lateral offsets. This view already
has the mesh it needs when the correct tile is loaded.

To repeat the contact audit, run the two São João camera views with
`inspectCrossings` from `test/life/crossings-client.mjs`. For the far
view, obtain `clientReader()(-76, 318)` from
`test/ground/w354-r10-client.mjs` and add it to the payloads passed to
the wheel-contact calls to `groundSurface` and `wayReference`. Continue
using the original payloads in the centre and timetable witness
selection. This preserves all 64 carriage witnesses, including route,
direction, time and station. With the extra tile, 254/256 analytical
references and physical contacts become 256/256. Maximum physical wheel
error is 0.174 m. W358 can use the streamed leaf set for contact lookups,
or supplement the fixed 3×3 camera fixture with the tile under each
sampled wheel for those lookups. The direct Ground regression covers
both positions independently of the Life camera fixture.

Low quality selects `0/1/-19/79` at the far wheel positions. Its v10 road
section contains no railway. The adjacent L1 tiles and corresponding L2
tiles also lack rail lines. The two mapped tracks are up to 15.3 m from
the landmark's straight axis in this span. A future low-quality surface
would need both the surveyed rail alignment in the parent tiles and a
matching deck. These low-quality positions remain outside the L0 proof.

**Validation**

All 405 Ground tests selected by the module run passed. The two timed
dense and waterfront benchmarks were excluded. Ribeira allocated
17,041,516 sampled V8 bytes per fresh build over 45 builds, below the
unchanged 20,000,000-byte limit. The 36 directly related Landmarks,
Life and Props checks passed. All 18 original W341 Round 22 absolute
camera poses passed the headless pose check. The existing v10 bake
supplied all fixtures.

### Round 19

**Coverage and contact measurement**

The audit enumerates `bridge=yes` highway and railway ways from the
1,995 `features-v4` shards in all five v10 projection zones. The
PTT1 bridge flag also encodes other active values of `bridge=*`, so
the source tag is required. IDs are deduplicated by projection zone
and reassembled from their actual L0 fragments. Of 5,497 source ways
longer than 60 m, 5,339 occur as non-tunnel bridge lines in the v10
files. All 4,849 requested tiles load and contain 7,456 matched
fragments. Of the matched ways, 2,599 reach more than 4 m of baked
clearance. The mounted pass also covers the applicable model grades.
Municipal names come from CAOP polygons. Unassigned and transboundary
observations remain in the data. A way with no name or route reference
is identified by its OSM ID.

The road pass casts three vertical rays across the driving or walking
ribbon at intervals of at most 4 m. The rail pass casts rays under both
running heads. It uses the tile's Ground mesh buffers, the resolved
surface lines and the same vertical lifts as the road and rail builders.
An independent 2 m height band and the matched way's own footprint
reject nearby stacked roads. A missed probe close to a tile edge is
also tested against the adjacent payload carrying the same ID. The
landmark pass measures the transformed near-model triangles and the
published datum separately. It keeps missing footprints explicit. For
models that supply only the structure, the published running datum is
compared with traffic and the visible structural face is reported
separately. The scheduled services are outside the generic rail-line
replay. Existing major scheduled bridge controls remain in the audit.

Burial is the rendered terrain or water level minus the bridge datum,
more than 8 m from an end. An abutment step is a discrepancy between
heights at a shared centimetre node with a forward, same-mode
continuation. A grade spike is the vertical rise beyond 15% for road
and path probes or 4.5% for rail, measured over one native segment.
Those measures are independent of wheel-to-mesh error. A floating
abutment requires an elevated dry end without a matching continuation
and a running-surface hit just inside it with a miss just outside it.
The fixture keeps every buried sample, steep segment, detached or
stepped end, and missing or displaced contact beyond the stated
thresholds, for both phases. Candidate dry ends and physically
confirmed floating abutments have separate fields.

**Ground repairs**

Selected malformed v10 profiles share their repaired centreline through
`profiledBridgeRoad`. The data preserves the existing geographic ways,
way IDs, road classes and landmark masks. Both the Ground mesh and
`waterfrontDecks` route sampler use the same height line. The selected
approach IDs receive tapered grades only within reach of their matching
endpoint. Grade fitting retains known abutments, roadway clearance in
the span and any mapped road or rail crossing underneath it. In
wet sections the profile preserves at least 4 m of existing useful
clearance where the horizontal geometry and approach heights allow it.
The generated values are runtime estimates from the existing v10 terrain
and surveyed alignments. They are distinct from engineering survey
elevations. Pedestrian trails follow their mapped slopes, which can be
steeper than road and rail profiles.

The audit was extended to include the sand material on way `423826166`.
The actual running surface is at 2.654387 m at the inspected sample.
`1474882155` had a v10 width of 220 on a narrow footbridge. Ground treats
that explicit anomalous tag as centimetres and emits a 2.2 m deck.
Its 13 uncovered probes disappear and the maximum displacement drops
from 1.010 m to 0.004 m. At CM 1401 `697200155`, ER 370 `832305616` and
the Castro Marim path `923351424`, maximum contact deviations drop from
0.449 to 0.193 m, 0.424 to 0.080 m and 0.499 to 0.067 m respectively.
The real tile worker proof also covers both materials and widths. The old
model-grade routing experiment on Eiffel, São Gonçalo and the two
Régua bridges was discarded because it would have enlarged approach
steps. Their original routing remains in force.

**Cases requiring source or landmark work**

At the Albufeira Quinta de São Pedro in Beja, way `667227505` has a
physical dirt deck at 126.990 m with 0.0003 m of wheel-line error.
The rendered reservoir `-9279401` covers the same point at 134.410 m.
The bed is at 121.947 m and the same tile's reservoir perimeter samples
span 123.178–138.789 m. A reservoir operating level and a surveyed
crossing profile are needed before choosing which elevation to adjust.
Via Rápida 1 way `48627758` in
Ribeira Brava yields incompatible endpoint elevations that would force
a 96% straight grade. That proposed profile was discarded. The report
also preserves the remaining road and rail transitions that would need
a grade outside their existing approach constraints.

W341 should reconcile the crest road meshes and at-grade approach
proposals on Pocinho (`34509032`), Crestuma-Lever (`447493944`), Régua
(`127631419`), Caniçada (`183404427`) and Valeira (`1427613538`) before
the generic traffic datum can be joined safely. The measured model
contacts also identify 516 Arouca (`813680468`), Eiffel road
(`37614814`), São Gonçalo (`150016241`), both Régua bridges
(`1346335316`, `93750325`), Pedro e Inês (`51281237`), Ponte de Lima
(`31566172`), Ponte Romana in Tavira (`171894084`) and Ponte dos Oito
Arcos (`51301544`). Each record carries the exact maximum sample and
the number of missing model rays. Use the existing bridge ownership
registry to identify the deck span and its physically connected
approach. A replacement should preserve the independently mapped roads
and railways at other levels. The São João rail buffer still supplies
the approved L0 contacts from Round 18. Its landmark body has lateral
footprint differences that remain a separate model task.

The new procedural rail grade on surface Metro way `14813733` is
audited at the rail head. Scheduled rolling stock does not yet read
this generic correction. W358 can use the source way's corrected
`profiledBridgeRoad` line where the service route is matched to the
way, with `0.175 m` rail-head lift, keeping other route sections and
level crossings on their original profiles.

**Reproduction**

```text
node test/ground/bridge-contact-inventory.mjs test/ground/bridge-inventory.log
node test/ground/bridge-contact-run.mjs test/ground/bridge-inventory.log test/ground/bridge-before.log before
node test/ground/bridge-contact-run.mjs test/ground/bridge-inventory.log test/ground/bridge-after.log after
node test/ground/bridge-contact-report.mjs test/ground/bridge-before.log test/ground/bridge-after.log test/ground/bridge-inventory.log test/ground/bridge-contact-results.json
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r19.json
node --test test/ground/bridge-contact.test.js
```

The before run disables only the Round 19 height table and footbridge
width correction. Both passes keep prior Ground work, current client
builders, v10 input, probes and filters. The inventory, screen and rank
scripts also feed `bridge-contact-plan.mjs` to regenerate the repair
table. No new data bake is needed.

**National result**

The audit records 2,602 v10 ways, of which 2,568 have a CAOP
municipality assignment. The other 34 records retain their coordinates
for border and boundary review. Per-zone counts are mainland 2,448,
Madeira and Porto Santo 117, Western Azores zero, Central Azores one,
and Eastern Azores 36. Physical comparison used 458,170 baseline
rays and 458,186 candidate rays. It also measured 46 way references
across 24 landmark models, including the previously integrated large
bridges. Four unchanged legacy routes account for 1,146 of the 1,177
candidate misses inside the 2 m search band. They are Eiffel road
(597), Ponte Rodoviária da Régua (270), Ponte Pedonal da Régua (219)
and the São Gonçalo road (60). This measures the absence of a match
at the queried grade. All four have deck geometry. The two confirmed
floating abutments are OSM way `162942437` in Coruche (5.058 m) and Rua
21 de Julho `40730255` in Guimarães (5.007 m). Both lack a mapped
at-grade continuation. Details and sample coordinates are in
`test/ground/bridge-contact-results.json`.

| Measure | Before | After |
| --- | ---: | ---: |
| Ways with buried pavement deeper than 0.30 m | 289 | 261 |
| Ways with an abutment step above 0.30 m | 243 | 233 |
| Ways with physical contact error above 0.30 m | 13 | 6 |
| Physical probes without a track or pavement reference | 1,190 | 1,177 |

No individual way gained an unsupported probe or crossed above the
0.30 m contact tolerance in the candidate run.

The 34 repaired height profiles have no measured burial or abutment
step at 1 mm report precision. Their smallest per-way peak clearance
is 4.083 m. The 12 highest-ranked corrected ways have distinct
absolute-altitude cameras. At their targets the worker returns running
pavement within 0.001 m of the procedural contact datum. The separate
width repair on `1474882155` brings the total number of changed bridge
ways to 35.

Remaining source-grade reviews include Linha do Oeste (`157747270`),
Linha de Évora (`744697500`), Linha da Beira Baixa (`176486496`), Radial
de Benfica (`22941990`) and Eixo Norte-Sul (`423927785`). Preserving
the measured clearance while joining the existing approaches exceeded
the slope or endpoint bounds, or required a shared elevation on a
neighbouring elevated way. A survey-backed grade or a joint review of
the corresponding approaches is needed before changing those spans.

**Highest baseline discrepancies beyond the existing large bridge profiles**

The rank uses the largest measured discrepancy for the listed defect
kind, in metres. A burial depth or grade excess in this table is not
a wheel-to-deck error. The physical and analytical measures remain
separate in the audit file.

| Rank | Bridge or route (OSM way) | Municipality | Mode | m | Defect | Result |
| ---: | --- | --- | --- | ---: | --- | --- |
| 1 | Unnamed (1529652983) | Amarante | Pedestrian | 37.16 | Buried deck | Ground repaired |
| 2 | Ponte da Barragem do Pocinho (34509032) | Vila Nova de Foz Côa | Road | 30.36 | Landmark contact | W341 |
| 3 | Barragem de Crestuma-Lever (447493944) | Vila Nova de Gaia | Road | 17.45 | Landmark contact | W341 |
| 4 | Passadiço das Dunas da Cresmina (499618071) | Cascais | Pedestrian | 16.84 | Buried deck | Ground repaired |
| 5 | Ponte 516 Arouca (813680468) | Arouca | Pedestrian | 14.47 | Landmark contact | W341 |
| 6 | SCUT Nordeste (185887241) | Nordeste | Road | 12.34 | Buried deck | Ground repaired |
| 7 | EM 108 (127631419) | Lamego | Road | 10.28 | Landmark contact | W341 |
| 8 | Unnamed (936297640) | Estremoz | Pedestrian | 10.03 | Buried deck | Ground repaired |
| 9 | Ponte Eiffel (37614814) | Viana do Castelo | Road | 10.00 | Landmark contact | W341 |
| 10 | Ponte Militar (1578505575) | Tavira | Pedestrian | 7.75 | Abutment step | Ground repaired |
| 11 | Unnamed (621978281) | Ponte de Lima | Track | 7.58 | Buried deck | Ground repaired |
| 12 | Ponte de São Gonçalo model (150016241) | Amarante | Road | 7.53 | Landmark contact | W341 |
| 13 | Unnamed (667227505) | Beja | Pedestrian | 7.47 | Deck under reservoir | Source review |
| 14 | Rua dos Moinhos de Arcã (251050479) | Estarreja | Road | 7.39 | Grade spike | Ground repaired |
| 15 | Unnamed (1578505593) | Tavira | Cycle | 7.19 | Abutment step | Ground repaired |
| 16 | Unnamed (37014157) | Azambuja | Road | 7.15 | Grade spike | Ground repaired |
| 17 | Unnamed (507834345) | Vila Nova de Gaia | Pedestrian | 7.02 | Grade spike | Ground repaired |
| 18 | EN 124 (24812258) | Portimão | Road | 7.00 | Abutment step | Ground repaired |
| 19 | Ponte Romana (171894084) | Tavira | Pedestrian | 7.00 | Abutment step | W341 |
| 20 | Unnamed (972962275) | Matosinhos | Road | 7.00 | Abutment step | Ground repaired |
| 21 | Unnamed (102430251) | Torres Vedras | Road | 6.84 | Abutment step | Ground repaired |
| 22 | Autoestrada das Beiras Litoral e Alta (135762258) | Aveiro | Road | 6.60 | Grade spike | Ground repaired |
| 23 | Unnamed (564842608) | Seia | Pedestrian | 6.56 | Grade spike | Ground repaired |
| 24 | Caniçada model (183404427) | Terras de Bouro | Road | 6.54 | Landmark contact | W341 |
| 25 | Unnamed (923351423) | Castro Marim | Pedestrian | 6.37 | Buried deck | Ground repaired |

**Validation**

All 410 selected Ground tests passed with the two timed dense and
waterfront benchmarks excluded. The 36 directly related Life,
Landmarks and Props tests passed. All twelve current camera poses
passed the headless pose check. The unchanged Ribeira allocation test
recorded 17,830,718 sampled V8 bytes per fresh build across 45 builds,
below the 20,000,000-byte limit. The earlier waterfront and street
payload digest fixtures passed as part of the Ground run.

### Round 20

**Coruche and Moreira de Cónegos**

The two Round 19 floating ends are shared OSM roadway nodes. Their
turns exceed the audit's longitudinal matching angle. At Coruche,
unclassified way `774709518` arrives from the west and meets bridge
`162942437` at 38.94515894, −8.61954770. The near deck dropped from
15.720 m to the connected 10.720 m road at the node. In Moreira de
Cónegos, Guimarães, Rua 21 de Julho `40730257` arrives from the north
and meets bridge `40730255` at 41.37289938, −8.34479446. The deck
and road now meet at 114.340 m, closing the former 5 m step. Local
context is documented by the [Rua 21 de Julho street index](https://callejero-portugal.openalfa.com/calles/rua-21-de-julho-moreira-de-conegos-guimaraes)
and the [Sorraia crossings report](https://noticiasdosorraia.sapo.pt/falta-de-entendimento-entre-camara-e-associacao-de-regantes-pode-deixar-pontes-sobre-o-sorraia-encerradas/).
The mapped nodes and baked terrain supply the exact alignments and
approach elevations.

The ground builder fills the outside corner between the two native
carriageway caps and opens the inside guardrail across the turning
area. The shoulder, fascia and support continue to the abutment. The
worker tests probe the seam and the useful outside width and check
the turn for a raised kerb or parapet obstruction. The cars' route
heights come from the same corrected Ground line.

**Albufeira Quinta de São Pedro, Beja**

The rendered v10 water on reservoir `-9279401` remains at 134.410 m.
The official crest is 144.50 m and 7 m wide. The concrete intake
walkway is 2.4 m wide with two supports. The mapped way `667227505`
supplies the 67.7 m alignment used in the client. The EIA's 49.9 m
is retained as a plan reference between supports. The crest datum and
walkway are described in the [APA environmental study, page 68](https://siaia.apambiente.pt/AIADOC/AIA2115/r_vol1_tomo1201945133058.pdf#page=68)
and the [EDIA completed reservoir inventory, page 84](https://www.edia.pt/wp-content/uploads/2019/05/PublicacaoMassasAgua_07032018.pdf#page=84).

Ground gives the walkway its concrete running surface at the
documented crest, seats the two piers on the baked bed, and ends the
mapped walkway on a supported, guarded platform at the intake. The
embankment follows the road across `503888906`, the short spillway way
`503890084` and the connection with `503890078`. Its side slopes
follow the mapped dam footprint `503888905` and meet the baked terrain.
The eastern and western terminals retain their mapped road ties. The
intake machinery and tower remain outside the Ground asset. The actual
tile worker returns the same 134.410 m water plane at three points
under the visible deck. The walkway is connected to that 144.50 m
road crest and has more than 10 m of clearance above the current water.

**National abutments**

The 233 ways from Round 19 comprise 224 with the baked 5 m water
clearance carried all the way to an approach node, seven with a
landmark interaction and two discontinuities between independently
baked spans. The latter are A41/CREP way `150639236` in Valongo and
Madeira Via Rápida 1 way `1556844089`. Three landmark cases had already
changed independently when this round began (`34509032`, `171894084`,
`183404427`). They are recorded separately from Ground's repairs.

The repaired grades use the existing geographic alignments and the
continuation heights at shared nodes. The solver retains wet-span
and underpass clearance where an abutment makes that feasible. Grade
bounds are 15% for roads, 20% for paths and cycleways and 4.5% for rail.
Approach tapers stop before the next original endpoint and keep its
height intact. Profile compression preserves curve and height knots
to within 8 mm before millimetre rounding. Its runtime lookup is by
zone and way ID. A repair is deferred when the existing approaches
cannot pass these checks. A scheduled rail overlap is deferred until
the same profile can be used by both the compiled route and Ground's
rail mesh. See the per-way classifications and service IDs in
`test/ground/bridge-abutment-results.json`.

| Source of the abutment step | Round 19 | Round 20 baseline | After |
| --- | ---: | ---: | ---: |
| Baked water clearance at the abutment | 224 | 224 | 56 |
| Landmark deck or approach tie | 7 | 4 | 4 |
| Independently baked adjoining spans | 2 | 2 | 1 |
| **Total above 0.30 m** | **233** | **230** | **61** |

Ground removed 169 measured steps. The remaining water-floor cases
group into clearance restrictions (13), terrain and grade conflicts
(16), scheduled rail service (10), short approaches (13), incompatible
endpoint heights (3), and a shared approach already covered by another
grade (1). The four remaining landmark ties stay with their owning
models. A41/CREP way `150639236` retains its 3.580 m step because the
two spans' heights cannot be tied within the available grade.

The paired audit screens the same 5,497 ways from all five v10 zones
with the current client profiles and only the Round 20 repairs disabled
in the baseline. Its step count uses the Round 19 eligible cohort.
It found no newly stepped way among the screened ways. The repaired
cohort has no new burial, clearance loss below 4 m, grade excess or
contact deterioration.
The two clearance-sensitive ways `107976509` and `339973855` retain
4.281 m and 4.096 m on the client paths. Across the 171 repaired grades,
17,580 mesh contacts succeeded at the sampled section widths, with
maximum vertical deviation of 0.115 m. The two sharp corners are
additional junction repairs to the baseline step count. The São Pedro
walkway adds a separate 54 contacts. The opposite-end check measured all
165 planned endpoints. The only two elevations that moved are the two
ends of way `1224542623`, at the joints with bridges `1224542624`
(+0.650 m) and `1224542619` (+1.566 m). Both final joints have zero
residual step at millimetre precision.

The module stores 2,587 knots from 5,804 planned samples in a 119,142
byte JavaScript table. It includes the two sharp corners, the water-floor
corrections and the Madeira span. A separate surveyed crest definition
supplies the São Pedro dam. The 172-camera set has one view per corrected
grade site and one for São Pedro. All camera heights are absolute.

**Reproduction**

```text
node test/ground/bridge-contact-inventory.mjs test/ground/r20-inventory.log
node test/ground/bridge-abutment-run.mjs test/ground/r20-inventory.log test/ground/r20-before.log before
node test/ground/bridge-abutment-plan.mjs test/ground/r20-inventory.log test/ground/bridge-contact-results.json test/ground/r20-before.log test/ground/r20-plan.json
node test/ground/bridge-abutment-run.mjs test/ground/r20-inventory.log test/ground/r20-after.log after
node test/ground/bridge-abutment-report.mjs test/ground/r20-before.log test/ground/r20-after.log test/ground/r20-plan.json test/ground/bridge-abutment-results.json
node test/ground/bridge-abutment-cameras.mjs test/ground/r20-before.log tools/qa/cameras/polish-w354-r20.json
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r20.json
node --test test/ground/bridge-abutments.test.js
```

When regenerating the runtime table, replace the planner's JSON output
with `client/ground/bridge-abutment-repair-data.js`. It selects the
runtime format by the `.js` extension.

**Validation**

- All 172 poses passed headlessly. The four Round 20 tests passed
  on the final candidate, including the two native-road bend fills,
  the reservoir water and crest, and the paired EN 125 joins.
- The filtered Ground run recorded 398 passes and two Windows memory
  aborts in the bridge-contact and bridge-road-profile processes. An
  isolated run of those two files and `allocation.test.js` then passed
  all 20 tests on the final candidate. Ribeira allocated 17,835,790
  sampled V8 bytes per fresh build in the broad run and 18,278,092 bytes
  in the repeat, both across 45 builds and below the 20,000,000 limit.
- Landmarks bridge-grade and approach collision, Props street lamps and
  Life crossing checks passed 35 of 36 across the directed run and
  an isolated repeat. The Life compatibility fixture still fails when
  its archived package copies `bridge-decks.js` without its new
  `bridge-contact-surveys.js` dependency. The normal Life road and rail
  replay passed all 18 original views on the repeat. Fixture ownership
  remains with Life.
- The full repository suite and timed dense and waterfront benchmarks
  were excluded. No browser, rebake or commit.

### Round 21

The paired scan covers the same 5,497 v10 bridge ways. The Round 21
cohort includes the 56 unresolved water-floor steps and the CREP
span join from Round 20. The four unrelated regional-model steps
in the preceding national total are outside this cohort.

| Cause | Before | After |
| --- | ---: | ---: |
| Artificial elevation above water | 56 | 35 |
| Adjacent CREP spans | 1 | 0 |
| Total with steps above 0.30 m | 57 | 35 |

A longer shoreline transition removes the baked five-metre step
while retaining a clearance control in the actual span. The planner
keeps known road and rail crossings below the deck, and bounds each
approach adjustment before the next junction. No new step above
0.30 m appeared in the national scan. The 22 corrected ways have
2,776 supported pavement or railhead rays with maximum vertical
error of 0.039 m. Their lowest peak clearance is 4.019 m. CREP way
`150639236` now meets `138974840` at 118.120 m, resolving the 3.580 m
step. This link still has a steep grade. Its original outer and
inner junctions differ by 17.25 m, so the short link uses a grade
limit of 18% while keeping both junction heights.

Ten residual steps are on scheduled railway routes. Their geometry
and service data need the same grade. For the other 25, the v10
approach reach or terrain constraints rejected the proposed grade.
Ten need more approach length, ten conflict with terrain and the
grade limit, three have incompatible endpoint heights, one would
lose clearance below 4 m, and one shares an existing approach
profile. The individual dispositions and measurements are in
`test/ground/bridge-abutment-r21-results.json`.

**Landmark ramps**

The following values are maxima over the edited access segments
after W341 Round 26 and after this Ground change, measured as rise
over local horizontal run.

| Ramp | Before | After |
| --- | ---: | ---: |
| Crestuma-Lever west | 32.80% | 12.68% |
| Caniçada east | 27.51% | 13.82% |
| Régua road bridge north | 22.84% | 13.96% |

The checked junctions use the same end heights on both sides.
The six road IDs share their corrected access geometry with
Ground pavement, the Life lane build, lamp bases and Norte
collision through the existing adapter. The owned bridge parts
keep their coordinates, heights and masks. Local cuts and fills
in the rendered L0 terrain support the new ramps. All 45 mounted
centre-line rays find pavement above that terrain. The area grade
is derived from the same access coordinates and is inactive if
the surveyed bridge profile is missing.

**Life compatibility archive**

In `test/life/civic-client.mjs`, `withBundle` overlays
`client/landmarks/bridge-contact-surveys.js` in candidate archives
with `transitSurfaces: false`. W358 must also copy
`client/landmarks/norte/bridge-contacts.js` from the current tree to
that same relative path in the archive. Include it in the existing
Landmarks copy list as `'norte/bridge-contacts.js'`. The archive at
`701b4ee` already contains its unchanged W274 and W286 plans.
The archived compatibility test failed on the missing Norte file
and passed when the resolver supplied exactly that file from the
current tree. A missing static dependency in the Landmarks package
fails during module linking, before Ground executes. The Ground
fallback applies to a missing optional profile in a complete
Landmarks package and is covered by a deterministic test.

**Reproduction**

```text
node test/ground/bridge-contact-inventory.mjs test/ground/r21-inventory.log
node test/ground/bridge-abutment-run.mjs test/ground/r21-inventory.log test/ground/r21-before.log before-r21
node test/ground/bridge-abutment-r21.mjs test/ground/r21-inventory.log test/ground/r21-before.log test/ground/r21-plan.log
node test/ground/bridge-abutment-run.mjs test/ground/r21-inventory.log test/ground/r21-after.log after
node test/ground/bridge-r21-report.mjs test/ground/r21-before.log test/ground/r21-after.log test/ground/r21-plan.log test/ground/bridge-abutment-r21-results.json
node test/ground/bridge-r21-cameras.mjs test/ground/r21-before.log tools/qa/cameras/polish-w354-r21.json
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r21.json
```

The 25 absolute poses pass the headless check. All 30 selected
Ground tests and 24 directed Landmarks and Props tests pass, with
each test file run in its own process. The live Life replay passed
all 18 original bridge views. Ribeira allocated 18,629,107
sampled V8 bytes per fresh build in the final 45-build repeat.
Validation excludes the full repository suite and the timed dense
and waterfront benchmarks.

### Round 22

The 25 Ground candidates are the 35 unresolved water-floor steps
from Round 21 minus the ten matched to scheduled services. Six of
the 25 are rail ways with no matching service in the shipped Life
paths. The other 19 carry roads, cycleways or footpaths.

Ground repaired 12 ways, including three unscheduled railway ways.
Their controls extend along the mapped continuation where the
bridge alone cannot accommodate the grade. The fit keeps both
outer ties fixed and stops before an independent junction,
another structure or an existing repair. The maximum design
grades are 14% for roads, 12% for cycleways, 18% for paths and
4.5% for rail. Millimetre quantisation contributes at most
0.04 percentage points in the measured spans. The fit retains
the elevation of each independently crossed road within the
measured clearance envelope. Raster cuts are bounded to the
corridor and protect the foundations of nearby ways.

The national replay read 4,849 tiles and screened 5,497 source
ways. No new step above 0.30 m appeared. The 12 corrections
have 1,107 supported pavement or railhead section contacts and
3,069 additional terrain and water rays in the transferred
client buffers. The maximum contact error is 0.027 m. The
smallest of the 12 measured peak clearances is 4.204 m.
At way `256598810`, the aperture is narrow enough for the
coarser centre-line scan to read 3.966 m. The denser mounted
rays measure 4.204 m at the open section.

| Way | Step before → after (m) | Max span grade before → after | Result or binding constraint |
| --- | ---: | ---: | --- |
| 39679892 Muro dos Bacalhoeiros | 5.00 → 5.00 | 84.21% → 84.21% | Protected terrain next to another mapped walkway |
| 88499920 EN 222 | 5.00 → 0.00 | 0.00% → 14.03% | Continuous ramp replaces flat elevated segment and terminal steps |
| 97673991 Linha de Vendas Novas | 5.00 → 5.00 | 67.16% → 67.16% | Grade bound and usable clearance at the two banks |
| 118931627 Linha do Alentejo | 5.00 → 5.00 | 57.58% → 57.58% | Clearance at the independent lower crossing |
| 127350639 EN 222 | 5.00 → 5.00 | 20.26% → 20.26% | Water level and fixed approach grade |
| 143489073 | 5.00 → 0.00 | 34.70% → 14.03% | Continuous grade and shoulder cut |
| 143721873 IC 3 / EN 118 | 5.00 → 0.00 | 40.09% → 14.03% | Ramps on both banks |
| 145411177 EM 537 | 5.00 → 0.00 | 23.25% → 14.02% | Ramps on both banks and shoulder cut |
| 146277722 Linha do Leste | 5.00 → 0.00 | 46.83% → 4.51% | Track grade tied into adjacent ways |
| 153954827 Linha da Beira Baixa | 5.00 → 0.00 | 39.12% → 4.54% | Longer track approaches and local terrain cut |
| 179648918 Ponte Real | 5.00 → 5.00 | 23.01% → 23.01% | Clearance at the independent lower crossing |
| 180598316 Rua da Ponte de Marianaia | 5.00 → 0.00 | 77.44% → 14.01% | One extended bank tie and exposed deck |
| 194170637 | 5.00 → 0.00 | 40.10% → 14.03% | Ramps on both banks and shoulder cut |
| 229046848 Ponte do Inha | 5.00 → 5.00 | 31.76% → 31.76% | Terrain above the feasible road grade |
| 229338637 Linha da Beira Baixa | 5.00 → 5.00 | 47.57% → 47.57% | Insufficient span clearance within the rail grade bound |
| 230304986 Linha da Beira Baixa | 5.00 → 0.00 | 47.81% → 4.52% | Extended track approaches and local terrain cut |
| 256598810 | 5.00 → 0.00 | 54.50% → 18.00% | Both path ties graded and narrow opening preserved |
| 295216394 Rua Marquês de Pombal | 5.00 → 0.00 | 133.11% → 14.03% | Continuous ramp into both approaches |
| 525861952 | 5.00 → 5.00 | 67.66% → 67.66% | Clearance at the independent lower crossing |
| 533430197 | 5.00 → 5.00 | 0.26% → 0.26% | Water level and fixed approach grade |
| 1190823246 | 5.00 → 0.00 | 19.96% → 18.02% | Footbridge profile joins both banks |
| 1224542505 | 5.00 → 5.00 | 63.14% → 63.14% | Multiple approach branches or an incompatible shared elevation |
| 1303536386 | 5.00 → 5.00 | 16.66% → 16.66% | Water level and fixed approach grade |
| 1495489343 | 5.00 → 5.00 | 31.79% → 31.79% | Clearance at the independent lower crossing |
| 1495489352 | 5.00 → 5.00 | 27.70% → 27.70% | Clearance at the independent lower crossing |

The retained records in `test/ground/bridge-abutment-r22-results.json`
include the best attempted grade envelope, its limiting position
and its height deficit where available. The retained sites need
a coordinated approach alignment or elevation evidence before
moving their tie points.

**A41 / CREP**

Way `150639236` retains its continuous Round 21 profile. The
maximum native grade was 21.246% and the mounted maximum is
18.007%. The two elevation ties to `944464895` and `138974840`
are 135.370 m and 118.120 m, 98.552 m apart along the link.
Even a uniform grade over that distance would be 17.503%.
A 14% profile needs at least 24.662 m of extra run or a revised
junction elevation. A larger Ground corridor project could
coordinate the receiving roads and lower crossings. The link's
local mesh cannot achieve that grade with both current ties.

**Scheduled railway handoff to W358**

| Way | Service | Adjacent way and base elevation at each abutment | Profile status |
| --- | --- | --- | --- |
| 24816802 | CP-Algarve-Oeste | 1178799225 at 0.030 m / 93153021 at 1.460 m | Candidate knots |
| 83742488 | Alfa-Sul | 531073429 at 99.990 m / 531073427 at 103.420 m | Candidate knots |
| 88507534 | CP-Douro | 88507570 at 109.680 m / 88507557 at 109.200 m | Needs survey |
| 88507572 | CP-Douro | 88507531 at 107.770 m / 88507578 at 105.850 m | Candidate knots |
| 88507576 | CP-Douro | 127350679 at 115.910 m / 1179853075 at 108.130 m | Needs survey |
| 88508986 | CP-Douro | 127670081 at 84.841 m / 1168608118 at 82.281 m | Candidate knots |
| 88540343 | CP-Douro | 1039735151 at 45.004 m / 1039735150 at 46.184 m | Candidate knots |
| 97575270 | Alfa-Sul | 1177965944 at 67.320 m / 531102769 at 67.740 m | Candidate knots |
| 98935720 | CP-Douro | 98935701 at 49.320 m / 98935737 at 51.390 m | Needs survey |
| 493318801 | CP-Vouga | 1176728898 at 18.520 m / 378235192 at 19.930 m | Candidate knots |

The `railway.cases` array supplies the exact PT-TM06 terminal
coordinates, current bridge and adjoining way base heights, the
station in each shipped route path and the proposed knots wherever
the solver found a profile. Its six proposed profiles are offline
data for joint validation. The four others retain exact endpoint
witnesses and the limiting constraint. Their final grade awaits
the corresponding tie-point survey.

Interpolate the agreed base height `H` along the listed matched way
chain, on the identified route and path interval. Ground's L0 running
head is `H + 0.175 m`. With Life's current `+0.067 m` submission lift,
the sampled carriage pose datum is `H + 0.108 m`. Apply the lift once,
derive pitch from the same corrected grade at both bogies and preserve
the existing schedule and tunnel masks. At the outer ties, join the
unchanged track and feather any change to the Life contact convention.
Install each agreed Ground and Life profile together. Verify every
wheel within 0.30 m of the mounted railhead in both directions.

**Reproduction and validation**

```text
node test/ground/bridge-contact-inventory.mjs test/ground/r22-inventory.log
node test/ground/bridge-abutment-run.mjs test/ground/r22-inventory.log test/ground/r22-before.log before-r22
node test/ground/bridge-r22-plan.mjs test/ground/r22-inventory.log test/ground/r22-before.log test/ground/r22-plan.log
node test/ground/bridge-abutment-run.mjs test/ground/r22-inventory.log test/ground/r22-after.log after
node test/ground/bridge-r22-report.mjs test/ground/r22-before.log test/ground/r22-after.log test/ground/r22-plan.log test/ground/bridge-abutment-r22-results.json
node test/ground/bridge-r22-cameras.mjs test/ground/r22-before.log tools/qa/cameras/polish-w354-r22.json
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r22.json
```

All 12 absolute camera poses passed. The 34 selected Ground tests,
24 directed Landmarks and Props tests and the Life replay of 18 views
passed. Heavy test files each ran in their own process. The Ribeira
allocation check measured 18,659,787 V8 bytes per build across 45
builds, below 20 MB.

### Round 23

**Ground deck profiles**

The five-zone inventory reads active OSM bridge tags from the v10
source shards and matches the L0 roads and rail fragments. The
profile pass covers 38,243 native spans across 25,862 tiles. Model
decks, authored national landmark profiles and the surveyed São
Pedro dam are outside the generic fit. The Vila Formosa Roman
bridge keeps the Sul replacement and its existing road mask.

Each fitted deck uses the same horizontal stationing across its
tiles and one continuous vertical profile. Where a straight line
does not fit, a parabola joins the two terminal elevations. For an
opening that needs a longer lift, one central parabola connects
two straight grades tangentially. The fit keeps abutment heights,
pins mapped interior road junctions, retains crossed roads and
railways at their running levels and preserves the measured wet
and dry clearance constraints. Terrain and water witnesses include
the shoulders of previously repaired spans and the observed
small-river shoulder at way `143489073`. Traffic and street lights
sample the same grade through the existing Ground adapter.

| Result | Native spans | Previously repaired spans |
| --- | ---: | ---: |
| Smoothed | 3,934 | 200 |
| Already smooth within tolerance | 24,096 | 21 |
| Cannot fit at fixed ties with available clearance and grade | 9,993 | 17 |
| Needs shared scheduled rail grade | 191 | 1 |
| Incomplete native alignment | 29 | 0 |

The retained incompatible cases need a change to the approach
alignment or additional elevation evidence. The national paired
seam scan covers 38,965 source candidates. It found no new step
above 0.30 m, no lost measured opening above 4 m on ways longer
than 60 m and no new burial above the audit tolerance.

| Site | OSM way | Max grade jump before → after (percentage points) | Max curvature before → after (percentage points per metre) |
| --- | ---: | ---: | ---: |
| Passadeiras | 98309514 | 15.815 → 1.606 | 8.576 → 0.871 |
| Vista Alegre | 299167390 | 9.492 → 0.703 | 5.038 → 0.373 |
| EN 222 near Marmelal | 127350640 | 29.976 → 1.267 | 15.567 → 0.657 |
| Fábrica das Palavras | 677662111 | 62.998 → 3.876 | 24.346 → 1.498 |
| EN 369 at Vila Formosa | 142011029 | 0.128 → 0.128 | 0.049 → 0.049 |

Both named Vila Formosa crossings were checked. The modern EN 369
already follows an approximately constant grade. The registered
Roman bridge is a Landmarks deck. The camera set includes the EN
369 control. Maxima and dispositions for every audited span are
in `test/ground/bridge-deck-r23-results.csv`.

**São Gonçalo in Amarante**

The original running elevation is 72.22 m ASL, recorded in HEAD's
`client/landmarks/bridge-decks.js` and implied by the original arch
model's placement and deck thickness. Ground uses a 72.17 m
approach base plus its 0.05 m pavement lift. The new bank terrain
and pavements activate when the shared Landmarks profile has the
restored datum. While the registry still carries the Round 29
68.35 m level, that model retains its current access strips.
W343 and W341 should restore the model and the corresponding
`NORTE_BRIDGE_CONTACTS` record together to 72.22 m. The headless
integration test injects that datum into the regional registry,
mounts the actual monument and checks its contact with the real
worker's Ground meshes. It does not patch the Landmarks source.

| Bank | OSM ways reshaped | Maximum approach grade |
| --- | --- | ---: |
| São Gonçalo, west | 1276613691 Praça da República and 1241658640 / 169615335 Alameda Teixeira de Pascoaes | 11.98% |
| Amarante, east | 150016239 short connection, 119037765 Rua 31 de Janeiro, 150015947 Avenida General Silveira and 252720462 Calçada do Calvário at its mouth | 14.33% |

The west bank has a supported sett landing across the tight turn
from the bridge into the two exits. The east approaches share a
72.62 m base at their fork. The lower riverside ways keep their
elevations and the steep remainder of the Calçada begins beyond
the short reconstructed junction ramp. The local terrain fit cuts
at the pavement edges and limits fill. Retaining faces support the
raised approaches without spanning the lower riverside paths.
All 538 approach rays found pavement with no terrain occlusion.

**Reproduction**

```text
node test/ground/bridge-contact-inventory.mjs test/ground/r23-inventory.log data/features-v4 --all-bridges
node test/ground/bridge-deck-r23.mjs test/ground/r23-inventory.log test/ground/r23-audit.log client/ground/bridge-span-grade-data.js
node test/ground/bridge-abutment-run.mjs test/ground/r23-inventory.log test/ground/r23-before.log before-r23
node test/ground/bridge-abutment-run.mjs test/ground/r23-inventory.log test/ground/r23-after.log after
node test/ground/bridge-r23-report.mjs test/ground/r23-audit.log test/ground/r23-before.log test/ground/r23-after.log test/ground/bridge-deck-r23-results
node test/ground/bridge-r23-cameras.mjs test/ground/r23-audit.log tools/qa/cameras/polish-w354-r23.json
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r23.json
```

The 24 headless poses use absolute altitudes. The unchanged Ribeira
allocation check used 18,657,661 sampled V8 bytes per build over
45 builds, below the 20 MB threshold.

The bridge, landmark-contact and allocation checks passed, as did
the small-river, waterfront, street-lamp and vehicle replay checks
directly affected by the profiles. The waterfront test checks the
new live road hashes separately and replays its original reference
hashes with the pre-Round-23 grade table. The full suite and the
waterfront and dense performance benchmarks were excluded.

### Round 24

**Railway clearances and common deck**

Sernada do Vouga has one road and rail deck. [CP, Boletim 9](https://www.cp.pt/info/documents/d/cp/boletim-9-1998?download=true#page=3)
and [Infraestruturas de Portugal's rehabilitation notice](https://www.infraestruturasdeportugal.pt/pt-pt/investimento-de-62-milhoes-de-euros-reforca-conforto-e-seguranca-na-linha-do-vouga)
document the shared structure. The v10 road and narrow-gauge track share the same alignment
and layer. Their common grade follows the nearly straight interior
running level and the native rail bank ties at 19.930 m and 18.520 m
ASL in route direction 0. The v10 south end's 24.930 m bridge
sample is the inherited five-metre bridge offset. The pavement
runs 0.150 m above the track base and the steel 0.175 m above it.
The road was 3.365 m above the staged steel at the Life witness.
It is now 0.025 m below the steel. The single pavement supports the
running heads on the bridge and through the shared south approach.
The 144 m southern rail ramp reaches the original surveyed grade
with a maximum fitted grade of 4.376%. Both southern road branches
rejoin their existing ways. The diverging rails and road at the
north bank retain their original track levels. The original north
road joins the deck over a short pavement transition.

The existing W358 rail bases at 88507572 and 88540343 were retained.
The cuts cover the two banks and extend 20 m outside the outer
survey ties. Formation verges on graded sections follow the
corrected track instead of restoring the height of the old shoulder.
The tests sampled both steel heads, the exposed floor and the
0.53 m carriage lower rectangle across thirteen stations. The
Ground rectangle probes at the W358 locations recovered 0.130 m
and 0.532 m of margin, compared with W358's carriage intrusions of
0.140 m and 0.186 m. The W358 instance sweep and the Ground
rectangle replay use different pose construction.

| Way | Ground result | Peak mounted base clearance (m) | Approach run and maximum fitted grades |
| --- | --- | ---: | --- |
| 88507534 | Constant deck from 115.200 to 114.600 m ASL | 7.791 (staged fit 3.082, required 4.120) | 148 / 144 m, 4.468 / 3.942% |
| 98935720 | Constant deck from 53.500 to 55.200 m ASL | 6.189 (staged fit 3.487, required 4.120) | 136 / 120 m, 4.474 / 4.327% |
| 88508986 | Constant deck from 87.600 to 87.500 m ASL | 9.158 | 192 / 196 m, 4.484 / 4.300% (old first 4 m about 21%) |
| 88507576 | Retain existing ground pending adjacent-span and abutment survey | Staged fit 4.387, required 4.500 | No fit within 500 m on either bank and the 4.5% grade limit |

At 88507576, the v10 western formation is about 129.62 m ASL
80 m before the span. Even with a 4.50 m cut and a full 4.5%
descent, the west terminal would need to be at least 121.52 m.
At 4.5% or gentler across the span, the eastern end would need
to be at least 116.81 m, more than 8.6 m above the 108.13 m tie
on the adjoining bridge 1179853075. The fit preserved the
adjoining aperture and limited its rise to 5.2 m. The surveyed
formation and both structure levels are needed to change either
constraint. No proposed lower level was mounted there.

**Integration request for W358**

`test/ground/rail-bridge-r24-results.json` contains PT-TM06 knots,
the v10 tie data, two-direction station/rail-head arrays and
worker witnesses. The tables store metres ASL. Use each accepted
row's `lifeContract` as the matching entry in
`client/life/rail-corridors-data.js`. The two shoulder-only
records retain their existing station arrays. For 493318801,
the supplied contract replaces the held diagnostic record after
the scheduled body replay verifies the common structure. Expand
the running replay to the longer Douro approaches and retain
the scheduled pose when a witness tile is absent. Leave the
88507576 record unmounted. Keep the 0.067 m submission lift in
Life applied once.

The Round 21 Life fixture still assumes Ground uses the old
Vouga and 88508986 heights and expects the corrected Douro
shoulders to remain on an unstaged mesh. Its three resulting
failures are the 88508986 candidate comparison, inactive stock
88507572 gate and the old blocked Vouga comparison. Preserve the
historical proof by freezing it to the pre-Round-24 Ground
tables. Test current Ground against the new contracts. The new
Ground integration test mounts all six accepted contracts using
the unchanged Life gate and real worker buffers, including
tile removal and remount on each direction.

The five named pedestrian cameras keep their Round 23 curves.
Vila Formosa's EN 369 control remains nearly straight. Its
Roman bridge still uses the Landmarks replacement.

Reproduce the Ground proof and the 22 absolute camera poses:

```text
node test/ground/rail-bridge-r24-plan.mjs all test/ground/rail-r24-plan.log client/ground/rail-bridge-grades-data.js
node --test --test-reporter=spec --test-reporter-destination=test/ground/rail-r24-test.log test/ground/rail-bridge-r24.test.js
node test/ground/rail-bridge-r24-report.mjs test/ground/rail-r24-plan.log test/ground/rail-r24-test.log test/ground/rail-bridge-r24-results.json tools/qa/cameras/polish-w354-r24.json
node --test test/ground/rail-bridge-r24-life.test.js
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r24.json
```

All 2,290 individual railhead observations found steel with a
maximum error below 0.6 mm. The three Vouga track
joins were also checked on both sides. Ground bridge, railway,
allocation and waterfront geometry regressions passed. The
Ribeira allocation check recorded 19,016,352 sampled V8 bytes
per build on the final run. The full suite and dense and waterfront performance
benchmarks were excluded.

### Round 25

The v10 audit used the real Ground/Ocean tile worker and the mounted
depth and occupancy logic. The 13 reaches contribute 8,993 surface
probes. Water and sand intrusion use a 0.02 m threshold. The camera-foot
column measures the selected pavement above the fixed visual tide
(0.089 m ASL). It is distinct from the lowest elevation of an entire
way. Every camera is 1.65 m above its supporting pavement and has a
verified sightline to exposed sea.

| Promenade | Defect and Ground action | Measured result | Camera foot above tide (m) |
| --- | --- | --- | ---: |
| Foz do Douro | No overlapping surface or missing centreline reproduced at Passeio Alegre. | Lowest direct water/pavement clearance was 1.460 m on 519418949. | 2.467 |
| Matosinhos | The graded beach rose through the two wooden walks 483319989 and 483319995. Fitted their running surfaces to the corrected beach, added continuous fascias and posts, and matched the connected landings. | 454 sand intrusions to zero. The worst 1.784 m burial became 0.116 m clearance. Two side probes lie outside the narrowed inside of a turn. | 3.453 |
| Póvoa de Varzim | Avenida dos Banhos and its sampled beach access showed continuous dry paving. Preserved the grade and shore. | Lowest pavement on the camera's way was 5.149 m ASL. | 8.232 |
| Espinho | The clipped Esplanada -2030804 failed the ordinary hole triangulation and the square mask still removed the Rua 2 path. Recovered the square with a boundary-preserving tessellation. | 156/324 to 324/324 pavement hits and 56 to zero centreline misses. | 5.150 |
| Figueira da Foz | The cliff-shelf rule lowered an inland depression and its synthetic contour overrode the marine boundary. Restored land-side sand within the surveyed window and graded the connected wooden beach access. | 456 marine cells and 2,417 visible water pixels to zero. Seven flooded access probes to zero. The original access witness has 0.237 m clearance above dry support. | 5.958 |
| Nazaré | The seaward walk and the tagged street steps passed. Existing pavement and wall levels retained. | Lowest sampled main pavement 5.782 m ASL. The two sampled stairs clear terrain by at least 0.077 m and 0.140 m. | 6.541 |
| Cascais–Estoril | The cycle lane and the wall-top path went below water where the DEM loses the crest. Used the 2.310 m v10 datum of plaza 1454967053, tied the walk and cycleway to it, and added a retaining face on the mapped perimeter in the two surveyed tiles. | 27 flooded probes to zero. Maximum overlap of 0.448 m became at least 2.271 m clearance at water-admitted probes. Continuous upright faces at 195/195 of the same low-edge witnesses, up from 9/195. | 2.277 |
| Costa da Caparica | Beach overlays and a mapped sand access crossed the hard bike path and its connection. Trimmed the sand at the measured asphalt and calcada edges. | Eight intrusions to zero, including the 0.137 m overlap on 490148435. The sand access keeps its mapped finish. | 4.843 |
| Sesimbra | The Marginal way 163654497 sank through land and water in the low sections. Recovered its running surface using the adjacent 2.68 m formation and added supported edges. | Three flooded probes to zero. At the worst wet witness, 0.635 m of inundation became 2.641 m of clearance. | 11.729 |
| Albufeira | Thin mapped beach sand overlapped hard footpaths above Praia dos Pescadores. Cut it to the path outlines. | Eight sand intrusions to zero, from a maximum of 0.043 m above paving. | 8.578 |
| Praia da Rocha | Bake bridge lift suspended the seafront boardwalk, the connected ramp crossed dune terrain, and adjacent sand covered parts of the lower tracks. Fitted the boardwalk to its dune support, raised the ramp at the intrusion and trimmed mapped sand to pavement. | Boardwalk separation from support 4.558 to 0.323 m. Ramp burial of 0.448 m became 0.080 m clearance. Sand intrusions 27 to zero. | 4.716 |
| Funchal Lido | The surveyed public walkway and steps remained dry and seated. Preserved the Lido structure. | Main pavement at least 3.380 m ASL. The two sampled stairs clear terrain by at least 0.067 m and 0.184 m. | 3.415 |
| Ponta Delgada | The Avenida seaward pavement and the port stair showed no conflicting cover or flooding. Preserved the existing grades. | Avenida pilot way at least 3.046 m ASL and the measured stair at least 0.097 m clear of terrain. | 3.957 |

The Coliseu witness is 445.585 m landward of the independent
vector shore. Before the fix its rendered ground was at -1.127 m
and exposed to the sea atlas. The corrected sample returns to
the baked -0.059 m dry flat. The exact Oásis polygon (366144477)
retains its water at 0.000525 m ASL. The source shoreline and the
open sea retain their bounds. This is separate from the north
mole's Round 14 bake-profile request.

**Integration request for W358**

The original Figueira ride fixture selected OSM cycleway
253788342 because the former false shoreline put it within
the 132 m cutoff in the route function of client/life/coast-sites.js.
With the correct coastline the physical cycleway remains dry
and unchanged, but is no longer admitted by that heuristic.
The R19 full Life replay reproduces the lost rider. The same
replay with the pre-Round-25 Ground modules returns local-ride-2
at its original 6.244 m placement. Allow this mapped Figueira
cycleway explicitly in the promenade evidence for the ride role.
Retain the existing dry, slope, clearance and runtime water checks
and preserve the existing figueira-paredao clock and ID in the
Life regression.

**Reproduction**

```text
node test/ground/promenade-r25-grades.mjs client/ground/promenade-grades-data.js
node --import ./test/ground/promenade-before-r25.mjs test/ground/promenade-r25-audit.mjs test/ground/promenade-r25-before.log
node test/ground/promenade-r25-audit.mjs test/ground/promenade-r25-after.log tools/qa/cameras/polish-w354-r25.json
node --import ./test/ground/promenade-before-r25.mjs test/ground/promenade-r25-figueira.mjs test/ground/promenade-r25-figueira-before.log
node test/ground/promenade-r25-figueira.mjs test/ground/promenade-r25-figueira-after.log
node test/ground/promenade-r25-report.mjs test/ground/promenade-r25-before.log test/ground/promenade-r25-after.log test/ground/promenade-r25-figueira-before.log test/ground/promenade-r25-figueira-after.log test/ground/promenade-r25-results.json
node --test test/ground/promenade-r25.test.js
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r25.json
```

The dedicated Ground, directed coast, waterfront geometry,
street-lamp and earlier bridge checks passed. Ribeira allocated
18,501,286 sampled V8 bytes per fresh build. The full suite and
the dedicated waterfront and dense benchmarks were excluded.
Round 24 retains its profiles and the open case 88507576.

#### Round 25 architect review

The Estoril source polygon 1454967053 is tagged
`highway=pedestrian` and `surface=paving_stones`. Ways 1138379604
and 495845273 are respectively pedestrian and footway lines with
`surface=concrete`. The separate way 451689175 is a 2.2 m
`highway=cycleway` with `surface=paved` and no colour tag.
The low ribbons now use stone where they follow the mapped stone
apron. The approaching walks use concrete. The asphalt fallback
is neutral on the separate cycle route outside the apron and
retains the bicycle markings. The grades and the surveyed wall
remain in place.

At Foz do Douro, the Life placement path still selects dry sand
inside the mapped beach polygons. The same nine parasols and
three towels are submitted in the headless check with and
without the Round 25 Ground changes. The missing furniture was
a clock mismatch. The master Life window opened at 08:00 and
the current approved window opens at 10:00. The Foz capture alone
moves from 09:30 to 11:00, with its position, altitude and aim
unchanged. No Life code or beach polygons were changed.

The review test checks the OSM tags, the pavement surface in
the client tile, and dry Life submissions at the camera time.
The control replays only the Foz test with
`--import ./test/ground/promenade-before-r25.mjs`.
All 31 targeted test runs passed, including ANGLE compilation,
the Round 22–26 bridge regressions and the allocation bound
(18,434,796 sampled V8 bytes per build). All 13 Round 25 poses
passed pose-check.

### Round 26

The national audit compared all 3,934 Round 23 grade records across
3,816 v10 L0 tiles with the runtime profile from master `4add0f9`.
It measured the reviewed Round 23 candidate, the same worktree
with Round 23 grade smoothing disabled, and the repaired candidate.
The measurements use deck station and both versions' profile knots.
The twin search samples every 2 m and requires overlapping,
opposite one-way axes with compatible road class, layer and
reference. Its 322 pairs include twins outside the Round 23 table
when the other member is in it. Coordinates use the native zone grid.

| Metric | Master | Before Round 23 smoothing | Reviewed Round 23 | Corrected |
|---|---:|---:|---:|---:|
| Spans over 3 m from master | 0 | 183 | 917 | 185 |
| Twin separations over 1 m | 266 | 265 | 219 | 263 |
| Twin separations newly over 1 m versus master | 0 | 0 | 10 | 0 |

The spline fit could mistake terrain at tile samples and artificial
bridge elevations for clearance constraints. Fitting each carriageway
independently amplified that error. The generated policy disables
1,133 unsupported curves, including generic motorway fits. When
there is no independently surveyed grade, the existing v10 grade
or the verified pre-Round-23 Ground correction is used. Portuzelo,
Canas and the second A28 pair use constant grades tied to the
unchanged v10 road nodes at both mouths. Small local terrain cuts
remove intrusions under the restored low decks without changing
the approach grades. Independent crossing roads retain terrain
protection. The A28 way 64106220 still registers 0.162 m of terrain
intrusion relative to its base grade close to a protected approach.
No new step was found at the seven checked decks' abutments.

The 185 residual deviations include 180 whose maximum differs from
the pre-smoothing maximum by at most 5 cm, four downward corrections
on the two A28 pairs and at Canas, and the approved 3.182 m interior
rise at Fábrica das Palavras with both original landing heights.
All 263 remaining pairs were already above 1 m on master. Their
final maximum differences do not increase by more than 5 cm
relative to the pre-smoothing profiles. The JSON includes before
and after witnesses for them, including the separations again
exposed by removing the artificial independently fitted curves.

| Camera site | OSM way | Reviewed maximum difference from master (m) | Corrected difference (m) |
|---|---:|---:|---:|
| Portuzelo | 77740766 | 40.913 | 6.363 downward at a baked spike |
| Canas | 513104250 | 19.631 | 3.103 downward at a baked spike |
| Amieira | 102251711 | 20.000 | 0.000 |
| SCUT Nordeste | 185887241 | 58.595 | 12.712, pre-smoothing terrain clearance repair |
| Track | 621978281 | 34.244 | 7.956, pre-smoothing terrain clearance repair |
| EN 125 | 24769945 | 26.935 | 4.791, pre-smoothing release of the baked lift |
| Footpath | 507581980 | 18.663 | 6.304, pre-smoothing pedestrian profile |
| A28 | 64106220 | 18.265 | 5.000 downward to the matching continuation |

At Portuzelo the maximum paired separation dropped from 40.394 m
to 0.907 m. At Canas it dropped from 19.472 m to 0.251 m. The
surveys of Amieira's adjoining ways 102251756 and 463462991 leave
the deck at their baked 156.249 m and 159.055 m. The candidate's
large crest is gone. Earlier rail contracts and the restored
São Gonçalo deck datum of 72.22 m are retained.

The eight absolute-height poses passed pose-check and their
targets hit pavement in the client worker payload, with under
1 mm residual at the sampled camera locations. Round 19 through
25 bridge, walkway and waterfront regression checks passed.
Ribeira allocated 18,302,541 sampled V8 bytes per fresh build
over 45 builds, under the 20 MB bound. The full suite and the
waterfront timing and dense benchmarks were excluded from the
validated results.

The audit and camera artifacts are
`test/ground/bridge-r26-results.json` and
`tools/qa/cameras/polish-w354-r26.json`. To reproduce:

```text
node test/ground/bridge-contact-inventory.mjs test/ground/bridge-r26-inventory.log data/features-v4 --all-bridges-with-tags
node --import ./test/ground/bridge-r26-before.mjs test/ground/bridge-r26-audit.mjs test/ground/bridge-r26-inventory.log test/ground/bridge-r26-before.log reviewed
node --import ./test/ground/bridge-r26-before.mjs --import ./test/ground/bridge-r26-no-smoothing.mjs test/ground/bridge-r26-audit.mjs test/ground/bridge-r26-inventory.log test/ground/bridge-r26-pre23.log pre23
node --import ./test/ground/bridge-r26-before.mjs test/ground/bridge-r26-policy.mjs test/ground/bridge-r26-inventory.log test/ground/bridge-r26-before.log test/ground/bridge-r26-pre23.log client/ground/bridge-span-grade-r26-data.js
node test/ground/bridge-r26-audit.mjs test/ground/bridge-r26-inventory.log test/ground/bridge-r26-after.log corrected
node test/ground/bridge-r26-report.mjs test/ground/bridge-r26-pre23.log test/ground/bridge-r26-after.log test/ground/bridge-r26-before.log test/ground/bridge-r26-results.json tools/qa/cameras/polish-w354-r26.json test/ground/bridge-r26-inventory.log
node --test test/ground/bridge-r26.test.js
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w354-r26.json
```

### Greenery round 1

Ground adds procedural turf at three scales. Jittered blades keep their
fraction in tile-local metres and derive their cell identity from the
zone origin. Rotated metre-scale clumps expose small areas of soil.
Broad colour variation uses the same native coordinates, the seasonal
biome, slope, and wetness. Derivative filtering fades each frequency at
its pixel footprint. The bitmap deepens the green on the dry side of
mapped inland water and inside measured DEM concavities. Grass detail
yields to rock, surveyed paving and frontage. Cultivated rows retain
the parcel direction and TERRACE_RISE or cereal drill already supplied
by Landscape. Unsealed walking routes fade towards short grass on the
outer edge of their existing ribbons.

The striped finish is limited to the mapped grass beds of Parque
Eduardo VII and Serralves. They use low draped geometry, keep the
mapped paving openings, and leave the nearby Serralves meadows unstriped.

The two Janeiro de Baixo cameras face a Beiras pine mask over the
schist-village foreground. Landscape's planting-gap and near pine-duff
pigments put a saturated warm soil colour on that patch. Ground now
mutes the local ochre after the near pass and before physical
lighting, retaining the pine cover, depth and surface detail. A
separate source-tag check found that inland beach 372291352 is
`surface=grass`. Its polygon now paints and meshes as grass. This
second correction is restricted to that mapped footprint and does not
change water, unrelated sand, or the decoded tiles.

The ANGLE capture probe saves before and after ground strips in
`test/ground/greenery-r1`. Its 2560×1440 timer measures paired terrain
draws using the real Landscape and Ground colour chunks and the baked
patches. It does not time full-client lighting, grass instances,
buildings, aerial streaming, or overdraw from lawn meshes. The baseline
was captured before edits in `test/ground/greenery-baseline.json`.
The post-change report includes both programs, exact camera pixel
counts, paired timings and the translated flat-pasture control in
`test/ground/greenery-candidate.json`.

The same render test uses both January camera yaws (21,976 and 22,286
orange pixels in the original strips, zero after). The named Sintra,
Gerês, Minho and Algarve roadside views show no turf colour delta in
the measured foreground because it uses other cover classes. For an
Algarve grass witness the probe also repeats a nearby pose at two
season values under identical light. Mean red minus green rises from
−0.039 in April to +0.021 in June. The translated pasture control has
a correlation of −0.011 for the isolated added pigment at a 512 m
offset, with RMS variation of 0.0215 and 0.0209.

The largest measured paired p95 increment was +0.057 ms at Azores
pasture (0.214 ms baseline p95 and 0.268 ms candidate p95). The
Douro aerial measured +0.055 ms paired p95. All 23 targeted tests
passed across the seven files below. ANGLE compiled all 16 Ground
programs. The final bridge, promenade and frontage regressions
passed and the Ribeira allocation remained below 20 MB.

```text
node test/ground/greenery-angle.mjs --report=test/ground/greenery-candidate.json --images=test/ground/greenery-r1
node --test test/ground/greenery-r1.test.js
node --test test/ground/ground-programs.test.js
node --test test/ground/allocation.test.js
node --test test/ground/bridge-r26.test.js
node --test test/ground/promenade-r25.test.js
node --test test/ground/promenade-r25-review.test.js
node --test test/ground/town-frontage.test.js
```

### Greenery round 2

The Estrela, Coimbra Botanical Garden and Serralves foregrounds use
`LC.PARK / COVER.GRASS` in the Landscape mask. Recognize this as
managed turf alongside the neutral lawn hint. Managed turf retains
its reference green colour, subtle mid-scale modulation and blade detail.
Bare-soil clumps and the extra dry-season golden pigment apply to rural
turf only. The new dry-season pigment is disabled in Minho, the Azores,
Madeira, Trás-os-Montes and above 650 m. Waterlogged marsh and scrub do
not receive the rural grass pigment.

The v10 feature catalogue recovers explicit landuse grass from the
shared grass/meadow area class. The optional terrain attribute marks
the managed footprints of these grass parcels and gardens, and
excludes known hard courts from the managed pitch and golf treatment.
The formal mowing pattern stays limited to its original subset.
Regenerate the source IDs with `node test/ground/generate-turf-sources.mjs`.

The paired June ANGLE terrain-strip measurements below use the same
present-day terrain and Landscape shading for both passes. The
reference pass omits the Ground turf shader. The first R1 before-fix
capture is stored separately in `test/ground/greenery-r2-before.json`.
Its absolute luminance should be read within that capture pair.

| Camera | Reference → corrected luma | Reference → corrected saturation | Reference → corrected green minus red |
|---|---:|---:|---:|
| Estrela | 0.3223 → 0.3120 | 0.41935 → 0.41935 | 0.05503 → 0.05329 |
| Coimbra Botanical Garden | 0.3205 → 0.3145 | 0.42931 → 0.42931 | 0.06150 → 0.06037 |
| Serralves | 0.3179 → 0.3119 | 0.42574 → 0.42575 | 0.05623 → 0.05517 |

The earlier Algarve witness is inside mapped grass way 1525889400.
It is a managed June control, while the nearby named probe moves to
OSM meadow 282361132 for the April–June dry-season check. In June
managed grass measured green minus red +0.0326. In the meadow it
measured +0.0328 in April and −0.0274 in June. Janeiro stayed at zero
orange pixels in both views. The 512 m detail comparison retained a
correlation of −0.016.

The seven Ground test files listed above were executed individually.
Twenty-five tests passed. The June regression uses a paired luminance,
saturation and green-channel band and checks the named lowland and
rural controls. `test/ground/greenery-r2-after.json` contains the
paired terrain measurements. To reproduce them:

```text
node test/ground/greenery-angle.mjs "estrela-garden|coimbra-botanico|porto-serralves|algarve-pasture|algarve-managed-june" --report=test/ground/greenery-r2-after.json
```

### Greenery round 3

The original rounded Gerês view was inside OSM wood 671129395 on v10
tile `0/0/-3/453`. The woodland leaf litter is correct. The review camera
`geres-meadow` is now at eye height (1.65 m) inside OSM meadow 183332357
on tile `0/0/-3/455`. The lens faces across the mapped meadow, and the
June regression takes its position from the same camera file.

Mapped grass uses the greener seasonal finish in Minho and Trás-os-Montes
and in the Beiras and Douro uplands above 650 m. Managed lawn, rock and
hardscape masks take priority. Meadow pigments retain patch variation and
exposed rock edges. Senescence starts around mid-to-late August. The
southern drought treatment is unchanged.

Native ANGLE measured green minus red on the same shaded meadow strip.
June changed from +0.0229 to +0.0556. The early and late August variants
of the same camera measured +0.0555 and +0.0305 under fixed lighting.
The report and three PNGs use isolated terrain, separate from W357's
3D grass.

```text
node test/ground/greenery-angle.mjs geres-meadow --report=test/ground/greenery-r3-results.json --images=test/ground/greenery-r3
node --test test/ground/greenery-r3.test.js
node --test test/ground/greenery-r1.test.js
node --test test/ground/ground-programs.test.js
node --test test/ground/allocation.test.js
```

### Integration batch 122

The Estoril concrete apron retains its mesh key and shares the asphalt shader, with its own colour and grain selected by the mesh style. This restores the original material manifest and keeps the WebGL2 inventory at 15 terrain samplers and 16 settled-terrain samplers. Terrain sources fit the existing limits at 97,660 characters and 11 loops, and 111,272 characters and 14 loops respectively. The ANGLE check compiled all 15 Ground variants.

Estuary and reservoir shore pigments now stay with their existing water masks. The inland greenery moisture tint had changed the exact Ground paint fingerprints at Belém, Ribeira and Alqueva. Managed turf emits a vertex attribute only when it carries coverage absent from the baked park class. Park-path shoulders now require an overlap with mapped turf. The lawn palette, regional grass shaders, and reviewed bridge profiles remain in place.

Ran all 66 Ground JavaScript test files individually, excluding the two performance cases from the final run. There were 448 passes and 10 failures. Index, sampler budget, terrain shader and small river files finished at 35/0, 1/0, 1/0 and 10/0. The Ribeira allocation test measured 18,118,405 sampled V8 bytes per build across 45 builds. The first index reproduction also ran the dense case because the skip expression missed “dense”. It passed and was excluded from the final counts.

The remaining failures are all in `test/ground/waterfront.test.js` (16 passes and 10 failures, including failed parent nodes). The assertions at lines 351 and 561 hash the complete terrain payload, including useful managed-turf coverage still emitted by `terrain.js:418`. Removing live turf payloads and park-path shoulders in a diagnostic run gives 20 passes and 6 failures, but loses coverage that the renderer uses. The archived replay also reads live area implementation through `test/ground/w354-r4-reference.mjs:21`; it is sensitive to current area batches and to Props lighting. Diagnostic substitution of HEAD for `client/props/street-lamps.js` and `client/props/street-light-profile.js` changed multiple raw payload hashes again (including Ribeira, Baixa and Rossio). Ground reads the live lamp plan in `roads.js:1460` and writes the interpolated light pools into its meshes. Reverting those inputs does not repair the historical baselines. Tests, expected hashes, budget constants and other modules were left intact. Comparison sources and individual result logs are under `tools/qa/tmp-W354/`.

### Waterfront geometry gate and Figueira promenade integration

The six-site HEAD comparison in
`tools/qa/tmp-W354/compare-waterfront-head.mjs` found exact terrain
geometry, sampled heights and packed collision at each site. Area
drape positions and indices nevertheless differ at all six. Ribeira
and Cais contain added kerb triangles, and Naus, Gaia and Aveiro
have new kerb batches. Baixa has a new bank batch. The live area
builder includes Ground forecourt and quay details, and the deck
comparison shows extra OSM deck records at Ribeira, Cais and Aveiro.
The waterfront test hashes therefore retain their existing values.

Ground Round 25 removed the false marine patch inland of Claridade
beach. Life's route proximity check then rejected the mapped
cycleway 253788342 because of the wide sandy reach to the real
shore. The Figueira ride planner accepts this mapped cycleway on
its own evidence of promenade use. Every candidate still goes
through the same dry, clearance, slope and continuous length tests.
The coastal Life file passed all six checks, including the complete
client replay at Figueira.

### Urban open ground

The street view at Bela Vista hits settled residential raster cells without
a mapped surface. Dense settlement disabled the old yard paint there, leaving
the beige residential substrate and generic grain visible. The Tavira pose
is 0.06 m inside the eastern tile. Residential foreground spans both tiles
and received different legacy yard and frontage weights. The tagged plaza
farther along the view is a separate surface and keeps its mapping.

L0 terrain bitmaps pack a render-only urban field beside the native frontage
field in the existing colour atlas. It uses distance to building rings and
road edges, with darker trodden earth under mapped trees. It mixes worn
asphalt or concrete near roads, paths nominally 2.28 m wide at façades,
simulated kerb faces and shadow lines, and dry tufts and soil between them.
World-space patch noise and filtered aggregate span tile boundaries. The
short taper of inferred features at tile borders uses the same yard pigment
on both sides. A tangent extension keeps crossing roads from forming a
rounded end at the tile clip. Mapped areas and the existing road and
waterfront meshes, drape and collision are outside this treatment.

The draw uses the existing map sampler and the old mask and frontage bytes
retain their meaning. Distance rasterization runs at bitmap paint time and
does not run when building roads alone. See
[test/ground/urban-open-proof/RESULTS.md](../../test/ground/urban-open-proof/RESULTS.md)
for the native probe, timings and test results.

### Urban open ground, street finish

Bela Vista's street camera faces building 384409353. The previous 4 m
field could miss a roughly 2.3 m facade strip once the footprint sign
and the road and verge contributions had been interpolated. The atlas
now has a 2 m court field at normal L0 texture sizes. Footprint interiors
preserve the sign across the edge. A pale concrete strip reaches 2.45 m
from the wall and a narrow light lip and dark shadow read against the
soil. Worn asphalt has its own darker pigment at the carriageway edge.

The existing detail texture provides blades and aggregate in a near
screen-filtered band. Concrete has narrow intermittent cracks. Bare
patches and mapped tree cover break up the grass. Inferred foot wear
links open facing edges or a building and the pedestrian/road network
where an unobstructed line exists. Door locations are not present in the
decoded tiles and are not assumed to be surveyed. The round-one shared
tile-edge pigment remains in place.

The same five poses were replayed with the real worker payload and the
terrain material in native ANGLE. See
[`test/ground/urban-open-proof/r2/RESULTS.md`](../../test/ground/urban-open-proof/r2/RESULTS.md)
for the captures, reference and test counts. Lighting and other rendered
layers still require the architect's client review.

### Urban open ground, raised paving

The architect's round-two view at Bela Vista showed that the surface
stamp did not read as a distinct pavement at the facade. High and Ultra
now emit ordinary opaque Ground slabs along the exposed residential
footprint, including eligible interior rings. The strip is 2.45 m across
and its outer face rises 0.14 m above the local grade. It follows the
rendered terrain and stops at protected roads, mapped surfaces, shore
cuts and tile boundaries. The historic Lisbon shoreline, waterfront
deck and packed collision passes keep their existing geometry. The
tile's `gnd.kerb` mesh also reaches the existing hard-ground vegetation
exclusion, so real grass instances cannot cover the slabs. The tier
policy caps subdivision work.

Low and Medium keep a material-only finish. At 256 px the optional Low
court field fits beside the native frontage field when its 128-row block
is present. It leaves the bitmap dimensions and sampler inventory
unchanged. The ground stamp also gives existing inferred access routes
a darker compacted-earth core and breaks the verge beside the concrete.
The slab varies subtly where the footprint suggests entrance spacing.
The compact tile does not give surveyed door positions.

The three exact poses were checked using the live worker and main-thread
tile adapter. The flat-colour preview depth-tests the concrete and kerb
against mounted building, road, area and terrain geometry. See
[`test/ground/urban-open-proof/r3/RESULTS.md`](../../test/ground/urban-open-proof/r3/RESULTS.md)
for the measured pixels and the replay command. The running client's
lighting and the 30 ms timing benchmark are outside this run.

### Urban open ground, aerial lawn tones

The approved street aprons remain geometric on High and Ultra. The same
tiers add optional lawn metadata to the spare half of the 512 px terrain
atlas. The worker's area pass marks eligible tiles before texture painting.
The low and medium atlas contents and pigments remain on their existing
path. No sampler, atlas dimension or waterfront mesh changes were needed.

At 40–60 m the original street texture blends into a softer lawn. Broad
24 m colour zones and 2.8 m patches use a phase from the owning footprint
ID. Inner rings use the ID and a stable world-space ring anchor, so holes
of one relation remain distinct. Open ground without a mapped courtyard
ring uses the nearby footprint owner. Seed boundaries and tile limits
taper to a common pigment. Inferred access traces, their ends and apron
edges keep local earth wear. Grass on the north side of the nearest
wall gets a small green bias, weighted by its outward direction and
distance to the building.

The three requested cameras were checked with the native Ground shader on
the High worker terrain and bitmap, depth-tested against the actual static
facades, apron and roads. See
[`test/ground/urban-open-proof/r4/RESULTS.md`](../../test/ground/urban-open-proof/r4/RESULTS.md).

### Graça calçada and Lugarinho lawn

The low Graça street camera sees the ordinary sidewalk ribbon close up.
Its old competing stone cells read as irregular flagstones despite the
6.25 cm nominal pitch. The shared material uses footprint-filtered
diagonal courses at every tier. High and Ultra add curved courses, slight
stagger and face variation. The existing limestone kerb face is unchanged
geometrically and its cap is clearer. Courses fade by 25 m to filtered
mineral grain. The named Rossio, Praça do Comércio, granite and island
finishes retain their own stone and inlay treatments.

Lugarinho's mapped park masks use managed turf. Landscape's fine relief
is skipped for the explicit lawn category. Ground shades lawn with 24 m
tonal zones and filtered 2.8 m patches instead of the blade pass. Other
cover and formal mowing metadata keep their existing paths.

The named Graça, Lugarinho and Carvalhido camera pairs were checked with
the worker's depth and native ANGLE materials. See
[`test/ground/paving-lawn-proof/RESULTS.md`](../../test/ground/paving-lawn-proof/RESULTS.md).

### Hand-cut limestone calçada

The Graça zoom exposed continuous joints on the previous diagonal
courses. The top tiers now use individually sized, turned and coloured
stones, with rounded bevels, darker irregular grit and sparse chipped
or absent stones. The 6.25 cm nominal pitch, footprint filtering and
15–25 m distance fade are retained. The relief enters the standard
normal stage, and the tops are smoother along a sidewalk's walking line.
The low tiers keep the compact filtered material and the terrain
frontage reuses its inexpensive course shader.

Eligible mainland sidewalk ribbons and mapped pedestrian polygons choose
a fan by stable source feature ID. The line's side participates so the
same underlying way can carry different paving on the two sidewalks.
Only selected paving batches receive the byte attribute. Islands,
authored inlays and historic surface treatments retain their motifs.
The existing limestone edge and mapped quay geometry are unaffected.

The native directional-light proof at Graça uses the real worker
payload and the geographic calçada material. See
[`test/ground/hand-cut-proof/RESULTS.md`](../../test/ground/hand-cut-proof/RESULTS.md).

### 2026-12-16 waterfront L0 timing profile (W354 refactor review)

The quay refactor (preallocated point buffers in quays.js, marina-quays.js) is
byte-identical to HEAD (`test/ground/w354-quay-refactor-{ab,all,roads}.mjs`).
`quayDetail` costs 0.2-0.7 ms per build (Aveiro 1.6 ms) of 16-40 ms, so it is
not the source of the paired-ratio failures. `fitTrams` was split into
`bucketStations`, `fitToTriangles`, `raiseToTerrain` and `simplify`: the single
function body kept deoptimising and cost about 4.0 ms at Cais do Sodre, now
about 2.7 ms, with identical output. The remaining 5-11 ms gap against a7d71b8
is spread over areas.js, roads.js, terrain-breaks.js (`refine`), street-paint.js
(`planPaint`), paving.js (`writePavingBorder`), turf.js and small-rivers; it
needs changes outside quays.js, street-profile.js and marina-quays.js.

Follow-up (same day): `fitTrams` stations now use a counting-sorted 2 m cell
grid over typed arrays (`bucketStations`, `fitToTriangles`), byte-identical
(`tools/qa/tmp-W354/ab-full.mjs` compares terrain, roads, areas and merged
output against a snapshot for seven sites). Unpaired timing against a7d71b8
still shows 1.08-1.34x; the remainder is spread thinly over already-tuned
areas/roads/terrain code, with no single hot spot above about 1 ms.
