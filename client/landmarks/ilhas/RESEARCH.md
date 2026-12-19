# Madeira and Azores landmark survey

The local Portugal OSM PBF and W01's extracted features define plan placement. Building
references in `osmIds` are replacements. `sourceRefs` also records non-building evidence
including the waterline, stairs, viewpoints and fumaroles. The lists, anchor coordinates and
local coordinate frames are in [survey-registry.js](survey-registry.js). The feature selection
and known façade sides are in [sites.mjs](sites.mjs). Survey widths are the X/Z extents in that
frame. Dimensions of one member of a set are labeled separately from those of the group.

**Height evidence.** Published dimensions and explicit OSM height tags are called out below.
Other vertical dimensions are working estimates from form, storey counts and terrain. A
model's height test checks the documented target for the represented geometry, including the
local base of a set or the relief of a terrain patch where appropriate. Estimated heights
remain modelling assumptions even when the test passes.

**Ground evidence.** Natural features draw on the W02 Copernicus store. It samples a 16 m
lattice and can smooth steep cliff edges and summit points. Absolute heights quoted by
operators describe the real terrain. The plotted height at the build anchor can differ.

## Madeira

| Landmark | Dimensions and model interpretation | Period and reference |
| --- | --- | --- |
| Sé do Funchal | OSM cross-plan envelope 37.36 × 58.83 m, including separately mapped aisles, chancel and tower. UMa measured the tower at 52.60 m to its finial. Represent the pointed basalt portal, rose, whitewashed side walls, terracotta nave and glazed pointed tower cap. | Late 15th to early 16th century. [Cathedral plan, façade and tower](https://www.catedraldofunchal.com/visita-guiada/p-y0mjyzng/1/), [University of Madeira tower survey](https://digituma.uma.pt/server/api/core/bitstreams/efe6c6b2-9ec7-408e-8d4d-43de0ca8732a/content#page=50) |
| Mercado dos Lavradores | OSM market envelope 53.98 × 86.01 m with mapped courts. A 14 m ridge represents the three-storey complex. Ivory stucco, tiled wings, a taller entrance bay and geometric blue tile panels mark the Estado Novo market. The panels are hand-generated motifs. | Opened 24 November 1940, design by Edmundo Tavares. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/mercado-dos-lavradores/) |
| Igreja do Monte | OSM church 14.20 × 33.92 m. The 22 m twin belfries and 68-step treatment are working dimensions. White masonry, dark-stone dressings, a central Baroque pediment and a steep mapped approach distinguish the site. | The church is of 18th-century origin. The stair and paired façade are shown in photographs from before 1899. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-do-monte/), [Madeira Regional Archive](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/adro-da-igreja-do-monte-anterior-a-1899) |
| Teleférico Funchal–Monte | Operator length 3.2 km, operator fleet 39 cabins, and published rise 560 m. Projected trace follows way 25975745, 17 nodes including 11 tagged pylons. The lower station is 39.35 × 30.46 m. The terminals retain mapped outlines. Steel pylons, twin sags and blue glazed cabins use procedural geometry. Pylon heights, cable sag and displayed cabin density are approximations. | 1999–2000. [Operator history and technical summary](https://madeiracablecar.com/en/about-us/), [Madeira Tourism Board elevation difference](https://visitmadeira.com/en/means-of-transportation/funchal-cable-car/) |
| Cabo Girão | 15.34 × 15.26 m surveyed platform envelope. Glass plan follows the OSM polygon, with steel rails and a working structural depth and guard envelope of 3.2 m. The official promontory elevation is 580 m. The model's deck elevation derives from W02 on the landward edge, where the source grid smooths the cliff. | Original outlook 1938. Glass extension 2012. [Madeira Cultural Directorate](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/miradouro-do-cabo-girao), [IFCN programme, page 91](https://ifcn.madeira.gov.pt/images/Doc_Artigos/CaboGirao/Relatorio_do_Programa_-_PECG_Final.pdf#page=91) |
| Casas Típicas de Santana | Five mapped thatched structures at the public cluster. The first is 3.96 × 6.32 m and all five are tagged 4.5 m high. Each house retains its footprint centre and orientation. Low overhanging straw, a steep triangular silhouette, white gables, red doors and blue frames provide the identifying appearance. | Vernacular agricultural house type. The current visitor cluster includes preserved examples and working exhibits. [Madeira Tourism Board](https://visitmadeira.com/en/where-to-go/madeira/north-coast/santana/casas-de-santana/) |
| Pico do Arieiro | OSM radar base 23.93 × 23.90 m, tagged height 16 m. Large white hemispherical radome above a cylindrical riser and a separately mapped viewpoint with a stone rim and steel guard. The peak is 1,818 m above sea level. | Modern installation initiated around the turn of the 21st century. [Regional Government radar station](https://www.madeira.gov.pt/srei/Pesquisar/ctl/ReadInformcao/mid/5334/InformacaoId/150810/UnidadeOrganicaId/40/LiveSearch/tomada%20posse), [Madeira Tourism Board summit](https://visitmadeira.com/pt/onde-ir/madeira/cordilheira-central/pico-do-areeiro/) |
| Piscinas Naturais do Porto Moniz | Mapped multi-basin envelope 139.94 × 76.04 m. Official swimming area is about 3,800 m², solarium 3,210 m² and depth approximately 2 m. Draw the irregular turquoise water planes inside basalt ledges. The largest exposed modeled rock reaches 4.2 m above sea level as a working visual target. | Natural lava formation with a modern bathing complex. [Madeira Tourism Board](https://visitmadeira.com/pt/onde-ir/madeira/costa-norte/porto-moniz/piscinas-naturais-do-porto-moniz) |
| Fortaleza de São Tiago | 80.59 × 56.22 m OSM outline. Battery polygons carry 4, 6, 9 and 13 m tags. Tallest battery with a 2 m sentry-box target accounts for the 15 m working top. Stepped ochre batteries, dark coping, tiled quarters and small conical guard roofs. | Main campaign from 1614, with later batteries and 1806 sentry boxes recorded in OSM. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/monumentos-e-arquitetura/), [Regional Archive on coastal fortification](https://abm.madeira.gov.pt/wp-content/uploads/2019/10/DossierDivulga%C3%A7%C3%A3o_JAS_Nov2019.pdf#page=19) |
| Palácio de São Lourenço | Main mapped volume 83.51 × 49.76 m, with a round cistern and detached bastion and lookout footprints. Four-storey 17 m working envelope. Pale plaster and terracotta above dark regional stone, with distinct towers at the frontage. | First half of the 16th century with later Manueline and Mannerist phases. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/palacio-de-s-lourenco/), [IFCN on the regional building stone](https://ifcn.madeira.gov.pt/pt/areas-protegidas/cabo-girao.html) |
| Ponta de São Lourenço | IFCN describes a 9 km peninsula including the offshore extension. This landmark localizes the visitor terminus. The 19.42 × 8.88 m mapped Casa do Sardinha has a 5.2 m working ridge, dark stone walling and tile. A 448 m diameter DSM sample window covers the lookout, with the pier tied to its separate OSM area. The surrounding peninsula uses world terrain. | Volcanic basalt and sedimentary exposures, with a modern trail shelter and lookout. [IFCN protected area](https://ifcn.madeira.gov.pt/pt/areas-protegidas/parque-natural-da-madeira/ponta-de-sao-lourenco.pdf?tmpl=component#page=1), [PR 8 trail](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/machico/pr-8-vereda-da-ponta-de-sao-lourenco/) |
| Cristo Rei do Garajau | OSM gives the statue 3 m and supplies the surrounding plaza polygon. Use an 8 m working total including the pedestal, on an approximately 5.4 m plinth. Light masonry and outstretched arms face the Atlantic. | Inaugurated in 1927. Sculpture by Georges Serraz. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/estatua-do-cristo-rei-do-garajau/) |
| Farol da Ponta do Pargo | 31.27 × 27.38 m surveyed compound. AMN publishes the 14 m tower, which has a square white shaft, dark trim, glazed lantern and red cap. The tower centre uses the separate named OSM lighthouse point. | Operational since June 1922. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldaPontadoPargo.aspx) |
| Teatro Municipal Baltazar Dias | 36.08 × 44.65 m and 16 m tagged height. Axial pediment, theatre entrance arcade, shallow balconies, pale stone details on cream wall and the terracotta roof. OSM levels and footprint guide the exterior rhythm. | Opened in 1888. The Italian theatre plan influenced the design. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/teatro-municipal-baltazar-dias/) |
| Monte Palace | 25.09 × 15.18 m mapped main house and four tagged storeys. Use an 18 m working height for the roof and tower caps. Layered cream façade, recessed windows, railings and steep rooflets reflect the palatial hotel form. | Palatial house rebuilt on the estate from 1897 under Alfredo Guilherme Rodrigues, with Rhine references. [Garden operator history](https://montepalacemadeira.com/en/history/) |
| Aquário da Madeira | 23.16 × 24.27 m plan of the Porto Moniz fort. Working crenellation height 8 m. Local rough dark stone, compact crenellated enclosure and light-stone portal over an approach deck. | Fort documented in 1730, modern reconstruction on that footprint and aquarium opening in 2005. [Madeira Tourism Board](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/forte-de-sao-joao-baptista-porto-moniz/) |
| Igreja Matriz de Machico | 39.52 × 25.59 m. Estimate 25 m to the bell tower. White massing, dark corner stones and terracotta, with a pointed multi-layer portal and single tall belfry. The portal geometry evokes the late-Gothic archivolts. | Late 15th or early 16th century with 17th- and 18th-century work. [Madeira Tourism Board](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/machico/igreja-da-nossa-senhora-da-conceicao/) |

## Azores

| Landmark | Dimensions and model interpretation | Period and reference |
| --- | --- | --- |
| Portas da Cidade | 19.10 × 1.46 m oriented OSM plan and 10 m tagged height. Three through arches of unequal height, pale infill, black basalt blocks, cornices and a central shield. | Built 1783. Relocated in 1952 to Praça Gonçalo Velho. [Azores Tourism Board](https://www.visitazores.com/explorar/portas-da-cidade), [Regional heritage guide, page 25](https://www.visitazores.com/storage/media/2022/03/pt.pdf#page=25) |
| Igreja Matriz de São Sebastião | 54.62 × 36.75 m mapped church. Estimate 30 m to its single clock tower. Pale stucco against dark stone mouldings, terracotta nave roof, lacy portal and an upper circular tracery window. | Late Gothic / Manueline church of the 16th century with Baroque additions. [Azores Tourism Board](https://www.visitazores.com/explorar/sao-sebastiao-church) |
| Miradouro da Vista do Rei | Surveyed point faces 020° towards Lagoa Verde and Lagoa Azul. The viewing lip uses an approximately 15.8 × 5.5 m platform and 1.45 m finished guard target, inside the mapped footway area. The real caldera and twin lakes come from world terrain and water. | The name commemorates the royal visit of 1901. Modern stone and metal parapet. [Regional trail map](https://trails.visitazores.com/sites/default/files/pr_03_smi_-_vista_do_rei_4.pdf#page=1), [Protected landscape](https://www.visitazores.com/explorar/protected-landscape-of-the-sete-cidades-lake) |
| Caldeiras das Furnas | Town site OSM envelope 88.86 × 51.59 m. Seven hot-spring markers give positions including Caldeira Grande, Seca and dos Vimes. Basalt basins, yellow mineral coloration and diffuse steam use working radii of roughly 1–3.2 m and a 3.3 m main plume. | Active natural hydrothermal vents with modern protective edgework. [Azores Spatial Planning landscape inventory](https://ot.azores.gov.pt/up/22) |
| Tanque Termal do Parque Terra Nostra | Pool 60.59 × 60.91 m and about 13.8 m across the mapped island surface. Mineral-ochre water, dark coping, pale edges and low island trim, with 1.8 m working structural height above local ground. | Original 1780s tank; current expanded form dates from 1935. [Park operator thermal history](https://www.parqueterranostra.com/en/the-thermal-waters/history-of-these-waters/) |
| Miradouro da Lagoa do Fogo | Use the OSM viewpoint bearing 140° with an estimated 9.2 × 3.7 m stone lip and 1.4 m guard. The 2.8 km mean diameter collapse caldera is real terrain. The mapped lake envelope is about 2.06 × 1.28 km. | Modern road viewpoint above a caldera that formed about 15,000 years ago. [Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/parques/9/areasprotegidas/105) |
| Gruta do Carvão — Entrada do Paim | 9.24 × 6.96 m mapped visitor building at the cave node, with a 5 m working exterior. A low pale canopy, basalt apron and recessed dark entrance mark the Paim section. | Modern visitor access to the island's natural lava-tube system. [Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/parques/9/areasprotegidas/108) |
| Sé de Angra do Heroísmo | 38.64 × 65.35 m footprint. Estimate 33 m to twin octagonal caps. White plane, dark dressed edges and terracotta roof, broad arcaded galilee, raised pediment with clock, glazed caps. | Foundation stone 1570; current form includes later restoration. [Visit Portugal](https://www.visitportugal.com/pt-pt/content/se-catedral-de-angra-do-heroismo), [Diocese of Angra](https://www.diocesedeangra.pt/a-porta-de-deus-na-cidade/) |
| Fortaleza de São João Baptista do Monte Brasil | Main OSM rampart trace spans about 877 × 639 m and follows the historic outworks over the peninsula. Render stepped dark walls and pale crown courses, with 10 m working section height above local grade. | Late 16th-century fortification commissioned in the Iberian Union. [Municipal trail guide](https://angradoheroismo.pt/monte-brasil-prc04-ter/), [UNESCO historic area](https://whc.unesco.org/en/list/206) |
| Paços do Concelho de Angra | 21.74 × 43.65 m building polygon containing the Wikidata-tagged Câmara point Q5202371. Use 16 m working ridge, classical cream façade with dark stone edging, axial pediment, arcaded entry and shallow balconies. | Present civic building opened 1866. [Municipality](https://angradoheroismo.pt/pacos-do-concelho-de-angra-do-heroismo/) |
| Marina da Horta | Mapped marina 142.39 × 565.18 m. Two actual painted wall traces and three floating pier lines provide the model. Wall faces use original procedural nautical marks; the 3.1 m cross-section is a working estimate. | Inaugurated in 1986 and expanded in 2002. [Portos dos Açores](https://portosdosacores.pt/noticias/marina-da-horta-completa-36-anos-desde-a-sua-inauguracao-em-junho-de-1986/), [Regional tourism photo record](https://azoresphotos.visitazores.com/site/show/659) |
| Piquinho | Peak node at 2,351 m plus separately mapped survey marker. The modeled 224 m diameter sampled summit patch has about 89 m of relief, including the 1.15 m marker and a narrow correction from the smoothed DEM to the mapped crest. Volcanic dark surface and a pale geodetic marker. | Natural volcanic summit; regional park reported marker rehabilitation in 2023. [Azores Natural Parks](https://parquesnaturais.azores.gov.pt/en/noticias/758) |
| Currais da Criação Velha | Scope is a reconstructed grid around Moinho do Frade inside OSM vineyard 180637141, itself about 1,031 × 1,633 m. Clip the representative 7.8 × 11.6 m cells to the mapped parcel and leave the mapped trail clear. Working basalt walls about 0.6–0.7 m thick and up to 1.25 m high. The individual partition centre lines are inferred from the documented typology. | Wine-growing from the 15th century, with much surviving fieldwork and cellars from later centuries. [UNESCO](https://whc.unesco.org/en/list/1117), [UNESCO nomination on wall arrangement, page 110](https://whc.unesco.org/uploads/nominations/1117rev.pdf#page=110) |
| Farol dos Capelinhos | 31.77 × 12.95 m mapped east–west wings. 20 m working tower for the partly buried, decommissioned form. Pale stone walls, black corner details and an unlit lantern, low ash-side roofline. | Established 1903, deactivated during the 1957–58 eruption. [Academia de Marinha lighthouse history](https://academia.marinha.pt/pt/edicoes/EdicoesDiversas/Livro%20ARC-net.pdf#page=49), [Marinha, 2003 photographic exhibition account](https://www.marinha.pt/Conteudos_Externos/Revista_Armada/2003/files/basic-html/page317.html) |
| Vulcão dos Capelinhos | OSM volcano node centres a 928 m diameter wet-mask-clipped sample window with 140.62 m local relief. Regional heritage describes a cone about 160 m high at formation. Weathered brown tuff and ash striations follow the sampled modern topography. | Erupted 1957–1958, adding about 2.4 km² to Faial. [Regional environment archive](https://siaram.azores.gov.pt/vulcanismo/vulcao-capelinhos/_texto.html), [Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/noticias/406) |
| Forte de São Brás | 126.85 × 106.00 m oriented multipart outline, preserving mapped courtyards. 10 m working crest. Dark corner bastions, coping lines, parapet and central stone entry. | 16th-century coastal defensive site; OSM records circa 1580. [Azores Tourism Board](https://www.visitazores.com/explorar/castle-of-st-blaise) |
| Ermida de Nossa Senhora da Paz | 12.59 × 11.83 m building polygon, 8 m working gable height. Measured stair trace is about 52 m in plan. Ten landings and 100 steps; white chapel, dark treads and blue tile-panel accents. | Chapel rebuilt 1764, staircase built 1968. [Vila Franca do Campo municipality](https://cmvfc.pt/conhecer/monumentos/) |
| Fábrica de Chá Gorreana | 37.06 × 48.77 m principal factory polygon. Low rectangular industrial mass, whitewashed façade, rough trim, pitched red roof and a working 8.5 m roof and chimney height. | Factory footprint is tagged 1883. The regional trail documents agricultural history and takes the factory as its start. [Azores Trails](https://trails.visitazores.com/sites/default/files/cha_gorreana_1.pdf#page=2) |
| Moinho do Frade | 6.33 × 6.35 m base footprint. Use an 11 m working top, with a red movable upper body on a dark tapered basalt drum, white sail lattice and red cap. | Present reconstructed mill completed in 2004. [Azores windmill inventory](https://siaram.azores.gov.pt/patrimonio-cultural/moinho-vento/cd-imoinhosvento/pico/fichas/021.html) |
| Farol do Albarnaz | 47.11 × 14.96 m oriented roof plan, with 15 m tower confirmed by AMN. White attached quarters, dark masonry detailing, lantern and warm roof coloration. | In service since January 1925. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoAlbarnaz.aspx) |

Map geometry © OpenStreetMap contributors, ODbL. Produced using Copernicus WorldDEM-30
© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS
by the European Union and ESA. The visual references above informed original procedural work.

## Wave 4 — Tier 2

The plan dimensions, signed replacement IDs and source feature types come from the
local `data/features-v2` OpenStreetMap extraction (ODbL). Measured projected widths
and depths, coordinates, façade bearings and feature IDs are in
[wave4-registry.js](wave4-registry.js). The survey tool retains centimetre outlines
and samples local terrain against `data/tiles-v2`, with the 16 m Copernicus store as
the fallback. Bearings describe the chosen public approach. Photograph and inventory
references informed the exterior forms and colours. The models use original meshes
and procedural material textures.

The table lists vertical references in metres. **Working** heights are model
estimates from the mapped plan and the exterior proportions. Geometry tests check
against those working targets or the cited dimensions. Lake and mountain elevations
are above sea level.

### Madeira and Porto Santo

| Landmark | Date or form used | Vertical reference | Sources |
| --- | --- | --- | --- |
| Câmara Municipal do Funchal | 1758 Carvalhal palace, three storeys, ordered stone bays, a central portal and an open court | 21 m, working | [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/pacos-do-concelho-do-funchal/) |
| Igreja do Colégio | Seventeenth-century Jesuit church, carved central composition, lateral niches and a belfry at the tagged viewpoint | OSM tags the main mass at 17 m. 23 m for the belfry, working | [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/apaixonados-por-cultura/patrimonio/monumentos-e-arquitetura/igreja-do-colegio/) |
| Igreja do Socorro | Completed in 1768. Rendered masonry, volute front and a side belfry | 16 m, working | [Funchal municipal inventory](https://services.funchal.pt/inforoteiroturistico/index.php?pag=r23), [Visit Madeira](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-do-socorro/) |
| Museu CR7 e Praça do Mar | The museum forms the lower frontage of the 2016 hotel complex. The model includes the shared footprint, balcony strips and coloured entrance panel | 14 m, working | [Madeira regional gazette](https://joram.madeira.gov.pt/joram/1serie/Ano%20de%202016/ISerie-134-2016-08-01.pdf#page=66), [Museum opening coverage](https://observador.pt/2016/06/06/novo-museu-cr7-com-o-triplo-do-espaco-e-novas-interactividades/) |
| Estátua de Cristiano Ronaldo | Bronze football figure installed in 2014, moved to the museum frontage in 2016. Original stylised figure at the mapped point | 3.40 m published figure height | [University of Sheffield Sporting Statues Project](https://offbeat.group.shef.ac.uk/statues/STFB_Ronaldo_Cristiano_1.htm), [Regional gazette](https://joram.madeira.gov.pt/joram/1serie/Ano%20de%202016/ISerie-134-2016-08-01.pdf#page=66) |
| Pico Ruivo | Steep crest, mapped viewing platform and survey marker | 1,862 m published summit. About 12.7 m local correction from the v2 anchor | [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-norte/santana/miradouro-do-pico-ruivo/) |
| Casa de Abrigo do Pico Ruivo | Low hill shelter at the trail junction. Masonry envelope and tile roof | 5.3 m, working | [Visit Madeira trail description](https://visitmadeira.com/en/what-to-do/nature-seekers/activities/hiking/pr-12-vereda-do-pico-ruivo/) |
| Eira do Serrado | Narrow cliff platform, post railing and stone trail | 1.22 m working parapet. Tourism cites 1,095 m, the Madeira inventory and OSM point cite approximately 1,050 m, and the surveyed game anchor is 849.81 m | [Madeira geosite inventory](https://geodiversidade.madeira.gov.pt/index.php/geossitios/madeira/camara-de-lobos/cl01-miradouro-da-eira-do-serrado), [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-sul/camara-de-lobos/miradouro-da-eira-do-serrado/) |
| Cais da Ponta do Sol | 1849 landing, basalt semicircular footbridge arch and stone landing edges on the mapped lines | 8 m working arch deck above sea | [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-oeste/ponta-do-sol/cais-da-ponta-do-sol/) |
| Igreja de São Bento | Sixteenth-century rebuild, dark stone accents, pointed openings and square side tower with a clock | 24 m, working | [Visit Madeira](https://www.visitmadeira.com/pt/onde-ir/madeira/costa-oeste/ribeira-brava/igreja-de-sao-bento/) |
| Capelinha do Calhau | Late-seventeenth-century shrine set into an isolated basalt block at the river mouth | 5.7 m for rock and chapel above the model base, working | [Elucidário Madeirense](https://elucidariomadeirense.pt/pt/a/sao-vicente-capela-de/), [São Vicente municipal heritage](https://visitsaovicente.pt/conhecer/igrejas-e-capelas) |
| Praia do Porto do Seixal | Mapped black-sand harbour beach, with rock and foam accents | 2.2 m for harbour boulder accent, working | [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/pontos-de-interesse-no-porto-moniz/) |
| Poças das Lesmas | Dark lava shelves, pool outlines and a rock arch | 5.1 m rock crest, working | [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-norte/porto-moniz/pocas-das-lesmas/) |
| Véu da Noiva | A narrow white fall on the green north-coast face | 78 m display drop, working | [Visit Madeira viewpoints](https://visitmadeira.com/pt/o-que-fazer/exploradores-da-natureza/miradouros/) |
| Ilhéus da Ribeira da Janela | Cluster of tapered basalt sea stacks. The largest includes the characteristic opening near the summit | 40 m crest, working | [Visit Madeira viewpoint](https://www.visitmadeira.com/pt/onde-ir/madeira/costa-norte/porto-moniz/miradouro-da-ribeira-da-janela/) |
| Igreja da Piedade e Largo do Pelourinho | Fifteenth-century church origins, compact façade, square, garden palms and access steps | 17 m tower, working | [Visit Madeira church](https://www.visitmadeira.com/pt/onde-ir/porto-santo/a-descoberta-da-ilha/igreja-de-nossa-senhora-da-piedade/), [Visit Madeira square](https://visitmadeira.com/pt/onde-ir/porto-santo/a-descoberta-da-ilha/jardim-largo-pelourinho/) |
| Casa Colombo | Low two-storey historic house beside the church with exposed stone trim | 7.3 m, working | [Direção Regional da Cultura](https://cultura.madeira.gov.pt/index.php/casa-colombo-museu-do-porto-santo) |
| Moinhos da Portela | Three vernacular timber mills, masonry plinths, tapered bodies and canvas sails. Restored in 2023 | 7.8 m to sail tips, working | [Visit Porto Santo](https://visitportosanto.app/pt/lieux/moinhos_vento), [Visit Madeira](https://www.visitmadeira.com/pt/onde-ir/porto-santo/a-descoberta-da-ilha/miradouro-da-portela-porto-santo/) |
| Paul da Serra turbines | Three-blade horizontal-axis rotors across several wind farms, with separate models for the tagged 70 m and 136 m rotors and the Bica da Cana V90 | Rotor diameters 70, 90 and 136 m. Hub heights 45 m default, 65 m Vensys, 80 m V90 and 82 m V136 modelled. Local V136 tower variant is unconfirmed | [INEGI/APREN wind-farm survey](https://e2p.inegi.up.pt/reports/parks/portugal_parques_eolicos_2022.pdf#page=48), [Madeira forest management plan](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Florestas/PGF2019/PGF1.pdf#page=48), [Vestas V136 specifications](https://www.vestas.com/en/energy-solutions/onshore-wind-turbines/4-mw-platform/v136-4-5-mw) |

### São Miguel and Santa Maria

| Landmark | Date or form used | Vertical reference | Sources |
| --- | --- | --- | --- |
| Lagoas das Sete Cidades | Coalescent caldera lakes, distinct blue and green surfaces and Ponte dos Regos guards | About 259.5 m at the game anchor. 1.15 m working guard height | [Regional limnology report](https://servicos-sraa.azores.gov.pt/grastore/DSRH/Livro-Lagoas-SMG-2004-2008.pdf#page=130), [Azores Geopark](https://www.azoresgeopark.com/geoparque_acores/geossitios.php?id_geositio=39) |
| Igreja de São Nicolau | 1857 church, one central tower rising from the façade, pointed stone openings and a red roof | 17.5 m, working | [Sete Cidades access survey](https://azoresforall.com/wp-content/uploads/2025/11/guia_sete_cidades.pdf#page=10), [Façade inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/11679/igreja-de-sao-nicolau) |
| Hotel Monte Palace | 1989 hotel shown in disuse, concrete horizontal storeys and dark openings. Its footprint is separate from the Madeira Monte Palace and the Vista do Rei platform | 19 m over five modelled levels, working | [RTP Archive](https://arquivos.rtp.pt/conteudos/degradacao-do-hotel-monte-palace-2/), [Visit Azores trail description](https://trails.visitazores.com/sites/default/files/pr_03_smi_-_vista_do_rei_1.pdf#page=2) |
| Farol do Arnel | 1876 lighthouse, white prism, dark balcony and red-capped lantern | 15 m published tower height. AMN cites 66 m focal altitude | [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoArnel.aspx), [Nordeste municipal bulletin](https://cmnordeste.pt/municipio/wp-content/uploads/sites/3/2014/12/bmn_2t2037.pdf#page=2) |
| Ilhéu de Vila Franca | Surtseyan ring of brown-yellow bedded tuff, a breached lagoon and a scrub-covered rim | 62 m published summit, bounded correction near the OSM survey point | [Parques Naturais dos Açores](https://parquesnaturais.azores.gov.pt/pt/parques/9/areasprotegidas/110) |
| Mercado da Graça | Mid-nineteenth-century market exterior with a rhythmic stone frontage and broad roof envelope. Roof work is documented in 2024 | 11 m, working | [Ponta Delgada municipal rehabilitation strategy](https://www.cm-pontadelgada.pt/cmpontadelgada/uploads/document/file/3724/ate1455167_a2.pdf#page=71), [Diário da República](https://diariodarepublica.pt/dr/detalhe/regulamento/1013-2024-886310440) |
| Vila do Porto Matriz | Early town nucleus. White masonry, dressed stone pilasters, a taller side tower and tiled roof | 22 m, working | [Inventário do Património Imóvel dos Açores](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto_fichas/11_25_110.html) |
| Convento de São Francisco | Seventeenth-century convent and church, eighteenth-century rebuilding, quadrangular cloister and bell tower | 20 m, working | [Inventário do Património Imóvel dos Açores](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto_fichas/11_24_102.html), [Vila do Porto historical fabric](https://www.iac-azores.org/arquivo/iac2018/projetos/IPIA/smaria/vilaporto/vila-porto.html) |
| Forte de São Brás, Vila do Porto | Seventeenth-century cliff fort, mapped masonry edge, white chapel and Castilho memorial | 6.2 m chapel envelope, working | [Explore Santa Maria](https://www.exploresantamaria.pt/explorar/forte-de-sao-bras/), [Regional landscape inventory](https://ot.azores.gov.pt/Unidades-Paisagem-Ficha.aspx?id=76) |
| Farol de Gonçalo Velho | 1927 lighthouse on Ponta do Castelo, square tower, tiled keeper building and red lantern | 14 m published tower height | [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoGoncaloVelho.aspx) |

### Terceira, Faial, Pico, São Jorge and Graciosa

| Landmark | Date or form used | Vertical reference | Sources |
| --- | --- | --- | --- |
| Terceira impérios | Ritual chapel fronts with pilasters, three openings where wide enough, a shaped pediment, coloured outlines and crown motifs. São Sebastião's façade is dated 1918. The official trail includes sites beyond the v2 map coverage | 5.2–8.4 m footprint-derived working heights and 5.3 m for point-only models | [Explore Terceira inventory](https://www.exploreterceiraisland.com/wp-content/uploads/2024/03/ESanto_Ter_webPT.pdf#page=1), [São Sebastião façade field research](https://repositorio.iscte-iul.pt/server/api/core/bitstreams/1775b9d0-6655-4722-b7d7-24bd20cb53e6/content#page=52) |
| Algar do Carvão | Compact mapped legacy entrance with a dark masonry wall and clay roof, plus the mapped sinkhole position | 5.2 m entrance envelope, working | [Os Montanheiros](https://www.montanheiros.com/algarcarvao/) |
| Praia da Vitória Paços do Concelho | Sixteenth-century town hall and seventeenth-century rebuilding, outside double stair and side belfry facing the historic square | 15 m, working | [Câmara Municipal](https://www.cmpv.pt/index.php?op=39), [Explore Terceira](https://www.exploreterceiraisland.com/en/mapa-interativo-en/local/pacos-do-concelho-da-praia-da-vitoria-2/) |
| Praia da Vitória Matriz de Santa Cruz | Founded in 1456, completed in 1517. Pointed portal, rose and dark masonry trim | 24 m, working | [Turismo de Portugal](https://www.visitportugal.com/pt-pt/NR/exeres/380AD22B-490E-4314-B3BA-FD42EF453ED2) |
| Palácio dos Capitães-Generais | Seventeenth-century Jesuit complex, courtyard and ordered masonry frontage | 20 m, working | [Presidência do Governo Regional dos Açores](https://portal.azores.gov.pt/web/palacios-da-presidencia/palacio-dos-capitaes-generais), [Conservation report at UNESCO](https://whc.unesco.org/document/133245#page=13) |
| Igreja da Misericórdia, Angra | Waterfront church begun in 1728, pale blue detailing and a balanced twin-tower front | 25 m, working | [Explore Terceira heritage directory](https://www.exploreterceiraisland.com/mapa-interativo/local/30089/), [OpenStreetMap v2, Q10300254](https://www.openstreetmap.org/way/864657082) |
| Peter Café Sport | Established in its present vicinity in 1918. Blue and white street frontage, small signage and the separately mapped awning | 9.5 m main exterior and 2.9 m canopy, working | [Peter Café Sport history](https://www.petercafesport.com/historia/), [Operator exterior reference](https://www.petercafesport.com/cafe/) |
| Igreja de Santa Maria Madalena | White-tiled façade, dark masonry surrounds, long nave and two towers with pyramidal caps | 25 m, working | [Façade inventory](https://www.municipiosefreguesias.pt/ponto-de-interesse/36239/igreja-de-santa-maria-madalena) |
| Museu dos Baleeiros | The Lajes complex uses the mapped main building and adjacent sheds, with short masonry walls, tiled ridges and broad boat doors | 8.6 m main body and 6.2 m sheds, working | [Museu do Pico](https://museu-pico.azores.gov.pt/museu/museu-dos-baleeiros/) |
| Fajã dos Cubres | Debris-platform settlement with Nossa Senhora de Lourdes and a mapped cluster of small basalt-and-tile buildings beside the lagoon | 11.5 m chapel tower, working | [SIARAM](https://siaram.azores.gov.pt/patrimonio-cultural/fajas-dos-Acores/SJorge/Faja-dos-Cubres-SJ/_intro.html), [Visit Azores](https://www.visitazores.com/en/explore/fajas-dos-cubres-and-faja-da-caldeira-do-sto-cristo) |
| Fajã da Caldeira de Santo Cristo | Shore settlement with a chapel, short walls and clustered low buildings, using the sampled grade for each footprint | 11 m chapel tower, working | [Parques Naturais trail](https://parquesnaturais.azores.gov.pt/pt/parques/6/trilho/28), [Visit Azores](https://www.visitazores.com/en/explore/fajas-dos-cubres-and-faja-da-caldeira-do-sto-cristo) |
| Furna do Enxofre | Basalt access shaft finished in 1939, the 183-step spiral and mapped visitor building | 37 m published shaft depth/height, 5.5 m working visitor building height | [SIARAM](https://siaram.azores.gov.pt/cavidades-vulcanicas/furna-enxofre/_texto.html), [Visit Azores trail guide](https://www.visitazores.com/storage/media/2022/03/guia-pt-bq-0.PDF#page=288) |
| Igreja Matriz de Santa Cruz da Graciosa | Early parish church expanded in the eighteenth century. Dark stone detailing and a single belfry | 23 m, working | [Junta de Freguesia de Santa Cruz](https://www.jf-santacruzdagraciosa.pt/freguesia/locais-a-visitar/8-igreja_matriz), [Explore Graciosa](https://www.exploregraciosaisland.com/mapa-interativo/local/igreja-matriz-de-santa-cruz-da-graciosa/) |

Terceira references distinguish the three-opening masonry façade at Outeiro,
which carries a 1670 date, from the dense painted pediments documented in the
late nineteenth and early twentieth centuries. The Angra examples include
Caridade (1895) and the present Remédios frontage (1959). The regional guide
dates Ribeira Seca to 1889 and São Sebastião to 1918. The crown and paint
compositions are interpreted from this local family. The v2 extract gives few
dates or colour tags for the remaining chapels. [João Leal, typology of the
impérios](https://repositorio.iscte-iul.pt/bitstream/10071/16300/1/Jo%C3%A3o%20Leal%20As%20Festas%20do%20Espirito%20Santo%20nos%20A%C3%A7ores%20Um%20Estudo%20de%20Antropologia%20Social.pdf#page=150),
[Angra dates and photographs](https://recipp.ipp.pt/server/api/core/bitstreams/a0916870-47a5-4bcb-b218-aeda262ac59d/content#page=136),
[Explore Terceira parish guide](https://www.exploreterceiraisland.com/wp-content/uploads/2024/04/Rot-Freg-Terceira-Angra-PT-EN.pdf#page=68)

### Flores and Corvo

| Landmark | Date or form used | Vertical reference | Sources |
| --- | --- | --- | --- |
| Rocha dos Bordões | Regular polygonal basalt columns at the old lava front. The 160 m accent follows an extracted terrain profile near the mapped rock viewpoint | About 20 m column height, published | [Azores Geopark](https://www.azoresgeopark.com/geoparque_acores/geossitios.php?id_geositio=15&lang=EN), [Parques Naturais](https://parquesnaturais.azores.gov.pt/en/parques/4/areasprotegidas/22) |
| Poço da Ribeira do Ferreiro | Waterfall amphitheatre and pond. Nine mapped waterfall nodes drive the placement of the ribbons | 74–146 m working individual drops | [Parques Naturais](https://parquesnaturais.azores.gov.pt/en/parques/4/poi/33), [Visit Azores landscape description](https://mi.visitazores.com/pt-pt/content/flores) |
| Poço do Bacalhau | Narrow white fall above its mapped pool and green cliff | 90 m published drop | [Parques Naturais](https://parquesnaturais.azores.gov.pt/en/parques/4/poi/21) |
| Nossa Senhora dos Milagres, Vila do Corvo | Compact parish church on the lava-delta settlement. Light rendered façade and one side tower | 17 m, working | [Ecomuseu do Corvo](https://ecomuseu-corvo.cultura.azores.gov.pt/patrimonio-corvino/), [Azores regional directory](https://www.visitazores.com/storage/media/2022/03/pt.pdf#page=56) |
| Moinhos da Ponta Negra | Three fixed stone windmill towers beside the coast, red caps and timber sail frames | 8.5 m to sail tips, working | [Ecomuseu do Corvo](https://ecomuseu-corvo.cultura.azores.gov.pt/patrimonio-corvino/), [DGEG Corvo geosite](https://roteirodasminas.dgeg.gov.pt/pt/lista-de-pontos/caldeirao-geossitio-pt-1/) |
| Caldeirão do Corvo | Collapse basin roughly 2.3 × 1.9 km. Two mapped lakes and a terrain section for the gallery | Maximum depth about 305 m published. 297.25 m measured in the sampled gallery section | [DGEG Corvo geosite](https://roteirodasminas.dgeg.gov.pt/pt/lista-de-pontos/caldeirao-geossitio-pt-1/), [Parques Naturais trail](https://parquesnaturais.azores.gov.pt/pt/parques/1/trilho/2) |
## Wave 7

The sequence below ranks the additions by recognisability. The earlier registers
already contained Funchal's market and cableway, Monte Palace, Pico do Arieiro,
Porto Moniz, the Santana houses, Ponta Delgada's gates, Furnas, Lagoa do Fogo's
lookout, Angra's cathedral and the Monte Brasil fort, the Pico summit, Capelinhos
and Horta marina. The Monte basket sledges were the remaining named example in
that part of the brief.

The local ODbL OSM features-v3 extract supplies the positions. Dimensions,
profiles, ornament and the placement of small fittings are working estimates
unless identified as published. Relative elevations use tiles-v4 and the
terrain-v3 store. The models add exterior scenery.

| Landmark | Features represented and sources |
| --- | --- |
| Carros de Cesto do Monte | Three baskets at the mapped departure, with wicker seats, backs and wooden runners. [Visit Madeira](https://www.visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/passear-na-cidade/carrinhos-de-cesto/) · [Museus da Madeira, basket sledge](https://museus.madeira.gov.pt/DetalhesObra/Index/1514?tipo=OBJ) |
| Levada das 25 Fontes | Basin and fern-coloured volcanic amphitheatre with grouped ribbons of spring water. [Visit Madeira, PR 6](https://www.visitmadeira.com/pt/o-que-fazer/exploradores-da-natureza/atividades/caminhadas/pr-6-levada-das-25-fontes/) |
| Miradouro do Guindaste | Two mapped cantilevers, their glass plates, steel railings and inclined underside braces. [Visit Madeira](https://www.visitmadeira.com/pt/onde-ir/madeira/costa-norte/santana/miradouro-do-guindaste/) |
| Miradouro dos Balcões | Volcanic masonry platform and an open railing towards the Laurissilva valley. The approach supplies the alignment. [Visit Madeira, PR 11](https://www.visitmadeira.com/pt/o-que-fazer/exploradores-da-natureza/atividades/caminhadas/pr-11-vereda-dos-balcoes/) |
| Caldeira Velha | Iron-rich thermal waterfall and two mapped pool outlines, with a masonry lip on the lower pool. [Visit Azores](https://www.visitazores.com/explorar/caldeira-velha) |
| Ilhéus dos Mosteiros | Four basalt forms; the mapped individual coastline traces control the horizontal silhouettes. [Azores Geopark, SMG 14](https://www.azoresgeopark.com/geoparque_acores/geossitios.php) |
| Ponta da Ferraria | Basalt edges, tide pool ladder and hand ropes. The ocean shader provides water. [Azores regional trail guide, PRC43SMI](https://trails.visitazores.com/sites/default/files/prc_43_smi_-_pico_das_camarinhas-ponta_da_ferraria_atualizado_0.pdf#page=2) |
| Caldeira do Faial | Basalt tunnel portals and rim railing at the start of the rim circuit. The standalone gallery adds a sample of the adjoining terrain. [Azores regional trail guide, PRC04FAI](https://trails.visitazores.com/pt-pt/trilhos-dos-acores/faial/caldeira) |
| Ponte dos Oito Arcos | Eight openings and masonry voussoirs follow the mapped 101 m crossing and its baked roadway slope. [Câmara Municipal da Ribeira Grande](https://www.ribeiragrande.pt/geo/ponte-dos-8-arcos/) |
| Igreja de São Miguel Arcanjo | Basalt church silhouette, three pointed lower openings, tower and terracotta roof. [Câmara Municipal de Vila Franca do Campo](https://cmvfc.pt/viver/freguesias/sao-miguel/) · [Municipal heritage inventory](https://cmvfc.pt/wp-content/uploads/2025/03/rPDM_VFC%40F5_Caract_fev25.pdf#page=150) |
| Farol da Ribeirinha | The post-1998 roofless shell and replacement beacon. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldaRibeirinha.aspx) |
| Farol do Ilhéu de Cima | Square light tower, three mapped wings, red lantern cap. The tower's 15 m height is published. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoIlheudeCima.aspx) |

### Wave 7 height references

The registry stores the dimension tested in all four presets. Working values
below use the surveyed v4 datum and the visible feature represented in the
model. They are estimates where the source identifies the feature but supplies
no measured elevation or section.

| Landmark | Height | Measurement and evidence |
| --- | ---: | --- |
| Carros de Cesto do Monte | 0.756 m | Runner level to the backrest on a two-seat sledge at the departure datum. The Madeira Ethnographic Museum records a 1.64 × 0.82 × 0.756 m specimen donated by the operators. [Museum object MEM01/2228](https://museus.madeira.gov.pt/DetalhesObra/Index/1514?tipo=OBJ) |
| Miradouro do Guindaste | 3.0 m | Working overall extent from the lower brace to the upper railing of the two cantilevers, including the surveyed 0.56 m difference between the landward endpoints. The municipality identifies the two suspended glass platforms. [Municipality of Santana](https://cm-santana.com/viver-e-investir/participacao-e-cidadania/noticias/detalhe/3359-requalificacao-do-miradouro-do-guindaste-no-faial) |
| Miradouro dos Balcões | 1.2 m | Working height from the viewing platform to the top of the railing on its low curb. The official trail guide shows the platform at the end of the levada route. [IFCN trail guide PR11](https://ifcn.madeira.gov.pt/images/Doc_Artigos/Percursos_Pedestres/PR_11_Eng.pdf#page=2) |
| Ponta da Ferraria | 3.0 m | Working height of the tallest modelled pool-side basalt ledge above mean sea level. The bathing-water profile identifies an open tidal inlet bounded by lava. [Azores bathing-water profile](https://portal.azores.gov.pt/documents/37132/19761109/Ponta_Delgada_2026_perfil_agua_balnear_ferraria.pdf/8db86507-c101-352b-b3bc-3bc826a9ef2d?t=1779876332058#page=1) |
| Caldeira do Faial | 2.9 m | Working portal height from the surveyed path grade at each entrance to the crown of the masonry head. The two entrances are 2.08 m apart in elevation. The regional trail guide identifies a short pedestrian tunnel. [Azores trail PRC04FAI](https://trails.visitazores.com/pt-pt/trilhos-dos-acores/faial/caldeira) |
| Ponte dos Oito Arcos | 9.75 m | Working maximum parapet elevation above the midpoint channel datum. The v4 deck reaches 8.73 m above that datum, plus about 1 m for the parapet. [Ribeira Grande municipal description](https://www.ribeiragrande.pt/en/noticias/2019-08-06/ponte-dos-oito-arcos-com-iluminacao-cenica/) |
| Igreja de São Miguel Arcanjo | 21 m | Retained working height from the church anchor grade to the bell tower finial. The municipal heritage inventory identifies the church and gives no measured tower height. [Vila Franca do Campo heritage inventory](https://cmvfc.pt/wp-content/uploads/2025/03/rPDM_VFC%40F5_Caract_fev25.pdf#page=150) |
| Farol da Ribeirinha | 5 m | Beacon footing to lantern cap. The lighthouse authority describes the post-earthquake beacon as a 5 m mast. Its separate summary lists a 6 m navigational light height. The surviving walls have an estimated silhouette. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldaRibeirinha.aspx) |
| Farol do Ilhéu de Cima | 15 m | Published tower height from the tower datum to the lantern finial. The three wings stand at their own surveyed grades. [Autoridade Marítima Nacional](https://www.amn.pt/DF/Paginas/FaroldoIlheudeCima.aspx) |
## Wave 8

The suggested sites are represented by existing entries, including the
Cabo Girão skywalk, Funchal cableway, Marina da Horta,
Capelinhos tower, Vista do Rei and the fortress on Monte Brasil. The new
selection covers separate fortifications, buildings and church compounds.

The table gives minimum-area plan rectangles of the principal features
measured in projected metres from OSM features-v4. The Pico height is
tagged in OSM and applies to the principal raised mass. Other heights are
working estimates from the plans and exterior representations. Source plans
use © OpenStreetMap contributors, ODbL.

| Landmark | Surveyed plan | Vertical reference | Architectural evidence |
| --- | ---: | ---: | --- |
| Fortaleza do Pico | 74.47 × 59.41 m, [way 146247418](https://www.openstreetmap.org/way/146247418) | 13 m tagged | Fortified enclosure, projecting bastions, retaining walls descending with the hill and a raised inland range. [Direção Regional da Cultura da Madeira](https://cultura.madeira.gov.pt/index.php/fortaleza-de-sao-joao-baptista-do-pico) |
| Igreja de São Pedro do Funchal | 33.17 × 19.77 m, [way 342006164](https://www.openstreetmap.org/way/342006164) | 23 m estimate | White church with dark volcanic trim, lateral belfry, capped tower and stepped crown. [Visit Madeira](https://www.visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/) |
| Quinta Vigia | 35.27 × 19.77 m, [way 324051716](https://www.openstreetmap.org/way/324051716) | 10 m estimate | Pink quinta with pale frames and tiled roofs. The small mirante has its own traced footprint and terrain datum. [Município do Funchal, quintas inventory](https://revisaopdm.funchal.pt/images/PDF_SITE/versao_final/RelatorioFundamentacao_Anexo05_MatrizDescritivadasQuintas.pdf#page=8) |
| Igreja de São Salvador de Santa Cruz | 42.20 × 26.94 m, [way 23599398](https://www.openstreetmap.org/way/23599398) | 25 m estimate | Manueline pointed portal, tiled nave and asymmetrical belfry. [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-este/santa-cruz/igreja-de-sao-salvador/) |
| Igreja Matriz de São Jorge | 42.60 × 26.10 m, [way 136098396](https://www.openstreetmap.org/way/136098396) | 24 m estimate | White Baroque parish church, volcanic trim and a lateral belfry. [Visit Madeira](https://visitmadeira.com/en/where-to-go/madeira/north-coast/santana/sao-jorge-mother-church/) |
| Reid's Palace | 156.12 × 47.19 m, [way 110021264](https://www.openstreetmap.org/way/110021264) | 25 m estimate | Pale rose hotel with repeated window bays, sills and tiled roofs. The long traced hotel footprint follows its headland. [Direção Regional da Cultura da Madeira, historical photographs](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/reids-palace-hotel-entre-1921-e-1938) |
| Palácio de Sant'Ana | 50.50 × 31.00 m, [way 125961563](https://www.openstreetmap.org/way/125961563) | 15 m estimate | Red front with white pilasters, window surrounds, central pediment and a tiled roof. [Presidência do Governo Regional dos Açores](https://portal.azores.gov.pt/web/palacios-da-presidencia/palacio-de-santana) |
| Igreja de São José de Ponta Delgada | 61.35 × 42.77 m, [way 173064532](https://www.openstreetmap.org/way/173064532) | 22 m estimate | Large former Franciscan church on the Campo de São Francisco, with black basalt detailing on white render. [Igreja Açores](https://www.igrejaacores.pt/igreja-de-sao-jose-assinala-300-anos-ao-servico-de-deus-e-das-pessoas/) |
| Convento de Nossa Senhora da Esperança | 92.89 × 89.78 m convent and 22.08 × 13.38 m church, [relation 2748201](https://www.openstreetmap.org/relation/2748201), [way 1211918881](https://www.openstreetmap.org/way/1211918881) | 18 m estimate | Preserves the mapped cloister openings and distinct roofs of the church, adjoining chapel and annex. [Visit Azores](https://www.visitazores.com/explorar/nossa-senhora-da-esperanca-convent-senhor-santo-cristo-church) |
| Igreja de São Pedro de Ponta Delgada | 41.21 × 25.41 m, [way 125965051](https://www.openstreetmap.org/way/125965051) | 21 m estimate | White seafront church with dark stone trim, two façade levels and a single capped belfry. [Governo Regional dos Açores, built heritage selection](https://ot.azores.gov.pt/SARUP-Documento.aspx?area=22&id=31&td=1&tipo=2) |
| Forte de Santa Cruz da Horta | 93.75 × 62.71 m enclosure and 58.21 × 18.03 m lodging range, [way 342531975](https://www.openstreetmap.org/way/342531975), [way 585982458](https://www.openstreetmap.org/way/585982458) | 10 m estimate | Low basalt enceinte and white, tiled lodging wing inside the old landing fort. [Visit Azores](https://www.visitazores.com/explorar/holy-cross-fort) |
| Igreja do Santíssimo Salvador da Horta | 46.42 × 29.54 m, [way 204815279](https://www.openstreetmap.org/way/204815279) | 25 m estimate | Former Jesuit church with twin bell towers, volcanic stone detailing and a white face. [Visit Azores](https://www.visitazores.com/explorar/sao-salvador-church) |

## Wave 30 (W221) church exteriors

The building outlines and the Monte stair trace come from OpenStreetMap
contributors (ODbL), through the existing island survey layouts. The
elevations come from the Copernicus v7 project terrain store at the
same coordinates. These are digital terrain model samples. Door
thresholds, tower sub-footprints, individual stair risers, roof rises,
window sizes and relief depths are modelled dimensions. The evidence
harness checks the exteriors against the original features-v4 rings.

### Igreja Matriz de São Sebastião

Way 784011667 places the broad frontage on local −X and the chancel
on +X. The main portal uses local z = 1.50 m, the shared centre
of the three doorways and gable in the frontal photograph and the
approximate centre of the mapped west edge. No independently surveyed
portal coordinates are available. The outer bays include the side
door surrounds, four upper windows and a trachyte-style rose with
simplified tracery. The main doorway uses the pale `sandstone` palette
as a limestone proxy with nested archivolts, twisted shafts, a crown
and two shield reliefs. The two reliefs use the royal escutcheons
and the saint's arrows as simplified motifs. The municipal inventory
also documents the approach steps along the west and south frontage.
[Ponta Delgada municipal inventory](https://www.visitpontadelgada.pt/fazer/visitar/patrimonio-arquitetonico/arquitetura-religiosa/geo_artigo/igreja-matriz-de-ponta-delgada-paroquial-de-sao-sebastiao),
[frontal photograph](https://commons.wikimedia.org/wiki/File:Igreja_Matriz_de_S%C3%A3o_Sebasti%C3%A3o_-_Fachada_principal.jpg),
[municipal conservation inventory](https://www.cm-pontadelgada.pt/cmpontadelgada/uploads/document/file/3724/ate1455167_a2.pdf#page=137).

The municipal inventory dates the present tower to the seventeenth
century and distinguishes it from the earlier north-east tower,
demolished in 1723. The current square tower is on the south side,
to the right viewed from Largo da Matriz. The front photograph and
the southwest projection of the ring put its model centre at local
(−20.45, +14.95) m. The 6.65 × 6.55 m shaft is a fit inside that
projection. The four clock faces, smaller clock storey, four-sided
faceted cupola, short lantern and cross follow the exterior
references. The 30 m crown is the registry estimate. The west
wall uses three low terrain-fitted courses. Their extents and
individual risers are working interpretations of the photographed steps.
[Ponta Delgada municipal inventory](https://www.visitpontadelgada.pt/fazer/visitar/patrimonio-arquitetonico/arquitetura-religiosa/geo_artigo/igreja-matriz-de-ponta-delgada-paroquial-de-sao-sebastiao),
[photographic record of the cap and clock storey](https://commons.wikimedia.org/wiki/Commons%3AFeatured_picture_candidates/Log/November_2020).

There are lower roofs over the two chapels on each flank and a
separate low roof over the ashlar chancel. Turrets, stone joints
and openings along the chevet are simplified.

### Sé de Angra

Way 680979122 places the north front between x −14.57 and 16.54 m
with its centre at x 0.985 m. The municipal exterior shows the
three full arches, broad access stairs, two crowned towers and
one clock in the central frontispiece. The three upper windows
alternate with small horizontal openings. The tower bells occupy
two storeys. The caps have octagonal profiles and use the shared
procedural blue and white `azulejo` finish. Their curve, 33 m
cross height, 6.9 m tower width and 3.65 m depth between the
outer arches and inner wall are working estimates. The central
bell-cote has two small bells. The graded approach and steps
use the measured front profile with modelled riser spacing.
The low rear range follows the projection on the model's −X side of the mapped
ring. Its precise interior use and roof arrangement remain
unverified. [Angra municipal inventory and exterior photograph](https://angrosfera.cmah.pt/pat-religioso/Igreja-Se/Igreja-SaoSalvador-Se.pdf),
[Turismo de Portugal](https://www.visitportugal.com/pt-pt/content/se-catedral-de-angra-do-heroismo),
[Centro Nacional de Cultura inventory](https://www.e-cultura.pt/patrimonio_item/6280).

### Igreja do Monte

The outline of way 110395735 determines the centre of the front
at x −0.265 m and the narrower, offset chancel. Photo references
inform the central curved pediment, a niche over the large
framed window, the compact dark curved caps and finials, and
the broad stair approach. The archive documents an 1887 clock
on the south face of the eastern tower. The 22 m cross height
is a registry estimate. The widths of the towers, arch profiles,
finial sizes and parapet finish are working dimensions.
[Madeira archive catalogue, page 12](https://arquivo-abm.madeira.gov.pt/api/media?filename=IDD_187_AAC.pdf#page=12),
[archived forecourt photograph](https://cultura.madeira.gov.pt/index.php/olhares-sobre-o-passado/adro-da-igreja-do-monte-anterior-a-1899),
[Visit Madeira exterior photographs](https://visitmadeira.com/pt/o-que-fazer/viver-a-cidade-do-funchal/explorar-a-cidade/igrejas-no-funchal/igreja-do-monte/).

The 7.8 m stair width is a working visual fit to the photographs
and the mapped approach. Way 117220999 runs close to the west
edge, 0.68 m inside it. The model centre is 3.22 m east of the
trace and the top meets the graded adro. The 68 risers are
divided in proportion to the DEM rise between vertices. At
local z 36.20 and 39.61 m the upper end of each run has a
0.63 m landing. The published plan defines the route and the
v7 DEM fixes each vertex height. The tread width, landing length,
stair edges and individual risers are working estimates. The
upper and lower stair vertices span 13.0104 m in v7. The
parapets simplify the mixture of edge masonry and railings.
The side stair west of the church is outside this model.
