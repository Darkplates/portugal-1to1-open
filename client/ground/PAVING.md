# Calçada paving

## Wave 11

Rua dos Murças uses a dark field of rounded basalt pebbles with narrow pale
bands along its edges. The road builder carries the lateral distance to each
edge in `aPavingEdges`, in metres. The distances interpolate over bends and
over the extra sections used by W83's street-lamp pools. Mainland footways use
a pale limestone field with narrow dark bands. The material uses the existing
calçada draw key and the existing street-pool emission inputs.

The motif library includes Mar Largo, plain paving with border bands,
staggered fish scales, chequerboard, diagonal bands and a single central
rosette. Mar Largo uses 4.65 m alternating waves with 10 m between crests.
The pattern's frame follows the long axis of the Rossio polygon. Camões has
broader pale fields, with the original Chiado, Liberdade and Restauradores
variants retained. Madeira's mapped square controls use fish scales on
Avenida Arriaga, a chequerboard at the Adro da Sé and a central rosette in
Largo da Restauração. Portas da Cidade uses dark geometric bands on pale
paving. Praça Velha in Angra keeps an interlaced geometric treatment.

Mainland cubes have a 62.5 mm pitch. Madeira uses 40 × 50 mm pebbles and the
Azores use 50 × 62.5 mm rounded stones. Paving phase is in projected metres
and survives origin shifts. The fine stone coordinates use repeating 512 m
blocks with complete, even rows to keep the stone lattice aligned at compact
tile seams. Periodic motifs use derivative-based footprint filtering and
lose their remaining contrast at two pixels per period. The border is
filtered as a finite band. The rosette is a single local ornament.

### Interfaces

```js
selectPavingPattern(zone, feature, region) // number, gnd.calcada style ID
pavingSquareAt(zone, e, n) // number | undefined, mask for mapped polygon controls
pavingVisibility(periodsPerPixel) // number in [0, 1], CPU reference for GLSL contrast
patchIslandPaving(material, player) // returns the same material
buildRoads(tile, opts = {}) // MeshBuffers[]
```

`feature` accepts `{ id?, name? }`. Get `region` from `pavingRegion(tile)`.
The override table uses OSM IDs and normalised names. The existing polygon
buffers carry the legacy paving style. A projected mask from the same
table brings the mapped overrides to those buffers, including unnamed
overlaps at Rossio. The masks approximate the named footprints and can
also affect adjacent paved polygons where the footprints overlap. Generic
unmatched polygons retain the regional field. The numeric IDs in
`PAVING_MOTIF` are render styles, with no change to PTT1 tiles.

### References

