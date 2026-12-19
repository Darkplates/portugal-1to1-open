# W19 Portuguese street decor

Worker-side placement uses the decoded L0 tile. It anchors street plates and shopfronts to exposed walls, compares porch and pavement clearance against roads and footprint shells, and uses the tile terrain and draped road elevations for ground fixtures. The renderer instances procedural geometry and sRGB instance colours in tile-local coordinates. There are no imported artwork, models, fonts or logos.

- **Azulejos.** Thirty-six hand-authored procedural designs in six families. The catalogue covers seventeenth-century repeat patterns, single figures, industrial stencil and press-relief designs, Arte Nova borders, monochrome narrative panels and cobalt Porto façades. The atlas service is shared with building and landmark consumers.
- **Street plates.** Exposed corners at the inferred ends of a named street get ceramic Lisbon plates, granite in Porto and granite regions, or enamel elsewhere. Lettering keeps the OSM road name. Lisbon signs support a parish line and accept W23 CAOP metadata keyed by the host building.
- **Commerce.** Pastelaria, café, farmácia, correios, cash machine, tasca, restaurante, talho, mercearia, florista, tabacaria and quiosque. Source point positions and names drive the placement. Lettering uses serif, Deco and modern treatments. Red postal signs and cash machines use generic styling and Portuguese service labels. Terrace sets, pharmacy crosses, menus and newspaper racks share the same instance kit.
- **Life and furniture.** Window-bay-aligned shutters, drying racks, opposing-facade laundry, balcony pots, basil, modern dishes and AC, ceramic house numbers, small kerb stones, cast-iron covers with settlement names, pilaretes, and wrought-iron viewpoint rail sections. June shows paper and sardine garlands in historic Lisbon and Porto. December shows illuminated strings in Baixa and Chiado. Dates follow Europe/Lisbon civil time. W08 still supplies the body for mapped `PT.KIOSK` and mapped bollards, and W06 supplies the main pavement and kerb meshes.

## Public API

```js
// client/decor/build.js, worker-safe
build(tile, opts = {}) // -> {} | { data: DecorData }
// opts = { level?: number, quality?: 'low' | 'medium' | 'high' | 'ultra' }
// DecorData = {
//   batches: [{ model, season, matrices: Float32Array, colors: Uint8Array }],
//   labels: [{ x, y, h, yaw, theme, title, subtitle, w, height, horizontal }],
//   counts: Record<string, number>, triangles: number, draws: number
// }
// season is '' | 'june' | 'december'. Each instance has 16 matrix floats and 3 sRGB bytes.
// Matrices are column-major in [+east, up, -north] metres with absolute height.
// Label x/y are tile-local easting/northing, h is absolute height, yaw is in radians.

// client/decor/poi.js, worker-safe
shopKind(point, tags = point.tags) // -> commercial subtype string | null
shopPointAttr(kind, tags) // -> int. 0 represents the existing unspecified subtype.
SHOP_POINT_ATTRS // frozen string to integer mapping

// client/decor/plugin.js, main thread
export default { id: 'decor', order: 40, init, onTileAdded, onTileRemoved, update, selftest, dispose }
createDecorPlugin({ canvasFactory } = {}) // -> independent plugin instance
seasonForDate(date) // -> '' | 'june' | 'december'
// init(ctx) -> Promise<void>
// onTileAdded(key, group, { plugins: { decor: data } }) -> void
// onTileRemoved(key) -> void
// update(dt, ctx) -> void
// selftest() -> { ok, patterns, tiles, batches, season }
// dispose() -> void

// ctx.services.azulejo, published by init and owned by the plugin
{
  texture,                     // THREE.CanvasTexture, sRGB, mipmaps disabled
  patterns,                    // immutable array of Pattern entries
  get(id),                     // -> Pattern | undefined
  pick(style, seed),            // -> Pattern, deterministic by STYLE and seed
  dispose()                    // plugin-owned. Consumers leave the atlas alive.
}
// Pattern = { id, family, variant, description, repeat, metres, uv: [u0,v0,u1,v1] }
// uv is a bottom-left-origin inset rectangle. metres is the width of one motif.
```

`tile.decor` is optional build-time metadata. Old PTT1 tiles remain valid. Coordinates in
`parishes` and `streetEndpoints` are already relative to the L0 tile.

```js
tile.decor = {
  city: 'Lisboa',                          // optional settlement override for cover lettering
  buildings: { [buildingId]: { freguesia, municipality } }, // W23 CAOP rows
  parishes: [{ name, rings }],             // Float32Array exterior, then optional holes
  poiTags: { [pointId]: { amenity, shop } }, // raw feature tags, if available
  houseNumbers: { [buildingId]: '18A' },   // real numbers, when supplied
  streetEndpoints: { [wayId]: [[x, y]] }, // authoritative ends for the listed ways
};
```

W26 can consume the existing worker payload directly. The plugin attaches its own
`InstancedMesh` children and registers four reusable materials under `decor.*`. It
allocates the local text atlas near the camera, with hysteresis before reclamation.
Distance includes camera elevation and respects floating-origin updates. The worker caps
triangles and label density separately for each preset. W12's patch is applied when its
service or aerial support is available, with standard Three.js fog and a wetness adjustment
for standalone scenes. Per-instance draw culling is by the batch's Three.js frustum bounds,
with distance culling at the tile content bounds.

## Run

