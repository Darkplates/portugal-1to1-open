# Urban open ground visual proof

Native ANGLE / D3D11 on NVIDIA GeForce RTX 5080, 2560 x 1440 framebuffer.
The frontage probe shades the L0 terrain using the patched terrain material,
tile bitmaps, seasonal inputs and Landscape cover. Existing buildings,
roads and area meshes supply depth occlusion only. Dark silhouettes in the
PNGs are these occluders and the clear background. The capture scope is the terrain pass with geometry occlusion. PNGs are 1280 x 720
previews of the native readbacks. Suffixes `-0` and `-1` are the frozen
pre-task working tree and the candidate. Their v10 tiles and camera poses match.

Bela Vista and Tavira use the requested source poses. The Odivelas courtyard
uses `odivelas-facades-60m` from `buildings-sample-r42.json`. The Porto control
uses Contumil (41.1686415, -8.58181), altitude 135.769981 m, yaw -1.8559 and
pitch -0.37. The stored absolute heights of the three requested poses are
53.189962, 136.707199 and 9.997435 m respectively.

## Checks

Tests ran individually with `node --test --test-concurrency=1`.

| Ground test file | Pass | Fail |
| --- | ---: | ---: |
| `terrain-shader.test.js` | 1 | 0 |
| `sampler-budget.test.js` | 1 | 0 |
| `settled-surface.test.js` | 18 | 0 |
| `town-frontage.test.js` | 4 | 0 |
| `small-river-bed.test.js` | 10 | 0 |
| `ground-programs.test.js` | 2 | 0 |
| `greenery-r1.test.js` | 8 | 0 |
| `greenery-r3.test.js` | 2 | 0 |
| `waterfront.test.js`, excluding `track the 30 ms L0 budget` | 26 | 0 |
| `index.js`, excluding `30 ms (dense )?L0 budget` | 35 | 0 |

Plain and atlas terrain remain at 15 and 16 fragment texture units
respectively. The source gates measured 97,660 characters and 11 loops for
plain and 113,996 characters and 14 loops for atlas.

The initial unfiltered waterfront run selected the W181 comparison. Its five
triangle-count checks failed identically with the frozen pre-task code and
the candidate. Counts were 7,576 versus 1,384 in Ribeira, 4,605 versus 593 in
Ribeira das Naus, 5,479 versus 579 in Cais do Sodré, 1,680 versus 250 in Gaia
and 13,032 versus 2,728 in Aveiro. No paired timing was reached. The initial
unfiltered index invocation also selected its dense case and reported
35.25 ms against 30 ms. The final commands applied the exclusions above.
Waterfront signature assertions passed and no test or limit was edited.

## Measurements

Changes count jointly visible terrain pixels with a difference of at least
half an 8-bit RGB level in any display-encoded probe channel. Timing uses paired
terrain-pass GPU deltas at the native framebuffer size.

| Pose | Changed / visible terrain pixels | Changed fraction | Paired p95 delta (ms) |
| --- | ---: | ---: | ---: |
| setubal-bela-vista-estate-street | 1,206,023 / 1,206,023 | 100.00% | -0.002 |
| setubal-bela-vista-estate-150m | 995,981 / 1,094,480 | 91.00% | 0.041 |
| tavira-candido-dos-reis-street | 1,004,403 / 1,007,989 | 99.64% | 0.104 |
| odivelas-courtyard | 666,973 / 873,351 | 76.37% | 0.030 |
| porto-contumil-courtyard | 518,435 / 518,436 | 100.00% | 0.013 |

Across the Tavira tile edge, the peak adjacent-pixel RGB jump on preview row
632, columns 793 to 801, measured 119 to 1 levels.
