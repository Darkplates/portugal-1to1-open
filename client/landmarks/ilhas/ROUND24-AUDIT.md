# W346 Round 24 island geometry audit

Run node test/landmarks-ilhas/w346-r24-audit.mjs --rendered to reproduce the geometry scan. Add --out= with an unused path to export positions and labels. The --quality= option selects a render preset. Run node test/landmarks-ilhas/w346-r24-footings.mjs for the independent checks on the repaired footings.

The table lists every registered island landmark. Entries give candidate count and greatest distance in metres. Counts are summed across the available geometry levels at High. A candidate is a measurement on a triangle or wall edge. It can describe an opening, an upper storey, trim, a deep foundation, an intentional overhang or a long thin but correctly formed surface. The W346 notes give the confirmed defects, exceptions and separate ground-contact ranges.

| Registered key | Levels | a above | a below | a without lower face | b | c | d | Thin valid | Disposition |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| se-do-funchal | 3 | 110 / 25.08 | 24 / 2.35 | 86 / 25.08 | — | 110 / 25.08 | — | — | Unchanged |
| mercado-dos-lavradores | 3 | 237 / 9.80 | 123 / 6.60 | 79 / 9.80 | — | 165 / 9.80 | — | — | Unchanged |
| camara-municipal-do-funchal | 3 | 164 / 17.28 | 15 / 4.22 | 94 / 17.28 | — | 164 / 17.28 | — | — | Unchanged |
| igreja-do-colegio-do-funchal | 3 | 104 / 20.29 | — | 71 / 16.69 | — | 95 / 20.29 | — | — | Unchanged |
| museu-da-electricidade-casa-da-luz | 3 | 2 / 3.53 | — | — | — | — | — | — | Unchanged |
| igreja-do-monte | 3 | 157 / 21.30 | 36 / 3.57 | 15 / 9.31 | — | 157 / 21.30 | — | — | Unchanged |
| carros-de-cesto-do-monte | 1 | — | — | — | — | — | — | — | Unchanged |
| teleferico-funchal-monte | 3 | 6096 / 64.52 | 64 / 8.57 | 6015 / 64.52 | 3042 / 21.37 | 6021 / 64.52 | — | — | Unchanged |
| cabo-girao | 1 | 52 / 93.24 | 2 / 2.24 | 52 / 93.24 | 6348 / 582.67 | 51 / 93.24 | — | — | Unchanged |
| casas-de-santana | 3 | 73 / 4.65 | 27 / 2.57 | 31 / 4.65 | — | 14 / 4.65 | — | — | Unchanged |
| pico-do-arieiro | 3 | 582 / 14.47 | 59 / 2.91 | 258 / 13.15 | — | 389 / 14.47 | — | — | Unchanged |
| piscinas-do-porto-moniz | 1 | 6 / 4.22 | 257 / 3.96 | — | — | 1 / 4.22 | — | — | Unchanged |
| fortaleza-de-sao-tiago | 3 | 248 / 16.33 | — | 246 / 16.33 | — | 232 / 16.33 | — | — | Repaired |
| palacio-de-sao-lourenco | 3 | — | — | — | — | — | — | — | Repaired |
| teatro-baltazar-dias | 3 | 6 / 2.02 | 15 / 2.45 | 6 / 2.02 | — | — | — | — | Unchanged |
| igreja-de-sao-pedro-funchal | 3 | 88 / 21.54 | 33 / 2.59 | 24 / 10.69 | — | 88 / 21.54 | — | — | Unchanged |
| igreja-inglesa-do-funchal | 3 | 91 / 4.90 | 9 / 2.14 | 91 / 4.90 | — | 91 / 4.90 | — | — | Unchanged |
| ponta-de-sao-lourenco | 3 | 92 / 5.54 | 72 / 4.76 | — | 1480 / 59.63 | 57 / 5.54 | — | — | Unchanged |
| cristo-rei-do-garajau | 1 | 17 / 5.92 | 7 / 3.13 | 5 / 2.48 | — | 2 / 5.92 | — | — | Unchanged |
| farol-da-ponta-do-pargo | 3 | 89 / 12.47 | 9 / 2.07 | 53 / 5.55 | — | 83 / 12.47 | — | — | Unchanged |
| monte-palace | 3 | 399 / 18.46 | 316 / 9.77 | 319 / 13.46 | 6696 / 28.22 | 309 / 18.46 | — | — | Unchanged |
| aquario-da-madeira | 3 | 62 / 7.83 | — | 42 / 7.83 | — | 36 / 7.83 | — | — | Repaired |
| igreja-matriz-de-machico | 3 | 53 / 18.31 | — | 35 / 13.99 | — | 45 / 18.31 | — | — | Unchanged |
| baia-de-machico | 3 | 186 / 5.38 | 108 / 4.72 | 186 / 5.38 | — | 26 / 5.38 | — | — | Unchanged |
| capela-dos-milagres-machico | 3 | 15 / 7.27 | — | 15 / 7.27 | — | 15 / 7.27 | — | — | Unchanged |
| forte-de-nossa-senhora-do-amparo | 3 | 308 / 5.27 | — | 257 / 5.27 | — | 209 / 5.27 | — | — | Unchanged |
| portas-da-cidade | 3 | 93 / 7.15 | — | 58 / 7.15 | — | 91 / 7.15 | — | — | Unchanged |
| igreja-matriz-de-sao-sebastiao | 3 | 209 / 30.49 | 126 / 4.97 | 8 / 4.55 | — | 188 / 30.49 | — | — | Unchanged |
| museu-carlos-machado-santo-andre | 3 | — | 153 / 4.15 | — | — | — | — | — | Unchanged |
| palacio-da-fonte-bela | 3 | 24 / 4.68 | — | 24 / 4.68 | — | 24 / 4.68 | — | — | Unchanged |
| vista-do-rei | 1 | 6 / 2.94 | — | 4 / 2.94 | — | — | — | — | Unchanged |
| hotel-monte-palace-sete-cidades | 3 | 104 / 8.50 | — | 97 / 7.81 | — | 53 / 8.50 | — | — | Repaired |
| caldeiras-das-furnas | 3 | — | — | — | — | — | — | — | Unchanged |
| tanque-terra-nostra | 1 | 28 / 3.15 | — | 24 / 3.10 | — | — | — | — | Unchanged |
| terra-nostra-garden-hotel | 3 | 202 / 8.49 | 66 / 2.36 | 47 / 8.49 | — | 24 / 8.49 | — | — | Unchanged |
| miradouro-da-lagoa-do-fogo | 1 | — | — | — | — | — | — | — | Unchanged |
| gruta-do-carvao | 3 | 2 / 2.60 | — | — | — | — | — | — | Unchanged |
| se-de-angra | 3 | 352 / 33.15 | 90 / 4.60 | 23 / 11.28 | — | 326 / 33.15 | — | — | Unchanged |
| camara-de-angra | 3 | 19 / 13.79 | 21 / 2.64 | 19 / 13.79 | — | 12 / 13.79 | — | — | Unchanged |
| misericordia-de-angra | 3 | 253 / 22.91 | 17 / 2.16 | 137 / 14.06 | — | 237 / 22.91 | — | — | Unchanged |
| teatro-angrense | 3 | 32 / 14.94 | 15 / 3.05 | 32 / 14.94 | — | 32 / 14.94 | — | — | Unchanged |
| fortaleza-do-monte-brasil | 3 | 3309 / 23.94 | — | 1800 / 20.09 | — | 3307 / 23.94 | — | — | Repaired |
| marina-da-horta | 1 | 191 / 2.29 | 35 / 4.01 | 191 / 2.29 | — | — | — | — | Unchanged |
| peter-cafe-sport | 3 | 6 / 4.25 | 15 / 5.14 | 4 / 2.53 | — | 2 / 4.25 | — | — | Unchanged |
| forte-de-santa-cruz-horta | 3 | 32 / 8.30 | 23 / 3.66 | 30 / 8.30 | — | 29 / 8.30 | — | — | Repaired |
| piquinho | 1 | 58 / 20.71 | 41 / 4.01 | 51 / 19.94 | — | 55 / 20.71 | — | — | Unchanged |
| currais-da-criacao-velha | 1 | — | — | — | — | — | — | — | Unchanged |
| moinho-do-frade | 3 | 151 / 9.64 | — | 15 / 2.22 | — | 136 / 9.64 | — | — | Unchanged |
| farol-dos-capelinhos | 3 | 210 / 19.89 | — | 48 / 6.03 | — | 210 / 19.89 | — | — | Unchanged |
| vulcao-dos-capelinhos | 1 | — | — | — | — | — | — | — | Unchanged |
| forte-de-sao-bras | 3 | 392 / 12.01 | — | 392 / 12.01 | — | 392 / 12.01 | — | — | Repaired |
| ermida-da-senhora-da-paz | 3 | 438 / 6.28 | — | 428 / 6.28 | — | 126 / 6.28 | — | — | Unchanged |
| fabrica-de-cha-gorreana | 3 | — | — | — | — | — | — | — | Unchanged |
| farol-do-albarnaz | 3 | 163 / 10.74 | — | 64 / 5.65 | — | 148 / 10.74 | — | — | Repaired |
| igreja-do-socorro | 3 | 103 / 11.82 | — | 78 / 10.00 | — | 99 / 11.82 | — | — | Repaired |
| museu-cr7 | 3 | 151 / 18.39 | 177 / 6.27 | 97 / 17.85 | — | 127 / 18.39 | — | — | Unchanged |
| estatua-cristiano-ronaldo | 1 | — | — | — | — | — | — | — | Unchanged |
| capela-de-santa-catarina-funchal | 3 | 28 / 4.27 | 21 / 3.02 | 16 / 2.75 | — | 10 / 4.27 | — | — | Unchanged |
| pico-ruivo | 1 | 4 / 4.49 | — | — | — | 4 / 4.49 | — | — | Unchanged |
| casa-de-abrigo-do-pico-ruivo | 3 | 24 / 5.07 | 39 / 2.88 | — | — | 24 / 5.07 | — | — | Unchanged |
| eira-do-serrado | 1 | 12 / 13.17 | 8 / 12.20 | 3 / 12.95 | 36 / 29.32 | 10 / 13.17 | — | — | Unchanged |
| cais-da-ponta-do-sol | 1 | 136 / 7.49 | 10 / 4.00 | 102 / 7.49 | — | 18 / 7.49 | — | — | Unchanged |
| igreja-de-sao-bento-ribeira-brava | 3 | 149 / 23.56 | — | 42 / 13.01 | — | 149 / 23.56 | — | — | Unchanged |
| capelinha-do-calhau | 3 | 20 / 4.78 | — | 9 / 2.66 | — | 8 / 4.78 | — | — | Unchanged |
| seixal-praia-do-porto | 1 | — | 52 / 16.14 | — | — | — | — | — | Unchanged |
| pocas-das-lesmas | 1 | 12 / 4.11 | 160 / 24.11 | — | — | 1 / 4.11 | — | — | Unchanged |
| veu-da-noiva | 1 | 240 / 33.47 | — | 98 / 32.94 | — | 240 / 33.47 | — | — | Unchanged |
| ilheus-da-ribeira-da-janela | 1 | 291 / 35.67 | 54 / 2.00 | — | — | 268 / 35.67 | — | — | Unchanged |
| vila-baleira-igreja-e-largo | 3 | 27 / 9.01 | 42 / 3.53 | 26 / 9.01 | — | 27 / 9.01 | — | — | Unchanged |
| casa-colombo | 3 | 46 / 6.82 | 9 / 2.17 | — | — | 34 / 6.82 | — | — | Unchanged |
| moinhos-da-portela | 1 | 88 / 5.66 | — | 56 / 5.66 | — | 40 / 5.66 | — | — | Unchanged |
| lagoas-das-sete-cidades | 1 | 8 / 6.21 | — | 4 / 6.16 | — | 8 / 6.21 | — | 6 / 1499.72 | Unchanged |
| igreja-de-sao-nicolau | 3 | 130 / 15.35 | — | 34 / 9.91 | — | 126 / 15.35 | — | — | Unchanged |
| farol-do-arnel | 3 | 128 / 11.79 | 191 / 10.15 | 48 / 4.81 | — | 128 / 11.79 | — | — | Unchanged |
| ilheu-de-vila-franca | 1 | 42 / 49.68 | 2 / 4.49 | 22 / 42.58 | — | 42 / 49.68 | — | — | Unchanged |
| mercado-da-graca | 3 | 30 / 2.86 | — | — | — | — | — | — | Repaired |
| igreja-de-sao-pedro-ponta-delgada | 3 | 137 / 20.68 | 9 / 2.10 | 35 / 12.47 | — | 137 / 20.68 | — | — | Unchanged |
| teatro-micaelense | 3 | 222 / 11.84 | 9 / 2.17 | 108 / 11.84 | — | 204 / 11.84 | — | — | Unchanged |
| torre-solmar | 3 | 54 / 132.01 | — | 48 / 132.01 | — | 30 / 132.01 | — | — | Unchanged |
| algar-do-carvao | 3 | 100 / 3.31 | 109 / 3.43 | — | 1980 / 10.90 | — | — | — | Unchanged |
| pacos-do-concelho-praia-da-vitoria | 3 | 93 / 13.02 | — | 80 / 11.15 | — | 93 / 13.02 | — | — | Unchanged |
| igreja-matriz-praia-da-vitoria | 3 | 99 / 13.77 | 9 / 2.98 | 95 / 13.77 | — | 93 / 13.77 | — | — | Unchanged |
| palacio-dos-capitaes-generais | 3 | 52 / 21.30 | 8 / 2.61 | 41 / 21.30 | — | 50 / 21.30 | — | — | Repaired |
| igreja-de-santa-maria-madalena | 3 | 225 / 26.20 | — | 72 / 20.86 | — | 225 / 26.20 | — | — | Unchanged |
| museu-dos-baleeiros | 3 | 2 / 3.64 | — | — | — | — | — | — | Unchanged |
| faja-dos-cubres | 3 | 29 / 5.97 | — | 29 / 5.97 | — | 29 / 5.97 | — | — | Unchanged |
| faja-da-caldeira-de-santo-cristo | 3 | 29 / 5.95 | 18 / 2.43 | 29 / 5.95 | — | 29 / 5.95 | — | — | Unchanged |
| furna-do-enxofre | 3 | 93 / 3.52 | 196 / 35.57 | 91 / 3.52 | — | — | — | — | Unchanged |
| igreja-matriz-santa-cruz-graciosa | 3 | 56 / 12.23 | 27 / 2.64 | 56 / 12.23 | — | 56 / 12.23 | — | — | Unchanged |
| rocha-dos-bordoes | 1 | — | — | — | — | — | — | — | Unchanged |
| poco-da-ribeira-do-ferreiro | 1 | 24 / 7.52 | 1906 / 123.94 | 16 / 7.52 | 2934 / 91.06 | 12 / 7.52 | — | — | Unchanged |
| poco-do-bacalhau | 1 | — | 290 / 71.60 | — | — | — | — | — | Unchanged |
| vila-do-corvo-matriz | 3 | 77 / 17.85 | — | 41 / 10.78 | — | 77 / 17.85 | — | — | Unchanged |
| moinhos-do-corvo | 1 | 174 / 10.72 | — | 100 / 10.72 | — | 146 / 10.72 | — | — | Unchanged |
| caldeirao-do-corvo | 1 | — | — | — | 1017 / 85.08 | — | — | — | Unchanged |
| vila-do-porto-matriz | 3 | 55 / 12.37 | 21 / 2.48 | 55 / 12.37 | — | 55 / 12.37 | — | — | Unchanged |
| forte-de-sao-bras-santa-maria | 3 | 20 / 5.86 | 21 / 3.02 | 16 / 4.54 | 2973 / 13.70 | 5 / 5.86 | — | — | Repaired |
| convento-de-sao-francisco-vila-do-porto | 3 | 90 / 18.12 | — | 62 / 13.72 | — | 90 / 18.12 | — | — | Unchanged |
| farol-de-goncalo-velho | 3 | 118 / 11.91 | — | 60 / 5.50 | — | 95 / 11.91 | — | — | Repaired |
| imperio-da-freguesia-da-ladeira-grande-terceira-202522409 | 3 | 15 / 5.87 | 9 / 2.16 | 5 / 3.13 | — | 7 / 5.87 | — | — | Unchanged |
| imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734 | 3 | 1 / 4.03 | — | — | — | 1 / 4.03 | — | — | Unchanged |
| imperio-dos-remedios-terceira-671153729 | 3 | 9 / 5.34 | — | 3 / 5.32 | — | 7 / 5.34 | — | — | Unchanged |
| imperio-da-caridade-terceira-763262395 | 3 | 2 / 2.55 | — | — | — | — | — | — | Unchanged |
| imperio-do-porto-martins-terceira-688731275 | 3 | 12 / 4.18 | — | 12 / 4.18 | — | 6 / 4.18 | — | — | Unchanged |
| imperio-do-espirito-santo-do-lameirinho-terceira-693515510 | 3 | 2 / 2.81 | — | — | — | — | — | — | Unchanged |
| imperio-do-cantinho-terceira-699927364 | 3 | 22 / 6.14 | — | 19 / 6.05 | — | 10 / 6.14 | — | — | Unchanged |
| imperio-de-santa-barbara-terceira-699940534 | 3 | 2 / 3.04 | — | — | — | — | — | — | Unchanged |
| imperio-dos-inocentes-da-guarita-terceira-769365762 | 3 | 15 / 5.26 | — | 6 / 5.26 | — | 15 / 5.26 | — | — | Unchanged |
| imperio-do-espirito-santo-do-outeiro-terceira-864090228 | 3 | 7 / 3.74 | — | 6 / 3.74 | — | — | — | — | Unchanged |
| museu-de-angra-do-heroismo | 3 | — | 138 / 4.51 | — | — | — | — | — | Unchanged |
| imperio-do-espirito-santo-dos-altares-terceira-792588933 | 3 | 3 / 3.93 | — | 3 / 3.85 | — | — | — | — | Unchanged |
| imperio-do-espirito-santo-terceira-1086460225 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-do-parada-terceira-1087406993 | 3 | 3 / 3.19 | — | 3 / 3.19 | — | — | — | — | Unchanged |
| imperio-de-santo-amaro-terceira-2385379036 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-do-meio-da-rua-terceira-2386873535 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-da-serra-terceira-1084487880 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-das-merces-terceira-2386895937 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-da-ribeira-do-testo-terceira-2386903190 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-do-porto-judeu-de-baixo-terceira-2386906049 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-do-galinho-terceira-2386906366 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-de-sao-sebastiao-terceira-922939705 | 3 | 6 / 3.77 | — | 3 / 3.66 | — | — | — | — | Unchanged |
| imperio-da-ribeira-seca-terceira-833230536 | 3 | 9 / 4.38 | — | 5 / 4.27 | — | 7 / 4.38 | — | — | Unchanged |
| imperio-da-fonte-bastardo-terceira-2386919700 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-do-cabo-da-praia-terceira-2386923327 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-das-tronqueiras-terceira-2386926255 | 3 | — | — | — | — | — | — | — | Unchanged |
| imperio-dos-regatos-terceira-853386102 | 3 | 3 / 3.44 | — | 3 / 3.44 | — | — | — | — | Unchanged |
| paul-da-serra-1798143791 | 1 | 214 / 66.79 | — | 112 / 43.72 | — | 214 / 66.79 | — | — | Unchanged |
| paul-da-serra-1798143826 | 1 | 418 / 63.73 | — | 220 / 43.53 | — | 418 / 63.73 | — | — | Unchanged |
| paul-da-serra-1798143852 | 1 | 207 / 46.03 | — | 111 / 44.00 | — | 207 / 46.03 | — | — | Unchanged |
| paul-da-serra-1798143854 | 1 | 207 / 46.14 | — | 111 / 43.50 | — | 207 / 46.14 | — | — | Unchanged |
| paul-da-serra-1798143877 | 1 | 165 / 100.26 | — | 81 / 63.36 | — | 165 / 100.26 | — | — | Unchanged |
| paul-da-serra-1798143879 | 1 | 454 / 99.74 | — | 232 / 63.75 | — | 454 / 99.74 | — | — | Unchanged |
| paul-da-serra-1798143884 | 1 | 69 / 45.99 | — | 37 / 43.54 | — | 69 / 45.99 | — | — | Unchanged |
| paul-da-serra-2343842203 | 1 | 138 / 46.13 | — | 74 / 43.35 | — | 138 / 46.13 | — | — | Unchanged |
| paul-da-serra-3500147747 | 1 | 70 / 46.02 | — | 38 / 43.49 | — | 70 / 46.02 | — | — | Unchanged |
| paul-da-serra-3500147748 | 1 | 212 / 67.02 | — | 110 / 43.27 | — | 212 / 67.02 | — | — | Unchanged |
| paul-da-serra-3500147749 | 1 | 138 / 46.17 | — | 74 / 43.65 | — | 138 / 46.17 | — | — | Unchanged |
| paul-da-serra-3500162059 | 1 | 210 / 63.25 | — | 112 / 44.05 | 612 / 35.96 | 210 / 63.25 | — | — | Unchanged |
| paul-da-serra-3500162071 | 1 | 144 / 66.77 | — | 74 / 43.39 | — | 144 / 66.77 | — | — | Unchanged |
| paul-da-serra-3500162199 | 1 | 161 / 99.84 | — | 81 / 64.10 | — | 161 / 99.84 | — | — | Unchanged |
| paul-da-serra-3500162200 | 1 | 140 / 63.73 | — | 74 / 43.37 | — | 140 / 63.73 | — | — | Unchanged |
| paul-da-serra-3500162219 | 1 | 81 / 66.60 | — | 41 / 63.81 | — | 81 / 66.60 | — | — | Unchanged |
| paul-da-serra-3500162225 | 1 | 72 / 63.56 | — | 38 / 43.45 | — | 72 / 63.56 | — | — | Unchanged |
| paul-da-serra-3500167816 | 1 | 141 / 63.45 | — | 75 / 43.52 | 30 / 23.63 | 141 / 63.45 | — | — | Unchanged |
| paul-da-serra-3500167823 | 1 | 143 / 63.77 | — | 75 / 43.39 | — | 143 / 63.77 | — | — | Unchanged |
| paul-da-serra-3500167837 | 1 | 209 / 63.46 | — | 111 / 43.57 | — | 209 / 63.46 | — | — | Unchanged |
| paul-da-serra-6266391064 | 1 | 76 / 82.36 | — | 40 / 78.14 | — | 76 / 82.36 | — | — | Unchanged |
| paul-da-serra-8915869259 | 1 | 89 / 149.33 | — | 45 / 81.19 | — | 89 / 149.33 | — | — | Unchanged |
| paul-da-serra-8915869260 | 1 | 95 / 150.12 | — | 45 / 80.18 | — | 95 / 150.12 | — | — | Unchanged |
| paul-da-serra-8915869261 | 1 | 96 / 149.65 | — | 44 / 79.99 | — | 96 / 149.65 | — | — | Unchanged |
| paul-da-serra-8915869262 | 1 | 84 / 150.04 | — | 44 / 80.85 | — | 84 / 150.04 | — | — | Unchanged |
| levada-das-25-fontes | 1 | 800 / 22.06 | 117 / 3.77 | 7 / 17.75 | — | 696 / 22.06 | — | — | Unchanged |
| miradouro-do-guindaste | 1 | — | — | — | — | — | — | — | Unchanged |
| miradouro-dos-balcoes | 1 | 9 / 5.13 | 3 / 3.42 | 9 / 5.13 | — | 7 / 5.13 | — | — | Unchanged |
| caldeira-velha | 1 | 92 / 9.22 | 66 / 5.75 | — | — | 39 / 9.22 | — | — | Unchanged |
| ilheus-dos-mosteiros | 1 | 1301 / 30.71 | 82 / 9.10 | 178 / 29.08 | — | 1160 / 30.71 | — | — | Unchanged |
| ponta-da-ferraria | 1 | 11 / 2.79 | — | — | — | — | — | — | Unchanged |
| caldeira-do-faial | 1 | 57 / 3.15 | — | 38 / 2.36 | — | — | — | — | Unchanged |
| ponte-dos-oito-arcos | 1 | 454 / 6.78 | 134 / 12.85 | 217 / 5.96 | — | 255 / 6.78 | — | — | Unchanged |
| pacos-do-concelho-da-ribeira-grande | 3 | 341 / 14.21 | 66 / 6.99 | 266 / 9.73 | — | 209 / 14.21 | — | — | Unchanged |
| igreja-matriz-da-ribeira-grande | 3 | 325 / 27.06 | 144 / 5.93 | 142 / 14.98 | — | 307 / 27.06 | — | — | Unchanged |
| igreja-da-misericordia-da-ribeira-grande | 3 | 46 / 13.28 | 27 / 3.44 | 33 / 9.54 | — | 30 / 13.28 | — | — | Unchanged |
| igreja-de-sao-miguel-arcanjo | 3 | 56 / 14.90 | 9 / 2.07 | 35 / 10.63 | — | 51 / 14.90 | — | — | Unchanged |
| farol-da-ribeirinha | 3 | — | 108 / 2.97 | — | — | — | — | — | Unchanged |
| farol-do-ilheu-de-cima | 3 | 108 / 14.71 | 70 / 20.65 | 66 / 12.48 | — | 108 / 14.71 | — | — | Unchanged |
| fortaleza-do-pico | 3 | 856 / 25.77 | — | 566 / 25.69 | — | 856 / 25.77 | — | — | Repaired |
| quinta-vigia | 3 | 7 / 4.37 | 27 / 6.26 | 3 / 4.14 | — | 3 / 4.37 | — | — | Unchanged |
| pestana-casino-park | 3 | 48 / 17.14 | 381 / 8.07 | 48 / 17.14 | — | 48 / 17.14 | — | — | Unchanged |
| hospicio-da-princesa-dona-maria-amelia | 3 | 16 / 12.37 | 69 / 4.57 | 15 / 12.37 | — | 15 / 12.37 | — | — | Unchanged |
| igreja-de-sao-salvador-santa-cruz | 3 | 51 / 16.98 | 30 / 2.13 | 41 / 10.97 | — | 47 / 16.98 | — | — | Unchanged |
| igreja-matriz-de-sao-jorge-madeira | 3 | 153 / 20.92 | 21 / 3.52 | 79 / 11.34 | — | 149 / 20.92 | — | — | Unchanged |
| reids-palace | 3 | 88 / 22.27 | 238 / 20.84 | 88 / 22.27 | — | 78 / 22.27 | — | — | Unchanged |
| palacio-de-santana | 3 | 16 / 13.29 | 48 / 3.68 | 12 / 13.29 | — | 12 / 13.29 | — | — | Unchanged |
| igreja-do-colegio-dos-jesuitas-ponta-delgada | 3 | 121 / 15.23 | 39 / 3.06 | 121 / 15.23 | — | 121 / 15.23 | — | — | Unchanged |
| igreja-de-sao-jose-ponta-delgada | 3 | 99 / 17.00 | — | 71 / 14.85 | — | 78 / 17.00 | — | — | Unchanged |
| convento-da-esperanca | 3 | 98 / 15.61 | 402 / 4.19 | 34 / 10.79 | — | 88 / 15.61 | — | — | Unchanged |
| igreja-do-santissimo-salvador-horta | 3 | 221 / 25.18 | 3 / 2.02 | 101 / 15.59 | — | 221 / 25.18 | — | — | Unchanged |
| aeroporto-da-madeira-pista | 3 | 3860 / 59.24 | 8679 / 63.15 | 2526 / 58.16 | — | 3844 / 59.24 | — | 68 / 964.92 | Unchanged |
| baia-de-camara-de-lobos | 3 | 371 / 4.69 | — | 127 / 4.08 | — | 100 / 4.69 | — | — | Unchanged |
| caldeiras-da-lagoa-das-furnas | 3 | — | — | — | — | — | — | — | Unchanged |
| piscinas-naturais-dos-biscoitos | 3 | — | — | — | — | — | — | — | Unchanged |
| capela-de-nossa-senhora-das-vitorias | 3 | 202 / 26.72 | 74 / 9.60 | 92 / 6.20 | — | 174 / 26.72 | — | — | Unchanged |
| museu-da-baleia | 3 | 401 / 15.69 | 155 / 13.36 | 241 / 14.90 | — | 307 / 15.69 | — | — | Unchanged |
| torre-da-urzelina | 3 | 112 / 10.56 | 21 / 4.04 | 48 / 5.87 | — | 97 / 10.56 | — | — | Unchanged |
| ermida-da-mae-de-deus | 3 | 142 / 15.26 | 33 / 4.40 | 56 / 9.13 | — | 142 / 15.26 | — | — | Unchanged |
| torre-do-relogio-da-horta | 3 | 46 / 17.29 | — | 38 / 16.40 | — | 43 / 17.29 | — | — | Unchanged |
| sociedade-amor-da-patria | 3 | 56 / 18.07 | 33 / 4.26 | 45 / 18.07 | — | 56 / 18.07 | — | — | Unchanged |
| farol-da-ponta-garca | 3 | 269 / 12.48 | 57 / 3.68 | 91 / 11.48 | — | 269 / 12.48 | — | — | Unchanged |
| savoy-palace | 3 | 39 / 55.48 | 453 / 14.51 | 39 / 55.48 | — | 39 / 55.48 | — | — | Unchanged |
| centro-das-artes-casa-das-mudas | 3 | 118 / 16.31 | 211 / 45.17 | 92 / 16.31 | — | 99 / 16.31 | — | — | Unchanged |
| assembleia-legislativa-dos-acores | 3 | 264 / 14.16 | 87 / 14.73 | 258 / 14.16 | — | 264 / 14.16 | — | — | Unchanged |
| moinho-do-pico-vermelho | 3 | 226 / 4.94 | — | — | — | 21 / 4.94 | — | — | Unchanged |
| aerogare-civil-das-lajes | 3 | 131 / 11.26 | 201 / 7.94 | 131 / 11.26 | — | 102 / 11.26 | — | — | Unchanged |
| igreja-de-sao-martinho-funchal | 3 | 26 / 7.83 | 15 / 2.22 | 21 / 7.83 | — | 21 / 7.83 | — | — | Unchanged |
| pacos-do-concelho-de-velas | 3 | 52 / 5.02 | 42 / 4.37 | 52 / 5.02 | — | 28 / 5.02 | — | — | Unchanged |
| octant-ponta-delgada | 3 | 77 / 16.73 | 45 / 3.81 | 53 / 16.73 | — | 72 / 16.73 | — | — | Unchanged |
| igreja-das-angustias-horta | 3 | 190 / 8.36 | 48 / 2.38 | 154 / 5.67 | — | 190 / 8.36 | — | — | Unchanged |
| igreja-do-porto-da-cruz | 3 | 24 / 8.04 | 21 / 4.34 | 24 / 8.04 | — | 24 / 8.04 | — | — | Unchanged |
| termas-do-carapacho | 3 | 14 / 12.60 | 21 / 17.36 | 12 / 11.06 | — | 14 / 12.60 | — | — | Unchanged |