- Lisbon's municipal public-space study shows the restored black-and-white
  Mar Largo in figure 7. The aerial photograph shows the orientation of the
  waves across the long axis. [Municipal study](https://informacao.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=19) · [Aerial photograph by Rui Fonseca](https://www.locationscout.net/portugal/49350-praca-dom-pedro-iv)
- Lisbon's municipal archive records borders, geometric motifs and other
  pavement designs. The tourism route includes Chiado and Camões.
  [Municipal archive](https://doi.org/10.48751/CAM-1F1P-GR51) · [Visit Lisboa photographic route](https://www.visitlisboa.eu-west-1.elasticbeanstalk.com/pt-pt/lisbon-stories/14-rota-da-calcada-portuguesa)
- Madeira's regional geological survey shows paved surfaces and documents
  rolled volcanic and sedimentary stones. The tourism photographs show the
  pedestrian paving on Avenida Arriaga and in the Zona Velha.
  [Regional geological survey](https://geodiversidade.madeira.gov.pt/images/fotorreportagem_23_24/Cal%C3%A7ada_Madeirense.pdf#page=11) · [Avenida Arriaga](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/passeios-publicos/avenida-arriaga/) · [Zona Velha](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/passeios-publicos/zona-velha/)
- The tourism photograph of Portas da Cidade shows the dark geometry against
  the pale paved square. The inlays here are procedural approximations.
  [Visit Azores photograph](https://azoresphotos.visitazores.com/site/show/1526)

### Verification

```powershell
node --test test/ground/paving-patterns.test.js
node --test --test-name-pattern 'meet the 30 ms dense L0 budget' test/ground/index.js
```

The six W92 checks cover Rossio aliases and OSM IDs, square masks and island
selection, W83 attributes on lit ribbons, the two-pixel contrast limit,
shader-hook composition and the same Rossio style across four v7 tiles.
Both the geographic shader and the standalone material with W83 linked in
GLES 3 on ANGLE/D3D11 (RTX 5080). The isolated browser preflight reported
`Win32_Process: Access denied` before launch. The integrated images and
frame rate remain to be verified.

The standard dense synthetic fixture has 181 lines and 58 areas. Both
revisions emitted 86,862 triangles. Before and after p95 over 35 warmed
runs was 10.97 and 13.39 ms, within the 30 ms budget. Mesh bytes rose from
2,735,357 to 2,843,101, including the two edge distances per paved
ribbon vertex. The final targeted rerun measured 11.91 ms p95.

The v7 measurements used Node 24.19.0, predecoded L0 tiles and detail 1,
with 20 alternating warm-ups and 40 measured builds per revision in one
process. Both sides used the same terrain and area builders.

| Tile | Road / area count | p50 before → after | p95 before → after | Triangles | Mesh bytes before → after |
|---|---:|---:|---:|---:|---:|
| Camões `0/0/-172/-207` | 403 / 67 | 7.68 → 8.15 ms | 9.69 → 9.39 ms | 75,291 | 2,086,619 → 2,166,907 |
| Rossio `0/0/-171/-206` | 373 / 58 | 7.04 → 7.18 ms | 8.20 → 8.26 ms | 73,827 | 2,215,482 → 2,347,530 |
| Funchal `1/0/-20/-44` | 670 / 84 | 7.12 → 7.62 ms | 8.10 → 9.08 ms | 68,380 | 2,015,468 → 2,112,044 |
| Ponta Delgada `4/0/-47/41` | 153 / 32 | 3.58 → 3.55 ms | 4.46 → 4.49 ms | 52,315 | 1,349,653 → 1,392,933 |

The explicit full suite ran all 98 entrypoints under `test/` with two test
processes, avoiding discovery through the national bake directories. It
returned 1,673 passes, four failures and one skip in 138.87 s. The two
Landmarks entrypoints under `client/` passed another 55 checks. Three
failures in the full run used older Three.js mocks that lack `Vector4` or
`Matrix4` for the concurrent water material. The remaining failure was
the Ribeira das Naus benchmark, which reported 44.88 ms CPU batch p95 in
the full run. An isolated paired rerun of 160 builds per revision on that
tile, with the same terrain and area builders and with worker mesh merging,
reported 25.38 ms CPU batch p95 for both road builders. Its wall p95 was
26.49 ms with the baseline roads and 25.74 ms with W92.

### Integration requests

Replay in the v7 client at `/?manual=1`, High quality, 4 December 2026,
11:00 local, Clear Nortada, time scale 0. For the fly shots use
`await __game.teleport(lat, lon, { exact: true, mode: 'fly', h })`.
For Funchal use `await __game.teleport(32.6478, -16.9084, { mode: 'walk' })`
to keep the street snap. Set `player.yaw` and `player.pitch` in radians
after teleporting, and advance frames until the nearby L0 is visible.
Heights in fly mode are above sea level.

| Site | Latitude, longitude | Mode | `h` | Yaw | Pitch |
|---|---|---|---:|---:|---:|
| Rossio | `38.7139, -9.1394` | fly | 18 m | −0.08 | −0.46 |
| Largo de Camões | `38.7107, -9.1432` | fly | 57 m | 1.67 | −0.50 |
| Rua dos Murças | `32.6478, -16.9084` | walk | snapped ground | −1.37 | −0.42 |
| Portas da Cidade | `37.73926, -25.66824` | fly | 10 m | 0.63 | −0.47 |

Move along the Rua dos Murças at walking speed, then repeat at 21:30 to
inspect the space between the light pools. At Rossio, compare the wave
orientation across the tile seams while moving north.

The area builder can use `selectPavingPattern(tile.zone, area, region)` in
its existing calçada branch to apply ID overrides to the exact polygon,
including edits to OSM geometry that go beyond the projected mask.
The Wave 10 calçada material test also asserts removed island shader
function names. The focused W92 material test covers the new composition
with the same street-light hook.

### Enum requests

None.

## Wave 12

The Rossio shader applied a discontinuous hash to each 62.5 mm stone face.
The same multiplier also made the cream and black bands differ substantially
in absolute luminance variance. Calçada now uses regular staggered courses.
The mainland shader integrates the coverage of both rows over the pixel
footprint. It applies the same zero-centred linear-light joint contrast to
both pigments and fades the detail out at half a cycle per pixel. The island
profiles retain their rounded joints and regional stone pitches, with the
per-stone hash removed from their calçada too.

The road builder subtracts paved square polygons from ground-level footway,
path and pedestrian surfaces, including their sidewalk faces where mapped.
`AREA.PLAZA` covers both OSM pedestrian areas and `place=square`. Wave 11
ID and name overrides also recognise paved polygons encoded as
`AREA.FOOTWAY_AREA`. The cut uses the actual ribbon faces and tile-local
polygons. Its output includes approaches outside the square, routes through
polygon holes, street kerbs, bridge decks, separate layers and routes with
embedded tram tracks. Cut calçada vertices carry interpolated border
distances and street-light pool attributes.

### Interfaces

```js
isPavedSquare(zone, area, region) // boolean, region from pavingRegion(tile)
pavingCubeDetail(x, y, pixelX, pixelY) // linear luminance deviation, positions and footprints in stone pitches
buildRoads(tile, opts = {}) // MeshBuffers[]
```

Clipping requires a paved polygon record in the decoded L0 tile, including
on older bakes. The shader uses the projected Wave 11 rectangles to position
the motifs.

### Verification

```powershell
node --test --test-concurrency=1 test/ground/paving-patterns.test.js test/ground/paving-squares.test.js
node --test --test-name-pattern 'meet the 30 ms dense L0 budget' test/ground/index.js
node --test --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

The 18 focused checks passed on Node 24.19.0. They exercise fully covered
loops, concave squares, overlapping squares, holes, a ribbon whose centreline
is outside but whose edge crosses into the square, and preserved carriageways
and separated levels.

| v7 control | Tested OSM line | Projected ribbon area before → after |
|---|---:|---:|
| Rossio fountain loop | 1149287565 | 134.73 → 0.00 m² |
| Praça do Comércio | 697240679 | 88.35 → 0.00 m² |
| Largo de Camões | 1148867961 | 105.01 → 0.00 m² |
| Rua dos Murças | 167241001 | 347.55 → 347.55 m² |
| Praça Gonçalo Velho Cabral | 184648942 | 80.51 → 80.41 m² |
| Walkway beside Portas da Cidade | 26711222 | 613.88 → 613.88 m² |

Both GLSL revisions compiled and linked on native ANGLE GLES 3 / D3D11
(RTX 5080). A 256 × 256 linear RGBA8 framebuffer sampled the interiors of
both Rossio pigments at the same stone phase, without lighting or tone
mapping. The table reports luminance variance and the ratio of the larger
variance to the smaller one. The two bands were uniform at 0.50 cycles
per pixel. The CPU reference also checked continuity at a staggered row
boundary and at the 512 m tile phase.

| Cycles/pixel | Basalt variance | Cream variance | Ratio before → after |
|---:|---:|---:|---:|
| 0.06 | 1.1902e-4 | 1.3390e-4 | 45.286 → 1.125 |
| 0.18 | 6.6782e-5 | 6.6944e-5 | 45.629 → 1.002 |
| 0.32 | 1.6493e-5 | 1.1605e-5 | 43.507 → 1.421 |

### Ground build timing

The standard dense L0 fixture returned 86,862 triangles and 2,843,101 mesh
bytes in both revisions. The isolated elapsed p95 over 35 warmed builds was
12.58 → 12.41 ms. Cold elapsed time was 36.99 → 35.44 ms.

The paired v7 comparison alternated both road builders in one Node process,
with 24 warm-up builds and 120 measured builds per revision and tile. It
built terrain, roads and areas and merged the meshes, at High, detail 1,
noon. The tables exclude decode, bitmap painting, water and GPU work.
The CPU p95 uses batches of six builds for timing precision.

| v7 L0 tile | CPU batch p95 before → after | Elapsed p95 before → after | Combined triangles before → after |
|---|---:|---:|---:|
| Rossio `0/0/-171/-206` | 10.50 → 10.50 ms | 10.21 → 11.89 ms | 73,827 → 73,099 |
| Comércio / Ribeira das Naus `0/0/-171/-208` | 23.50 → 26.00 ms | 25.98 → 27.37 ms | 119,342 → 119,001 |
| Camões `0/0/-172/-207` | 7.83 → 10.50 ms | 8.62 → 9.40 ms | 75,291 → 75,270 |
| Funchal `1/0/-20/-44` | 18.17 → 15.67 ms | 19.57 → 20.16 ms | 68,380 → 68,735 |
| Ponta Delgada `4/0/-47/41` | 5.33 → 5.33 ms | 6.00 → 5.51 ms | 52,315 → 52,366 |

Ribbons crossing square edges can gain triangles where the surviving
surface is split at the boundary. All five v7 waterfront budget checks
passed in the final isolated run. The highest median CPU batch p95 was
28.67 ms at Ribeira das Naus, with an elapsed p95 of 30.52 ms over 360
builds. An earlier isolated run before the covered-ribbon fast path
reported 31.33 ms CPU batch p95 there.

| v7 waterfront control | Isolated CPU batch p95 | Full-suite CPU batch p95 |
|---|---:|---:|
| Ribeira | 26.00 ms | 28.67 ms |
| Ribeira das Naus | 28.67 ms | 36.67 ms |
| Cais do Sodré | 20.83 ms | 31.33 ms |
| Gaia | 7.83 ms | 7.83 ms |
| Aveiro | 20.83 ms | 33.83 ms |

The dense synthetic fixture reached 15.05 ms elapsed p95 in the full
suite. The full run used `node --test --test-concurrency=2` with the 102
explicit JavaScript entrypoints under `test/` and the inline landmark
tests under `client/`, avoiding recursive discovery in the bake
directories. It recorded 1,760 passes, three waterfront timing failures
plus their parent test, and one skip for missing raw Copernicus rasters
in 166.96 s.

### Integration requests

Replay in the v7 client at `/?manual=1`, High quality, on 4 December 2026,
12:00 local civil time, with Clear Nortada and time scale 0. For each fly
view use `await __game.teleport(lat, lon, { exact: true, mode: 'fly', h })`.
Set `player.yaw` and `player.pitch` in radians after teleporting and step
the game until L0 is visible. The heights are above sea level.

| Site | Latitude, longitude | Mode | `h` | Yaw | Pitch |
|---|---|---|---:|---:|---:|
| Rossio | `38.7139, -9.1394` | fly | 40 m | 0.00 | −0.90 |
| Praça do Comércio | `38.70775, -9.13660` | fly | 70 m | 3.14 | −1.05 |
| Largo de Camões | `38.7107, -9.1432` | fly | 57 m | 1.67 | −0.50 |
| Rua dos Murças | `32.6478, -16.9084` | walk | snapped ground | −1.37 | −0.42 |
| Portas da Cidade | `37.73926, -25.66824` | fly | 18 m | 0.63 | −0.65 |

Use `await __game.teleport(32.6478, -16.9084, { mode: 'walk' })` for the
Funchal street snap. At Rossio, compare both bands while descending to 18 m,
then rise through the view where individual cubes disappear. Inspect the
fountain route and the kerbs along the surrounding streets. The isolated
browser self-check stopped at the `Win32_Process: Access denied` preflight
before launching a process. The integrated browser views remain unverified.

### Enum requests

None.

## Wave 13 (W100)

The Wave 12 calçada colour has no per-stone hash or pigment threshold. The
material still compares the perspective-interpolated style ID to an exact
integer. In a 256 × 256 native ANGLE/D3D11 test on the RTX 5080, 29,862
fragments interpolated away from the nominal Rossio style of `1`. For
13,321 fragments, the old shader turned a clearly dark band pixel into a
light pixel. Restoring the integer style before the override and motif
tests took that count to zero. The same interpolation error occurred for
the Funchal style (`6`).

The wave shader evaluates the continuous pigment phase and integrates the
coverage of each edge over the two screen axes. Its footprint is the
chain-rule form of `fwidth`, using coordinate derivatives computed before
the per-fragment motif selection. The two pigment values share the same
zero-mean stone detail. The stone shader uses the reciprocal lattice of
the staggered rows and tapers each retained harmonic to zero at a half
cycle per pixel. The complete detail fades out between 0.15 and 0.35
stone pitches per pixel, which also removes the low-frequency residual
rows in a foreshortened view. The island variants use the same filter with
their existing pitches and a rounded stone profile. Diagonal inlays use
the screen axes rotated into the pattern frame. The terrain, roads and
areas keep their existing buffers and tile format.

### Pattern scale

The renderer retains the previous procedural dimensions. A wave crest
repeats every 10.00 m across the square, with 1.674 m crest-to-mean
amplitude (3.348 m peak to trough). Black-to-black bands repeat every
4.65 m along the square, with 47% dark coverage. The scale test verifies
these dimensions in the procedural shader model. The Lisbon report and
field study show the wave form and the 2001 restoration, but give no
dimensioned wave measurements. The available aerial references could not
be sampled at pixel level from this session, so these values remain
unverified against the physical pavement. [Municipal report, fig. 7](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=19) ·
[Field study, fig. 2D](https://pmc.ncbi.nlm.nih.gov/articles/PMC9420186/#Fig2) ·
[Overhead reference](https://www.locationscout.net/portugal/49350-praca-dom-pedro-iv)

### Interfaces and verification

```js
ROSSIO_WAVE // { wavelength, bandPeriod, amplitude, duty }, dimensions in metres
rossioBandCoverage(x, y, dx, dy) // dark coverage in [0, 1]
pavingCubeDetail(x, y, pixelX, pixelY) // luminance deviation, inputs in stone pitches
patchIslandPaving(material, player) // returns the same material
```

`rossioBandCoverage` takes across-square and along-square metres, and
`dx` and `dy` are two-component derivatives in that frame. Run the tests on
Node 24 with the following commands.

```powershell
node --test --test-concurrency=1 'test/ground/paving-*.test.js'
node --test --test-name-pattern 'meet the 30 ms dense L0 budget' test/ground/index.js
node --test --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

The 21 paving tests passed. The 1280 × 720, 67° FOV Rossio fixture projects
the v7 control onto a plane at 10 m above sea level. The camera is at 40 m,
yaw 0, pitch −0.90. Of 469,763 samples in the central square, 4.66% had
intermediate coverage, against 4.65% in an 8 × 8 supersampled reference.
Mean absolute coverage error was 0.00036. The smallest stone footprint
was 0.739 pitches/pixel. The stone-detail response was zero there and over
the rest of the sampled square. In the same plane model at 20 m and pitch
−0.35, 0.72% of the sampled pavement receives any stone detail. The
eye-height control at 11.6 m and pitch −0.60 receives stone detail in
68.85% of its sampled pavement. A separate close-range Fourier projection
checks that the undersampled third harmonic disappears while the first
harmonic and the stone joints remain visible.

Native ANGLE linked both geographic and standalone material hooks composed
with the W83 street-light patch. The offscreen RGBA8 draw also exercised
the three Funchal motifs, Ponta Delgada's diagonal inlay and the plain
paving at Praça do Comércio. The distant plain-commerce patch was uniform
in both revisions. The v7 mask and geometry tests cover those regional
selections and the removal of overlapping path ribbons.

### Ground build timing

The isolated dense L0 fixture returned 86,862 triangles and 2,843,101
mesh bytes on both revisions. Elapsed p95 over 35 warmed runs was
11.09 ms before and 12.34 ms after, against the 30 ms budget. The change
is in shader evaluation. These timings cover geometry only.

The isolated v7 waterfront test ran 360 geometry builds per control with
one test process. The comparison replaced only `paving.js` with its HEAD
version in the baseline process. Other Wave 13 workers were active.

| v7 control | Baseline CPU batch p95 | W100 CPU batch p95 | W100 elapsed p95 | Full-suite CPU batch p95 |
|---|---:|---:|---:|---:|
| Ribeira | 33.83 ms | 33.83 ms | 39.41 ms | 31.17 ms |
| Ribeira das Naus | 39.00 ms | 36.33 ms | 40.87 ms | 31.33 ms |
| Cais do Sodré | 28.67 ms | 28.67 ms | 30.50 ms | 26.00 ms |
| Gaia | 13.00 ms | 7.83 ms | 9.31 ms | 7.83 ms |
| Aveiro | 28.67 ms | 26.17 ms | 30.66 ms | 28.67 ms |

The 30 ms CPU fixture exceeded budget at Ribeira and Ribeira das Naus
with both shader revisions. The first W100 run reached 28.67 ms and 36.50 ms
at those sites. Those checks do not compile or run the modified shader.

The full Node run used 106 explicit entrypoints under `test/` and the
inline landmark tests under `client/`, with `--test-concurrency=2` to
avoid scanning the national bake directories. It reported 1,780 passes,
14 failures and two skips in 193.66 s. The dense L0 p95 was 18.49 ms.
The failures were outside the paving tests. Ten came from the Pinhão
and Alqueva water checks, discovered both directly and by the ground
index. One came from the Régua v7 reach order. The waterfront timing
failures in the table also mark their parent test as failed.

### Integration requests

Replay at `/?manual=1`, High quality, 1280 × 720 at DPR 1, 67° FOV,
Clear Nortada, 21 June 2026 at 12:00 local time. Use
`await __game.teleport(lat, lon, { exact: true })`, set
`__game.player.{mode, h, yaw, pitch}` and advance with
`__game.step(1, 1 / 30)` until L0 is visible. Heights are metres above sea
level and angular values are radians. The isolated browser preflight reported
`Win32_Process: Access denied`. These integrated views are pending.

| Site | Latitude, longitude | Mode | `h` | `yaw` | `pitch` |
|---|---|---|---:|---:|---:|
| Rossio overview | `38.7139, -9.1394` | fly | 40 | 0 | −0.90 |
| Rossio lower view | `38.7139, -9.1394` | fly | 20 | 0 | −0.35 |
| Rossio eye height | `38.7139, -9.1394` | walk | 11.6 | 0 | −0.60 |
| Funchal, Avenida Arriaga | `32.6475710, -16.9103354` | fly | 32 | −1.21 | −0.70 |
| Funchal, Adro da Sé | `32.6482129, -16.9083431` | fly | 36 | 0.50 | −0.95 |
| Funchal, Largo da Restauração | `32.6475352, -16.9099730` | fly | 32 | −0.90 | −0.95 |
| Ponta Delgada, Portas da Cidade | `37.73926, -25.66824` | fly | 18 | 0.63 | −0.65 |
| Praça do Comércio | `38.70775, -9.13660` | fly | 70 | 3.14 | −1.05 |

### Enum requests

None.

## Wave 14 (W107)

The Wave 13 cut-off attenuated even the lowest cube frequencies by
0.35 pitches/pixel. At the 20 m Rossio camera that left little measurable
joint contrast. Mainland calçada now retains the existing 62.5 mm
staggered lattice with stronger linear-light contrast, and a smooth phase
variation gives close joints slight offsets and irregular widths. The
phase perturbation has a 512 m repeat in both directions. Each harmonic
still uses the projected pixel footprint and vanishes by half a cycle per
pixel. The filter accounts for the maximum slope added by the perturbation.
Cube contrast fades out between 0.27 and 0.50 pitches/pixel. Both pigments
receive the same detail, and the Mar Largo wave coverage filter and island
pebble profile retain their existing settings.

```js
pavingCubeDetail(x, y, pixelX, pixelY) // luminance deviation, axis-aligned footprints
pavingProjectedCubeDetail(x, y, dx, dy) // luminance deviation, two derivative vectors
```

Both functions take coordinates and footprints in stone pitches. The
projected form takes two-element vectors for the two screen axes. The
existing renderer consumes the change through `CALCADA_GLSL` and
`patchIslandPaving(material, player)`.

### Verification

The 1280 × 720, 67° FOV Rossio fixture at 20 m ASL and pitch −0.35 samples
21,892 pavement points within 15 m horizontally. Joint detail increased
from 0.00001251 to 0.00251912 linear-light RMS in the same fixture.
Its new range was −0.01686 to 0.00709.
The 40 m, pitch −0.90 fixture returned zero stone detail. Its 469,763
samples retained a mean wave-coverage error of 0.00036 and 4.66% edge
pixels compared with 4.65% in the supersampled reference. Tests also cover
close-range variation, matching contrast in both pigments, harmonic
attenuation, and the repeat at a 512 m seam with the warp active.

Standalone and geographic calçada, the latter composed with the street
lighting hook, compiled and linked in GLES 3 fixtures on ANGLE/D3D11
(RTX 5080). These checks cover shader linking and CPU reference values.
The integrated visual appearance and GPU frame time remain to be checked.

The isolated dense L0 geometry p95 was 11.46 ms before and 15.28 ms
after. Both runs emitted 86,862 triangles and 2,843,101 mesh bytes. The
serial Ground suite measured 10.72 ms, and the parallel full suite
measured 21.15 ms. The serial Ground suite reported 102 passes and two
instances of the W104 water declaration check failing. The full suite
passed those water checks.

The waterfront budgets varied by run. Each suite used 360 builds per
control and reports the median of three CPU batch p95 values. The paired
check alternated the HEAD and W107 paving versions for 72 builds each,
with 12 six-build CPU samples per version. At every site, a deep equality
comparison confirmed identical terrain, road and area mesh buffers.

| v7 waterfront control | Serial Ground | Standalone waterfront | Full suite | Paired HEAD → W107 |
|---|---:|---:|---:|---:|
| Ribeira | 28.67 ms | 34.00 ms | 39.17 ms | 36.50 → 33.83 ms |
| Ribeira das Naus | 28.67 ms | 39.17 ms | 41.67 ms | 36.50 → 36.50 ms |
| Cais do Sodré | 26.00 ms | 31.33 ms | 31.33 ms | 28.67 → 31.17 ms |
| Gaia | 7.83 ms | 10.33 ms | 10.50 ms | 7.83 → 7.83 ms |
| Aveiro | 23.50 ms | 33.67 ms | 31.33 ms | 26.00 → 23.50 ms |

These timings cover geometry. The standalone and parallel runs crossed
30 ms on the same four controls.

### Integration requests

Replay the three Rossio entries in `tools/qa/cameras/wave14-W107.json` on
v8 at High, with 1280 × 720 at DPR 1 and Clear Nortada on 21 June 2026.
Check that the 20 m and eye-height views show joints in both pigments,
and inspect the 40 m view for stipple or moiré in the Mar Largo waves.

### Enum requests

None.

## Wave 15 (W111)

Mainland calçada uses irregular square faces at a nominal 6.25 cm pitch.
A continuous two-axis warp varies spacing and orientation. Per-stone
variation changes joint width and face tone. The fragment shader integrates
the projected pixel footprint across any adjacent stones it intersects,
including staggered rows. A conservative footprint allowance accounts for
the local warp, and detail fades by 0.5 projected pitches/pixel. Limestone
uses a higher linear contrast gain than basalt. The cube field fades into
W100's filtered Mar Largo bands. Madeira and the Azores use the periodic
pebble path.

The shader keeps the compact stream's tile-local precision and supplies a
separate tile offset for the cube field. The offset uses the same turned
frame used by the fragment. It makes a stone where two tiles meet sample
the same phase and seed, including across a floating-origin rebase.

```js
pavingCubeDetail(x, y, pixelX, pixelY) // Linear-light mainland luminance deviation
pavingProjectedCubeDetail(x, y, dx, dy) // Same, using two screen-axis derivative vectors
patchIslandPaving(material, player) // Returns the same material with geographic coordinates
```

Positions and footprints in the CPU detail functions use stone pitches.

### Verification

The same 65,536-sample plan-view fixture was evaluated with the Wave 14
and Wave 15 CPU shader references. It measured projections onto the first
seven staggered-lattice frequencies and their turned counterparts. The
strongest lattice component fell from 0.785 to 0.062 times total detail RMS.

The 1280 × 720, 67° FOV perspective fixture uses Rossio's 9.79 m ground
plane and the brief's three cameras. It measures the maximum second
difference of the linear luminance averaged across each sampled screen
row. Each camera contributes 151,200 samples. The fixture evaluates only
cube pigment, with terrain material, lights and shadow maps absent.

| Camera ASL | Paving detail RMS before → after | Largest row second difference before → after |
|---|---:|---:|
| 11.6 m | 0.02189 → 0.02945 | 0.04691 → 0.01219 |
| 14 m | 0.02143 → 0.02588 | 0.05021 → 0.00733 |
| 20 m | 0.00507 → 0.00514 | 0.02550 → 0.00120 |

A native ANGLE/D3D11 draw on an RTX 5080 confirmed the paving contribution
with the actual GLSL and no terrain material or shadow maps. The same
three cameras' row metrics were 0.04742 → 0.00809, 0.05015 → 0.00730, and
0.02615 → 0.00135. The old world-aligned rows put coherent contrast across
the screen. The full scene still needs a shadow-map ablation to determine
whether any separate effect contributes. At 40 m the stone detail is
zero and the wave filter has a mean absolute coverage error of
0.00036 against 8 × 8 supersampling. ANGLE also linked the standalone and
geographic shaders, the latter with the W83 street-light hook.

The isolated dense L0 p95 was 10.55 ms at baseline and 26.45 ms with W111
under varying machine load, against a 30 ms limit. The serial Ground
suite measured 12.46 ms and the full suite measured 19.51 ms. All runs
emitted 86,862 triangles and 2,843,101 mesh bytes.

Root test discovery was stopped after more than two minutes without test
output. The explicit repository suite enumerated all `test/` JavaScript
entry points and the two inline landmark files with concurrency 2. It
reported 1,867 passes, two skips for missing raw Copernicus TIFFs and five
failure entries in 244.35 s. Four v7 waterfront CPU p95 controls exceeded
30 ms in that run, causing their parent assertion to fail as well.

The isolated waterfront file then passed all 18 tests in 38.61 s.

| v7 waterfront control | Isolated CPU p95 | Serial Ground CPU p95 | Full-suite CPU p95 |
|---|---:|---:|---:|
| Ribeira | 28.67 ms | 26.17 ms | 39.17 ms |
| Ribeira das Naus | 28.67 ms | 28.67 ms | 46.83 ms |
| Cais do Sodré | 23.50 ms | 23.33 ms | 36.50 ms |
| Gaia | 7.83 ms | 7.83 ms | 10.50 ms |
| Aveiro | 23.50 ms | 20.83 ms | 36.50 ms |

```powershell
node --test test/ground/waterfront.test.js
node --test --test-concurrency=2 'test/**/*.{js,mjs,cjs}' 'client/landmarks/lisboa/wave7-registry.test.mjs' 'client/landmarks/sul/wave7.test.js'
```

### Integration requests

Capture the three Rossio entries in `tools/qa/cameras/wave15-W111.json` on
v8 at High, 1280 × 720, DPR 1, Clear Nortada, on 21 June 2026. Compare the
resolved camera with and without the Render shadow pass. In the manual
session, the following forces off both the cascade and stock sun shadows
for the comparison. Reload the page after the comparison.

```js
const { RenderPipeline } = await import('/render/pipeline.js');
const renderWithShadows = RenderPipeline.prototype.render;
RenderPipeline.prototype.render = function (...args) {
  this.setPass('shadows', false);
  return renderWithShadows.apply(this, args);
};
for (let frame = 0; frame < 16; frame++) __game.step(1, 0);
```

If the remaining lines disappear in the shadow-off comparison, the Render
owner can inspect `w13SunVisibility` and the cascade fades. If they persist,
isolate `gnd.calcada` and `gnd.terrain` at the same pose before assigning a
second cause. The manual browser shadow comparison was unavailable in the
worker sandbox.

### Enum requests

None.

## Wave 16 (W116)

Mainland paving uses competing independently displaced, turned stones
with a rounded-square distance. The field keeps a nominal 6.25 cm pitch
and varies the position, orientation, size and face tone. The joints follow
the boundaries between the nearest two stones. The shader estimates joint
coverage over the projected pixel footprint and blends the face tones
near a boundary. The geographic tile phase is flat-interpolated and the
fractional stone position stays in local coordinates. Mar Largo and the
island motifs still use their regional parameters.

Named calçada squares can overlap unnamed pedestrian plaza relations
and mapped footways. Ground now gives their draped surfaces a stable
depth order. Named plazas are 47 mm above the terrain, unnamed plazas
35 mm and footway polygons 21 mm. The footprints stay in the mesh,
including any parts extending beyond the named plaza. Both synthetic
polygons and the real v8 Rossio tile exercise this priority. In the
Rossio camera footprint, 420 sampled positions lie on both plaza
surfaces. The named surface is 12.00 mm higher across the sample.

### Verification

The plan-view test samples 65,536 points. In the east and north axes
it sweeps 0.625–1.875 cycles per pitch and tests the turned axes and the
former staggered lattice harmonics. The highest amplitude relative to
detail RMS drops from 0.024 to 0.014 east–west and 0.044 to 0.036
north–south. Across all tested modes the maximum is 0.062 to 0.058.
A separate 2,500-stone area sample at eight samples per pitch per axis
gave a 6.30 cm median equivalent width, 5.12 and 7.37 cm at the fifth
and 95th percentiles, and 84.5% between 5 and 7 cm. Width is the square
root of the assigned plan area, including its half-joints.

An ANGLE/D3D11 draw on the RTX 5080 used a 9.79 m ASL plane, 1280 × 720,
67° vertical FOV and 151,200 pixels per view. The isolated paving term
contains only stone detail. The flat terrain material control holds the
base albedo constant and evaluates Ground's two grain terms. No shadow
map is bound in either fixture. Results are peak second differences in
row-mean linear luminance.

| Camera ASL | Paving only before | Paving only after | Terrain grain only | Flat control |
|---|---:|---:|---:|---:|
| 11.6 m | 0.00862 | 0.00535 | 0.00206 | 0.00000 |
| 14 m | 0.00866 | 0.00350 | 0.00082 | 0.00000 |
| 20 m | 0.00135 | 0.00135 | 0.00259 | 0.00000 |

The depth-only replay uses the actual v8 Rossio plaza and relation
triangles in `0/0/-171/-206`, a 24-bit depth buffer, the game camera
near and far planes, and Ground's polygon offset. Before the fix, the
generic relation wins at different pixels when draw order is reversed,
even with the material layers and shadows off. After the fix, the
named plaza wins in both orders across all 460,800 overlapping
lower-screen pixels at each pose.

| Camera ASL | Generic depth wins before, original order | Before, reversed | After, either order |
|---|---:|---:|---:|
| 11.6 m | 444,037 | 70 | 0 |
| 14 m | 447,726 | 14,350 | 0 |

The Node perspective test also measures the paving-only peak row
metric at 11.6, 14 and 20 m ASL. Those values change from 0.01219 to
0.00519, 0.00733 to 0.00489 and 0.00120 to 0.00056 respectively.
The overview preserves the 0.00036 mean coverage error against
supersampling and fades the unresolved stone detail to zero. ANGLE
linked the standalone material and the geographic variant with the
street-light shader. Ground and waterfront timings are in
[NOTES.md](NOTES.md#wave-16-w116).

```powershell
node --test --test-concurrency=1 'test/ground/paving-*.test.js'
```

### Integration requests

Replay both Rossio entries in
[the Wave 16 camera file](../../tools/qa/cameras/wave16-W116.json)
on v8 at High, 1280 × 720, DPR 1, Clear Nortada, 21 June 2026 at
12:00. The paving-only and depth-only replays isolate two causes
independently of shadows. The integrated shadow ablation and any
remaining post-processing contribution are unverified because the
isolated browser preflight could not read `Win32_Process`.

Use the following in the host's manual browser session to compare
the same streamed pose with the sun shadows off, a flat terrain
material, and each ground layer in isolation. Reload to restore the
original Render pipeline.

```js
const { RenderPipeline } = await import('/render/pipeline.js');
const render = RenderPipeline.prototype.render;
let lastMode, flatGround;
window.rossioPass = 'full';
RenderPipeline.prototype.render = function (...args) {
  const mode = window.rossioPass;
  const { scene, THREE } = this.ctx;
  if (mode !== lastMode) {
    this.setPass('shadows', mode === 'full');
    this.resetHistory();
    lastMode = mode;
  }
  const hidden = [], replaced = [];
  scene.traverseVisible(object => {
    if (!object.isMesh) return;
    const key = object.userData.meshKey;
    if ((mode === 'paving-only' && key !== 'gnd.calcada') ||
        (mode === 'terrain-only' && key !== 'gnd.terrain')) {
      hidden.push(object);
      object.visible = false;
    } else if (mode === 'flat-terrain' && key === 'gnd.terrain') {
      flatGround ??= new THREE.MeshBasicMaterial({ color: 0x9b9183 });
      replaced.push([object, object.material]);
      object.material = flatGround;
    }
  });
  try { return render.apply(this, args); }
  finally {
    for (const object of hidden) object.visible = true;
    for (const [object, material] of replaced) object.material = material;
  }
};
// Repeat after choosing full, no-shadows, flat-terrain, terrain-only or paving-only.
for (let frame = 0; frame < 16; frame++) __game.step(1, 0);
```

### Enum requests

None.

## Wave 30 (W220)

### Praça do Comércio

- The 2009–2010 central plate uses decoloured bituminous paving with lioz
  chip aggregate to evoke the old terreiro. Intersecting diagonals are
  **lighter** lioz limestone. The built aerial shows the diagonals inside
  a rectangular frame. The warm buff field and pale limestone swatches
  in the shader are ≈ render values. [Design account and Sara Constança
  aerial, Luís Bruno Soares and Pedro Trindade Ferreira](https://portusonline.org/pt/reabilitacao-do-espaco-publico-na-frente-ribeirinha-da-baixa-pombalina-terreiro-do-paco-e-cais-do-sodre-corpo-santo/)
  · [DGT photograph of the completed square, p. 6](https://cnt.dgterritorio.gov.pt/sites/default/files/documentos/Reunioes/4_ReuniaoExtraordinaria/Preparacao/V03_SQ_ProgAcao_RelPNPOT_09Mar2018.pdf#page=6)
- The architects derived the lines from the geometry of the Pombaline
  fronts. The shader uses ≈ 18 m perpendicular spacing and ≈ 0.42 m
  line width, with the direction and central plate aligned to the local
  OSM outlines. The individual inlay dimensions are estimates.
  The municipal survey's 131 × 138 m measurement describes
  the pre-renovation plate. [Architects' plan and project photographs](https://bsa.com.pt/wp-content/uploads/BrunoSoaresArqs_Portefolio.pdf#page=64)
  · [CML pre-renovation survey, p. 13](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=13)
- The plate was lowered to give the statue more prominence and improve
  drainage. The published photograph shows its stepped stone base within
  a circular enclosure. The inlay is centred on the OSM plinth
  (way 663318739), and a pale apron of ≈ 8.5 m radius blends into the
  existing monument. The wider walks along the arcades sit beyond the
  plate's diagonal field and use an ≈ pale stone colour.
  [Architects' design account](https://portusonline.org/pt/reabilitacao-do-espaco-publico-na-frente-ribeirinha-da-baixa-pombalina-terreiro-do-paco-e-cais-do-sodre-corpo-santo/)
  · [Architects' project photographs, p. 65](https://bsa.com.pt/wp-content/uploads/BrunoSoaresArqs_Portefolio.pdf#page=65)
- At Cais das Colunas the project marks the main axis in the paving and
  with steps. The renderer marks the axis on the approach with an ≈ 6 m
  pale strip, ending at the quay. The quay itself uses the pale apron tone
  and its baked footprint. The grain, markings and apron are shader
  treatments. [Architects' design account](https://portusonline.org/pt/reabilitacao-do-espaco-publico-na-frente-ribeirinha-da-baixa-pombalina-terreiro-do-paco-e-cais-do-sodre-corpo-santo/)
  · [CML, Cais das Colunas](https://www.youtube.com/watch?v=kHVCKzEtv-0)

The site control matches OSM way 677181958, its paved surround relation
9423812, the northern footway apron 902191547 and Cais das Colunas way
189781497. Normalised names include Praça do Comércio, Terreiro do Paço
and Cais das Colunas. The whole square shares one metric frame and behaves
the same after an origin rebase. `comercioLiozCoverage(x, y, dx, dy)` is
the CPU reference for the two inlay families, with square-frame metre
coordinates and screen-axis derivative vectors. Each family's resolved
contrast fades with `pavingVisibility` and is zero by 0.5 cycles per pixel.

A flat-plane projection with a level eye at 1.7 m, 1280 × 720 and a 67°
vertical FOV sampled 5,184 phases at each distance. Peak-to-peak lioz
coverage was 1.000 at 1, 3 and 10 m, 0.821 at 30 m, 0.275 at 60 m and
zero at 120 and 300 m. The two unresolved views converged to 0.04612 mean
coverage. This is a material calculation with projected derivatives.
The capture poses in [NOTES.md](NOTES.md#wave-30-w220) cover the visible
ground, depth order and lighting in the game.

Large unmatched Lisbon areas now use a pale field. Plaza outlines supply
a subdued inset border via the existing `aPavingEdges` attribute. Negative
first components encode `-1 - distanceInMetres` from the true outer edge.
The distance calculation skips tile clipping edges. Interpolation can
round or narrow the border at irregular corners. The border width and
inset are ≈ default artistic values. The previous generic style byte
and its legacy `WAVES` alias both resolve to `PLAIN`. [CML Baixa public-space
survey, paving section](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf).

### Five largest named squares with a fallback motif

| Square | Treatment and evidence |
|---|---|
| Praça do Comércio | A dedicated lioz control based on the 2010 project described above. |
| Praça Afonso de Albuquerque | A plain control for the hardscape based on the municipal inventory's light paths around the planted garden and statue. The broad OSM square includes planted surfaces, so its area is larger than its paving. [CML garden inventory](https://www.lisboa.pt/fileadmin/informacao/publicacoes/ambiente/arvoredo_jardins_parques_publicos_lisboa.pdf#page=175) |
| Praça Marquês de Pombal | Plain base for the pedestrian surface around the circular road and planted monument island. The road and planting are distinct treatments in the municipal plan. [CML park paving plan](https://www.lisboa.pt/fileadmin/atualidade/noticias/user_upload/Projeto_de_reabilitacao_dos_pavimentos_e_sistemas_de_drenagem.pdf#page=1) |
| Praça de Gonçalves Zarco | A plain control for the calçada fragments beside the roundabout and planting in the municipal plan. Granite sett fragments use their regional material. [Porto municipal plan](https://www.cm-porto.pt/files/uploads/cms/cmp/128/files/1245/plantas-venda-permanente.pdf#page=72) |
| Praça Duque de Saldanha | Plain pale base where the CML plan calls for small white limestone setts. The plan also specifies distinct artistic, asphalt, granite, concrete and planted areas. The broad fallback is ≈ for these. [CML execution plan](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/uma_praca_cada_bairro/eixo_central/Eixo_central_planta_geral.pdf#page=1) |

Two over-2,000 m² surfaces in the broad audit rank among the largest but
are recorded for a different use. Coimbra's Feira dos 7 e 23 is a market
ground with 1.5 ha of permeable asphalt and 1.9 ha of granular base.
The anonymous Parque Eduardo VII relation contains promenade paving with
artistic geometric side bands, identified in the municipal plan. The
Lisbon default approximates a bordered field. The detailed park pattern
and market surfacing are outside the square controls.
[Coimbra works record, p. 11](https://www.cm-coimbra.pt/wp-content/uploads/2022/03/0221.pdf#page=11)
· [CML Parque Eduardo VII paving plan](https://www.lisboa.pt/fileadmin/atualidade/noticias/user_upload/Projeto_de_reabilitacao_dos_pavimentos_e_sistemas_de_drenagem.pdf#page=1)

### Audit of large fallback surfaces

Source is the local OSM features-v4 extraction and the v10 L0 bake.
Membership uses the mean of the source outer-ring vertices inside the
CAOP 2025 municipal boundaries. Areas are unclipped projected outer-ring
areas less holes, rounded to the closest square metre. Deduplication
is by signed OSM ID (negative IDs are relations). The table includes
every `PLAZA` and `FOOTWAY_AREA` over 2,000 m² with a large-area
fallback on at least one baked fragment. A dash means the source has
no OSM name. Multiple entries in one motif column indicate different
fragments. “Base” is the unornamented regional calçada. “Sett” is the
granite material when it bypasses calçada selection. These are mesh style
IDs before the existing geographic overlays for named sites.

#### Lisboa (159)

| OSM name | ID | Area (m²) | Old | New |
|---|---:|---:|---|---|
| Praça do Comércio | 677181958 | 35207 | Waves | Com²rcio |
| Praça Afonso de Albuquerque | -15475187 | 31559 | Diagonal | Plain |
| Praça Marquês de Pombal | 1340657687 | 31029 | Waves | Plain |
| ≈ Parque Eduardo VII walks | -9226142 | 28912 | Waves | Plain |
| — | -14959340 | 21849 | Diagonal | Diagonal |
| Doca da Marinha | -12629913 | 18574 | Waves | Plain |
| — | -9729164 | 18197 | Base / Diagonal | Base / Diagonal |
| — | 975228399 | 17569 | Diagonal | Diagonal |
| — | 483195572 | 16747 | Diagonal | Diagonal |
| — | 1551489356 | 15501 | Diagonal | Diagonal |
| Praça Duque de Saldanha | 1307597954 | 15462 | Waves | Plain |
| Feira das Galinheiras | 666572104 | 14704 | Diagonal | Diagonal |
| Praça do Império | -9396505 | 14503 | Diagonal | Diagonal |
| Praça Marechal Humberto Delgado | -15505086 | 14464 | Diagonal | Diagonal |
| Praça Francisco Sá Carneiro | 1338534281 | 12321 | Diagonal | Diagonal |
| — | -9227890 | 11992 | Diagonal | Diagonal |
| Praça da Figueira | 1301226315 | 11882 | Waves | Plain |
| Praça Verde | 477069884 | 11434 | Diagonal | Diagonal |
| — | -11255158 | 11296 | Diagonal | Diagonal |
| — | -13373522 | 11163 | Waves | Plain |
| — | -13253205 | 11141 | Diagonal | Diagonal |
| — | -13447777 | 10748 | Diagonal | Diagonal |
| — | 1046916449 | 10689 | Base / Waves | Base / Plain |
| — | 868522309 | 10488 | Diagonal | Diagonal |
| Largo do Rato | 96894781 | 10485 | Waves | Plain |
| — | -13373534 | 10460 | Base / Waves | Base / Plain |
| Rossio dos Olivais | -19168059 | 10389 | Diagonal | Diagonal |
| Largo José Saramago | 871761384 | 10359 | Waves | Plain |
| — | -13989849 | 10298 | Base / Waves | Base / Plain |
| Campo das Cebolas | 871761385 | 9580 | Waves | Plain |
| Praça do Tejo | 838267035 | 9503 | Diagonal | Diagonal |
| — | -13363393 | 9433 | Base / Diagonal | Base / Diagonal |
| Praça Martim Moniz | -9218832 | 9167 | Waves | Plain |
| — | -14942496 | 8868 | Diagonal | Diagonal |
| — | -11318322 | 8866 | Diagonal | Diagonal |
| — | -8698121 | 8799 | Base / Diagonal | Base / Diagonal |
| — | -16093194 | 8558 | Diagonal | Diagonal |
| — | -8690406 | 8425 | Base / Diagonal / Waves | Base / Diagonal / Plain |
| Terreiro das Missas | 418053203 | 8259 | Diagonal | Diagonal |
| Praça da Alegria | 1191839852 | 7957 | Waves | Plain |
| Praça João do Rio | 1218324014 | 7865 | Diagonal | Diagonal |
| Largo da Igreja de Santo Condestável | -6938108 | 7353 | Diagonal | Diagonal |
| Praça dos Congressos | 854901470 | 7180 | Diagonal | Diagonal |
| — | 676890668 | 7127 | Diagonal | Diagonal |
| — | -14058783 | 7049 | Diagonal | Diagonal |
| Passeio Marítimo de Algés | 972053465 | 7031 | Diagonal | Diagonal |
| Rotunda Nelson Mandela | 607929702 | 6814 | Diagonal | Diagonal |
| — | -9423417 | 6676 | Waves | Plain |
| — | -8689581 | 6637 | Diagonal | Diagonal |
| Largo São João Baptista | 670271383 | 6455 | Diagonal | Diagonal |
| — | -21280608 | 6431 | Waves | Plain |
| — | 190012574 | 6287 | Diagonal | Diagonal |
| Praça do Oriente | -13605986 | 6274 | Diagonal | Diagonal |
| ≈ Rossio overlap | -9218818 | 6046 | Base / Waves | Base / Plain |
| — | -13817023 | 5691 | Diagonal | Diagonal |
| Porta do Mar | -18619694 | 5646 | Diagonal | Diagonal |
| Praça da Armada | 1356630061 | 5628 | Diagonal | Diagonal |
| — | -17467320 | 5525 | Waves | Plain |
| Parada | 390226273 | 5360 | Base / Diagonal | Base / Diagonal |
| — | -9423333 | 5360 | Base / Waves | Base / Plain |
| — | -11707639 | 5207 | Waves | Plain |
| Praça Pasteur | 1424894159 | 5191 | Diagonal | Diagonal |
| — | 1415160521 | 5154 | Waves | Plain |
| — Com²rcio north apron (footway) | 902191547 | 5146 | Waves | Com²rcio |
| — | -9397827 | 4784 | Diagonal | Diagonal |
| Largo dos Caminhos de Ferro | 1484415733 | 4753 | Waves | Plain |
| Alameda do Beato | 1485515587 | 4650 | Diagonal | Diagonal |
| — | -13218832 | 4633 | Waves | Plain |
| Praça Pedonal da Alameda da Universidade | 256075336 | 4546 | Diagonal | Diagonal |
| Largo do Corpo Santo | 669148883 | 4420 | Waves | Plain |
| — | -9644822 | 4411 | Waves | Plain |
| — | 676424522 | 4314 | Diagonal | Diagonal |
| Cais das Pombas | 678971122 | 4245 | Waves | Plain |
| — | -21262392 | 4243 | Diagonal | Diagonal |
| — | -20801074 | 4225 | Waves | Plain |
| — | 336762857 | 4219 | Diagonal | Diagonal |
| — (footway) | 689518949 | 4213 | Base / Waves | Base / Plain |
| — | 834035565 | 4124 | Base / Diagonal | Base / Diagonal |
| Praça Dom Luís I | -13366952 | 4111 | Waves | Plain |
| — | 403828546 | 3942 | Diagonal | Diagonal |
| Praça Poente | -14251896 | 3936 | Diagonal | Diagonal |
| — | 1063288848 | 3911 | Diagonal | Diagonal |
| — | -19606894 | 3888 | Diagonal | Diagonal |
| — (footway) | 238112953 | 3878 | Waves | Plain |
| — Com²rcio centre surround | -9423812 | 3817 | Waves | Com²rcio |
| — (footway) | 425892637 | 3768 | Diagonal | Diagonal |
| Largo dos Arautos | 828303088 | 3661 | Diagonal | Diagonal |
| — | 1576319152 | 3636 | Diagonal | Diagonal |
| — | -19690140 | 3604 | Diagonal | Diagonal |
| — | -13218831 | 3496 | Waves | Plain |
| — | -15094556 | 3453 | Diagonal | Diagonal |
| — | -16119003 | 3387 | Base / Diagonal | Base / Diagonal |
| Praça António Sardinha | 1309011018 | 3286 | Waves | Plain |
| — | 244600204 | 3279 | Base / Waves | Base / Plain |
| — | 398408582 | 3279 | Diagonal | Diagonal |
| — | -1480980 | 3203 | Waves | Plain |
| — | 818783003 | 3137 | Diagonal | Diagonal |
| — | -9493522 | 3134 | Waves | Plain |
| Largo do Intendente Pina Manique | 1313490070 | 3131 | Waves | Plain |
| — | 454510968 | 3046 | Diagonal | Diagonal |
| — | -9218956 | 3016 | Waves | Plain |
| Largo do Calvário | 1483980709 | 3003 | Diagonal | Diagonal |
| Praceta da Quinta de São João Baptista | 846726018 | 2998 | Base / Diagonal | Base / Diagonal |
| Largo de São Paulo | 1157005346 | 2996 | Waves | Plain |
| — | 504960263 | 2976 | Base / Diagonal | Base / Diagonal |
| — | -18664173 | 2959 | Base / Diagonal | Base / Diagonal |
| Largo Trindade Coelho | 1484421330 | 2865 | Waves | Plain |
| — | 585490009 | 2827 | Diagonal | Diagonal |
| — | -19360104 | 2822 | Waves | Plain |
| — | -13447499 | 2820 | Waves | Plain |
| — (footway) | 1558879461 | 2811 | Waves | Plain |
| — | 238112954 | 2807 | Base / Waves | Base / Plain |
| — | 1547142288 | 2780 | Base / Waves | Base / Plain |
| — | -9396947 | 2745 | Diagonal | Diagonal |
| Praça Dom João da Câmara | 762688191 | 2713 | Waves | Plain |
| — | 483073096 | 2679 | Diagonal | Diagonal |
| Praça Europa | -9423465 | 2639 | Waves | Plain |
| — | 241361908 | 2636 | Diagonal | Diagonal |
| Largo Vitorino Damásio | 723914584 | 2571 | Waves | Plain |
| — (footway) | 1313010130 | 2556 | Base / Diagonal / Waves | Base / Diagonal / Plain |
| — | 1449636502 | 2507 | Diagonal | Diagonal |
| Largo do Barão de Quintela | 1545879683 | 2505 | Waves | Plain |
| Largo José Veiga Simão | 918814544 | 2449 | Diagonal | Diagonal |
| Largo do Paço | 416644447 | 2442 | Base / Diagonal | Base / Diagonal |
| — | 247938424 | 2431 | Base / Diagonal | Base / Diagonal |
| — (footway) | -5323680 | 2429 | Base / Diagonal | Base / Diagonal |
| Terreiro dos Corvos | 440542962 | 2420 | Diagonal | Diagonal |
| Largo do Carmo | 1356630058 | 2388 | Waves | Plain |
| — (footway) | -12254055 | 2365 | Waves | Plain |
| — | 521282599 | 2359 | Diagonal | Diagonal |
| Largo de São Domingos | 97681740 | 2332 | Waves | Plain |
| — | -13373622 | 2326 | Waves | Plain |
| — | -13253207 | 2313 | Diagonal | Diagonal |
| Praça do Município | 96771431 | 2312 | Waves | Plain |
| — | 454124044 | 2299 | Base / Waves | Base / Plain |
| — | 509554486 | 2294 | Diagonal | Diagonal |
| Praça Garcia de Orta | 186912217 | 2294 | Base / Diagonal | Base / Diagonal |
| — | 821982267 | 2289 | Base / Diagonal | Base / Diagonal |
| — | 504969397 | 2284 | Diagonal | Diagonal |
| — (footway) | 1308351007 | 2269 | Diagonal | Diagonal |
| Largo Machado de Assis | 610557757 | 2265 | Diagonal | Diagonal |
| — (footway) | 694602937 | 2261 | Waves | Plain |
| — | 149067518 | 2240 | Diagonal | Diagonal |
| — | -10700150 | 2233 | Waves | Plain |
| — (footway) | 741783515 | 2201 | Diagonal | Diagonal |
| — (footway) | 697653321 | 2183 | Waves | Plain |
| — | -14606286 | 2182 | Base / Waves | Base / Plain |
| Praça Centenário | 1531681203 | 2173 | Diagonal | Diagonal |
| — (footway) | 384913477 | 2164 | Diagonal | Diagonal |
| — | 1582470773 | 2163 | Base / Diagonal | Base / Diagonal |
| — | 894679828 | 2149 | Waves | Plain |
| — | 238848335 | 2120 | Diagonal | Diagonal |
| — | 958031309 | 2110 | Diagonal | Diagonal |
| — | -12221575 | 2084 | Diagonal | Diagonal |
| Largo Willy Brandt | 636996471 | 2053 | Base / Diagonal | Base / Diagonal |
| — (footway) | -17545594 | 2046 | Diagonal | Diagonal |
| — | 530050322 | 2028 | Diagonal | Diagonal |
| — | -22213683 | 2024 | Diagonal | Diagonal |
| — | -14012744 | 2008 | Waves | Plain |

#### Porto (12)

| OSM name | ID | Area (m²) | Old | New |
|---|---:|---:|---|---|
| Praça de Gonçalves Zarco | 1488897967 | 28819 | Diagonal / Sett | Plain / Sett |
| — | 1138141783 | 6451 | Diagonal / Sett | Diagonal / Sett |
| Alameda das Fontaínhas | 617739682 | 5690 | Diagonal / Sett | Diagonal / Sett |
| — | 956022524 | 3762 | Base / Diagonal | Base / Diagonal |
| Largo do Padre Baltazar Guedes | 741999990 | 3708 | Diagonal | Diagonal |
| — | 713775065 | 3590 | Diagonal | Diagonal |
| — | 893013970 | 3376 | Diagonal | Diagonal |
| — | 955861016 | 3223 | Diagonal | Diagonal |
| — | 958160718 | 3130 | Diagonal | Diagonal |
| — | 956022538 | 2749 | Diagonal / Sett | Diagonal / Sett |
| — | 956022517 | 2558 | Diagonal | Diagonal |
| — | 478493163 | 2517 | Diagonal / Sett | Diagonal / Sett |

#### Coimbra (15)

| OSM name | ID | Area (m²) | Old | New |
|---|---:|---:|---|---|
| Feira dos 7 e 23 | 162065635 | 32327 | Diagonal | Diagonal |
| Pátio das Escolas | 201710790 | 5869 | Diagonal | Diagonal |
| Praça da República | 110695628 | 4566 | Diagonal | Diagonal |
| Largo da Feira dos Estudantes | 846765033 | 3772 | Diagonal | Diagonal |
| — | 60809414 | 2994 | Diagonal | Diagonal |
| — | 779012856 | 2749 | Diagonal | Diagonal |
| Largo da Portagem | 829380017 | 2562 | Diagonal | Diagonal |
| — | 15220338 | 2530 | Diagonal | Diagonal |
| Praça do Comércio | 101817837 | 2412 | Diagonal | Diagonal |
| — (footway) | 779012909 | 2399 | Diagonal | Diagonal |
| Terreiro da Erva | -11606023 | 2311 | Diagonal / Sett | Diagonal / Sett |
| Mercado do Calhabé | 967980675 | 2061 | Diagonal | Diagonal |
| — (footway) | 846765000 | 2026 | Diagonal | Diagonal |
| Praça da Porta Férrea | 112265806 | 2010 | Diagonal | Diagonal |
| Praça das Cortes de Coimbra | 691448619 | 2005 | Diagonal | Diagonal |
