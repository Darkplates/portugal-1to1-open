# Courtyard lawn tones

`node test/ground/town-frontage-angle.mjs --court-tones` renders the three
published poses at 960 x 540 in local ANGLE. Both frames of each pair use
the same High tile worker payload, Ground bitmap and material shader.
Only the new terrain pigment branch is disabled in the `-0` frames.
The static facades, roads and apron meshes write depth, appearing black
in these terrain colour captures. This is a comparable headless terrain
pass with scene occlusion, without the browser's final illumination,
material layers or instances.

| Camera | Visible terrain pixels | Changed RGB pixels | Mean absolute channel difference |
|---|---:|---:|---:|
| Bela Vista street | 160,997 | 0 | 0.000 |
| Bela Vista 150m | 127,771 | 85,137 | 4.837 |
| Tavira street | 138,752 | 7,558 | 0.290 |

In the 2,670-pixel foreground Bela Vista lawn crop (x 482–535, y 359–409,
depth over 60 m), P90–P10 luminance declined from 20.08 to 9.73 on the
8-bit scale, a 51.5% reduction. The seed strength tapers at the diagonal
tile seam in the foreground courtyard, which no longer produces a hard
change in colour phase. Geometry and depth use identical inputs in both
frames.

The per-ring seed, outward north-wall weight, continuity at tile limits
and unchanged legacy atlas bytes are covered by
`test/ground/urban-court-tones.test.js`. All 68 Ground JavaScript files
were run individually (462 passes, zero failures). The sampler budget
and ANGLE shader build passed. Dense and waterfront performance
benchmarks were excluded, so the existing 30 ms timing limit was not
reverified.
