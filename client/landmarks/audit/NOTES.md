# Landmark survey audit

## Wave 9

The placement fixture now covers all 628 registry entries. The 547 Wave 7 controls
are preserved byte for byte as a source snapshot from commit `c5fd534`.
[Wave 7 audit](../AUDIT-WAVE7.md)

The 80 Wave 8 rows were rebuilt from the signed feature IDs in the five
regional survey catalogues and the local OSM features-v4 extract. W86's
concurrent Arco da Albandeira addition contributes one further control from
OSM node `4648519604`. Its origin is 1.87 mm from the node marking the arch
opening.

The generator reads only landmark IDs from the registries. It uses catalogue
seeds to locate input buckets and derives coordinates from exact features.
Missing OSM records, duplicate controls and uncovered registry entries
stop generation before the fixture is written. OSM data © OpenStreetMap
contributors, ODbL.

### Measurements

| Region | Added controls |
|---|---:|
| Lisboa | 15 |
| Centro | 15 |
| Norte | 25 |
| Sul | 13 |
| Ilhas | 12 |

The maximum Wave 8 registry-to-control distance before centimetre rounding
was **5.73 mm**, at `igreja-de-castro-de-avelas`. Twenty-three roots are
more than 5 m from the raw feature centre. The documented offsets place
them inside mapped outlines and away from courtyard holes or thin masonry.
The largest raw offset was 26.29 m at `forte-de-sao-joao-da-foz`.
[Per-landmark measurements](AUDIT-WAVE9.md)

The measurement reports High-preset mesh and OSM envelope bearings clockwise
from grid north, modulo 180°. It suppresses the angular error when either
envelope is point-like or its length-to-width ratio is below 1.15. Of 66
comparable OSM ensembles, 62 agree within 5° using the full model silhouette.
At the other four, secondary geometry changes the silhouette bearing.
Their traced roofs agree with OSM within 0.02°. Across the 62 comparable
primary controls, five additional differences above 5° disappear when the
whole surveyed ensemble is used. [Axis comparisons](AUDIT-WAVE9.md)

### Interfaces and reproduction

```js
collectSurveyControls(sites, featuresDirectory) // Promise of resolved control and geometry records
generateSurvey(featuresDirectory = defaultFeatures) // Promise of fixture rows
formatSurvey(controls) // Fixture JSON string
measureSurvey(THREE, featuresDirectory = 'data/features-v4') // Promise of audit measurements
```

Each site supplies `{ id, region, zone, seed: [lat, lon], radius, method, refs }`.
References have the form `type/signedId` and the first reference controls
the origin. A fixture row is `[id, zone, centreE, centreN, offsetE?, offsetN?]`
in zone metres. Measurement records include the centre and origin distances,
signed bearing differences, surveyed and model axes, any origin correction
and the L2 owners of the exact replacement buildings.

From the repository root, use `generate-survey.mjs` to rewrite the fixture
or pass `--check` to verify it. Either mode accepts an alternate feature
directory as the final argument. To extend coverage, declare the new site's
zone, search seed, exact signed OSM references and placement method in
`survey-controls.mjs`, or supply a reviewed survey control with recorded
provenance. Keep the centre and the east/north origin offsets separate.
Set `PT1TO1_TEST_THREE` to a local three.js ESM build for mesh measurement
with real three.js.

```text
node client/landmarks/audit/generate-survey.mjs
node client/landmarks/audit/generate-survey.mjs --check
node client/landmarks/audit/measure-survey.mjs client/landmarks/audit/measurements.json
```

Node 24.19.0 passed **45 of 45** targeted tests in **13.285 s** after the
Albandeira addition. They
verify exact coverage, 5 m origin and 5° bearing tolerances, byte-for-byte
fixture regeneration, replacement ID resolution and rejection of missing
or conflicting controls. The CLI independently verified 628 rows in
**3.808 s**. The 81 High-preset measurements took **4.502 s**
with the headless geometry adapter. The adapter measures projected geometry
without WebGL. Integrated rendering and the GPU budget remain unmeasured.

Unqualified `node --test` was stopped after 196 s without test output
during repository discovery. The explicit run of all 72 files declaring
`node:test` under `test/` and `client/`, with concurrency 2, completed in
**197.195 s**. It passed 1,532 tests, skipped the Copernicus raster check
because TIFFs were absent and failed two coverage checks. W86's Albandeira
entry had landed before its control. Both checks passed in the targeted
rerun with all 628 controls.

## Integration requests

All 81 newly surveyed roots satisfy the 5 m tolerance. The four Centro entries below retain
their surveyed registry coordinates and rotation. Review the façade details
in the model builders, using the traced roof as the alignment control.

| Registry ID | `lat` | `lon` | `rotationDeg` | OSM building | L2 owner | Requested review |
|---|---:|---:|---:|---:|---|---|
| `moinho-do-papel` | 39.74035369 | -8.80069563 | 38.78 | 577683279 | `0/-7/1` | Fit the shutter, sill and plinth spans to the mapped river frontage. |
| `museu-do-vidro` | 39.74940765 | -8.93351484 | -145 | 545735400 | `0/-9/1` | Fit the façade trim and bays to the mapped frontage. |
| `casa-dos-patudos` | 39.25018922 | -8.59017240 | -70.98 | 1234491582 | `0/-5/-6` | Check the window frames and the arcade projection. |
| `museu-da-ceramica-caldas` | 39.39958653 | -9.13040758 | 23.15 | 283532190 | `0/-11/-4` | Fit the porch and supporting columns to the principal façade. |

The audit requires zero rebakes. The four L2 owners above identify the jobs
to rebake if a follow-up changes the signed replacement assignments. A mesh
edit takes effect on model reload.

For a visual cross-check, use High, clear weather, 21 June 2026 at 15:00
local, and `__game.teleport(lat, lon, { exact: true })` with the coordinates
above. Let L0 stream, then set `player.mode = 'fly'` and apply the following
offsets from the teleport, with absolute height `h` and angles in radians.

| Registry ID | ΔE m | ΔN m | `h` m | `yaw` | `pitch` |
|---|---:|---:|---:|---:|---:|
| `moinho-do-papel` | 0 | -28 | 104 | 0 | -1.11 |
| `museu-do-vidro` | 0 | -28 | 157 | 0 | -1.15 |
| `casa-dos-patudos` | 0 | -37 | 100 | 0 | -1.12 |
| `museu-da-ceramica-caldas` | 0 | -29 | 132 | 0 | -1.08 |

## Enum requests

None.