```powershell
node --test test/decor/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open [the standalone preview](http://localhost:8080/decor/preview.html). The default scene
uses synthetic Alfama and Baixa streets. Switch the scene, date, civil hour and quality with
the toolbar. The **Azulejo atlas** button opens the pattern catalogue. Append `?tiles=1` to
view baked tiles, `?selftest=1` to draw both scenes in spring, June and December and print
`SELFTEST OK`, or `?tiles=1&selftest=1` for the baked paths. Three.js and OrbitControls use the
prescribed r170 import map.

## Measured validation

Node v24.19.0 on Windows passed **18/18** in **3.824 s**, with no skips. Tests exercised the
worker transport, point encoding, facade and street topology selection, the season boundary
in local civil time, geometry accounting, atlas UVs, shader-hook composition, culling and
disposal using a headless adapter. The local project server returned HTTP 200 for the preview,
seven modules and both baked endpoints. The HTTP responses decoded into real tiles and
produced decor data.

Five warm-ups and 25 measured CPU builds per fixture at high quality. The triangle and draw
counts include batches for all calendar states and the text draw. Bytes cover the transferred
matrix and colour arrays.

| Fixture | Buildings | Roads | Points | Draws | Triangles | Labels | Instance bytes | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Synthetic stress | 1,500 | 183 | 13 | 12 | 59,995 | 115 | 216,946 | 10.94 | 18.60 |
| Camões, `0/0/-172/-207` | 759 | 403 | 769 | 12 | 59,996 | 160 | 388,466 | 30.33 | 46.51 |
| Alfama, `0/0/-170/-207` | 924 | 502 | 524 | 11 | 59,977 | 151 | 253,662 | 21.37 | 31.94 |
| Baixa, `0/0/-171/-207` | 644 | 439 | 881 | 12 | 59,995 | 160 | 377,612 | 29.03 | 37.92 |

A read-only comparison against the Lisbon source feature bucket `0/-11_-13.ndjson.gz`
matched 2,152 tile points by ID. Passing the whitelisted OSM tags changed 138 classifications,
including cafes classified as generic restaurants and shops with no type in their names.

The engine, server, shared codec, ground and building suites passed individually, for 185
checks in total. Running them together during the decor benchmark caused the existing
ground timing check to miss its 30 ms p95 target (45.84 ms). The ground suite passed in
isolation with a 17.98 ms p95.

## Integration requests

1. **W05 facades and landmark materials.** Read `ctx.services.azulejo` after W19 init, or
   resolve it lazily if the materials are constructed earlier. Bind `library.texture` and an
   array of the pattern rectangles as uniforms. Reuse facade world-metre UVs and the art's
   motif width for repeat scale. For a selected cell, use
   `mix(rect.xy, rect.zw, fract(vBldMetres / motifMetres))`. Use a clamped, explicitly authored UV
   for gallery-style panels. The atlas stores sRGB albedo. Bind it as the mesh's diffuse map
   and reuse Three.js's map path, or sample the WebGL sRGB texture once through a custom
   sampler. A tile-material flag or the existing W05 azulejo branch can select these blends
   and preserve plaster, trim and openings. Use the same feature seed for every wall on a
   building. Landmarks can call `get(id)` for a named motif and remap panel geometry UVs into
   the rectangle. Avoid mutating the shared texture's repeat or offset. The plugin owns it.
2. **W04 POI classification.** In `pipeline/bake/mappings.js`, import `shopPointAttr`
   from `../../client/decor/poi.js`. After determining a point kind and its existing attr,
   write `attr ||= shopPointAttr(kind, tags)` before returning the point. The helper returns
   zero for unrelated kinds and the codec already preserves integer attrs. A rebake carries
   the source tag distinctions through the current PTT1 layout. Older tiles keep the fallback.
3. **W04/W23 address and administrative metadata.** Pass `data/enrich/buildings-admin/<zone>/<bx>_<by>.ndjson.gz`
   rows by building ID into the `build` tile's `decor.buildings`. Persist this and any available
   addresses or street endpoints as optional worker metadata if exact names are required at
   runtime. W01 currently drops `addr:housenumber`; preserve that key when addresses are
   added. A local street graph can expose complete named-chain terminals via
   `decor.streetEndpoints`. Keep the old fields and binary version for existing tile compatibility.
4. **W26 preset changes.** The current worker call keeps high placement density and the
   plugin varies draw distance, label count and resolution at runtime. To vary geometry
   density in the live engine, pass `quality` in worker opts and invalidate or rebuild any
   cached decor payloads when that worker quality changes. The preview exercises all four
   placement presets directly.

## Limitations

- The existing bake drops detailed shop tags, which the plugin approximates using POI kind
  and name. An eligible POI needs an exposed local wall with clearance. Real storefront
  lettering uses plain text. The generic words `Correios` and `Caixa automático` stand in for
  network branding. Current building rendering uses its own procedural tile material until it
  consumes the atlas service.
- Street endpoints are inferred by matching same-name vertices in each tile. Clipped
  border ends are suppressed. Long streets and buildings owned by neighbouring tiles can
  leave missing signs. Label quotas preserve other details on dense tiles. The parish fallback
  uses approximate historic-area bounds and omits uncertain labels. House numbers without
  address metadata are seeded decorative values. Covers are inferred from roads and bear the
  settlement name when one is available.
- The balcony alignment uses nominal W05 floor heights and facade bay width. Laundry,
  railings, chairs and service equipment are decorative geometry without collision or
  municipal survey. The flat Lisbon bake verifies placements and limits without terrain relief.
- Native WebGL shader compilation, visual review and the 1440p GPU frame-rate target
  remain integration checks. The measured timings cover CPU placement and packing.

## Sources

The patterns and shapes use original geometry and paint routines. Reference pages were used
for types, proportions, context and terminology.

- Seventeenth-century geometrical and floral faience, independent blue motifs, and narrative
  blue-and-white panels. [Museu Nacional do Azulejo padrão](https://raiz.museusemonumentos.pt/DetalhesObra/Index/1120550?tipo=OBJ),
  [figura avulsa collection](https://raiz.museusemonumentos.pt/DetalhesObra/Index/1026063?tipo=OBJ),
  [Museu de Estremoz motif inventory](https://www.cm-estremoz.pt/anexos/view/sala-23-piso-1#page=2),
  [Património Cultural panel and period description](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=71876).
- Polychrome industrial façades and ceramic repeat vocabularies, including Viúva Lamego and
  Sacavém. [Az Infinítum Lamego depot](https://redeazulejo.letras.ulisboa.pt/pesquisa-az/ficha.aspx?IPR=-1&id=4949&lang=PO&ns=211000),
  [Sacavém collection record](https://redeazulejo.letras.ulisboa.pt/pesquisa-az/ficha.aspx?IPR=5679&id=556&lang=po&ns=214000).
- Aveiro floral curves and friezes and Porto cobalt façades. [Museu Arte Nova](https://www.cm-aveiro.pt/visitantes/arte-publica/patrimonio-edificado/poi/museu-arte-nova-antiga-casa-major-pessoa),
  [Arte Nova collection](https://museusdeaveiro.cm-aveiro.pt/museu-arte-nova/exposicao-permanente),
  [Capela das Almas inventory](https://imovel.patrimoniocultural.gov.pt/detalhes.php?code=74379),
  [Porto architectural routes](https://visitporto.travel/storage/01HRWD8CP86A9FET1DPYHAX0V1.pdf#page=32).
- Lisbon corner plates, lioz and ceramic types, numbering and CAOP geography. [Lisbon topographic
  plates](https://revelar.lisboa.pt/explorar/toponimia/placas-toponimicas),
  [municipal plate guide](https://www.lisboa.pt/fileadmin/informacao/publicacoes/topon%C3%ADmia/guia_de_apoio_gestao_parque_placas_toponimicas_cidade_lx.pdf),
  [municipal boundary map](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planeamento_urbano/REOT/7_SUP_BM_1589.pdf#page=29).
- Traditional commerce, serving and displaying goods close to the facade, pharmacy crosses and
  banking terminology. [Lojas com História](https://comercio.lisboa.pt/lojas-com-historia/),
  [historic shop directory](https://www.lojascomhistoria.pt/directory),
  [Lisbon street equipment guidance](https://servicos.lisboa.pt/pedidos/detalhe/ocupacao-do-espaco-publico-instalacao-de-equipamento),
  [INFARMED pharmacy guidance](https://www.infarmed.pt/documents/15786/1067254/022-A2_DL_171_2012.pdf#page=24),
  [Banco de Portugal customer guidance](https://clientebancario.bportugal.pt/pt-pt/perguntas-frequentes?x=2).
- Clothes drying and window plants in the old quarters, with service equipment kept to
  modern archetypes. [Visit Lisboa Fado Route](https://www.visitlisboa.com/pt-pt/lisbon-stories/1-fado-route/pois),
  [Lisbon Hills route](https://shop.visitlisboa.com/pt/products/tram-circuit-hills-tour),
  [Bairro Alto and Bica facade regulation](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_urbanizacao/nh_bairro_alto_e_bica/pu_nh_bairo_alto_bica_regulamento.pdf#page=36).
- June dates, the Lisbon and Porto traditions, basil, street dressing and Christmas in the centre.
  [Turismo de Portugal Santos Populares](https://www.visitportugal.com/pt-pt/content/festas-dos-santos-populares),
  [Visit Lisboa arraiais](https://www.visitlisboa.com/pt-pt/eventos/arraiais-populares-de-lisboa),
  [Câmara de Lisboa Christmas programme](https://informacao.lisboa.pt/noticias/detalhe/lisboa-celebra-o-inicio-do-natal).
- Limestone and dark stone paving, bollards, kiosk terraces and miradouros. The grilles,
  drainage-cover relief and kiosk fixtures use generic profiles. [Arquivo Municipal calçada](https://www.lisboa.pt/fileadmin/informacao/publicacoes/arquivo_municipal/Cadernos_Arquivo_Municipal_17.pdf#page=161),
  [Lisbon street design guide](https://www.lisboa.pt/fileadmin/portal/temas/urbanismo/Manual_espaco_publico.pdf#page=45),
  [municipal drink kiosks](https://comercio.lisboa.pt/resultados-das-hastas-publicas-para-quiosques-municipais/?page_num=3),
  [Miradouro de Santa Luzia](https://www.visitlisboa.com/pt-pt/locais/miradouro-de-santa-luzia).
- Positions, footprints and visible names come from the local bake. © OpenStreetMap
  contributors, ODbL.

## Enum requests

No new enum IDs. The optional W04 integration assigns the currently unused commercial point
`attr` values via `SHOP_POINT_ATTRS`, with 0 retaining its unspecified meaning. The architect
can reserve these values in the shared point contract when applying that integration.

## Wave 8

`makeSites(tile, { includeRoads = true } = {})` supports a footprint-only
query for the shared street-lamp planner. The planner uses the existing party
wall rejection, historic facades and tile-local terrain samples while roads
are sampled directly from baked centreline geometry. Seasonal decor keeps
its existing fixture material and ownership. See [props](../props/NOTES.md)
and [render](../render/NOTES.md) for validation and cameras.

### Integration requests

None.

### Enum requests

None.

## Wave 25 (W155)

Commerce keeps a mapped shop's name when the point lacks a specialised subtype.
The worker rotates through 34 m cells before placing another sign in a cell
and gives named specialty businesses priority within it. In the surveyed
100 m frontage strips, commerce labels went from 0 to 1 on Rua da Conceição,
4 to 6 on Santa Catarina and 1 to 3 on Rua do Souto. The Rua Augusta model
has nine new centreline parasols, three in front of the camera facing the
arch. Nearby food and retail point classification and tile sign
quotas explain part of the sparse fronts. Existing labels also sometimes
fell outside the eye-height camera's view.

Exposed shopfronts facing east, south or west on pedestrian streets can get
a low-profile striped awning. Clearance is checked against footprints and
traffic lanes. Dining venues can place terraces beside the shop or down the
centre of a wide pedestrian corridor with sufficient space on both sides.
Each centre row uses up to three tables and reserves gaps between terrace
sets. The [Lisbon public-space survey](https://informacao.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=40)
describes Rua Augusta's terraces. The fixture checks signs, awning presence
and parasols positioned on the pedestrian centreline.

`makeSites(tile).roadAt(x, y, radius = 16, accepts?)` allows callers to
select road classes before the distance check. `isCommercePoint(point)`
recognises existing baked commerce classes without subtype metadata.
The decor payload schema and placement budgets are unchanged. Timings and
camera definitions are in the [character notes](../characters/NOTES.md#wave-25-w155).

### Integration requests

None.

### Enum requests

None.
## Wave 30 (W200)

In v10 tile `0/0/96/330`, the shared lamp planner generates two unsupported
poles from OSM ways **322992815** (Cais 5) and **322992810** (Cais 6). Removing
each way from the decoded tile removes its corresponding pole from the
plan. Both source ways have `man_made=pier` and `surface=wood`. The tile
encodes them as 1.8 m `FOOTWAY` ribbons at layer zero. Way **1155832123** is
the pedestrian access along Travessa Marginal Rio Douro. Its nearby pole
has pavement below its base.

Reservoir relation **18334925** covers both unsupported poles. The clipped
tile polygon carries 75.00 m. The regional reservoir data used by the
renderer places the surface at 73.20 m. The Cais 5 and Cais 6 poles have
terrain/base heights of 73.01 m and 73.32 m and sit 8.02 m and 3.14 m inside
the regional shoreline, respectively. Neither base is over a Ground road
triangle. The Cais 5 ribbon itself reaches only 73.05–73.13 m at its
source vertices. Cais 6 rises above the surface over part of its length.
These measurements identify submerged geometry and offset lamp bases in
the v10 scene. The shoreline measurements alone cannot establish the real
shoreline or deck elevation.

`water-sites.js` uses Ground's water footprint and deck profiles. The
placement check tests the candidate at its actual elevation. The walker
projection checks banks, island holes and the edges of raised deck
footprints within 1.5 m. The river fixture also checks the case of a base
below a separate bridge deck.

The shared lamp planner filters the fixture before it enters the instance
list or the light-pool index. Cais 5 and Cais 6 each keep one lamp, seated
on their respective 73.70 m decks. See the [deck measurements](../ground/NOTES.md#wave-30-w200),
[lamp integration](../props/NOTES.md#wave-30-w200) and
[tile audit](../life/NOTES.md#wave-30-w200).

### Third round

The deck query selects the surface closest to the candidate elevation
within 0.30 m, including kerbs and baked height quantisation. An upper
bridge no longer masks the lower one. A surveyed bridge or a deck with a
rejected lift can support a placement where an inconsistent inland water
polygon reports a higher level. Marine water and known lake and pool
levels still constrain these placements.

The deck, lifted deck and paved indices build on demand. The worker
queries a 16 m grid of polygon edges when clipping or projecting near a
bank. Marine queries cache the shelter classification by landcover cell.
The street planner gates water placement by the water footprint and
available ribbon bins. The Decor frontage query also skips out-of-range
buildings before constructing or testing their walls.

## Wave 30 (W268)

The Coimbra captures show solid back panels and round table tops under the
parasols. The Decor model used an upright panel and four legs. Neither the
chair nor the menu board had pitch or roll. In the 15 m control around the
reported camera, all 44 former chair feet were 0.406–0.704 m below the
rendered surface. Taking the baked ground at the table centre as the datum
for the whole set buried the legs and exposed the back panels.

The replacement chair has a light frame, four legs and two open-backed
slats. Each table has a square top and four legs. Decor fits the feet
against the upward faces in the live terrain and paving meshes, extends each
leg independently and keeps the seat, table and parasol level. The feet
embed 3 mm to avoid a lit seam. A set spanning more than 24 cm of grade
change across any single piece of furniture is rejected. Life reads the
accepted chair coordinates and the seat height through the Decor service.

Stone detail is confined to the carriageway edge of a raised sidewalk.
Explicit sidewalk sides take precedence. The placement footprint clears
mapped plazas, footway areas and overlapping pedestrian ribbons. At mount
the renderer checks the step against the visible carriageway and sidewalk.
The stone lies along the edge, with its top 1 mm above the highest sampled
corner and at most 9 mm above the lowest. It is omitted where the drop is
absent or the piece would stand proud on a slope. Pilaretes retain their
existing placement path. The collector retains the original admission
budget so the reduced geometry does not spend the remaining allowance on
additional unrelated detail.

The clearance check measures the plan gap from the rotated furniture
footprint to a rendered tree base or lamp base. It covers supplemental Props
trees present in the tile instances and generated lamp posts. Base radii
follow horizontal scale, including yard trees with a separate height scale.
Mapped benches and kiosks are kept at their mapped positions when clear. The Decor plugin
suppresses a conflicting instance in the existing batch and restores it
when the blocker tile leaves. The same check runs regardless of which
neighbour arrives first.
The worker payload and the shared model geometry stay intact. Decor
terraces and kiosks also clear those footprints. Terrace seats stay inside
their owner tile with room for the clearance envelope.

### Interfaces

```js
build(tile, opts = {}) // {} | { data: DecorData } with optional placements
decorSurface(meshes, placements) // undefined | ((tileX, tileY) => height)
// The sampler returns -Infinity where it finds no top face.
fitDecor(data, surface, clear?) // DecorData with fitted batches and terraces
// clear(tileX, tileY, yaw, halfWidth, halfDepth, radius?) => boolean
ctx.services.streetFurniture.decor(key) // fitted DecorData | undefined
ctx.services.streetFurniture.benchClear(zone, e, n, yaw, id) // boolean
```

Placement refs index the worker's existing primitive instance batches.
The fitted data retains the original mesh keys and material families.
A complete parasol set is 308 triangles in three existing primitive
batches, compared with 320 triangles before. On tiles without rendered
pavement in standalone diagnostics, the baked datum remains the fallback.

### Decoded v10 clearance audit

The test spans nine L0 tiles per site. Each violation counts one bench or
kiosk whose footprint falls within 0.60 m of one or more posts or trunks.

| Site | Fixtures before → after | Violations before → after |
|---|---:|---:|
| Faro, Jardim Manuel Bivar | 160 → 150 | 10 → 0 |
| Coimbra, Baixa | 226 → 209 | 17 → 0 |
| Lisbon, Rossio | 177 → 159 | 18 → 0 |

### High-preset v10 audit

The audit compares baseline `a7b1ec7` with the candidate against the same
nine decoded L0 tiles and current Ground builders at each site. Candidate
counts include the worker's sidewalk and polygon checks before Decor reads
the render geometry. The rendered column includes the step and grade checks.

| Site | Baseline kerb anchors | Candidate anchors | Rendered anchors | Removed | Terrace sets before → after | Triangles before → after | Draws before → after |
|---|---:|---:|---:|---:|---:|---:|---:|
| Coimbra, Baixa | 4,535 | 1,729 | 352 | 4,183 | 72 → 65 | 206,106 → 98,470 | 50 → 50 |
| Porto, Ribeira | 4,365 | 2,637 | 350 | 4,015 | 114 → 103 | 469,135 → 363,819 | 101 → 100 |
| Lisbon, Baixa | 834 | 279 | 42 | 792 | 145 → 138 | 539,932 → 516,522 | 115 → 115 |
| Funchal | 2,840 | 1,220 | 373 | 2,467 | 59 → 58 | 163,900 → 99,200 | 42 → 42 |

Other non-kiosk Decor feature counts matched at all four controls. Fitted
terrace sets can be rejected for unsupported slopes, proximity to a trunk
or post, or an owner-tile edge too close to the clearance envelope.

The centre tile build alternated ten-operation batches in one process,
dropping the first two pairs and retaining seven. Figures reflect shared
desktop load. The ratio is the median paired ratio. The last column times
one pass of the new fit across the nine tiles; it includes triangle
indexing, sampling, clearance and matrix packing.

| Site | Build wall median before → after (ms) | Paired wall ratio | Paired thread CPU ratio | Fit total (ms) |
|---|---:|---:|---:|---:|
| Coimbra | 15.575 → 15.305 | 0.982 | 0.918 | 53.594 |
| Porto | 12.231 → 11.397 | 0.932 | 0.872 | 61.579 |
| Lisbon | 15.465 → 15.323 | 1.009 | 1.103 | 45.191 |
| Funchal | 12.683 → 13.798 | 1.077 | 1.128 | 19.588 |

### Verification

```powershell
node --test test/decor/street-furniture.test.js
node test/decor/w268-audit.mjs
```

Use the existing `coimbra-8-de-maio-eye2`, `coimbra-8-de-maio-eye3` and
`faro-bivar-eye2` in `tools/qa/cameras/towns-w33.json`. The Faro pose
shows the palm through the centre of the old bench. The replacement
esplanade pose below is 7.0 m from the table, 1.75 m above the sampled
rendered surface and 4.63 m from the closest baked building.

```json
[
  {
    "name": "coimbra-terrace-7m",
    "lat": 40.20915380988144,
    "lon": -8.429033628045989,
    "h": 38.002083528035044,
    "yaw": 2.879793265790648,
    "pitch": -0.11082259159120236,
    "time": 15,
    "date": "2026-06-21",
    "wait": 25,
    "mode": "fly",
    "weather": "clear_nortada"
  }
]
```

The existing PNGs and CPU geometry support the diagnosis and footing check.
Browser rendering, in-game appearance and GPU timings were outside this run.
The live surface query picks the top Ground triangle in the local footprint.
Independent Landscape canopy meshes are outside the Props instance check.

### Test results

The serial Decor and Life suites passed 139 of 139 in 115.0 s on Node
24.19.0. Two isolated `v7 waterfront terrain` runs each passed 7 of 7,
in 153.9 s and 129.8 s under shared desktop load.

| Site | First run wall / CPU ratios | Second run wall / CPU ratios |
|---|---:|---:|
| Ribeira | 1.108 / 1.008 | 1.038 / 1.053 |
| Ribeira das Naus | 0.966 / 1.005 | 0.984 / 1.000 |
| Cais do Sodré | 0.986 / 0.982 | 0.997 / 1.006 |
| Gaia | 0.926 / 0.884 | 0.948 / 0.942 |
| Aveiro | 1.045 / 1.019 | 0.990 / 1.011 |

Ribeira's absolute candidate wall p95 was 73.58 ms and 66.65 ms
against the W181 reference at 73.83 ms and 64.07 ms. Candidate thread
CPU batch p95 was 44.33 ms in both runs. The gate uses the paired
ratios, with one of wall or CPU required to stay within its limit.
The benchmark also passed in the full suite. Ribeira's wall and CPU
ratios were 1.054 and 1.056, with candidate wall p95 39.99 ms and
thread CPU batch p95 36.50 ms.

The serial repository suite, including the Buildings benchmark, ran
2,761 tests in 810.8 s. It passed 2,759 with zero failures and two
fixture skips. The four targeted street-furniture tests passed again
in 0.505 s after the horizontal-scale correction.

```powershell
node --test --test-name-pattern='v7 waterfront terrain' test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 'test/**/*.js' test/buildings/benchmark.mjs
```

### Integration requests

No tile rebake. Characters' separate mapped bench encounters may use
`ctx.services.streetFurniture.benchClear(zone, e, n, yaw, pointId)` if they
need to follow live Prop bench visibility. The Life square guests already
use that check.

### Enum requests

None.

## Wave 40 (W353)

### Audit and scope

The original kit in `models.js` uses 12 triangles per box or lamp, 32 per
octagonal cylinder and 16 per cone. Counts below exclude the two triangles
per atlas label. W19's street plates, shutters, laundry and pots keep their
original models. No placement quota, road test, source POI, seat or label
was moved to make room for close detail.

| Original assembly | Triangles | Silhouette and depth |
|---|---:|---|
| Ordinary shop | 84 | Seven boxes. The glazing, four uprights and rail occupy only a few centimetres of depth. No sill, door transom or visible stock. |
| Pharmacy | 108 | The two green bars face the wall normal. They offer little area along the street. |
| ATM | 36 | Cabinet, screen and slot without a reveal or hood. |
| Awning | 168 | Seven striped slabs and straight hanging rectangles without side supports. |
| Terrace without / with parasol | 228 / 308 | Square top and straight legs, two slatted chairs and an optional shallow cone with a flat rim. |
| Decor kiosk | 104 | Two cylinders, a cone and two front boxes. The upper drum has no posts or articulated crown. |

The near pass adds stone risers, inset warm window panels, shelves and
stock silhouettes, deeper mullions, a central door with a transom and
handle, brass fascia edges and suspended signs. The existing atlas
supplies the lettering. The projecting pharmacy cross uses green lamp
instances against a darker casing. The ATM gains a hood, stone jambs,
card reader, shelf and screen. The red postal box has a slot, notice and
pedestal. The awning picks up the admitted stripe colours (including
brown pastry, green café and leaf-green grocery), with folded scallop
edges and inclined stays.

The café furniture has octagonal round tops with a metal rim and frame,
crossed folding braces and a parasol skirt and cap. Central tables on
wide pedestrian streets can get a planted slatted windbreak. It needs
additional clearance and support within 35 mm of the fitted table datum.
The two kiosk variants use an octagonal drum with cast posts, a stepped
dome and finial, or a slim flat roof with square jambs. One in three
feature hashes selects the modern treatment. This is a visual heuristic.
Mapped PT.KIOSK bodies remain with Props. Decor only dresses bodies it
owns, leaving existing newsstands and labels in place.

### Interfaces and rendering

- `build(tile, opts = {}) -> {} | { data }` keeps the public entry point.
  The internal placements array also carries front and awning descriptors.
- `placeTerrace(sites, out, anchor, color, parasol, wide = false) -> boolean`
  records the optional screen eligibility alongside the existing mounts.
- `fitDecor(data, surface, clear = () => true) -> DecorData` remaps refs
  through compaction and includes optional `near` descriptors for survivors.
- `closeup(item, batches) -> { parts, hidden }` produces local primitive
  specifications and base instance references to hide. The existing
  `matrix(array, index, spec)` writer is shared by the worker and renderer.
- `createDecorPlugin({ canvasFactory } = {})` retains its existing hooks.
  The plugin reserves extra capacity at mount and packs active parts at
  the ends of the unseasoned box, cylinder and lamp batches. Every eligible
  assembly already has a box. Only cylinder and lamp can add a draw.
  Distance is measured in 3D per anchor, entering at 58 m and leaving at
  62 m. Departures fill holes from the last active slot. The original
  tabletop or modern roof proxy shrinks in place and is restored from
  immutable fitted matrices. The base counters exclude these dynamic tails.
  Extra CPU storage is reserved even when an attached tile is outside
  the close range. No additional shader or texture atlas is needed.

### Checks and measurements

On Node 24.19.0, the Decor suite passed 37/37 in 4.603 s. The two
synthetic street digests pin the original matrices, colours, labels and
counts. Tests cover determinism, clearance rejection, reference bounds,
both kiosk variants, screen eligibility, batch limits, distance transitions,
green cross instances and the emissive shader hook at night (intensity 1.6).
The renderer tests use a Three test double.

A local in-process comparison against `e8346b9` on all six distinct v10
camera centre tiles at all four presets matched all base batches, counts,
labels, draws and triangle totals, and the fitted output with the optional
near descriptors removed (baked height fallback). For Rua Augusta High,
three builds per sample, alternating order, three warm-up and thirteen
retained pairs gave median worker build times 30.505 / 26.038 ms and a
median paired candidate/reference ratio of 0.971 under shared desktop
load. This does not measure frame cost.

`node test/decor/w353-audit.mjs` uses decoded v10, Ground surface fitting
and Props obstacle clearance without yard infill. These are incremental
submitted triangles and batches at the initial 58 m range, including
replacement geometry while the small proxy remains in its base batch.

| Camera | Fronts | Awnings | Tables | Screens | Kiosks | Extra instances | Extra triangles | Extra draws |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| baixa-rua-augusta | 5 | 2 | 9 | 0 | 0 | 401 | 5352 | 0 |
| chiado | 6 | 2 | 3 | 0 | 0 | 279 | 3528 | 0 |
| porto-santa-catarina | 7 | 3 | 3 | 3 | 0 | 370 | 4920 | 0 |
| coimbra-baixa | 7 | 4 | 9 | 0 | 0 | 499 | 6528 | 1 |
| faro-old-town | 2 | 0 | 0 | 0 | 0 | 46 | 552 | 1 |
| funchal | 6 | 1 | 4 | 0 | 0 | 286 | 3672 | 0 |
| chiado-night | 7 | 2 | 3 | 0 | 0 | 307 | 3864 | 0 |
| coimbra-terrace | 5 | 3 | 9 | 0 | 0 | 425 | 5640 | 1 |
| lisbon-modern | 0 | 0 | 1 | 0 | 1 | 29 | 408 | 0 |
| lisbon-cast-iron | 3 | 1 | 2 | 0 | 1 | 178 | 2776 | 0 |

All eight requested cameras passed pose-check with zero displacement.
The two additional Lisbon kiosk poses live in the audit harness and
also passed checkPose. Use the pharmacy at 22:00 for the cross, shelves
and illuminated cases, Porto for screens, Coimbra for table feet and
the two audit poses at 15:00 for the roof profiles. The geometric checks
cannot detect visual occlusion by pedestrians or trees, lighting issues
or z-fighting. No browser was launched. ANGLE High p95 frame cost and
the +0.2 ms target on Rua Augusta remain unverified.

```powershell
node --test --test-concurrency=1 "test/decor/*.js"
node test/decor/w353-audit.mjs
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w353.json --fix --out test/decor/w353-fixed.json
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js
$env:NODE_OPTIONS = '--max-old-space-size=4096'
node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs
```

The fixed file matched the input byte for byte and was removed. The
first isolated waterfront run passed 7/7 in 166.698 s. The second passed
4/7 in 167.679 s, with two site failures and the enclosing test counted
as a third. The paired wall / CPU ratios below use W181 as reference.
The gate accepts wall <= 1.055 or CPU <= 1.020. These Ground tests do
not exercise Decor.

| Site | Run 1 | Run 2 |
|---|---:|---:|
| Ribeira | 0.993 / 1.037 | 1.063 / 1.067 |
| Ribeira das Naus | 1.043 / 1.070 | 1.081 / 1.041 |
| Cais do Sodre | 0.984 / 0.982 | 1.057 / 1.000 |
| Gaia | 0.983 / 0.965 | 0.932 / 0.916 |
| Aveiro | 1.008 / 1.008 | 0.978 / 1.014 |

The full serial run including the Buildings benchmark took 1,730.791 s.
Of 3,270 tests, 3,266 passed, two were skipped, two failed and none
were cancelled. The failing Ribeira subtest (wall 1.070, CPU 1.055)
and its enclosing waterfront budget test account for both failures.

### Integration requests

No tile rebake. Verify the eight views and Rua Augusta ANGLE High p95
in the integrated browser pass. Check repeated approaches through the
58–62 m band as well as a stationary frame.

### Enum requests

None.

### Wave 40 (W353) — Round 2, daylight storefronts

The original display boxes used a warm lamp colour for both their
daytime diffuse response and their night emission. Reducing emissive
intensity alone left a tan rectangle in sunlight. The shared lamp shader
now gives each side pane and the glazed door a cool, dark recess, a
vertical shade gradient, lower daytime roughness, an oblique highlight
and a view-dependent grazing reflection. This is a procedural approximation
on opaque geometry. It does not sample the street or require a reflection
pass. The glass contribution fades out between uNight 0.08 and 0.86.
The two side panes recover their original warm or pharmacy tint at night,
the door stays dark and untagged lamps retain their existing response.

Counters with a display case, three-tier grocery stock and rails of
hanging clothes vary the silhouette behind the joinery. Generic shops
without a reliable subtype use a garment rail, with shelf exceptions
for recognised bookshops, opticians, jewellers and related names.
These fittings and simulated opening times are illustrative.

The eligible retail pool comprises generic shops, groceries, butchers,
florists and tobacconists. A stable hash of the point ID selects metal
roller shutters for 8% of that pool on ordinary days and 28% on Lisbon
Sundays. At uNight >= 0.58 the thresholds rise to 39% and 59%.
These are selection thresholds, not guaranteed percentages per street.
The existing camera-distance test still gates each shutter. Cafés,
pharmacies, ATMs and post offices do not receive shutters.

The existing awning allocation now alternates seeded solid fabric
(one hash bucket in three) and stripes. Fitted panels reach 1 cm into
the wall, with a housing and two stays. The ground-storey allowance
accounts for eave height, nominal floor heights and street grade.
Extension needs clearance at the two front corners as well as the
original centre check. The canopy reserves 16 cm under the estimated
ceiling and folds when the fascia, slab or pharmacy blade leaves
insufficient room. The mounted check also tests local triangle bounds
of bld.detail and bld.roof.tile in the fabric frame. It can conservatively
reject a clear canopy. It only sees meshes available in that tile at fit
time. The fitted copies preserve the worker buffers and base counts.

#### Interfaces

- `fitDecor(data, surface, clear = () => true, meshes = []) -> DecorData`
  accepts the tile's live children for canopy clearance.
- `checkCanopies(items, meshes) -> void` marks blocked fitted copies.
- `closeup(item, batches) -> { parts, hidden, panes }` returns a map
  from part index to pane tag. Tag 1 is a display and 2 is the door.
  The lamp vertex hook decodes the tag from an offset in the linear
  red channel before shading. No new batch or material is needed.
- `patchLamp(material, night) -> void` binds a shared night uniform.
- `shutterShare(date, night) -> number` returns the percent threshold.
  `shutterParts({ anchor, width, fasciaY }) -> Array` supplies the
  shutter, guides, ribs and bottom rail in the box batch.

#### Evidence

On Node 24.19.0 the final Decor run passed 40/40 in 7.597 s. Tests
cover tagged instance colours, shader patch composition and uniform
changes, night tints, display geometry, Sunday rollover, dynamic shutters,
wall contact, plain and striped fabric and a live slab obstruction.
The renderer test uses a test double. No browser or shader compiler
was run, so final appearance from 5 to 40 m and ANGLE p95 are unverified.

Five distinct v10 camera centre tiles across low, medium, high and
ultra matched round 1 (`e06335f`) in all 20 comparisons of raw batches,
labels, counts, triangles and draws. Fitted counts, labels, terraces,
triangles and base draws also matched. Rua Augusta High worker build
medians under shared load were 25.724 ms before and 25.260 ms after,
with a median paired ratio of 0.983 (three builds per sample, alternating
order, three warm-up pairs then thirteen retained pairs). These timings
exclude rendering.

All six pose-check results had zero displacement. The separate fixed
file was byte-identical and removed. The daylight audit uses v10 High,
Ground, Buildings and Props without yard infill. Counts cover the
initial 58 m sphere, not just the camera frustum. Panes exclude shuttered
displays. Triangles and draws are total near additions over the base kit.

| Camera | Time | Open panes | Shutters | Extended / plain awnings | Extra triangles | Extra draws |
|---|---|---:|---:|---:|---:|---:|
| baixa-glass | 10:00 | 15 | 0 | 1 / 0 | 5556 | 0 |
| chiado-counter | 12:00 | 18 | 0 | 2 / 0 | 3936 | 0 |
| porto-santa-catarina | 14:00 | 21 | 0 | 3 / 1 | 5556 | 0 |
| coimbra-baixa | 11:00 | 21 | 0 | 4 / 1 | 6780 | 1 |
| ponte-de-lima | 16:00 | 33 | 0 | 0 / 0 | 5888 | 0 |
| chiado-sunday | 15:00 | 18 | 1 | 2 / 0 | 4692 | 0 |

Use Rua Augusta for the rail, Bénard and Nicola for counters, Porto
and Coimbra for fabric, Ponte de Lima for the small-town street and
Bertrand for the Sunday shutter. Compare the original chiado-night
pose for retained pharmacy and window lighting.

```powershell
node --test --test-concurrency=1 "test/decor/*.js"
node test/decor/w353-audit.mjs --daylight
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w353-r2.json --fix --out test/decor/w353-r2-fixed.json
```

The two isolated waterfront runs used the commands above. Run 1
passed 7/7 in 216.564 s. Run 2 passed 5/7 in 207.657 s. Ribeira
exceeded both thresholds (wall ratio 1.075 against 1.055 and CPU
ratio 1.041 against 1.020), also failing its enclosing test.

The full serial run with the Buildings benchmark took 2,087.838 s.
Of 3,344 tests, 3,341 passed, one failed, two were skipped and none
were cancelled. The waterfront test passed in this run. The single
failure was the Guimarães colour and front-sided eaves assertion
in `test/buildings/eave-courses.test.js:111`. A separate
`node --test --test-name-pattern="v10 Guimar" test/buildings/eave-courses.test.js`
rerun passed 1/1 in 2.271 s with zero leaks on both tiles. The cause
of the initial failure was not established.

#### Integration requests

No tile rebake or enum changes. Check the six daylight cameras and
the original night control in the next integrated capture pass.

### Wave 40 round 3

#### Town shopfronts and residential windows

Indoor commerce now searches only the footprint containing its source
point. Outside points must be within 7 m and within 2.5 m for an
unflagged non-retail host. The planner excludes unsuitable uses and
raised parts, scales headroom to the eave and ground-floor proportion,
and prevents overlapping shops on the same wall. A retail box can use
92% of a wall. Mixed buildings retain at least 1.27 m of total frontage
and other non-retail buildings retain 1.62 m. These are geometric
allowances, not surveyed entrances. Buildings without a commerce point
receive no extra shopfront from Decor. The separate Buildings shader
still controls the underlying ground floor.

Non-ATM fronts span 2.32 to 4.35 m. A central door sits behind the
display glazing, with a threshold, deep jambs, transom and stone or
ceramic edges. A source name is painted in simple lettering without
category subtitles or logos. Missing names keep a plain panel without
an atlas entry. The existing postal and ATM service-token filtering
remains. No generated shop names or chain-specific graphics were added.

The pharmacy cross, grocery shelves, pastry case and café counter
continue to share the existing primitives. Butchers gain a pale counter
and red trim. Barbers gain mirrors and a striped pole and participate
in the seeded shutter schedule. Raw shop tags and existing PTT1 attrs
take precedence over name inference. There is no baked barber subtype
in v10, so a generic hairdresser name without source tags may remain
generic. No change to the bake mapping, schema or enums.

The window planner scales the first upstairs bay to the available
storey height. Paired folded curtains leave the middle open. Pots
also occur on ordinary town façades. Old-quarter racks have attached
supports and fabric edges at the line height. Air conditioners have
a wall-connected bracket and service panel. The modern apartment,
tower and contemporary archetypes proxy construction era when no
year is supplied. A known year before 1970 excludes the unit.
The existing per-tile frequency, triangle and draw gates still apply.

#### Interfaces

- `build(tile, opts = {}) -> {} | { data }` keeps its signature.
  Internal front placements include pointId, hostId and tiled.
  Painted atlas entries carry the panel RGB in paint.
- `shopKind(point, tags = point.tags) -> string | null` also returns
  barber. `shopPointAttr(kind, tags) -> number` retains the v10 mapping.
- `makeSites(tile).wallNear(x, y, options = {}) -> object | null`
  accepts an optional host model from buildingAt.
- `sorted(features = []) -> Array` breaks shared OSM ID ties using
  ring or polyline coordinates. This fixed a real ordering discrepancy
  when the source arrays were reversed.

#### Checks

```powershell
node --test --test-concurrency=1 --test-skip-pattern="1,500-building|dense flat|benchmark|waterfront" "test/decor/*.js"
node test/decor/w353-audit.mjs --towns
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w353-r3.json --fix --out test/decor/w353-r3-fixed.json
```

The selected Decor tests passed 42/42 in 9.028 s. Two dense tests
were excluded by name. The synthetic digests now pin the intentional
changes to proportions, fittings and labels. Dedicated cases check
host ownership, blank panels, clearances, inset doors, tags, era and
duplicate IDs. All 15 distinct v10 camera centre tiles matched under
reversed road, building and point order at High. All 60 tile/preset
combinations stayed within the base budgets.

| Preset | Peak base triangles | Peak base draws | Peak labels |
|---|---:|---:|---:|
| Low | 13,965 | 10 | 44 |
| Medium | 32,926 | 11 | 98 |
| High | 59,836 | 12 | 177 |
| Ultra | 79,807 | 12 | 206 |

Across those High tiles, 559 non-ATM fascia labels matched source
names and 55 fronts had no text. Of 614 fronts, 143 had ceramic trim.
The sample contained 11 barbers, 7 butchers, 19 pharmacies, 59 cafés,
23 pastry shops and 28 grocery shops. Window counts were 601 curtain
pairs, 348 pot assemblies, 74 racks, 2 street lines and 155 AC units.
These are whole-tile counts. The separate near pass across the 18
camera positions added 0–6,216 triangles and 0–1 draws over the
base kit at initial entry, before frustum culling.

All 18 full-scene poses have absolute h at the decoded terrain plus
1.68 m. No isolation or layer overrides are set. Pose-check returned
zero displacement and a byte-identical output, removed after comparison.
Use Lordelo and Leiria-unmarked for blank signs, Paredes and Viseu-Sunday
for shutters, Viseu-butcher for the open counter, Ponta Delgada for the
cross, Funchal for the barber and Beja for groceries. Alfama, Ribeira
and Barredo face drying racks. Leiria-apartments targets the AC unit.
The remaining town poses cover Felgueiras, Lousada, central Viseu and
Leiria, Santarém and Tavira. Target distances are 10, 15 and 19 m.

No browser, rebake, full suite, waterfront or dense benchmark was run
in this round. The audit checks geometry, not rendered visibility,
frame timing or occlusion by other scene layers. Integrated captures
and GPU p95 measurement remain with the architect.

### Wave 40 round 4

Village and hamlet labels select a compact shop kit. For adjacent tiles
without those labels, regional styles with up to 45 commercial points
and either a town label or at most 240 buildings use the same kit.
These are style heuristics. Neither the settlement, church proximity,
building shop flag nor a suggestive name on an unrelated POI creates a
shop. Only mapped points supply shops and their names. Vacant shops
are excluded. Unnamed fronts have no lettering. Existing point subtypes
select cafés, tascas, pastry shops, grocers, pharmacies and butchers.

Fronts up to 2.92 m wide use serif paint or enamel with a pinstripe and
corner fasteners in the shared atlas. A host can have one awning,
including a retracted one, with 45 m spacing within the tile. Dining
fronts get at most one terrace table. Benches use two stone feet fitted
independently to the pavement and 11 m entrance spacing. Southern
dining, grocery and butcher doors get a rail and twelve hanging strips
in the existing near pass. Crowded mapped shop buildings can carry a
smaller wall plaque. A point without a usable wall can have a roadside
board within 22 m, subject to road, water, slope and furniture checks.
No replacement buildings are generated. Quotas and unsafe sites can
still prevent placement outside the sample.

Verification on local v10 data

- `node --test --test-concurrency=1 --test-skip-pattern="1,500-building|dense flat|benchmark|waterfront" "test/decor/*.js"`
  passed 46 tests. The village fixture checks 350 m around Lordelo,
  Soajo, Piódão, Monsaraz, Mértola, Querença, Sete Cidades, Porto Moniz,
  Provesende, Favaios and Ucanha. All 94 retail, food and pharmacy
  points appeared once at High (73 fronts, 8 wall plaques, 13 posts).
  An additional ground and Props clearance check on tiles containing
  those posts lost no signs. Some benches were culled.
- Piódão has no such point in range. The source includes commercial
  building ways, but their use is unavailable as typed commerce in
  the decoded tile. This camera is a plain street control. Querença
  has three boards and no suitable full storefront in the sample.
- `node test/decor/w353-audit.mjs --villages` checked 16 full-scene
  poses in `tools/qa/cameras/polish-w353-r4.json`. Absolute h is
  terrain plus 1.68 m. Pose correction was byte-identical. Reversing
  points, roads and buildings gave identical High output on all 13
  distinct camera tiles. Peak base budgets per tile follow.

| Preset | Triangles | Draws | Labels |
| --- | ---: | ---: | ---: |
| Low | 9412 | 6 | 42 |
| Medium | 10932 | 8 | 72 |
| High | 12066 | 8 | 103 |
| Ultra | 13474 | 8 | 106 |

Near details added up to 4920 triangles and two draws across the
sampled High views before frustum culling. No browser, rebake, full
suite, dense or waterfront benchmark. Rendered visibility, occlusion
and GPU frame times remain for integrated capture review.

### Wave 40 round 5

Historic Pombaline, townhouse and Art Deco hosts in the Lisboa Baixa /
Chiado and Porto Historic styles now use a painted timber or cast iron
shop kit. Timber has beaded stiles, raised panels and diamond capitals.
Iron has collars and diagonal brackets. Stone feet and surrounds vary
between limestone and granite. Only MAT.AZULEJO or an explicit ceramic
cladding tag selects blue and white historic panels. The relief enters
at 22 m and exits at 26 m, using at most 22 existing box instances
(264 triangles) per front. Glass and display furniture retain 58/62 m.

The shared atlas draws shaded gilt or ivory enamel serif lettering from
the OSM name alone. No logo artwork or brand fonts. Explicit brand tags
and trademark symbols suppress names. Decoded v10 points lack general
brand metadata, so historic names without a recognisable trade descriptor
get a plain decorative border in their reserved slot. This heuristic can
omit independent names and cannot identify every trademark. Pharmacy
points get amber and green lidded jars. Haberdashery, sewing and wool
tags select thread spools, with a Retrosaria name fallback for already
mapped shop points lacking raw tags. No new commerce points or bake.

Night review and verification

- The existing full-scene reference `logs/w353-r1/chiado-night.png`
  showed a very dark centre door and dim lettering beside bright glass.
  Added low warm spill to the inset glass and a vertical light gradient
  to the two displays. A shared uniform and per-instance fascia flag
  limit the subtle sign wash to shop fascias. Other atlas users receive
  no added light. Closing a shutter removes all three glass emitters.
- `node --test --test-concurrency=1 --test-skip-pattern="1,500-building|dense flat|benchmark|waterfront" "test/decor/*.js"`
  passed 48 tests. Coverage includes frame geometry, tag selection,
  neutral signs, shader composition and a live night/day/night switch
  restoring exactly three panes per reopened shop in the plugin harness.
- `node test/decor/w353-audit.mjs --historic` checks the 15 full-scene
  poses in `tools/qa/cameras/polish-w353-r5.json`. All use absolute h
  at terrain plus 1.68 m. Pose-check with --fix produced an identical
  file. The twelve Lisbon and Porto views target fronts at 8.6 m.
  Six 23:00 views cover Chiado, Santa Catarina, Porto Baixa, Coimbra,
  Viseu and Monsaraz. High estimates across those six neighbourhoods
  total 11 closed shutters and 105 active panes before frustum culling.
- Reversing point, road and building order reproduced identical High
  output on all seven camera tiles. Peak base budgets per tile follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 13948 | 11 | 44 |
| Medium | 32823 | 12 | 98 |
| High | 59736 | 13 | 177 |
| Ultra | 79723 | 15 | 206 |

Across the 15 views all near details combined added up to 13032
triangles and one draw at initial entry. Historic relief adds no draw.
The QA capture path starts a browser, so no new rendered captures or
proof PNGs were produced. Integrated night exposures, occlusion and
ANGLE p95 still require the architect's capture run. No browser,
rebake, full suite, waterfront or dense benchmark was run.

### Wave 40 round 6

The apparent banner in Tavira was the full fascia, not a second text
layer on the canvas. After canopy clearance, regional fronts now move
their one existing name onto the extended hem. Its centred atlas quad
is 60% of the canopy width and 86% of the 13 cm hem height. A folded
or concealed canopy keeps the shorter name on the wall. Both Tavira
valances passed the fitted geometry check.

Minho, Beira granite, Trás-os-Montes and tagged granite shopfronts use
projecting stone returns. Display glass sits 12 cm behind the outer
edge, door glass about 14 cm behind its painted cheeks. The two-piece
threshold samples the rendered paving at the door. The shell remains
intact. Regional butcher and grocery windows get a slatted crate of
produce within the opening, clear of the pavement and rolling shutter.

Use the existing regional style set for town details. Residential
hardware shares the house number placement and enters at 10 m, leaving
at 13 m. A painted leaf, letterbox slot, handle and open brass knocker
use 17 box instances (204 triangles) per door. The entrance column
uses the facade seed and regional bay rhythm. This approximates the
Buildings shader on irregular or subdivided facades. Commercial hosts
are excluded. Address metadata takes precedence over the existing
deterministic decorative numbers, which are not verified addresses.

Cafe and pastry tables, kiosk tables and other regional dining tables
require explicit pavement-compatible outdoor_seating in the point tags
or tile.decor.poiTags, plus existing clearance checks. The sampled v10
shop and food points had no such raw tags. The 19 poses therefore show
no Decor tables. Synthetic tests include positive and negative cases.
Regional retail and pastry fronts with no available opening_hours close
at the night threshold, even for high shutter seeds. Explicit 24/7
stays open. Other supplied hours retain the existing shutter shares,
without attempting to parse full OSM schedules. Pharmacies and dining
venues keep their existing night lighting. A future data integration
could expose these two tags via the existing optional point metadata.

Verification

- `node --test --test-concurrency=1 --test-skip-pattern="1,500-building|dense flat|benchmark|waterfront" "test/decor/*.js"`
  passed 52 tests. New coverage checks seating evidence, folded and
  extended signs, reveal depth, sill contact, crates, shutter status
  and residential door fittings.
- `node test/decor/w353-audit.mjs --streets` passed on 19 full-scene
  views in `tools/qa/cameras/polish-w353-r6.json`. Pose-check --fix gave
  identical output. Absolute h is terrain plus 1.68 m. Nine day shop
  views cover Lordelo, Lousada, Tavira, Viseu, Guarda, Bragança, Beja,
  Ponta Delgada and Angra. Six oblique door views target 5.85 m.
  Four 23:00 repeats in Lousada, Beja, Viseu and Angra total ten
  closed shutters within the near radius. No isolated layers.
- All ten camera tiles reproduced identical High data with reversed
  points, roads and buildings. Peak base budgets per tile follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 9200 | 6 | 44 |
| Medium | 20036 | 8 | 98 |
| High | 30966 | 8 | 177 |
| Ultra | 37916 | 8 | 206 |

All near details combined added at most 4920 triangles and one draw
per sampled High view at entry, before frustum culling. The audit uses
decoded tiles, Ground and Buildings meshes and Props clearance. It
does not check rendered readability, occlusion or GPU p95. No browser,
proof PNGs, rebake, full suite, waterfront or dense benchmark.

### Wave 40 round 7

Closed retail displays now use a stable point-ID hash. A 40% selection
gets two recessed warm apertures behind continuous shutter slats, with
the centre door and lower courses still opaque. These use the existing
lamp instances at a much lower linear colour than open glass. In a
10,000-ID test 4,078 received the dim display. The proportion is a
population target, so short streets may have a different mix.

Cafés, restaurants, bars, tascas and pharmacies use civil time by tile
zone, cached by minute. Without usable hours the default dark interval
is midnight to 06:00 during night lighting. A pharmacy cross stays in
the permanent lamp group when the three panes turn off. Optional point
tags support 24/7, weekday lists and ranges, off days, split shifts and
overnight intervals. Unsupported calendars such as holiday or solar
rules use the fallback. Raw schedules are generally absent in v10.

Positive outdoor_seating remains the main evidence for a terrace.
An explicit exclusion wins. Without a tag, a dining frontage facing
a pedestrian road or adjacent to a square gets at most one table.
This uses mapped plaza polygons and square points, with the same road,
terrain, slope and Props checks. A bare footway is insufficient.

Historic residential streets now share a drying allowance between
cross-street lines, sagging lines between windows and projecting racks.
The cap is three per named street or unnamed road ID per tile, four at
Ultra, with 8 m minimum spacing. Historical style and residential form
gate the placements. Madeira additionally uses the Buildings island
district for old Funchal. Mixed-use townhouses can have residential
upper floors. Curtains vary in fullness, shutters vary in hinge angle,
and geraniums use single pots or paired bracketed planters. Variation
also selects a higher storey where there is room.

Chronology uses start_date or startDate where available. Known dates
outside 1970–2010 exclude the block fittings. Without a date only
MODERN_APARTMENT gets new enclosed balconies. The boxed side returns,
four coloured panes, aluminium rails and slab use existing instances.
These are style approximations, not a survey of individual balconies.

Verification

- `node --test --test-concurrency=1 --test-skip-pattern="1,500-building|dense flat|benchmark|waterfront" "test/decor/*.js"`
  passed 57 tests, including the live plugin at midnight, Azores time,
  overnight schedules, explicit seating exclusions and drying quotas.
- `node test/decor/w353-audit.mjs --upper` passed. The 20 full-scene
  poses in `tools/qa/cameras/polish-w353-r7.json` use absolute terrain
  altitude plus 1.68 m. Pose-check --fix gave byte-identical output.
  Upper-floor views cover Alfama, Mouraria, Bairro Alto, Ribeira,
  Miragaia, Coimbra Sé, old Funchal, Amadora and Leiria. Six night
  views include the Viseu and Almedina square pairs, Lousada, Angra
  and Chiado at 23:00 and 01:00. One fitted table in Viseu and two in
  Almedina remained within 16 m in both light states. The Lousada
  shutter retained a dim display. Chiado lost twelve glass panes after
  midnight, with the pharmacy cross independent of that change.
- All 13 camera tiles matched after reversing roads, buildings and
  points at High. Counts include 138 window lines, 164 racks, 11
  cross-street lines, 36 enclosed balconies, 107 AC units and 188 dishes
  across those tiles. Peak base budgets per camera tile follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 13985 | 11 | 44 |
| Medium | 32978 | 13 | 98 |
| High | 59963 | 13 | 177 |
| Ultra | 79943 | 15 | 206 |

Near details combined added up to 8088 triangles and two draws per
sampled High view before frustum culling. No browser, proof PNGs,
rebake, full suite, dense or waterfront benchmark. Rendered exposure,
occlusion and GPU p95 remain for integrated review.

### Wave 40 round 8

Public art uses the existing L0 instanced solids and text atlas. Faceted
figures and busts have no facial features. Sculpture uses abstract patinated
blades, and unspecified memorials use a stone tablet. A mapped polygon
contributes its oriented dimensions, capped at 5 m per side. Point defaults
are 0.96 m for a bust, 1.15 m for a tablet and 1.52 m otherwise. A small
plate carries only the OSM name when available and within the atlas budget.
There is a limit of 12 accepted pieces of public art per tile, still subject
to the shared triangle, label and draw caps.

Murals use original geometric colour fields on an incident building or
a coincident wall edge. Without a host ID the edge tolerance is 8.5 cm.
Ambiguous corners are excluded. Explicit wall ways can support their own
painted face along the measured segment. Commemorative plaques require a
facade within 74 cm. Missing hosts, clipped footprints and clearance checks
can leave mapped works unrepresented. The ground fit moves the plinth and
inscription together. A local, reversible instance filter hides a matching
Props statue only while its fitted Decor replacement is visible. Props
retains PT.CROSS and Heritage supplements missing churchyard crosses, so
Decor creates no crosses.

The v10 point payload loses artwork_type and memorial. The tile-local
art-sites.js supplement contains 5,866 candidates in 2,708 cells from the
local OpenStreetMap snapshot (© OpenStreetMap contributors, ODbL). It uses
point IDs where available, host IDs for incident nodes, and local geometry
for ways and two missing mural points. Landmark source IDs and the immediate
vicinity of known monument entries are filtered during extraction. This
index is snapshot-specific and excludes relations. To reproduce it, run
`node test/decor/art-source.mjs` then `node test/decor/art-index.mjs` from
the repository root with the matching local PBF and v10 tiles. The first
script uses a private PBF worker and creates temporary art-inventory.json
in test/decor. The second reproduced the same index hash before the
temporary file was removed. Neither modifies the pipeline or tiles.

Validation used 62 passing Decor tests with the synthetic stress, dense
and benchmark patterns excluded. `node test/decor/w353-audit.mjs --art`
checked the fitted OSM ID and type within 22 m for all 17 full-scene poses
in polish-w353-r8.json, including murals in Lisbon, Porto, Covilhã and
Loures. Eye altitude is absolute ground plus 1.68 m. Pose-check with
`--fix` produced an identical file. A rejected Funchal memorial was dropped
from the initial shortlist. The retained Funchal view targets a statue.
Reversing point, road and building order reproduced High output on all
15 camera tiles. Peak base budgets follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 13982 | 12 | 46 |
| Medium | 33000 | 13 | 100 |
| High | 59950 | 13 | 180 |
| Ultra | 79938 | 14 | 210 |

No browser, proof PNGs, tile rebake, full suite or performance benchmarks.
The numerical checks do not establish visibility through foliage, alignment
with procedural windows or GPU cost. These remain for integrated review.

### Wave 40 round 9

The Almedina regression check found both fitted terrace tables in the
night payload. The earlier square camera faces the restaurant table
(2534386441), with the cafe table (1803288234) behind the camera. The
new set checks both at 23:00. Each table now retains its host point ID.
The lantern and parasol light follow that shop's actual open state via
the same civil clock and weekly rules as its glass. The fitted furniture
stays out across the midnight transition. No additional seating was
inferred. The previous visual absence could not be reproduced numerically.

The condenser is seated below the window against the facade with two
wall-penetrating L brackets. Sills start inside the masonry, and pot
bases meet the top surface. The satellite mast and shutter hinge now
reach the wall. Drying racks use thin rails in place of a deep bottom
plate, with narrower folded cloth and gaps between pieces.

The existing three glass instances encode the room profile in the green
channel above the normal colour range. The vertex hook restores that
channel and projects the view ray into the local pane frame. Three
procedural depth layers show a back wall, illuminated stock or tables,
and a counter. Profiles cover pharmacy bottles, cakes, produce, books,
clothing and dining. Explicit bookshop tags and the Livraria name cue
take precedence over the generic retail rail. With incomplete v10
subtypes, some generic retail shops can still show clothing. There are
no added room textures, render passes or per-shop materials. The room
fades from 28 to 40 m. Foreground stock shares the box batch, follows
opening hours and exits early enough to include the shop's outer corners
in the 40 m limit. Exterior glass and frames keep their previous range.

Validation used 67 passing Decor test executions with the stress, dense,
waterfront and benchmark patterns excluded. Tests cover clock changes,
chair transforms, stock removal and return, shader composition, mounting
geometry and updated deterministic scene hashes. The 20 full-scene
poses in polish-w353-r9.json include seven night views, two terraces,
three upper-floor checks and 15 shop views at 3.15–5.95 m horizontal
distance. Absolute eye height is sampled ground plus 1.68 m. Pose-check
with --fix produced an identical file. The --interiors audit checked
open shops by ID and profile, both sets of table lights, and reversed
input order on all 14 High camera tiles. Peak base budgets follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 13992 | 11 | 46 |
| Medium | 32981 | 13 | 100 |
| High | 59971 | 13 | 180 |
| Ultra | 79923 | 15 | 210 |

Near details peaked at 7,756 additional triangles and at most two
additional draws per sampled High view before frustum culling. No
browser, proof PNGs, rebake, full suite or performance benchmarks.
Shader compilation on the target GPU, visual contrast at night,
occlusion and GPU p95 remain for integrated review.

### Wave 40 round 10

The two pastry shops had no terrace placements before the lighting or
interior passes. In Almedina the inferred pedestrian row was limited to
one table per business. The local v10 replay of commit 3d614df (round 8)
also generated 0, 0 and 1 tables in the three camera directions, matching
the initial round 9 workspace. The historical difference between the
architect's captures was not reproduced from these tiles.

Pastry points missing the source tags now qualify on pedestrian frontages,
squares and mapped pedestrian areas. A paved area can take a second table
if it spans the seating footprint. Near steps the table stays closer to
the facade. Wide named pedestrian streets with sufficient space can carry
a row of three. Explicit seating exclusions, ground fit, obstacle checks,
spacing and tile budgets still apply. The two pastry nodes have no
outdoor_seating value in the local PBF, so this is inferred furniture.
The source lists earlier closing times for Nicola and Rancho than the
v10 fallback. Those hours are absent from the decoded points. The existing
local-midnight fallback still applies there. Furniture remains independent
of the host's lighting and never depends on Life seat occupancy.

The regression harness feeds real ground meshes and Props obstacles to
the Decor plugin with test Three objects. It compares anonymous round 8
tables with round 9 host-linked tables, and toggles night intensity twice.
It counts the non-collapsed base parts and replacement round tabletop,
excluding extra trim, lights and people. The corrected anonymous payload
was also replayed separately with the actual round 8 renderer from
3d614df. Round 9 uses the linked path in the working tree.

| Target | Tables | Round 8 instances | Round 9 instances |
| --- | ---: | ---: | ---: |
| Delícia do Pão, 14:00 | 1 | 22 | 22 |
| Seleção de Sabores, 14:00 | 2 | 44 | 44 |
| Almedina, Rancho row, 23:00 | 3 | 66 | 66 |

Each of the six interior types has three layouts. A stable point-ID pass
prefers the least nearby use within 24 m in the same tile and category.
The blue instance channel carries layout or security mode. Shelving,
products, counter finishes, rail density, pendant and table spacing vary
without additional draws or text. Closed service windows switch to weak
security lighting. Shuttered shops retain either two dim grille apertures
or a single narrow light slot. The pharmacy cross stays independent.

The filtered Decor run passed 70 test executions, including render tests
also loaded by index.js. The --variants audit passed all 20 full-scene
poses (seven at night) and deterministic order checks across 14 camera
tiles. polish-w353-r10.json is byte-identical to round 9, including
absolute altitudes. Peak base budgets follow.

| Preset | Triangles | Draws | Atlas slots |
| --- | ---: | ---: | ---: |
| Low | 13992 | 11 | 46 |
| Medium | 32968 | 13 | 100 |
| High | 59907 | 13 | 180 |
| Ultra | 79903 | 15 | 210 |

Near details peaked at 8,676 additional triangles and at most two extra
draws per sampled High view. No browser, PNGs, tile rebake, full suite,
dense or waterfront benchmarks. The instance checks do not test rendered
occlusion, the Life snapshot, GPU compilation, exposure or frame time.

## Q1 street greenery (window boxes, doorstep pots, climbers)

`plantings.js` is worker-safe and adds no batch or draw: window boxes, pots and
climbers use the existing `box`, `cylinder` and `leaves` primitives. Window
shares are 82% for Alfama/Mouraria and Bairro Alto, 58% for Porto Historic,
Madeira and Algarve, 34% for the Azores, Centro Litoral and Oeste Ribatejo, 28%
for Baixa/Chiado, Coimbra and Aveiro, 22% for Alentejo and Evora, 12% elsewhere
and 6% on modern towers and apartments. Doorstep and shop pots are pavement
seated; climbers keep one wall per building and two per street.

### Root cause of the "invisible" plantings

The earlier diagnosis ("plantings are generated, then dropped by the worker
triangle budget") does not hold on the real tile. Disabling the 2% reserve
altogether still admitted 66 window boxes, 13 doorstep pots and 22 climbers on
`0/0/-170/-207`, against 69/13/22 with it: the reserve added three boxes, not
the feature. It also let the tile exceed the High preset by the reserve
(61,089/60,000), and its rollback path mis-accounted the slice.

The real failure was local sparsity. One bay per building over 924 buildings
left 141 of 193 sampled street points with no window box within 15 m at High,
so a street-level view showed at most the occasional climber (the magenta
bougainvillea blotch). The shared budget was also spent first by heavier facade
extras, so the greenery that was admitted clustered where the round-robin
happened to start.

Two placement defects were found on the way. Window boxes on steep walls could
sit metres under the pavement, because the sill used the footprint datum while
the street in front was higher up the slope (18 instances buried at High before
the fix). Climbers sampled ground at the wall's start vertex instead of at the
drawn anchor. Both are now guarded by `seated()`, which checks every drawn
piece against the ground under it.

### Fix

Greenery is admitted first on each facade, before the heavier extras, and the
admission order round-robins over roads (one facade per street before any
street gets a second round), with per-round quotas. A facade can carry two
window columns, each stacked over up to three floors, so one facade reads as a
planted stack instead of a lone box. The sill planter on a facade that already
received window boxes is skipped to avoid paying twice for the same greenery;
June basil is kept. The collector keeps its original budget contract.

### Measured on the real tile (`data/tiles-v10`, 38.7115 N, -9.1300 W)

Through `buildTilePayload` and `fitDecor`, High: 1,221 greenery instances in
the drawn batches - windowBox 253, doorPot 24, doorTree 5, bougainvillea 22,
plus their foliage beds and flower tufts. Wall distance p50 0.21 m, p95 0.42 m,
max 0.42 m. Height above the street p05 0.19 m, p50 3.99 m, p95 8.24 m, none
below the street. Five window boxes stand within 15 m of the camera
coordinate. Eleven draws, unchanged from the pre-change tile. Ultra reaches
383 window boxes, Medium 98 and Low 6; the 227 streets with buildings each get
their first facade before a second round in the High and Ultra presets.

Existing decor survives: streetPlate 70, shutter 90, curtain 43, railing 27,
terrace 9, houseNumber 9, basil 32. The old sill planter drops to 2 because
window boxes replace it on the same facades.

Cameras: `tools/qa/cameras/savant-decor-q1.json` (4 street-level poses with
absolute h, time 11, 2026-06-14: Largo de São Miguel, Rua de São Miguel, Rua
dos Ferreiros a Santa Catarina and Travessa dos Inglesinhos).

Tests: `node --test test/decor/alfama-plantings.test.js` (2: more than 20
plantings in the drawn batches, each within 0.6 m of a facade and above the
street, plus a named-street density check; Low keeps some and Low <= Medium <=
High) and `node --test test/decor/render.js` (8: includes mounting the real
tile in the plugin and counting visible planting instances at street level).
`node --test test/decor/greenery.test.js` covers determinism, regional shares,
preset budgets, Low thinning and pavement clearance (7). Pose-check flags
`facingWall` on three cameras by design: they face the balconies they exist to
show.

## Q2 window-box greenery readability

The Q1 boxes were admitted but read as dark planks with a few red dots. The
shell was near-black brown (`0x5c4a34`/`0x3e4a3e`), the bed was one flat blob
and the "flowers" were 15 cm tufts. The fix keeps the same primitives, batches
and instancing, so no draw call is added:

- Shells come from `WINDOW_BOX`: terracotta, painted green and white wood
  (`0xa95a3c`, `0xc07a52`, `0x4e7a5a`, `0xdcd6c6`, `0x8a4a30`, `0x628a66`).
- Each box carries a green mass in two `LEAF` greens that overflows the box
  ends and front edge, a second clump in the other green, two or three flower
  heads of 20-27 cm (geranium red/pink/white/crimson, petunia purples), and,
  on two boxes in three, a trailing ivy or geranium stem 20-38 cm below the
  sill.
- Doorstep and shop pots get the same treatment: two greens, two flower
  heads and a stem over the rim on half of them. The sill planter uses the
  brighter greens too.

A box now costs 92-132 triangles against 72-132 before, so the tile budget is
traded for readability: on `0/0/-170/-207` at High the same 60,000-triangle
budget now carries 180 window boxes (was 253), each with two to three times
the visible planting mass; Ultra 277 (was 383), Medium 72, Low 4. Triangles
59,891/60,000, 11 draws, unchanged from the Q1 tile.

Cameras: `tools/qa/cameras/savant-decor-q1.json` was rewritten to street-level
poses found by scanning the real tiles for facades with the most visible
window boxes: eye height 1.70-1.71 m above the client ground, pitch 0.25 rad
up (all within the 0.05-0.25 band), facing facades with three to four boxes at
7-11 m (Rua de São Miguel and Rua do Barão in Alfama, Rua de Santa Catarina and
Calçada do Combro in Bairro Alto/Misericórdia). Pose-check is clean on all
four (no `insideBuilding`, `belowTerrain` or `facingWall`).

Tests: `node --test test/decor/greenery.test.js` and
`node --test test/decor/alfama-plantings.test.js` pass; the box-shell filter in
the latter now uses the exported `WINDOW_BOX` palette. The round-nine pin in
`test/decor/closeup.test.js` was updated for the intentional colour and size
change; every other decor test passes unchanged.

## Q3 climbing greenery and potted trees

The Q2 review accepted the window boxes but rejected the large faceted magenta
and orange balls on a stick: the bougainvillea blotches and the door-tree crowns
were single scaled icosahedra, 1-1.5 m wide, standing on the pavement.

- The `leaves` primitive is no longer an icosahedron. `models.js` builds it as a
  clump of six irregular leaf cards in crossed planes (12 triangles, unchanged
  ledger entry for draws), drawn with the double-sided folding material. No
  faceted sphere remains anywhere in decor greenery.
- Bougainvillea grows on the wall: a terracotta planter at the foot of the
  facade by the door, two stems following the wall, and a flattened irregular
  bract mass of small magenta/green cards that widens from 0.5 m up to a crown
  at the first-floor line. The mass is 2-4.8 m tall; every card corner stays
  within 0.3 m of the facade. Jasmine and other climbers use the same card
  layout in their own palettes.
- Door trees are potted olives or lemons: forked trunk, seven small crown
  cards at several heights and angles, optional fruit. Doorstep pots carry
  four small shrub cards, two flower heads and a trailing stem.

Measured on the real Alfama tile (`data/tiles-v10`, 38.7115 N, -9.1300 W),
High: 11 draws, unchanged; 59,877/60,000 triangles; windowBox 211, doorPot 22,
doorTree 5, bougainvillea 22; greenery wall distance p50 0.25 m, p95 0.45 m,
max 0.56 m; no instance under the street.

Tests: `node --test test/decor/greenery.test.js`,
`node --test test/decor/alfama-plantings.test.js` and
`node --test test/decor/render.js` all pass.

## Q4 lush bougainvillea

The Q3 bougainvillea was ten-odd bract cards over two stems, and the review read
it as bare sticks with scattered confetti. The mass is now built in clusters and
layers, still from the existing `box`, `cylinder` and `leaves` batches, so the
tile keeps 11 draws at High.

- Each plant carries 13-17 bract clusters of 3-5 `leaves` instances plus a rail
  band of 7-10 more. One `leaves` instance is six crossed cards, so a plant is
  342-480 magenta bract cards (542 instances over 8 plants, about 406 cards
  each) against roughly 60 before.
- A green leaf layer of 8-11 clusters hugs the wall behind the magenta, which
  sits out to about 18 cm. The whole sheet stays under 0.3 m from the facade.
- A tapered woody trunk (three cylinders) and 4-6 branches fan out from a
  terracotta planter, thicker at the base than the old two-stem sketch.
- The sheet spreads over 2-3.8 m of wall, from the planter to the first-floor
  balcony rail and above it, in an irregular outline rather than a crown.
- The preset caps fall to 8 climbers at High and Ultra, 5 at Medium and 2 at
  Low. The brief allows 8-12 lush plants instead of 22 sparse ones.

Measured on the real Alfama tile (`data/tiles-v10`, 38.7115 N, -9.1300 W),
High: 11 draws, unchanged; 59,877/60,000 triangles; bougainvillea 8, windowBox
176 (was 211), pots 24; greenery wall distance p50 0.22 m, p95
0.42 m, max 0.56 m. Low keeps one climber and Medium five; Ultra also reaches
the cap of eight.

Cameras: `tools/qa/cameras/savant-decor-q1.json` keeps its four street-level
poses and adds `aljube-bougainvillea` and `bica-bougainvillea`, aimed at the
dense plants nearest those two reviewed landmarks. `pose-check` is clean on all
six.

Tests: `node --test test/decor/greenery.test.js` (its climber cap assertion now
pins 8-12 at High), `node --test test/decor/alfama-plantings.test.js` and
`node --test test/decor/render.js` all pass.
