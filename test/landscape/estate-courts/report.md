# Estate courtyards · native ANGLE replay

Both arms use identical tier settings, camera poses and v10 tile inputs. The control bypasses the new courtyard placement pass. ANGLE D3D11 times 24 samples after warm-up at 2560 × 1440. The PNGs are 1280 × 720 and have matching `-before.png` controls. A changed pixel differs by at least 1/255 in one RGB channel.

The native static replay contains terrain, architecture, Props and Landscape. It omits dynamic Life and Decor, production shadows and post-processing. GPU p95 here does not establish full-client frame-time limits.

Bela Vista uses the original street and 150 m review poses from `buildings-sample-r49.json`. The Olivais and Aldoar cameras aim at mapped inter-block lawns. Camera altitudes are absolute.

| Pose | Absolute h (m) | High GPU p95 (ms) | Ultra GPU p95 (ms) | Total draws High / Ultra | Changed pixels High / Ultra |
| --- | ---: | ---: | ---: | ---: | ---: |
| [setubal-bela-vista-estate-street](high/setubal-bela-vista-estate-street.png) · [Ultra](ultra/setubal-bela-vista-estate-street.png) | 53.190 | 2.253 → 2.237 | 1.245 → 1.285 | 176 → 177 / 207 → 208 | 4.088% / 4.088% |
| [setubal-bela-vista-estate-150m](high/setubal-bela-vista-estate-150m.png) · [Ultra](ultra/setubal-bela-vista-estate-150m.png) | 136.707 | 3.474 → 3.518 | 1.460 → 1.504 | 184 → 184 / 206 → 206 | 0.826% / 0.788% |
| [lisbon-olivais-sul-estate](high/lisbon-olivais-sul-estate.png) · [Ultra](ultra/lisbon-olivais-sul-estate.png) | 129.090 | 4.206 → 4.245 | 1.462 → 1.498 | 199 → 200 / 209 → 211 | 1.191% / 1.196% |
| [porto-aldoar-estate](high/porto-aldoar-estate.png) · [Ultra](ultra/porto-aldoar-estate.png) | 110.022 | 4.708 → 4.748 | 1.864 → 1.909 | 209 → 212 / 221 → 224 | 1.272% / 1.272% |

| Pose | Unculled Props batches High / Ultra | Architecture and Props replay draws High / Ultra | Near vegetation draws High / Ultra | Landscape scatter draws High / Ultra | Additional submitted Props High / Ultra |
| --- | ---: | ---: | ---: | ---: | --- |
| setubal-bela-vista-estate-street | 122 / 122 | 159 → 160 / 188 → 189 | 1 → 1 / 1 → 1 | 4 → 4 / 6 → 6 | +7 holm-oak, +1 stone-pine / +7 holm-oak, +1 stone-pine |
| setubal-bela-vista-estate-150m | 121 / 121 | 168 → 168 / 188 → 188 | 0 → 0 / 0 → 0 | 4 → 4 / 6 → 6 | +2 broadleaf, +45 holm-oak / +2 broadleaf, +45 holm-oak |
| lisbon-olivais-sul-estate | 216 / 216 | 186 → 187 / 195 → 197 | 0 → 0 / 0 → 0 | 1 → 1 / 2 → 2 | +7 broadleaf, +23 olive, +8 plane, +4 stone-pine, +2 bench / +7 broadleaf, +23 olive, +8 plane, +4 stone-pine, +3 bench |
| porto-aldoar-estate | 236 / 236 | 191 → 194 / 202 → 205 | 1 → 1 / 1 → 1 | 5 → 5 / 6 → 6 | +7 broadleaf, +3 oak, +29 plane, +2 bench, +1 hatchback / +7 broadleaf, +3 oak, +29 plane, +3 bench, +2 hatchback |

Every worker tile retains its original model batch keys in both tiers. The static replay culls individual instances. Existing batches whose courtyard instances enter its view contribute up to 3 additional replay draws. A live frame can have a different count because it culls instanced meshes by their aggregate bounds.

The exact Faro r43 regression control compares CPU scene submissions with and without the courtyard pass. It retains 176 High and 184 Ultra architecture and Props replay draws and identical submitted Props counts, preserving the approved Faro treatment.

The Bela Vista street view has a mature tree to the left and a clear central lawn and facade. The aerial view shows open and enclosed courts with scattered trees and several unplanted foreground pockets. Olivais and Aldoar show planting near inter-block paths. Individual shrubs, benches and parked cars are small at the aerial camera altitudes.

Run `node test/landscape/estate-courts-angle.mjs --quality=high` and then repeat with `--quality=ultra`. Run `node test/landscape/estate-courts-summary.mjs` to refresh these tables.
