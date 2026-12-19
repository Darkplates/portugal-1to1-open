# Wave 8 research — Centro

The 91-entry regional catalogue already covered the Paço das Escolas, Biblioteca Joanina,
Santa Cruz, Sé Velha, Alcobaça, Óbidos, Leiria Castle, Nazaré’s fort and Sítio, the Aveiro
canals and bridges, the Costa Nova houses, Pegões, Almourol, Viseu Cathedral, Belmonte Castle
and Serra da Estrela’s Torre. The fourth round adds missing landmarks in the same towns
and extends coverage to Luso, Caramulo, Torres Novas, Alpiarça and Marinha Grande.
[São João de Alporão](https://pt.wikipedia.org/wiki/Igreja_de_S%C3%A3o_Jo%C3%A3o_de_Alpor%C3%A3o)
and [Museu de José Malhoa](https://pt.wikipedia.org/wiki/Museu_de_Jos%C3%A9_Malhoa)
were checked against Wikipedia for names and location before fixing the survey controls.

The plan dimensions are overall projected outer bounds in the model frame from
`data/features-v4`, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
ODbL. Exact signed IDs and individual rings are in [wave8-survey-data.js](./wave8-survey-data.js).
The height column calls out the published full-height measurement. Every other height is a
model reference inferred from the photographed or described structure. Interior dimensions
for Tomar and Coimbra constrain the envelopes of their respective buildings.

| Landmark | Survey plan, m | Height, m | Design and source |
|---|---:|---:|---|
| Sé de Leiria | 48.01 × 88.23 | 24 estimate | The cruciform cathedral and attached cloister are represented. The entrance elevation has three stone portals and matching tall windows between four pilasters. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=14955162) |
| Museu de Leiria | 79.71 × 68.53 | 25 estimate | The former Convento de Santo Agostinho includes a cloister, simple terracotta volumes and the taller independent church frontage. [Leiria municipal museum](https://leiriagenda.cm-leiria.pt/pt/promotores/museu-de-leiria), [Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=73318) |
| Moinho do Papel | 43.09 × 28.97 | 8 estimate | The river-side paper mill at number 13 has a low roof, plain limewashed walls, timber openings and a stone base. The model represents the refurbished mill building. [Leiria municipal museum](https://leiriagenda.cm-leiria.pt/pt/promotores/moinho-do-papel), [published building survey](https://projetos.dhlab.fcsh.unl.pt/files/original/c3db37ed00ae9dc373e56b18dcd532133bbe2ce1.pdf#page=128) |
| Museu do Vidro | 38.94 × 45.39 | 12 estimate | The Stephens residence has a tripartite neoclassical elevation, pilasters, a classical porch, balcony and a roofline balustrade. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71808) |
| Convento de São Francisco | 116.38 × 58.80 | 23 estimate | The historic convent and São Francisco church face the city. The project keeps the adjacent modern auditorium as part of the generic city. A measured study of the church gives an interior length of 42 m and maximum interior height of 17.50 m. [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=23040673), [University of Porto building study, Table 4.1](https://pages.up.pt/~up209614/igrejaRSF.pdf#page=84) |
| Castelo de Torres Novas | 98.53 × 98.74 | 13 estimate for the tallest tower | The local mapped circuit, gate and tower outlines set the medieval hilltop silhouette. Wall base and crest follow the v6 vertex grades in world mode. [Município de Torres Novas heritage guide](https://cm-torresnovas.pt/images/documents/BoletinsEPublicacoes/outras/Guia_Digital_2016.pdf#page=6) |
| Sinagoga de Tomar | 19.87 × 16.51 | 8.6 estimate | The mapped building includes the narrow street elevation; the published room survey gives an interior plan of 9.5 × 8.3 m. The plain exterior uses a single arched entry and a tiled roof. [Município de Tomar](https://turismo.cm-tomar.pt/en/poi/sinagoga-de-tomar), [measured acoustic study](https://comum.rcaap.pt/bitstream/10400.26/38038/1/Moreira_2021.pdf#page=2) |
| Casa dos Patudos | 65.30 × 35.49 | 17 estimate | Raul Lino’s house has a roofed loggia and a green-and-white chequered tower roof. The pattern is constructed from geometry. [Casa dos Patudos](https://casadospatudos.pt/) |
| Igreja de Santa Maria de Marvila | 19.69 × 48.53 | 20 estimate | The Santarém nave has a low tiled ridge, white plaster, a gable cross and the deeply framed Manueline portal. [Município de Santarém](https://www.visitesantarem.pt/lista/igreja-de-nossa-senhora-da-assuncao-de-marvila/), [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70432) |
| Igreja de São João de Alporão | 11.43 × 29.34 | 14 estimate | Warm ashlar reproduces the single nave, Romanesque portal with five archivolts, triangular hood and wheel window. [Município de Santarém](https://www.visitesantarem.pt/en/lista/igreja-de-s-joao-do-alporao-nucleo-museologico-de-arte-e-arqueologia/), [Património Cultural](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=70434) |
| Torre das Cabaças | 10.78 × 10.99 | 31.4 published | The project uses the mapped plinth and the municipality's 9.76 × 7.20 m stone shaft, 26 m high. The bell frame and its eight acoustic pots complete the silhouette. [Municipal dimensional survey](https://www.visitesantarem.pt/lista/torre-das-cabacas/), [Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=70603) |
| Museu de José Malhoa | 71.48 × 41.27 | 11 estimate | The purpose-built park museum has a central portico and two rounded gallery ends. The surveyed entrance is modelled as a separate roof volume. [Cultura Portugal](https://culturaportugal.gov.pt/pt/conhecer/local/mmp-locais/museu-jose-malhoa/), [Universidade NOVA architectural archive](https://research.unl.pt/ws/portalfiles/portal/45904258/Dic_QuemQuem_2ed.pdf#page=166) |
| Museu da Cerâmica | 30.30 × 27.20 | 15 estimate | The former Visconde de Sacavém villa has exposed masonry, a tower, an upper roof storey and canopied entrances in a wooded garden. [Património Cultural](https://imovel2.patrimoniocultural.gov.pt/detalhes.php?code=18557963) |
| Termas de Luso | 49.79 × 34.29 | 12 estimate | The main spa block has a low tile roof, pale render, a long window range and a formal entrance. The public realm and the adjacent water facility keep their baked geometry. [Termas de Luso](https://termasdeluso.pt/historia/) |
| Museu do Caramulo | 72.77 × 62.57 | 13 estimate | The classical museum building incorporates a relocated eighteenth-century cloister. Two surveyed wings, the open court and restrained granite trim distinguish it. [Museu do Caramulo architectural history](https://museudocaramulo.pt/en/museum/architecture/) |
