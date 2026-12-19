# Graça paving and Lugarinho lawn

Run `node test/ground/town-frontage-angle.mjs --paving-lawn` for the
960 × 540 A/B. The High-quality tile worker supplies the terrain bitmap,
vertex data and static meshes. Native ANGLE runs the Ground material hooks
for terrain and the geographic calçada, with the same meshes in both
frames. Static occluders write only depth and appear black. These captures
isolate Ground from tree instances, game lighting and post-processing.

The Graça foreground hits the standard 1.60 m calçada sidewalk ribbon,
style 0, and a limestone kerb. The published camera is about 0.24 m above
the raised ribbon in the closest part of the frame. The old competing
cells were already in a centimetre-scale coordinate frame, but their
irregular polygons and the low viewing height made them read as slabs.
The new diagonal courses have a 6.25 cm nominal pitch, approximately
6.15 cm perpendicular to the joint after the axis transforms. High and
Ultra add curved courses, slight staggering and irregularity. The pale
arris is wider and the existing dark ribbon inlay remains visible.

For comparison, perpendicular 6.15 cm features at a 67° vertical FOV
and 1440 px height span about 13.4, 6.7 and 4.5 pixels at 5, 10 and 15 m.
At 25 m they span about 2.7 pixels before foreshortening. The shader's
projected footprint averages each joint independently, the range fade
starts at 15 m and the coherent joints are fully gone at 25 m. A filtered
mineral grain carries the ordinary stone colour past that point.

Lugarinho is the bottom-left review camera,
`porto-ramalde-facades-street` (R54). Its foreground matches mapped park
1548474824, the managed-lawn value in the Landscape mask. The previous
albedo and normal relief sampled minute grass detail, and Ground added a
second blade pattern. Both are replaced on managed lawn by the filtered
24 m and 2.8 m scales. The named R54 café view is from a different site
in Carvalhido and serves as a non-park control.

| Published pose | Ground measurement | Before | After |
|---|---|---:|---:|
| Graça street | Two-pixel high-frequency luma RMS at 5–15 m (22 common calçada pixels) | 9.92 | 5.47 |
| Lugarinho park | Two-pixel high-frequency luma RMS at 3–25 m (111,027 common lawn pixels) | 3.34 | 0.14 |
| Lugarinho park | Mean lawn luma on the same pixels | 128.85 | 131.76 |
| Carvalhido café | Managed-lawn pixels in the same range | 0 | 0 |

Luminance uses the 8-bit output scale. The residual compares each sample
with the mean of the pixels two columns either side, staying in the same
material and depth neighbourhood. It measures spatial noise, not motion
shimmer in the running client.

All 69 Ground JavaScript files ran individually with 464 passing tests.
The existing dense and waterfront 30 ms timing cases were excluded.
The plain and atlas shader source measured 97,931 and 116,142
characters with 11 and 12 loops respectively. The inventory remains at
15 plain terrain, 16 atlas terrain and 7 calçada fragment samplers.
All 15 Ground shader variants compiled in the native ANGLE test.
