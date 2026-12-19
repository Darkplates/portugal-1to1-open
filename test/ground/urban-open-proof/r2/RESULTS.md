# Urban open ground, street finish

The five candidate PNGs use the same poses as the corresponding
[`-1.png` round-one frames](../RESULTS.md). The Bela Vista and Tavira real-client
reference is [the architect's round-one review](../architect-review-r1.jpg).

The candidate replay uses decoded v10 tiles, the client worker's
`buildTilePayload` (High), the Ground bitmap painter and
`createTerrainMaterial` shader hooks. ANGLE/D3D11 on an NVIDIA GeForce RTX
5080 compiled and shaded the terrain at 1280 x 720. Building, road and area
meshes supply depth occlusion only. The replay uses a headless Canvas2D
substitute and simplified lighting, so these captures do not confirm the
running browser client or its full frame timing. The round-one terrain
references used a separate occlusion pass and 1440p downsampling.

| Pose | Jointly visible terrain with RGB difference of at least 8 levels |
|---|---:|
| Bela Vista street | 58.35% |
| Bela Vista 150 m | 54.80% |
| Tavira street | 56.31% |
| Odivelas courtyard | 82.93% |
| Porto Contumil courtyard | 89.79% |

These are preview comparisons rather than exact shader-only deltas. On the
Bela Vista preview, five vertical strips along the first visible facade
edge measured a paving-minus-yard luminance difference of 70 to 88 levels,
up from 45 to 57 on the 8-bit scale. The mean facade band brightness rose from 158
to 182. At fixed foreground grass crops the three-pixel high-frequency
luminance residual went from 0.33 to 4.04 levels at Bela Vista and from
0.37 to 2.68 at Tavira. The Bela Vista native field encodes the true
wall-offset samples at 0.9, 2.1 and 2.8 m to within 0.02 m. Parking bands
are present where the courtyards meet carriageways; the centre of the
Bela Vista street pose looks into the courtyard, away from the roadside.

## Validation

Executed one file at a time with `node --test --test-concurrency=1`.

| Ground file | Passed | Failed |
|---|---:|---:|
| `terrain-shader.test.js` | 1 | 0 |
| `sampler-budget.test.js` | 1 | 0 |
| `settled-surface.test.js` | 18 | 0 |
| `town-frontage.test.js` | 4 | 0 |
| `small-river-bed.test.js` | 10 | 0 |
| `greenery-r1.test.js` | 8 | 0 |
| `greenery-r3.test.js` | 2 | 0 |
| `waterfront.test.js`, excluding `track the 30 ms L0 budget` | 26 | 0 |
| `index.js`, excluding `30 ms (dense )?L0 budget` | 35 | 0 |

Terrain retains 15 plain and 16 atlas fragment texture units. The settled
shader uses 115,306 characters and 14 loops against the existing 117,000
and 16 limits. The plain shader stays at 97,660 characters and 11 loops.
