# Hand-cut Lisbon calçada

Run `node test/ground/town-frontage-angle.mjs --hand-cut` to reproduce the
960 × 540 A/B. The High-quality tile worker supplies the terrain bitmap,
mesh buffers and real sidewalk layout. Native ANGLE runs the Ground
material hooks with a fixed directional light and a bounded preview
highlight, using identical meshes and depth in both frames. The baseline
disables the hand-cut branch, keeping the previous laid-stone pigment.
Static occluders write depth and appear black. These captures do not use
the game's complete lighting, post-processing or instances.

The Graça camera is about 0.24 m above the raised ribbon where the
foreground stones appear largest. The nominal 6.25 cm pitch remains.
Rounded cut faces vary in width, rotation, tone, crown and joint coverage.
Their normals and roughness vary with stone relief. The inner walking line
uses shallower relief and a smoother top; the joints keep rough grit.
Darker stones and occasional gaps come from the stable stone hash, while
the existing limestone curb, black inlay and named motifs keep their roles.

Fan choice is a stable hash of the source feature ID, with one choice per
side of a linear sidewalk. For the camera's side of Calçada da Graça
(OSM 252955853), the actual worker mesh selects the fan. The opposite
side selects staggered courses. Mapped pedestrian polygons can receive
their own choice and the choice survives clipping into tiles.

The two-pixel luminance residual over the 77,086 near calçada pixels in
the central foreground crop increased from 5.80 to 7.33 levels on the
8-bit output scale, reflecting the newly visible variation of the stone
tops and joint geometry. The 22 qualifying 5–15 m grazing-angle pixels
and 660 pixels at 25 m or beyond retain the same measured detail in both
frames. Projected-footprint filtering removes unresolved stones sooner
when the view skims the pavement. The distance fade is 15–25 m.

All 70 Ground JavaScript files ran individually. The 467 selected
assertions passed, including the native ANGLE program and sampler checks.
The dense and waterfront timing cases were excluded, so the existing
30 ms limit was not reverified.
