# W357 tiers2 static street replay

ANGLE D3D11 at 2560 × 1440. Each GPU p95 uses 24 samples after warm-up, each of four frames. PNGs are 1280 × 720 and paired with -before.png controls. Changed pixels exceed 1/255 in one RGB channel.

Both arms use the selected tier and the same scene bounds. The control restores tiers1 greenery geometry and omits the new Faro placements. The candidate uses the production leaf-noise GLSL on the refined greenery batches. This static scene omits dynamic Life, Decor, production shadows, and post-processing. It does not establish full-client frame-time limits.

| Camera set | Street views | Max High p95 (ms) | Max Ultra p95 (ms) |
| --- | ---: | ---: | ---: |
| r43 | 7 | 1.576 | 2.420 |
| r48 | 6 | 1.987 | 2.650 |
| r49 | 1 | 1.098 | 1.265 |

| Street view | High p95 before → after (ms) | Ultra p95 before → after (ms) | High draws before → after | Ultra draws before → after | Changed pixels High / Ultra |
| --- | ---: | ---: | ---: | ---: | ---: |
| [amadora-rua-macau-facades-street](high/amadora-rua-macau-facades-street.png) · [Ultra](ultra/amadora-rua-macau-facades-street.png) | 1.311 → 1.295 | 1.789 → 1.743 | 186 → 186 | 196 → 196 | 0.000% / 0.000% |
| [odivelas-facades-street](high/odivelas-facades-street.png) · [Ultra](ultra/odivelas-facades-street.png) | 1.265 → 1.264 | 1.340 → 1.344 | 193 → 193 | 207 → 207 | 0.000% / 0.000% |
| [benfica-facades-street](high/benfica-facades-street.png) · [Ultra](ultra/benfica-facades-street.png) | 1.409 → 1.418 | 2.424 → 2.420 | 182 → 182 | 187 → 187 | 0.000% / 0.000% |
| [porto-ramalde-facades-street](high/porto-ramalde-facades-street.png) · [Ultra](ultra/porto-ramalde-facades-street.png) | 1.585 → 1.576 | 1.768 → 1.783 | 195 → 195 | 196 → 196 | 4.838% / 4.800% |
| [faro-alto-rodes-facades-street](high/faro-alto-rodes-facades-street.png) · [Ultra](ultra/faro-alto-rodes-facades-street.png) | 1.327 → 1.250 | 1.423 → 1.419 | 191 → 194 | 200 → 203 | 0.898% / 0.902% |
| [odivelas-bombeiros-pharmacy-street](high/odivelas-bombeiros-pharmacy-street.png) · [Ultra](ultra/odivelas-bombeiros-pharmacy-street.png) | 1.362 → 1.361 | 1.504 → 1.501 | 214 → 214 | 239 → 239 | 0.000% / 0.000% |
| [ramalde-exercito-libertador-cafe-street](high/ramalde-exercito-libertador-cafe-street.png) · [Ultra](ultra/ramalde-exercito-libertador-cafe-street.png) | 1.012 → 1.012 | 1.050 → 1.050 | 185 → 185 | 190 → 190 | 0.000% / 0.000% |
| [ovar-alexandre-herculano-street](high/ovar-alexandre-herculano-street.png) · [Ultra](ultra/ovar-alexandre-herculano-street.png) | 1.335 → 1.343 | 1.568 → 1.548 | 213 → 213 | 229 → 229 | 0.000% / 0.000% |
| [aveiro-beira-mar-street](high/aveiro-beira-mar-street.png) · [Ultra](ultra/aveiro-beira-mar-street.png) | 1.117 → 1.118 | 1.165 → 1.156 | 207 → 207 | 222 → 222 | 0.000% / 0.000% |
| [porto-bonfim-street](high/porto-bonfim-street.png) · [Ultra](ultra/porto-bonfim-street.png) | 1.502 → 1.492 | 2.100 → 2.128 | 272 → 272 | 295 → 295 | 0.000% / 0.000% |
| [lisboa-graca-street](high/lisboa-graca-street.png) · [Ultra](ultra/lisboa-graca-street.png) | 1.979 → 1.987 | 2.424 → 2.650 | 261 → 261 | 268 → 268 | 0.000% / 0.000% |
| [guimaraes-rainha-maria-street](high/guimaraes-rainha-maria-street.png) · [Ultra](ultra/guimaraes-rainha-maria-street.png) | 1.724 → 1.711 | 1.937 → 1.899 | 242 → 242 | 268 → 268 | 0.000% / 0.000% |
| [tavira-candido-dos-reis-street](high/tavira-candido-dos-reis-street.png) · [Ultra](ultra/tavira-candido-dos-reis-street.png) | 0.960 → 0.985 | 1.282 → 1.205 | 235 → 235 | 244 → 244 | 0.002% / 0.002% |
| [setubal-bela-vista-estate-street](high/setubal-bela-vista-estate-street.png) · [Ultra](ultra/setubal-bela-vista-estate-street.png) | 1.106 → 1.098 | 1.260 → 1.265 | 176 → 176 | 207 → 207 | 0.000% / 0.000% |
| [faro-avenida-hayward-inspection](high/faro-avenida-hayward-inspection.png) · [Ultra](ultra/faro-avenida-hayward-inspection.png) | 1.418 → 1.428 | 1.558 → 1.572 | 192 → 195 | 201 → 204 | 0.878% / 0.883% |

- faro-alto-rodes-facades-street adds submitted Props instances (High / Ultra) of +3 palm, +1 waste-basket, +2 tree-planter / +3 palm, +1 waste-basket, +2 tree-planter.
- faro-avenida-hayward-inspection adds submitted Props instances (High / Ultra) of +3 palm, +1 waste-basket, +2 tree-planter / +3 palm, +1 waste-basket, +2 tree-planter.

In the Ramalde review view at Lugarinho, the foreground hedge has rounded overlapping clumps, mottled leaves and darker bases, with the approved street trees unchanged. In the Faro review view, two planted palms and their coloured containers are visible at the left of the avenue. The supplemental Faro inspection view shows the litter basket and the pedestrian route separately. It is excluded from the three street-set maxima.

To reproduce each camera set, run `node test/landscape/tiers1-angle.mjs --tiers2 --quality=high --set=43` (sets 43, 48, 49, qualities high and ultra). Add `--focus` without `--set` for the two review views, or use `--inspection` for the Faro inset. Run `node test/landscape/tiers2-summary.mjs` to refresh this table.
