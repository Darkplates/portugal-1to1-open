# W357 tiers1 static street replay

ANGLE D3D11 timed at 2560 × 1440 on an NVIDIA GeForce RTX 5080. The paired timer uses 24 samples after warm-up, each of four frames. PNGs are 1280 × 720, with a matching `-before.png` control under each tier. A changed pixel differs by at least 1/255 in one RGB channel.

ANGLE GPU timestamps for the static terrain, buildings, Props and Landscape scene. Both arms use the selected tier placements and scene bounds. The control uses the previous mesh geometry. The replay omits dynamic Life, Decor, production shadows and post-processing. These results do not establish the full-client frame-time limits. For each tier the reported total draw count is identical in both arms.

| Camera set | Street views | Max High p95 (ms) | Max Ultra p95 (ms) |
| --- | ---: | ---: | ---: |
| 43 | 7 | 1.588 | 2.293 |
| 48 | 6 | 3.104 | 2.396 |
| 49 | 1 | 1.126 | 3.335 |

| Street view | High p95 control → candidate (ms) | Ultra p95 control → candidate (ms) | High / Ultra draws | High / Ultra changed pixels |
| --- | ---: | ---: | ---: | ---: |
| [`amadora-rua-macau-facades-street`](high/amadora-rua-macau-facades-street.png) | 1.356 → 1.333 | 1.416 → 1.462 | 186 / 196 | 0.055% / 0.058% |
| [`odivelas-facades-street`](high/odivelas-facades-street.png) | 1.258 → 1.265 | 1.330 → 1.349 | 193 / 207 | 0.003% / 0.003% |
| [`benfica-facades-street`](high/benfica-facades-street.png) | 1.394 → 1.423 | 2.194 → 2.293 | 182 / 187 | 0.003% / 0.003% |
| [`porto-ramalde-facades-street`](high/porto-ramalde-facades-street.png) | 1.577 → 1.588 | 1.784 → 1.887 | 195 / 196 | 19.603% / 20.702% |
| [`faro-alto-rodes-facades-street`](high/faro-alto-rodes-facades-street.png) | 1.247 → 1.296 | 1.297 → 1.429 | 191 / 200 | 0.033% / 0.036% |
| [`odivelas-bombeiros-pharmacy-street`](high/odivelas-bombeiros-pharmacy-street.png) | 1.392 → 1.452 | 1.467 → 1.709 | 214 / 239 | 8.575% / 9.085% |
| [`ramalde-exercito-libertador-cafe-street`](high/ramalde-exercito-libertador-cafe-street.png) | 1.025 → 1.021 | 1.041 → 1.055 | 185 / 190 | 0.010% / 0.010% |
| [`ovar-alexandre-herculano-street`](high/ovar-alexandre-herculano-street.png) | 1.277 → 1.304 | 1.571 → 1.499 | 213 / 229 | 0.008% / 0.008% |
| [`aveiro-beira-mar-street`](high/aveiro-beira-mar-street.png) | 1.307 → 1.349 | 1.139 → 1.168 | 207 / 222 | 0.362% / 0.382% |
| [`porto-bonfim-street`](high/porto-bonfim-street.png) | 1.505 → 1.504 | 2.046 → 2.131 | 272 / 295 | 0.006% / 0.006% |
| [`lisboa-graca-street`](high/lisboa-graca-street.png) | 2.223 → 3.104 | 2.412 → 2.396 | 261 / 268 | 12.276% / 12.563% |
| [`guimaraes-rainha-maria-street`](high/guimaraes-rainha-maria-street.png) | 1.735 → 1.714 | 1.877 → 1.877 | 242 / 268 | 0.000% / 0.000% |
| [`tavira-candido-dos-reis-street`](high/tavira-candido-dos-reis-street.png) | 1.023 → 1.021 | 1.125 → 1.149 | 235 / 244 | 0.057% / 0.057% |
| [`setubal-bela-vista-estate-street`](high/setubal-bela-vista-estate-street.png) | 1.147 → 1.126 | 3.062 → 3.335 | 176 / 207 | 0.000% / 0.000% |

Ramalde and Graça show tapered trunks and articulated crowns. Ramalde also shows the broken hedge and shrub outlines. Aveiro shows the open bench slats and historic lamp housing. Faro frames a modern lamp head, and Tavira shows the shelter frame and coloured glazing. Guimarães and Setúbal show little to no visible difference at the supplied orientation.

To reproduce, run `node test/landscape/tiers1-angle.mjs --quality=high`. Then run `node test/landscape/tiers1-angle.mjs --quality=ultra --set=43` and repeat for sets 48 and 49. Run `node test/landscape/tiers1-summary.mjs` to refresh this table.
