# W04 tile baker

The baker streams W01's compressed feature buckets and processes one L2 cell per worker job. It writes the binary tile pyramid, a searchable place index, a manifest and bake statistics. Units are projected metres. Tile ownership uses half-open bounds and floor division, including at negative indices.

- L0 preserves whole buildings in the tile containing their footprint bounding-box centre. It clips lines and areas, places points and tree rows, and paints landcover.
- L1 retains buildings of at least 40 m² with a 1 m Douglas–Peucker tolerance and no holes. L1 and L2 retain roads through TERTIARY and PRIMARY respectively.
- L2 uses 32 m massing cells. Union coverage controls the block footprint and the 5% threshold. Footprint area weights building height and the dominant style.
- L3 samples coincident L2 terrain vertices and takes the dominant class in each 4 × 4 L2 landcover neighbourhood. Missing L2 children contribute sea at L3. A common rule chooses which L2 child supplies samples on shared edges.
- Real terrain uses the W02 store for DSM, morphological opening and water. A 16 m lattice with a shared halo selects open ground for forest and for more than 15% building cover within a sampled 48 m disc. The ground surface blends over 32 m and uses bicubic interpolation. Sea samples are clamped at 0 m.
- Roads and rails are densified to 8 m before tile encoding. Bridge decks interpolate by distance along the original line and rise to at least 5 m above ground over water. Tunnel vertices are 8 m below ground.
- Geometry is clipped with Liang–Barsky and Sutherland–Hodgman. The area clipper cancels retraced boundary segments and repackages disconnected shells. W01 multipolygon shells are split into individual vector records that retain the source OSM ID.
- The baker loads the W05 classifier and regional style tables dynamically. The fallback uses explicit height or 3 m per level, defaults to two levels, and uses a flat roof with the generic archetype and default style. Shop flags come from points inside footprints, including courtyard exclusion. The optional W10 registry is used for named and unnamed replacement matching and adds entries to the place index.

## CLI and public entry points

```text
node pipeline/bake/run.mjs --features DIR --terrain DIR|none --out DIR [--zone Z] [--bbox west,south,east,north] [--shard i/N] [--threads K] [--force] [--debug-json]
```

`--zone` accepts a numeric zone ID or its enum name. The geographic bbox selects intersecting L2 cells and leaves their tiles intact. Shard indices are zero-based, with `hash32(zone, bx, by) % N` assigning ownership. By default the CLI uses up to four workers. A single worker handles one cell at a time and can reuse cached feature buckets for its next cell.

```js
parseArgs(args) // string[] -> BakeOptions | { help: true }
discoverCells(options) // BakeOptions -> Promise<Array<{ zone, bx, by }>>
shardForCell(zone, bx, by, count) // (number, number, number, number) -> number
runBake(options, log = console.log) // (BakeOptions | { help: true }, (message: string) => void) -> Promise<BakeStats | null>
```

These functions are exported by `run.mjs`. `BakeOptions` carries absolute `features` and `out` paths, `terrain` as an absolute path or `'none'`, optional `zone` and `bbox`, `shard: [index, count]`, `threads`, `force`, `format: 'bin' | 'json'`, and the input path identity `source`. `BakeStats` matches `bake-stats.json` and reports the total published tiles and bytes, processed/skipped cell counts for the run, per-level counts, buildings per L0 tile and per-cell timings.

Publish binary outputs with `shared/tilecodec.js`. `--debug-json` explicitly writes `*.json.gz` and can be used without the codec. Use a separate output directory for debug runs. The normal outputs are `<zone>/<level>/<x>/<y>.bin.gz`, `places.json`, `manifest.json` and `bake-stats.json`.

Tile files and completion receipts are written atomically. Resume checks the receipt and file sizes. A missing output triggers a rebake of the containing cell, and L3 parents are refreshed from the checksums of the relevant L2 outputs. Disjoint shards can share a local output directory. Their final passes serialize and aggregate published receipts. Use `--force` when rebaking modified input buckets or after changing the implementation. Use a fresh output directory when replacing the input dataset or removing entire input buckets.

## Fallback road widths

| Class | Metres | Class | Metres |
|---|---:|---|---:|
| MOTORWAY | 12 | TRUNK | 9 |
| PRIMARY | 8 | SECONDARY | 7 |
| TERTIARY | 6 | UNCLASSIFIED | 5.5 |
| RESIDENTIAL | 5 | LIVING_STREET | 4 |
| SERVICE | 3.5 | PEDESTRIAN | 5 |
| FOOTWAY | 1.8 | CYCLEWAY | 2.2 |
| PATH | 1.5 | STEPS | 1.8 |
| TRACK | 3 | LINK | 4.5 |
| RAIL | 1.668 | TRAM | 0.9 |
| LIGHT_RAIL | 1.435 | NARROW_GAUGE | 1 |
| FUNICULAR | 1 | SUBWAY | 1.435 |
| RUNWAY | 45 | TAXIWAY | 15 |
| RIVER | 12 | STREAM | 2 |
| CANAL | 8 | DRAIN | 1 |
| WALL | 0.4 | CITY_WALL | 2 |

Explicit surface tags take precedence. Residential and living streets in historic styles default to granite sett. Urban pedestrian streets, footways and steps default to calçada. The mapping tables are in `mappings.js`.

## Validation and measured Lisbon run

```powershell
node --test test/bake/
node pipeline/bake/run.mjs --features data/features-lisbon --terrain none --out data/tiles-lisbon-flat --threads 4 --force
```

Node v24.19.0 on Windows. The W04 suite passed **18/18** in **3.776 s**. It covers clipping at boundaries, disjoint shells and holes, raster coverage and priority, bridge interpolation, tunnels, a synthetic terrain-store interface and neighbouring terrain edges, mappings, deterministic concurrent shards, recovery of missing files and forced rebakes.

The Lisbon run processed **22 L2 cells in 22.690 s**. Worker cell times ranged from **0.851 s to 19.755 s**. The output used the real shared codec and W05 classifier. Workers reported **87,724 shared classifications and zero fallbacks**, including buildings that contribute to blocks in adjoining cells. The place index contains **1,134 entries**.

| Level | Tiles | Compressed bytes |
|---|---:|---:|
| L0 | 5,632 | 15,444,567 |
| L1 | 352 | 4,757,589 |
| L2 | 22 | 1,415,715 |
| L3 | 4 | 2,256 |
| Total | 6,010 | 21,620,127 |

Across all written L0 tiles, the mean building count was **15.506**, with a maximum of **924**. All **6,010** tiles were decompressed, decoded and checked with `validateTile`. There were **zero validation errors** and **zero nonflat terrain grids**. L0 tile `(0, -172, -207)`, containing the requested coordinate (38.7107, -9.1432), had **759 buildings**, **Praça Luís de Camões** as `AREA.PLAZA` (OSM way 97306179), and **Rua Garrett** as two sett-surfaced road records (`ROAD.RESIDENTIAL`, way 19657233, and `ROAD.PEDESTRIAN`, way 19744960).

## Known limitations

- The Copernicus data and W02 store implementation were unavailable on this machine. The terrain algorithms were checked against a synthetic store. The national bake, real-terrain performance and seams after codec quantisation await the W02 delivery.
- In flat mode, features identify inland water but there is no ocean mask. Unknown landcover in an input L2 cell is retained, resulting in some blank and coastal flat tiles that a real-terrain bake can omit.
- Coverage integrates eight evenly spaced horizontal scanlines per raster cell. Very thin polygons and coverage close to an emission threshold can be affected by this sampling. The codec also quantises elevations per tile after the baker generates matching unquantised edge samples.
- The W10 registry was absent in the integration run. Replacement rules were checked with a synthetic registry. Geometry and identities use the source data in both modes.

## Enum requests

None.

## Wave 3

The baker loads the national and five regional landmark registries in engine
order. A later region overrides the same registry ID. Exact signed building
IDs are scoped by zone and can match unnamed footprints outside the search
radius. Norte distinguishes replacement `buildingIds` from the full surveyed
`osmIds` list. Name/radius and the tighter unnamed-radius fallback apply to
replacement entries without explicit IDs. Both L0 and L1 carry the winning
`landmark` and `BF.LANDMARK`. The place index includes all merged registry
anchors, including anchors outside a partial bake. A registry anchor takes
priority over an OSM landmark candidate with the same normalized name in the
same L0 tile. Other OSM places are limited to published cells.

Commerce attributes use the decor helper on the raw OSM point tags. The PTT1
point layout already stores these integers. Existing tree, place, peak and
wall-mounted lamp attributes keep their kind-specific meanings.

### CLI and interfaces

```powershell
node --test test/bake/
node pipeline/bake/run.mjs --features data/features-lisbon --terrain none --out pipeline/bake/.wave3-lisbon --threads 4
node pipeline/bake/run.mjs --features data/features-lisbon --terrain none --enrich data/enrich --out pipeline/bake/.wave3-lisbon-enriched --threads 4
```

`--enrich DIR` optionally reads W23 `buildings-epoch`, `buildings-admin` and
`buildings-height` sidecars. Each source uses `<zone>/<bx>_<by>.ndjson.gz`.
Rows match signed `id` within the zone. For replicas the primary bucket wins,
followed by the eight neighbours in south-to-north, west-to-east order. A
missing root, file or usable row supplies no fields. An unreadable or malformed
sidecar fails that run. COS and municipal tree sidecars remain outside this
building integration.

```js
indexLandmarkRegistries(registries) // ordered LandmarkEntry[][] -> { entries, explicit, nearby }
loadDependencies(options, log?) // Promise<{ archetypes, landmarks, landmarkIndex, styleAt, treeFor, terrain }>
matchLandmark(landmarkIndexOrEntries, zone, building) // string, '' when unmatched
classify(feature, zone, buildings, shops, dependencies, stats, priors?) // baked building attributes
```

`priors` supplies optional classifier context properties on the same object as
`zone`, `lat`, `lon`, `density`, `sharedWallRatio` and `hasShops`.

```js
ctx.bgri  // { epoch: string | null, floorsEst: number | null }
ctx.caop  // { freguesia: string | null, municipality: string | null,
          //   parishCode: string | null, municipalityCode: string | null }
ctx.lidar // { height: number, samples: number, coverage: number }
```

An enriched replacement also receives `ctx.landmark` for the classifier's
specialized-building checks. The baker supplies measurements and does not
rewrite tags. Manifest credits always include OSM and Copernicus. A dataset
credit is added when at least one usable row from that source reaches a
successful classifier invocation in a published cell. Attribution refers to
the published cells and can include cells retained from earlier shard runs.
Source attribution follows [the W23 data source references](../../research/data/DATA_SOURCES.md).

Version 2 of the cell receipt invalidates old resumes once for the registry
and shop changes. It records `enrichmentHash` when enrichment is enabled, a
SHA-256 of source, zone/bucket and compressed-content fingerprints for present
files in the cell and its halo. Adding, removing or changing one of those
files invalidates the affected receipt. Workers recheck the inputs before
publishing any tiles. An absent set of sidecars has the same resume identity as
a disabled enrichment root. This version refers to bake receipts. The tile
wire version remains PTT1 v1.

### Wave 3 verification

- Node 24.19.0 passed 34 bake and OSM tests in 45.436 s, with no skips. A
  separate run of bake, W23 enrichment, Ilhas and shared tests passed 90 in
  11.636 s. Tests exercise signed registry precedence, all 50 Ilhas exact
  IDs, a real registry entry through the bake, the 37 Ilhas search entries,
  point encoding, classifier context, content-based receipt invalidation and
  credits for matched sources. Enrichment provider payloads were fixtures.
- The four-worker flat bake of the 22 input buckets in `data/features-lisbon`
  produced 6,010 tiles and 21,467,196 compressed bytes in 24.577 s. Counts by
  level were 5,632, 352, 22 and 4. It completed 87,724 shared classifications
  with zero fallbacks. L0 contained 113 replacement building records for 36
  models and 7,277 typed commerce points. The place index contained 1,352
  entries, including 234 registry anchors. A second 22-cell build with an
  empty enrichment directory took 25.399 s. Every compressed tile matched
  byte for byte. Timings are wall-clock observations during concurrent jobs.
- All 6,010 tiles decoded. The current shared debug validator reports exactly
  7,277 diagnostics because it still requires zero attrs for the commercial
  kinds. All of them matched the new commercial attrs, with zero other
  diagnostics. The PTT1 codec and decor consumer handle these attrs already.

### Cliff-top elevation investigation

Projected the published coordinates and sampled `dsm` and `open` from the
local 16 m Copernicus terrain store. For baked heights, rebuilt each L0 tile
in memory from `data/features` and `data/terrain`, round-tripped it through the
PTT1 codec and sampled its 4 m terrain grid bilinearly. Errors are baked minus
published elevation. The displayed precision describes the calculation. The
published figures are approximate site elevations and may refer to a different
spot or vertical reference than the coordinates.

| Site | Latitude, longitude | Reference m | DSM m | Open m | Baked m | Error m | Reference |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Cabo Girão | 32.6565000, −17.0044167 | 580 | 516.22 | 516.30 | 516.25 | −63.75 | [Madeira geosite inventory](https://geodiversidade.madeira.gov.pt/index.php/geossitios/madeira/camara-de-lobos/cl02-miradouro-do-cabo-girao) |
| Ponta do Rosto | 32.7492222, −16.7067500 | 135 | 130.71 | 127.80 | 130.70 | −4.30 | [Madeira geosite inventory](https://geodiversidade.madeira.gov.pt/images/008_Ponta_do_Rosto.pdf#page=1) |
| Eira do Serrado | 32.7103056, −16.9657500 | 1,050 | 854.83 | 854.73 | 854.83 | −195.17 | [Madeira geosite inventory](https://geodiversidade.madeira.gov.pt/index.php/geossitios/madeira/camara-de-lobos/cl01-miradouro-da-eira-do-serrado) |
| Escalvado | 37.8711417, −25.8413861 | 238 | 210.18 | 206.30 | 210.17 | −27.83 | [Azores viewpoint register](https://viewpoints.azores.gov.pt/viewpoint/41?lang=pt), [coordinates](https://viewpoints.azores.gov.pt/viewpoints?group=or) |
| Terra Alta | 38.4453833, −28.1192250 | 415 | 396.14 | 396.14 | 396.16 | −18.84 | [Azores Natural Parks](https://parquesnaturais.azores.gov.pt/pt/parques/5/poi/73), [coordinates](https://viewpoints.azores.gov.pt/viewpoints?island=pico&vp=99) |

The open surface minus the DSM ranged from −3.88 m to +0.08 m at the five
points. Baked minus DSM stayed within 0.03 m. At the Cabo Girão model anchor
(`32.65648094, -17.004452705`) the DSM, open and baked heights were 513.91 m,
514.11 m and 514.06 m. The existing national bake agreed where available.
At the nearby named OSM viewpoint (node 11374143769) the baked height was
587.10 m. These results put the main discrepancy upstream of the opening.
The cliff's steep 16 m sampling gradient and the difference between the deck,
model anchor and public viewpoint make a direct altitude override unreliable.
The Eira inventory point also warrants a survey check. Madeira Tourism quotes
1,095 m for its viewpoint description. [Visit Madeira](https://visitmadeira.com/pt/onde-ir/madeira/costa-sul/camara-de-lobos/miradouro-da-eira-do-serrado/)

For a terrain follow-up, first co-register surveyed crest and deck points to
the production terrain datum. Where the source DSM resolves the crest, test
an aligned protected-maxima mask near mapped cliff edges. Preserve raw
heights on verified landward crests and blend to the normal opening away from
them using the existing halo. Where the DSM already misses the crest, use
local higher-resolution ground data or surveyed cliff breaklines shared by
rendering and collision. Validate both sides of each L2 seam, independent
crest heights, WBM sea treatment and the existing urban DTM behaviour before
adopting a slope-aware opening. This work was a read-only terrain investigation.

### Integration requests

- Reserve commercial `Point.attr` values in `shared/TILE_FORMAT.md` for
  `PT.POI_OTHER`, `PT.POI_SHOP`, `PT.POI_FOOD`, `PT.PHARMACY`, `PT.ATM` and
  `PT.KIOSK`. Use `0` for unspecified, `1` pastry, `2` cafe, `3` pharmacy,
  `4` post, `5` ATM, `6` tasca, `7` restaurant, `8` butcher, `9` grocery,
  `10` florist, `11` tobacconist and `12` kiosk. Use the existing signed i32
  field. In `shared/tilecodec.js:validateTile`, accept integer values from 0
  through 12 for those six kinds before the generic zero-attr branch. No enum
  ID, binary layout or encoder/decoder change is required.

## Wave 4

`--enrich DIR` also reads the W23 COS 2025 raster and the Lisbon and Porto tree
inventories. COS samples the containing 64 m cell in projected coordinates,
including on the west and south sides of the coordinate origin. Its 255 sentinel
and sea class both leave the base unset. The mask and the vector paint establish
the final raster. OSM areas and waterways override the COS base, open surface
roads keep the existing water protection, and the Copernicus sea mask has final
authority. Its 30 m inland water is a base layer under OSM areas and roads, as before Wave 4 (architect change: coarse pixels must not flood quays). The same COS seed informs the
16 m forest ground model, the road urban test and the regional fallback for
untagged OSM trees.

Discovery also finds COS-only and tree-only cells. Feature-free ocean tiles
are omitted with the real terrain store. In flat mode, sidecar-only cells
publish tiles where a land-cover class or vector feature is present, and
retain their ancestors. Removing the last sidecar clears the published tiles
and credits for that cell the next time it is selected for baking.

The tree merge uses a 2 m inclusive radius in projected metres and requires
each point to be the other's unique nearest candidate. Both sides of an L2
boundary see the same candidates. Survey positions and species win. The
surviving PTT1 point uses the OSM ID, name and bearing where present. Unmatched
survey trees retain their stable municipal IDs. A tree-row sample within 2 m
of a survey tree is dropped because the sample is an inference from the mapped
way. Tree elevations use the same baked ground surface as buildings and roads.
The inventory's taxonomy is reclassified at bake time, so existing W23
sidecars benefit without regeneration. Casuarina uses the generic conifer mesh
because its fine, needle-like foliage gives it a closer silhouette to that mesh.

The manifest reports COS when a seeded class survives into a published
land-cover raster. Each tree inventory is credited when one of its points is
published. The COS credit names DGT, links CC BY 4.0 and describes the
adaptation. Both municipal inventories are CC0. [W23 source and licence
references](../../research/data/DATA_SOURCES.md)

### Interfaces and resume

```js
createEnrichmentFingerprint(dir) // async ({zone, bx, by}) => string | null
loadCellEnrichment(dir, { zone, bx, by, enrichmentHash })
  // Promise<{ buildings: Map, cos, cosAround, remoteCos, trees: SurveyTree[] }>
bakeCell(job, featureStore, deps, report, enrichment?) // AsyncGenerator<Tile>
groundSurface(store, zone, box, buildings, areas, cos?) // { sample(x, y): number }
landcoverGrid(store, zone, box, areas, lines, cos?) // { n, cls: Uint8Array, cosUsed: boolean }
```

`cos` is absent when there are no COS files in the window. It exposes
`sample(x, y)` and `seed({x, y, n, step}, out)`. The latter fills the supplied
raster at sample centres. For remote bridge endpoints and footprint vertices,
`cosAround({zone, bx, by})` loads the endpoint's own window. The `remoteCos`
receipt field fingerprints any additional COS files and records absent files
too. Changing one of them invalidates the dependent cell. The main
`enrichmentHash` covers the contents of all six sidecar sources in the cell
and its eight neighbours, including additions or removals. Receipt v3 refreshes
earlier cells on resume. The PTT1 layout and enum values are unchanged.

### Real-data pilot

The CLI ran on Windows with Node 24.19.0, one worker and the binary preset,
using `data/features-v2` and `data/terrain`. The control and enriched runs
used the same code. The latter also passed `--enrich data/enrich`. Each bbox
selected one mainland L2 cell. Outputs are local under
`pipeline/bake/.wave4-w32-<mode>-<site>`.

```powershell
node --test test/bake/
node pipeline/bake/run.mjs --features data/features-v2 --terrain data/terrain --out pipeline/bake/.wave4-w32-enriched-evora --zone 0 --bbox -7.9098,38.5713,-7.9096,38.5715 --threads 1 --enrich data/enrich
```

Use `-7.5464,41.1905,-7.5462,41.1907` for Pinhão or
`-9.1433,38.7106,-9.1431,38.7108` for Camões, with a matching output directory.
The final paired runs took place on 2026-12-04 from 15:00:19 to 15:01:22 UTC
(Europe/Lisbon). System-wide CPU utilisation varied and includes background
jobs. The observed timings cover worker preparation and publication for each
cell. They exclude discovery, main-thread fingerprinting and L3 finalisation.
These runs exercise the CPU bake pipeline.

| Site | L2 cell | Pre-change (s) | Wave 4 plain (s) | Wave 4 enriched (s) | System CPU busy, plain / enriched |
| --- | --- | ---: | ---: | ---: | ---: |
| Évora surroundings | `0/2_-15` | 5.873 | 5.200 | 7.385 | 49.0% / 79.3% |
| Pinhão, Douro | `0/6_20` | 4.776 | 3.665 | 3.802 | 33.7% / 48.5% |
| Praça Luís de Camões, Lisbon | `0/-11_-13` | 32.330 | 19.900 | 20.715 | 47.0% / 56.4% |

CPU use was not sampled during the pre-change run. It took place around
14:51 UTC. Load differences limit comparisons between the columns. Every
run wrote 256 L0, 16 L1, one L2 and one L3 tile. All 2,466 files decoded and
passed `validateTile` with zero diagnostics. The enriched outputs were
5,181,063 bytes in Évora, 4,654,786 in Pinhão and 13,434,323 in Camões.

The histogram counts every 4 m L0 land-cover pixel, 4,194,304 per site per
run. Each pair is Wave 4 plain to enriched. The plain run includes the
water-mask precedence fix and the updated species map. Eucalyptus and salt
pan have zero pixels across all six outputs.

| LC class | Évora | Pinhão | Camões |
| --- | ---: | ---: | ---: |
| DEFAULT | 2,639,299 → 0 | 1,052,553 → 0 | 597,135 → 0 |
| SEA | 0 → 0 | 0 → 0 | 1,248,680 → 1,248,680 |
| WATER | 25,567 → 27,330 | 153,881 → 158,075 | 14,407 → 15,787 |
| BUILTUP | 43,389 → 111,544 | 959 → 3,179 | 418,885 → 649,210 |
| RESIDENTIAL | 478,587 → 574,530 | 25,784 → 42,443 | 942,294 → 1,177,248 |
| GRASS | 337,775 → 1,777,922 | 14,687 → 15,964 | 76,276 → 76,557 |
| FOREST_CONIFER | 0 → 8,025 | 0 → 73,062 | 2,268 → 2,496 |
| FOREST_BROADLEAF | 153,816 → 165,780 | 0 → 53,859 | 572 → 3,093 |
| FOREST_MIXED | 151,617 → 253,478 | 428,094 → 449,122 | 8,668 → 9,006 |
| SCRUB | 745 → 23,340 | 104,186 → 516,264 | 48,396 → 66,779 |
| FARMLAND | 184,333 → 614,461 | 13,967 → 19,634 | 13,603 → 18,522 |
| VINEYARD | 33,698 → 74,963 | 2,154,744 → 2,437,911 | 1,796 → 2,028 |
| ORCHARD | 1,959 → 31,831 | 200,491 → 211,816 | 96 → 96 |
| OLIVE_GROVE | 12,803 → 269,764 | 0 → 143,902 | 0 → 0 |
| SAND | 0 → 0 | 0 → 0 | 362 → 362 |
| ROCK | 1,003 → 1,003 | 0 → 0 | 159 → 159 |
| WETLAND | 0 → 0 | 0 → 0 | 12 → 12 |
| PARK | 1,355 → 1,395 | 220 → 220 | 200,002 → 224,393 |
| INDUSTRIAL | 7,170 → 23,558 | 4,800 → 6,229 | 82,099 → 133,362 |
| CEMETERY | 3,845 → 4,574 | 418 → 418 | 19,718 → 20,225 |
| SPORTS | 1,775 → 3,883 | 136 → 624 | 20,027 → 29,150 |
| AIRPORT | 26 → 26 | 16 → 16 | 143,586 → 146,536 |
| RAILWAY | 0 → 147 | 0 → 0 | 40,976 → 56,051 |
| QUARRY | 0 → 1,581 | 0 → 1,035 | 0 → 0 |
| CORK_OAK | 0 → 102,804 | 0 → 19,182 | 0 → 0 |
| PLAZA | 5,119 → 5,119 | 48 → 48 | 43,282 → 43,282 |
| ROAD_SURFACE | 110,423 → 110,423 | 39,320 → 39,320 | 271,005 → 271,005 |

### Tree match and species audit

Before choosing the threshold, the distance audit loaded all 82,211 Lisbon
survey trees from six buckets and 46,818 unique OSM tree nodes in those
buckets plus their neighbours. It measured each OSM node's nearest survey
tree out to 20 m and counted reciprocal nearest candidates. The cumulative
distribution shows diminishing returns beyond 2 m and more competition for
the same survey point. At 2 m, 32 reciprocal pairs had a second survey tree
also within 2 m. The bake requires unique nearest neighbours, which rejects
equal-distance ambiguities. The radius is a heuristic based on coordinate
agreement without independently labelled tree identities.

| Radius (m) | OSM nodes with a survey tree in range | Reciprocal nearest candidates |
| ---: | ---: | ---: |
| 0 | 14 | 14 |
| 0.5 | 1,842 | 1,842 |
| 1 | 5,354 | 5,354 |
| 1.5 | 6,738 | 6,736 |
| 2 | 7,618 | 7,611 |
| 2.5 | 8,209 | 8,195 |
| 3 | 8,648 | 8,615 |
| 4 | 9,153 | 9,057 |
| 5 | 9,455 | 9,293 |
| 7.5 | 9,838 | 9,510 |
| 10 | 10,085 | 9,613 |
| 15 | 10,616 | 9,736 |
| 20 | 11,109 | 9,814 |

Camões L0 tree points increased from 17,114 to 59,894. The cell published
44,645 points under municipal IDs and 4,783 matches under their OSM IDs.
The largest accepted separation was 1.997 m. The real sample contained
zero matches that moved into the cell from an adjacent L2 cell. The
synthetic fixture exercises that relocation in both tiles.

Among the real survey rows, 1,895 Lisbon trees and 5,016 Porto trees moved
from the generic broadleaf mesh to another existing mesh. Correcting old
substring matches returned 2,184 Lisbon and 2,690 Porto trees to broadleaf,
including `Acer pseudoplatanus`, which had matched plane. All 966 Lisbon
and 117 Porto Casuarina records now map to conifer. The final broadleaf
counts are 55,049 in Lisbon and 40,907 in Porto, including unidentified trees.

### Tests and limits

- `node --test test/bake/` passed 30 tests in 15.461 s, with six Wave 4
  cases covering signed sampling, the paint hierarchy, forest ground seams,
  species, sidecar-only outputs, cross-cell tree matching, credits, and resume
  invalidation. The serial bake, enrichment, shared, DEM and prop suites passed
  86 tests in 21.921 s. The raw Copernicus TIFF test skipped because its inputs
  were absent. The real built-terrain test passed.
- All three enriched pilot receipts passed the resume checks against the
  real inputs. The three receipts tracked 6, 3 and 12 additional COS bucket
  identities, respectively, including absent files.
- The COS source has 64 m mainland coverage. OSM continues to supply the
  fine-scale geometry. Municipal inventories provide surveyed trees in
  Lisbon and Porto. The match threshold was selected on Lisbon. The
  Porto workflow was verified with fixture bakes and the real species audit.
- National bake timing and visual validation remain for integration.

### Integration requests

- Run the national bake with `--features data/features-v2 --enrich data/enrich`.
  Keep the manifest credits with the published tile set. Check the three
  pilot locations in the integrated client, with particular attention to
  rural forest transitions and vegetation density at Camões.

### Enum requests

None.

## Wave 6

The baker reverses `oneway=-1` before clipping and densification. The
original OSM order still determines which sidewalk a directional tag names.
Side-specific declarations override `sidewalk:both` and the generic
`sidewalk` tag. The two sidewalk bits follow the reversed geometry, and the
other bits and cached source points are preserved. Metro tunnels require a
positive tunnel tag or `location=underground`; surface and elevated pieces
retain `ROAD.SUBWAY` and their ordinary or bridge elevation.

The worker loads the ferry relation sidecar once per worker. Sailing members
join by positive way ID. Their stable membership index and offset survive
tile seams, including backward and repeated members. A platform or stop is
excluded from the sailing path. Gaps remain explicit. A standalone ferry way
is a guide with relation ID zero. A ferry guide never enters the road or water
raster, and L0 guide-only sea tiles can stream through the existing parent
pyramid. Life can consume relation-backed guides alongside its offline
timetable. The current Life consumer skips standalone way guides, so the
two Porto fragments do not create a service on their own.

Pillory, castle-wall and windmill source classifications reach the decoder.
The classifier's optional appearance code follows the building to L0 and L1,
including simplified footprints. L0 includes available CAOP names and DGT
codes in the existing decor metadata shape. The site hints also retain
source crop/species tags and the original bearing of each eligible parcel.
The two signed Sete Cidades lake relations share a pre-quantisation surface
of 259.50 m. The inland water base and the final sea mask use the existing
landcover precedence.

### Public API

- `loadFerryWays(dir) → Promise<Map<number, FerryMembership[]>>`,
  `ferryLine(feature, ways) → FerryLine | null`, and
  `clipFerryLine(line, box) → FerryGuide[]` in `ferries.js`. An empty membership
  list marks a non-sailing role. A guide's exact fields and clipping contract
  are in [TILE_FORMAT.md](../../shared/TILE_FORMAT.md#ferry_guides-10-version-1).
- `bakeCell({ zone, bx, by, sidecarOnly }, featureStore, deps, report, enrichment)`
  remains an async iterator. `deps.ferryWays` is optional.
  `bakeArea(area, box, ground, zone)` adds an optional zone for the lake correction.
- `parcelBearing(cls, ring) → number | undefined` uses an original, unclosed
  ring of XY pairs. `parcelHints(areas) → Object` returns the recognized
  crop, trees, produce and species fields keyed by signed ID.
- The bake CLI is unchanged. Receipt version 4 requires affected cells to
  pass through the new baker. Older receipts remain available to finalisation
  when working on a subset. Enrichment hashes still cover file additions,
  removals and byte changes, including COS dependencies outside the local halo.
  Use `--force` when changing the raw feature buckets, registry or ferry sidecar
  inside an existing input path, or use a fresh destination.

### Backlog dispositions

| Request and source | Disposition |
|---|---|
| Reverse one-way roads and sidewalk sides (Life, W49) | **Applied.** The filter consumes the original tag order and the baker reverses only its local copy. |
| Subway visibility (Life, W49) | **Applied** to classification and elevation. **Deferred** for the Ground renderer because its upper rail-class bound is still FUNICULAR. Ponte Luís I already uses LIGHT_RAIL and keeps its two bridge records. |
| Ferry and aerialway inputs (Life, W49) | **Applied.** The source already retained routes and aerialways. Ferry relation and standalone geometry is carried by an optional PTT1 section. Rendering aerialways remains with the owning client module. |
| Regional landmark registry union, signed replacement matching and search (Engine, all five regional landmark notes) | **Applied in Wave 3, verified.** Regional IDs take precedence, exact IDs are zone-scoped, and fallback is limited to entries without replacement lists. Norte's explicit building IDs exclude non-building controls. The place index contains every registered entry. |
| POI subtype and debug validation (Decor, Bake Wave 3) | **Applied in Wave 3, verified.** The existing point attr carries the 0–12 commercial code and retains lamp, peak, place and tree meanings. |
| Address and administration inputs (Decor, W23, W24) | **Applied** for signed CAOP joins, classifier context and per-building L0 metadata. The extractor already retains both address tags. **Deferred** for complete street chains, exact frontage address anchors and polygon-only parish lookup. Those need an explicit street graph or spatial join beyond the building rows. |
| Heritage feature tags (W35, W49) | **Applied.** Pillory points and classified castle walls and windmills reach the client. Castle-wall-only ways enter future extracts. |
| A new PT.PILLORY enum (optional W35 request) | **Rejected.** POI_OTHER plus the native pillory tag already reaches the heritage worker and keeps the existing point enum stable. |
| L1 city walls and landmark overlaps (Heritage and regional Landmarks) | **Deferred.** The architectural L1 road filter stops at TERTIARY. Suppressing bridge, wall or pier pieces requires an audited overlap and a client owner to coordinate replacement. Retain the crossing data. |
| Appearance variants and era hints (Buildings, W24) | **Applied.** The version 1 codebook reuses BUILDINGS byte 55. The existing profile, census and exact-tag precedence stays in the classifier. Further historic-mask clipping to CAOP polygon boundaries is **deferred** pending verified administrative geometry and boundary-specific validation. |
| Sidecar identity, provenance, COS, municipal trees, BGRI and LiDAR (W23, Engine, Bake) | **Applied in Waves 3–4, verified.** Receipts validate SHA-256 content, with remote COS dependencies tracked separately. Signed-ID enrichment reaches classification, measured dimensions keep priority, and manifest credits follow the sources used. |
| Cliff/coast/ridge/arete input and refined terrain (DEM, W49) | **Applied.** V3 already contains directed cliffs and coastline and the bake reads terrain-v2. Future extracts also emit directed ridges and arêtes. |
| Crop and parcel direction (Landscape) | **Applied** to the tile contract. Crop and species hints use the worker's existing by-ID lookup. Using the decoded per-area bearing for rendered rows is **deferred** to the Landscape owner. |
| Sete Cidades elevation (Ilhas) | **Applied** to both mapped water relations at 259.50 m. Material colour and distant model lifetime remain client tasks. |
| Regaleira apertures, bridge deck alignment, waterfront relief and anchor revisions (regional Landmarks, findings) | **Deferred.** Exact apertures change rendering and collision. The bridge and quay changes require surveyed deck/terrain evidence and coordination with the Terrain, Ground and Landmark owners. Import the verified registry and terrain outputs through the normal bake. |
| Refresh enrichment joins from features-v3 and publish the national tiles (W49, regional Landmarks, DEM) | **Deferred** for the architect's data publication run. W57 uses read-only v3 inputs and the supplied enrichment edition. |

### Slice results

Node v24.19.0 on Windows, 4 December 2026 at approximately 19:25 WET.
One bake thread ran per slice while other workspace tests and workers were
active. Timings are end-to-end observations under shared load. No rendering
preset applies to the baker or codec measurements.

| Slice | L2 jobs | Tiles v3 → W57 | Gzip bytes v3 → W57 | W57 wall time |
|---|---:|---:|---:|---:|
| Porto Ribeira | 1 | 274 → 274 | 8,900,690 → 9,008,343 | 40.537 s |
| Lisbon Baixa and Tagus | 2 | 547 → 547 | 17,910,533 → 18,110,632 | 76.835 s |
| Sete Cidades | 4 | 735 → 735 | 10,212,446 → 10,262,535 | 16.853 s |

All 1,556 published slice tiles loaded in the pre-W57 decoder, and all 1,556
matching v3 tiles loaded in the new decoder. The matching L0–L2 landcover
rasters were byte-identical across the slices. The combined Porto and Lisbon
outputs contained 242 ferry fragments, including 46 guide-bearing all-sea
Lisbon tiles. W55's current worker and guide consumer admitted Cacilhas,
Seixal, Barreiro and two additional relation services from the Lisbon slice.
The two mapped Lisbon `oneway=-1` ways (23686739 and 683884533) had opposite
endpoint order to v3 and retained ONEWAY. Repeating the Porto command reused
the finished cell and returned the same tile count and compressed bytes.
Lisbon surface/elevated SUBWAY pieces went from 0 to 124 of 404 total pieces.
The pre-W57 Sete Cidades fragment heights spanned 259.50–313.11 m. All 35
new fragments decode from 259.4953 to 259.5050 m due to the independent shared
height range of each tile. There were 92,359 shared classifications and zero
fallbacks across the seven jobs.

The full test-file run with `--test-concurrency=1` passed **1,174** tests
in **323.906 s** with no failures. One test skipped because the raw
Copernicus TIFFs were unavailable. The parallel run saw a 25.799 ms p95
dense-tile decode against its 15 ms budget. The focused rerun measured
4.312 ms p95 and the full serial rerun measured 1.833 ms p95. The test
threshold stays at 15 ms. The focused and serial runs both passed.

### Run

```powershell
node --test test/bake/ test/osm/ test/shared/
node pipeline/bake/run.mjs --features data/features-v3 --terrain data/terrain-v2 --enrich data/enrich --out pipeline/bake/.wave6-W57/final-porto --zone 0 --bbox -8.6132,41.1403,-8.6128,41.1405 --threads 1
node pipeline/bake/run.mjs --features data/features-v3 --terrain data/terrain-v2 --enrich data/enrich --out pipeline/bake/.wave6-W57/final-lisbon --zone 0 --bbox -9.146,38.700,-9.141,38.711 --threads 1
node pipeline/bake/run.mjs --features data/features-v3 --terrain data/terrain-v2 --enrich data/enrich --out pipeline/bake/.wave6-W57/final-sete-cidades --zone 4 --bbox -25.803,37.825,-25.762,37.873 --threads 1
```

The full serial run enumerated test files explicitly so Node could start
without discovering files in the national data trees:

```powershell
$testFiles = @(rg -l 'node:test' test -g '*.js' -g '*.mjs' | Where-Object { $_ -notmatch '^test\\bake\\wave[346]\.js$' })
node --test --test-concurrency=1 @testFiles
```

Architect's national publication command, using a fresh destination:

```powershell
node pipeline/bake/run.mjs --features data/features-v3 --terrain data/terrain-v2 --enrich data/enrich --out data/tiles-v4 --threads 6
```

Allow about 20 minutes at comparable load, using the previous national run
of 1,089 s as a planning reference. W57 did not run the national command or
write under `data/`.

### Integration requests

- Ground should include `ROAD.SUBWAY` in `client/ground/styles.js:roadKind`'s
  rail range. `client/ground/roads.js` already excludes `RF.TUNNEL` before
  rendering. The real elevated Lisbon fragment 1103413251 currently returns
  zero Ground buffers as SUBWAY and three with the recognized LIGHT_RAIL
  class in an isolated Node check. Keep SUBWAY as the baked class.
- Landscape can use `area.angleByte ?? field.angleByte` for pre-clipping row
  continuity across tile seams. The worker already reads the crop hints.
- Visual verification on the integration host with the relevant scratch tile
  sets, High preset, 21 June at 15:00: teleport to `(38.7043, -9.1455)` and
  look south from 30 m above the Cais do Sodré ferry terminal. Compare vessel
  paths against the shore approaches. Teleport to `(41.1404, -8.6130)` and
  look southeast from 60 m to compare the Ponte Luís I upper deck. After the
  Ground class change, teleport to `(38.74172, -9.12081)` and fly along the
  elevated Linha Vermelha. At `(37.8490, -25.7870)` fly 100 m above the Sete
  Cidades causeway and look north and south for flat lake surfaces.
  W57 ran no browser or GPU measurements.

### Enum requests

None.

## Wave 7

- L1 includes `ROAD.CITY_WALL`, including classified `wall=castle_wall`
  ways. L2 keeps the original class filter. Each L1 fragment uses the
  existing clip and elevation path, including every source corner within
  the tile and the existing 8 m densification.
- L0 preserves `addr:housenumber` and `addr:street` as
  `building.address = { houseNumber?, street? }`. Explicit footprint tags
  take priority. Within the cell's normal feature halo, an address node
  can fill a field when it matches one building envelope and agrees with
  the explicit fields and other candidate nodes. Courtyards and ambiguous
  shared boundaries are excluded. The code preserves the available
  unambiguous fields for entrances with different house numbers.
  Complete named street chains and parish lookup away from buildings
  require spatial inputs outside the building join.
- CAOP official names and codes keep their signed-ID lookup in
  `building.caop` and `tile.decor.buildings`. Address fields also reach
  `tile.decor.houseNumbers` and `tile.decor.streetNames`. The PTT1
  [FEATURE_METADATA section](../../shared/TILE_FORMAT.md#feature_metadata-13-version-1)
  groups address records by street and compresses consecutive buildings
  with identical administrative fields. L1 does not carry decor data.
- `indexLandmarkRegistries(registries, bridgeForLandmark?)` adds a
  `lines: Map<string, string>` indexed by `"${zone}/${lineId}"`. It
  accepts explicit signed `entry.lineIds` and W63's
  `bridgeForLandmark(id).ids` in the matching zone. Registry precedence
  remains unchanged. Clipped records get an optional `line.landmarkId`
  at every level at which the line is published. Coordinates, road
  classes, flags and elevations follow the original route through the
  bake. A claim can cover a subset of a through way. The model owner
  retains authority over the covered interval and masking lifetime.
- Receipt v5 adds `enrichmentSources`, keyed by each source with a
  SHA-256 identity of the compressed sidecar bytes and their bucket paths
  in the local 3 × 3 window. The existing aggregate `enrichmentHash`
  and separately tracked remote COS dependencies still apply. The
  fingerprint helper retains its existing call signature and exposes
  `createEnrichmentFingerprint(dir).details(job)` returning
  `Promise<{hash: string | null, sources: Record<string, string>}>`.
  Adding, removing or changing an input rebuilds the affected receipts.
  Bytewise changes to a gzip sidecar invalidate the receipt even when
  the decoded rows are identical.
- A manifest's `enrichment[source]` records `cells`,
  `fingerprintedCells` and a `contentHash` when every active published
  cell has a per-source hash. The digest includes the cell key and any
  remote COS hashes. Legacy receipts still contribute to attribution
  in subset bakes. Existing `manifest.credits` and the client's
  `/api/status` attribution path carry the updated active-source credit
  strings. CAOP is credited when its names or codes reach the tile even
  if building classification used the fallback.

### Verification

```powershell
node --test test/bake/ test/osm/ test/shared/
node --test 'test/**/*.js' 'test/**/*.mjs'
node pipeline/bake/run.mjs --features pipeline/osm/.wave7-features --terrain data/terrain-v3 --enrich data/enrich --out pipeline/bake/.wave7-lisbon --bbox '-9.1433,38.7106,-9.1431,38.7108' --threads 1
node pipeline/bake/run.mjs --features pipeline/osm/.wave7-features --terrain data/terrain-v3 --enrich data/enrich --out pipeline/bake/.wave7-porto --bbox '-8.6131,41.1406,-8.6129,41.1408' --threads 1
```

Node v24.19.0 passed all 67 targeted tests in 68.195 s under shared load.
The explicit full-suite run took 242.952 s and reported 1,386 passes,
27 failures and one skipped raw-DEM check. The parallel shared-codec
benchmark measured 15.216 ms p95 against its 15 ms budget. It measured
2.943 ms p95 in the targeted suite and passed a focused rerun at 5.132 ms
p95. The other failures were one Ground timing check and 25 landmark
registry or model-budget checks in the concurrent Wave 7 checkout.

Each real pilot baked one L2 cell with the final national extraction,
terrain-v3 and the current enrichment sidecars, using one worker per city.
Lisbon used cell `0/-11_-13`, produced 274 tiles and 13,558,467 gzip bytes
in 31.390 s, and ran 40,352 shared classifications. Porto used cell
`0/-5_19`, produced 274 tiles and 8,939,268 gzip bytes in 18.705 s, and
ran 28,569 shared classifications. Both reported zero fallback. Reruns
with unchanged inputs skipped both cells in 0.206 s and 0.207 s, respectively.

The 512 L0 tiles were compared individually to the same tile re-encoded
and gzipped after removing only building addresses and administration.
Other sections, including any landmark claims, remained in the baseline.

| Pilot | Reference L0 tile | Reference raw bytes, before → after | Reference gzip bytes, before → after | Maximum raw increase among 256 L0 tiles | Maximum gzip increase among 256 L0 tiles |
|---|---|---:|---:|---:|---:|
| Lisbon | Camões `0/0/-172/-207` | 242,154 → 245,383 | 105,783 → 107,708 | 2.058% | 2.921% |
| Porto | Ribeira `0/0/-79/319` | 238,297 → 239,351 | 104,049 → 104,752 | 0.552% | 1.089% |

Lisbon carried addresses on 17,066 building records and CAOP on 40,262.
Porto carried addresses on 2,361 records and CAOP on 28,414. There were
28 L1 city-wall fragments in Lisbon, including 11 legacy castle-wall
fragments, and eight L1 city-wall fragments in Porto. Porto carried
43 claimed bridge fragments across the published levels. The coverage
includes all seven reviewed Ponte Luís I way IDs.

The final codec validated all 548 tiles without diagnostics. The codec
from `f40e941` also decoded all 548 with unchanged building and road
record counts. A loopback HTTP run served both reference tiles using
gzip and returned six deduplicated active credits through the client's
existing attribution merger. The browser camera checks below were
recorded for the integration pass.

### Integration requests

- Prefer publishing the refreshed extract and enrichment together in the
  next national bake. If landmark-deck IDs change after a bake, force
  the affected cells or use a fresh destination. Tile metadata is
  advisory for rendering. Life and collision should keep the source lines.
- Decor already receives `tile.decor.houseNumbers` and
  `tile.decor.buildings`. Use the optional `tile.decor.streetNames[id]`
  where an exact address street helps select between adjacent named roads.
- For the L1 wall check, serve the Porto scratch bake ahead of
  `data/tiles-v4`, choose High and 14 June 2026 at 14:30, and use
  `__game.teleport(41.1520, -8.6370, { exact: true })`. Set the fly camera
  to 180 m absolute elevation and look east-southeast at the Fernandina
  wall near `(41.1412, -8.6097)`. Move toward it across the L1/L0 change
  and check that its bends and height remain aligned.
- For bridge geometry and masking, use High and 4 December 2026 at 15:00.
  Teleport to `(41.1385, -8.6094)` with `{ exact: true }`, fly at 90 m
  absolute elevation and look northeast towards `(41.1401, -8.6095)`.
  Check that the modeled upper deck has one rendered surface and the
  underlying rail fragments remain available to the route and collision
  consumers. Visual verification is for the integrated client.

### Enum requests

None.

## Wave 7 — W71

`readCoastlines(dir, zones?) → Promise<Record<number, number[][]>>`
deduplicates directed OSM ways by zone and ID, then connects matching
centimetre endpoints. The output holds flat zone-metre XY pairs per
chain. Island outlines close, and incomplete mainland chains keep their
directed land side at the extraction boundary. The reader scans all
feature buckets of the relevant zones, independent of the job bbox and
shard. The client-safe `indexCoastline(chains)` builds a signed
scanline index, with perpendicular scans for incomplete horizontal
coasts. Half-open crossing intervals handle shared endpoints.

`landcoverGrid(store, zone, box, areas, lines, cos, coast?)` fills
`LC.SEA` outside the mapped land at or below sea level where the prior
sources left a gap. Marine WBM remains authoritative, and mapped and
WBM inland water retain their existing priority. This preserves saltwater
in the Douro estuary where the OSM coastline spans its mouth. Outside
those water masks, positive DEM heights protect emerging banks. A
featureless all-SEA tile stays implicit, while a sea tile retained for
features or children carries the SEA class. L3 inherits that coverage
through its usual child aggregation. PTT1 remains version 1. Receipt
version 6 rebuilds previously published cells when processed, while
finalisation still recognises untouched older receipts in partial bakes.

### Transects and verification

```powershell
node pipeline/bake/diagnose-offshore.mjs data/tiles-v4 data/terrain-v3
node pipeline/bake/diagnose-offshore.mjs data/tiles-v5 data/terrain-v3
node --test --test-concurrency=1 'test/ground/*.js' 'test/ocean/*.js' 'test/bake/*.js'
```

The diagnostic prints one JSON record per tile with area IDs grouped by
`AREA` class, the full `LC` histogram cross-tabulated by WBM, and
`[distance, class, height, WBM]` samples along the track. v4 gave
15 present and 108 absent tiles across the three L0–L3 tracks. The last
present tile on each track has this offshore edge.

| Track | L0 | L1 | L2 | L3 |
|---|---:|---:|---:|---:|
| Foz, grid west | 507 m | 1,531 m | 3,579 m | 19,963 m |
| Ponta da Piedade, grid south | 739 m | 1,763 m | 7,907 m | 7,907 m |
| Ponta Delgada, grid south | 598 m | 2,646 m | 4,694 m | 21,078 m |

At the Foz, L0 reads SAND at 0 m along the track and SEA at 25 m.
Its tile contains 14,304 SEA cells and no vector water areas. Every
present farther point on the ocean side reads SEA apart from the 25 m
L1 coastal sample, where the coarser cell still reads SAND. The L0
Piedade sample at 260 m is ROCK at −1.587 m with WBM 0. At 300 m it
is SEA with WBM 1. The Ponta Delgada track crosses the wet harbour
and a dry breakwater at roughly 500 m. Its further present tiles
read SEA along the centreline. These observations locate local
classification gaps and coarse mixed cells. They leave the source
of the reported all-beige offshore rectangles unconfirmed. The v4
track and an additional 12 km by 6 km swath at each site found no
wholly offshore non-SEA tiles. The apparent cutoff in the decoded
data is the boundary between the last present tile and implicit sea.

The three final pilot bakes used `features-v3`, `terrain-v3`, current
enrichment and one worker per site on 5 December 2026. Node 24.19.0 ran
them concurrently with tests. The sea-count comparison covers matching
L0–L2 tiles only, since each pilot L3 has a partial set of children.

| Pilot L2 cell | Published including L3 | Gzip bytes | Wall time | Additional SEA cells | SEA cells removed |
|---|---:|---:|---:|---:|---:|
| Foz `0/-6_20` | 236 | 12,010,075 | 28.114 s | 493 | 0 |
| Piedade `0/-6_-36` | 9 | 45,595 | 11.153 s | 125 | 0 |
| Ponta Delgada `4/-3_2` | 120 | 3,059,460 | 4.419 s | 962 | 0 |

All 362 matching tiles retained identical decoded terrain heights. All
365 pilot tiles decoded with the existing reader. No national data
directories were edited. Repeating the Foz command reused its complete
receipt and returned the same tile count and compressed bytes in 0.187 s.
The targeted Node run passed 144 tests in 32.456 s. The full run used
`node --test --test-concurrency=1 'test/**/*.js' 'test/**/*.mjs'`
because Node reported `MODULE_NOT_FOUND` for `node --test test/`.
It passed 1,434 tests in 233.377 s with one skip for the unavailable
Copernicus source TIFFs and zero failures.

### Integration requests

- Publish the next national bake from a fresh destination or force
  affected cells when replacing feature data in place.
- The browser replay, including the 2,500 m hidden-surface camera, is in
  [Ocean W71](../../client/ocean/NOTES.md#wave-7--w71).

### Enum requests

None.

## Wave 8

`groundSurface(store, zone, box, buildings, areas, cos, coast?)` applies
edition 5 shore cuts after the existing interpolation and quay profiles.
On an affected window it also exposes `sampleUncut(easting, northing)`,
the pre-cut surface used for bridge clearance and fallback water and pier
elevations. `landcoverGrid(store, zone, box, areas, lines, cos, coast?)`
applies the same geometric cuts at raster centres. Quay water takes
`LC.WATER` or retains marine WBM as `LC.SEA`. Sea cliffs take `LC.SEA` on
the mapped sea side, including where positive DEM elevations previously
left DEFAULT, SCRUB or ROCK. The dry side can supersede a coarse wet mask
while retaining mapped area and road precedence. Water vector levels are
preserved. The PTT1 wire format is unchanged and old tiles remain readable.

### Profiles

Heights below are in metres, decoded v6 → decoded Wave 8 L0 using the
terrain mesh's southeast-to-northwest triangle split. Each profile is
normal to the local OSM edge. Negative offsets head into the water. Land
cover is the class of the raster cell containing the −4 m probe. Full
coordinates, intermediate inputs and area records are in the diagnostic
described in [DEM Wave 8](../dem/NOTES.md#wave-8).

| Station | Lat, lon at the edge | −16 m | −4 m | +4 m | +16 m | +24 m | Class at −4 m |
|---|---|---:|---:|---:|---:|---:|---|
| Ribeira west | 41.1400624, −8.6141539 | 0.00 → −2.00 | 0.00 → −2.00 | 4.00 → 4.00 | 4.00 → 4.00 | 4.00 → 4.00 | WATER → WATER |
| Ribeira inlet | 41.1402490, −8.6133735 | 1.28 → −0.07 | 0.44 → −2.00 | 3.73 → 3.73 | 3.15 → 2.72 | 4.00 → 4.00 | WATER → WATER |
| Ribeira Cubo | 41.1402699, −8.6129668 | 0.00 → −2.00 | 0.00 → −2.00 | 4.00 → 4.00 | 4.00 → 4.00 | 4.00 → 4.00 | WATER → WATER |
| Ribeira east | 41.1403803, −8.6123711 | 0.00 → −2.00 | 0.00 → −2.00 | 3.25 → 3.25 | 4.00 → 4.00 | 4.00 → 4.00 | WATER → WATER |
| Ribeira bridge approach | 41.1405113, −8.6098249 | −0.08 → −2.00 | 0.09 → −2.00 | 2.52 → 2.52 | 4.00 → 4.00 | 4.00 → 4.00 | WATER → WATER |
| Piedade west | 37.0803133, −8.6709357 | 0.08 → −1.92 | 0.19 → −2.00 | 0.39 → 16.84 | 8.34 → 16.84 | 17.46 → 17.46 | DEFAULT → SEA |
| Piedade southwest | 37.0799943, −8.6702166 | 0.00 → −2.00 | −0.18 → −2.00 | −0.04 → 26.39 | 12.29 → 26.39 | 25.84 → 26.85 | SEA → SEA |
| Piedade headland | 37.0803057, −8.6707854 | 0.14 → −2.00 | −1.19 → −2.00 | 2.85 → 14.94 | 12.45 → 16.11 | 15.21 → 16.88 | SEA → SEA |
| Piedade arches | 37.0795217, −8.6683418 | 2.76 → −2.00 | 3.92 → −2.00 | 4.42 → 12.01 | 3.37 → 18.37 | 3.07 → 18.37 | DEFAULT → SEA |
| Piedade cove | 37.0804062, −8.6680847 | 2.60 → −2.00 | 3.58 → −0.18 | 7.73 → 20.33 | 19.43 → 20.61 | 23.37 → 23.37 | DEFAULT → SEA |
| Piedade low mapped spur | 37.0791368, −8.6693406 | −0.01 → −2.00 | −0.07 → −2.00 | −0.19 → 3.77 | −0.39 → 12.40 | −0.53 → 12.40 | SEA → SEA |
| Cabo da Roca | 38.7784713, −9.4999439 | 0.00 → −2.00 | 0.00 → −2.00 | 0.00 → 0.00 | −1.18 → −1.18 | 0.00 → 0.00 | SEA → SEA |
| Nazaré headland | 39.6037773, −9.0797047 | 0.00 → −2.00 | −0.02 → −2.00 | −0.15 → 21.33 | −0.57 → 21.33 | −0.92 → 21.33 | SEA → SEA |
| Nazaré beach | 39.5966832, −9.0742178 | −0.10 → −0.10 | 0.56 → 0.56 | 1.38 → 1.38 | 2.36 → 2.36 | 2.86 → 2.86 | SEA → SEA |
| Sagres fortress | 36.9937280, −8.9493103 | 4.80 → −2.00 | 10.21 → −2.00 | 14.75 → 27.48 | 24.87 → 27.79 | 27.35 → 27.70 | SCRUB → SEA |

All five Ribeira −4 m samples are now 2 m below the vector water plane,
and the five +4 m samples match v6. The narrow inlet and Cubo still have
mixed dry/wet triangles within centimetres of the vector edge. At the
inlet's −16 m offset the transect approaches a second bank and the triangle
sits 0.07 m below the water plane; the direct shore-cut ceiling is −2 m.
The cove has a similar mixed triangle at −4 m, at −0.18 m after the cut.
At Cabo da Roca the sampled landward run still contains low WBM values;
this section shows the underwater cut without a raised landward face.
Every sampled Nazaré beach height and class matches v6. Measurements cover
the baked grids and do not depend on the date, lighting or graphics preset.

### Pilot bakes and tests

Runs used Node v24.19.0, `features-v4`, `enrich`, and one bake worker. Each
pilot ran in sequence. Worker jobs elsewhere in the checkout varied during
the series. All 1,493 published tiles decoded and passed `validateTile`.
The v6 comparison below covers the same paths for compressed bytes. At L0,
there were 1,380 matching tiles. The Piedade pilot gained 3,698 SEA cells
and reclassified 1,062 former SEA cells on the land side or as inland water.
Five reference L0 tiles from each of v5 and v6 also decoded and passed
validation with the unchanged tile codec.

| Pilot | L2 jobs | Tiles | v6 bytes at same paths | Wave 8 bytes | Elapsed |
|---|---:|---:|---:|---:|---:|
| Ribeira | 4 | 919 | 38,401,507 | 38,377,560 | 75.942 s |
| Piedade | 2 | 201 | 3,598,786 | 3,571,200 | 17.427 s |
| Cabo da Roca | 1 | 97 | 1,791,429 | 1,771,036 | 12.161 s |
| Nazaré | 1 | 258 | 3,919,513 | 3,895,939 | 12.930 s |
| Sagres | 1 | 18 | 196,084 | 191,248 | 11.373 s |

```powershell
node --test --test-concurrency=1 'test/dem/*.test.js' 'test/bake/*.js'
node pipeline/bake/run.mjs --features data/features-v4 --terrain pipeline/dem/.wave8-terrain --enrich data/enrich --out pipeline/bake/.wave8-final/ribeira --zone 0 --bbox '-8.625,41.135,-8.600,41.145' --threads 1
node pipeline/bake/run.mjs --features data/features-v4 --terrain pipeline/dem/.wave8-terrain --enrich data/enrich --out pipeline/bake/.wave8-final/piedade --zone 0 --bbox '-8.680,37.075,-8.660,37.090' --threads 1
```

The control bboxes were `-9.501,38.778,-9.499,38.780` for Cabo da Roca,
`-9.081,39.596,-9.073,39.605` for Nazaré, and
`-8.951,36.993,-8.948,36.995` for Sagres. The targeted run passed 98 cases
with one missing-raw-TIFF skip in 35.765 s. The last focused rerun passed
all eight shore and bake-hook cases, including unchanged bridge clearance.

The full serial run, `node --test --test-concurrency=1 'test/**/*.js'
'test/**/*.mjs'`, reported 1,605 passes, two failures and one missing-raw-TIFF
skip in 298.460 s. Both failures are outside W77 paths. The Museu do Aljube
model test reported a missing procedural material, and the placement audit
expected 627 registry entries while it saw 547. See
`pipeline/dem/.wave8-full-tests.log` for the assertions.

### Integration requests

After the [national refinement](../dem/NOTES.md#wave-8), the architect can
publish the next national bake into a fresh output directory:

```powershell
node pipeline/bake/run.mjs --features data/features-v4 --terrain data/terrain-v5 --enrich data/enrich --out data/tiles-v7 --threads 6
```

Replay against v6 and the corresponding pilot or national bake on
4 December 2026 at 15:00 local, High preset, clear weather, time scale 0.
In `?manual=1`, use the exact teleport below, set `player.mode = 'fly'`
and the indicated absolute `player.h`, `player.yaw` and `player.pitch`.
Step until nearby L0 loads. The Piedade coordinates include the 260 m
grid-south displacement from the brief.

| View | Teleport call | `h` (m) | `yaw` | `pitch` |
|---|---|---:|---:|---:|
| Ribeira, look north at the Cubo and quay foot | `__game.teleport(41.1398, -8.6130, { exact: true })` | 14 | 0 | −0.14 |
| Piedade, look north toward the cliff and stacks | `__game.teleport(37.0791573, -8.6689835, { exact: true })` | 25 | 0 | −0.12 |
| Piedade, look down at the landcover transition | `__game.teleport(37.0791573, -8.6689835, { exact: true })` | 25 | 0 | −1.54 |

The pilot covers terrain and landcover. The integrated browser appearance,
water shading, and the separate landmark geometry need visual verification.
Narrow coves remain limited by the 4 m terrain mesh and 4 m material cells.
The full national refinement and bake are publication steps for the architect.

### Enum requests

None.

## Wave 29 (W187)

### Published v9 audit

The audit decoded all retained L0–L2 tiles in the listed jobs and joined
the current registries and survey IDs to the published place index.

| Request | Satisfied in v9 | Evidence |
|---|---|---|
| Island replacements and index | Yes | All five exact registry anchors in `places.json`, six building IDs claimed with `BF.LANDMARK` at L0, all four eligible at L1. Oito Arcos way 51301544 and Guindaste ways 1222604387 and 1222604388 carry the corresponding `landmarkId`. |
| South replacements and index | Yes | All nine exact registry anchors and 40 L0 building claims across nine L2 cells. All 29 retained L1 claims and all nine Carrasqueira line IDs carry their registry IDs. |
| Keep COS oak under grassland | No | All 64 COS pixels under L0 `0/0/21/-240` are `CORK_OAK`. OSM relation −7725827 (`natural=grassland`) paints all 16,384 output samples to `GRASS`. There are zero baked tree points. |
| Settlement height and source provenance | Partly | `BF.HEIGHT_ESTIMATED` is present and v9 retains observed dimensions, but it does not distinguish OSM types or reconciled dimensions. Santa Cruz das Flores has 25 apartment records (24 flagged estimated, nine tagged apartments in the extract), Madalena has 26 (26 estimated, one tagged apartments) and Vila Franca has 26 (26 estimated, none tagged apartments). These owners contain estimates up to six storeys. |

The landmark path already indexes signed, zone-scoped IDs from the regional
registries, which explains the published replacements. L1 omits footprints
below 40 m² as before. No landmark wiring change was needed.

### Bake changes

The raster resolves generic OSM grass and meadow against the underlying COS
oak after area and road paint. Waterways, masks, paved roads, grass
flowerbeds and other explicit area uses retain their priority. The change
feeds the existing procedural oak placement through `landcover.cls`. The
DSM opening and OSM/municipal tree point paths retain their existing inputs.

The COS2025v1 crosswalk maps 4.1.1.1, 4.1.1.2, 4.2.1.1 and 4.2.1.2 to the
existing `CORK_OAK` class. These are the cork and holm oak agrosilvicultural
and silvopastoral classes. The edition represents the former mixed
cork/holm class through dominance in the two silvopastoral oak classes.
The installed sidecars retain LC values only, so the GPKG source is needed
to apply the crosswalk. Regenerating it took 96.065 s and produced 1,794
grids with 663,146 samples changed from `FOREST_MIXED` to `CORK_OAK` in
590 grids. The remaining 1,204 grids were byte-identical.
[DGT COS Series 2 specification, Tables 2 and 4 and Annex B](https://smos.dgterritorio.gov.pt/sites/default/files/documents/COS-Serie2-EspecificacoesTecnicas-2026.pdf.pdf).

The bake wraps the shared classifier once per footprint before L0/L1
serialization and L2 massing. It uses projected OSM place centres with the
existing mainland catalogue. Within city catchments and metropolitan
styles it keeps the original estimate. It caps inferred ordinary volumes
at two storeys in villages and historic settings within 120 m of a mapped
city wall, and at three in small towns. On the islands it uses the nearest
town/village catchment, at 500/300 m, outside the 800 m city guard. The
mainland dense-core guard uses footprint area and an ordinary surface
street, with a 400 m city guard. This offline evidence uses raw
neighbourhood features and may differ from the client's raster density
around thin tile edges and groups of overlapping building parts.
The cap preserves the roof rise for ordinary buildings and scales roof
rise proportionally for eligible auxiliary sheds.

The bake consults raw height and level tags independently of
`BF.HEIGHT_ESTIMATED`, which also covers historic-centre reconciliation,
and skips source dimensions and supported LiDAR priors. Archetypes,
including explicitly tagged apartments, keep the classifier's choice.

```js
classify(feature, zone, buildings, shops, dependencies, stats, priors?, lines?) // classified building
loadSettlementCentres(features) // Promise<Map<number, SpatialIndex>>
settlementLimit(centres, lines, feature, attrs, nearbyBuildings) // 2, 3 or Infinity
capInferredHeight(feature, attrs, priors, limit) // classified building
```

`--cell Z/X/Y` is a repeatable exact L2 selector intersected with existing
zone, bbox and shard filters. Bake receipts advance to version 7 so a resumed
job rebuilds with the new rules. Finalization still recognizes old receipts
for cells outside the selection. PTT1 stays at version 1.

### Pilot

The final single-worker pilot used `features-v4`, `terrain-v7` and the
published enrichment. It processed 21 L2 jobs in 140.115 s, yielding
4,583 tiles and 73,901,118 gzip bytes, with 128,311 shared classifications
and no fallback. All 4,583 decoded and passed PTT1 validation. All 14
registry places, all 79 L0/L1 building claims and all 12 line IDs passed
again. The L3 parents have only pilot children and are outside the
direct byte comparison.

Of 4,567 matching L0–L2 tiles, 4,154 have byte-identical uncompressed
PTT1. The other 413 differ exclusively in `GRASS` → `CORK_OAK` raster
samples and resolved building heights, roof rises or storey counts
(975 L0 records and 730 L1 records) or resultant L2 block heights
(1,608 blocks). No tile paths, feature IDs, record counts, geometry,
ground elevations, line attributes or other decoded fields differ.
All 975 changed L0 records join back to OSM buildings with no tagged
height or storey count. The Baixa and Ribeira cells are each identical
across all 273 L0–L2 outputs.

Counts are the same in both runs. The count order below is L0 buildings,
L1 buildings, L0 points, L0 areas, and L2 blocks. The last three columns
give L0/L1/L2 values. Height p95 is relative building height at L0 and L1,
and block height at L2, in metres. The comparison command prints each
complete landcover histogram, height p50/p95/max, and field-level deltas.

| L2 job | Counts | Identical tiles | Grass → oak samples | Height p95 v9 → pilot |
|---|---|---|---|---|
| Culatra `0/3/-37` | 596 / 502 / 57 / 163 / 169 | 52 / 3 / 0 | 0 / 0 / 0 | 8.86 → 8.27 / 8.95 → 8.35 / 11.37 → 7.99 |
| Armona `0/3/-36` | 7240 / 5983 / 1409 / 2997 / 3615 | 239 / 11 / 0 | 0 / 0 / 0 | 14.65 / 14.65 / 16.50 |
| Estoi and Milreu `0/2/-35` | 886 / 836 / 632 / 484 / 1168 | 251 / 13 / 0 | 0 / 0 / 0 | 11.75 → 11.02 / 11.79 → 11.13 / 12.09 → 11.75 |
| São Domingos `0/6/-28` | 1384 / 1127 / 121 / 888 / 814 | 238 / 9 / 0 | 4475 / 279 / 19 | 11.53 → 8.52 / 11.80 → 8.83 / 13.56 → 11.32 |
| Beja `0/2/-23` | 6065 / 5380 / 1479 / 2810 / 3832 | 247 / 13 / 0 | 0 / 0 / 0 | 14.65 / 14.65 / 16.67 → 16.27 |
| Carrasqueira `0/-7/-17` | 62 / 52 / 7 / 734 / 106 | 252 / 13 / 0 | 5668 / 358 / 23 | 11.02 / 11.18 / 13.08 |
| Monsaraz `0/8/-17` | 745 / 579 / 925 / 866 / 351 | 251 / 13 / 0 | 0 / 0 / 0 | 8.95 → 8.28 / 9.05 → 8.74 / 10.81 → 10.77 |
| Tróia west `0/-9/-16` | 5437 / 4709 / 2638 / 2919 / 3930 | 225 / 5 / 0 | 2274 / 138 / 6 | 14.65 / 14.65 / 16.24 → 15.22 |
| Tróia east `0/-8/-16` | 7773 / 7353 / 2046 / 3791 / 7545 | 193 / 4 / 0 | 17484 / 1087 / 62 | 14.65 / 14.65 / 14.65 → 14.51 |
| Montemor montado `0/-2/-15` | 463 / 445 / 15 / 211 / 627 | 255 / 15 / 0 | 1677 / 107 / 8 | 9.05 / 9.05 / 10.84 |
| Évora montado `0/1/-15` | 655 / 611 / 80 / 547 / 670 | 176 / 8 / 0 | 685773 / 42863 / 2683 | 9.05 / 9.05 / 11.25 → 11.09 |
| Montemor castle `0/-1/-14` | 3905 / 3570 / 429 / 747 / 2695 | 253 / 14 / 0 | 3339 / 209 / 14 | 14.65 / 14.65 / 13.81 |
| Baixa `0/-11/-13` | 40262 / 37582 / 85673 / 15186 / 27519 | 256 / 16 / 1 | 0 / 0 / 0 | 22.98 / 23.00 / 25.83 |
| Ribeira `0/-5/19` | 28414 / 23687 / 6546 / 4968 / 19836 | 256 / 16 / 1 | 0 / 0 / 0 | 17.50 / 18.00 / 18.05 |
| Guindaste `1/-1/-1` | 3140 / 2034 / 620 / 377 / 1766 | 71 / 5 / 0 | 0 / 0 / 0 | 9.35 / 9.35 / 10.99 → 10.90 |
| Ilhéu de Cima `1/5/2` | 4047 / 3371 / 1338 / 528 / 2338 | 79 / 9 / 1 | 0 / 0 / 0 | 12.20 / 14.65 / 14.65 |
| Santa Cruz das Flores `2/0/-2` | 1667 / 1174 / 137 / 1245 / 818 | 35 / 3 / 0 | 0 / 0 / 0 | 9.10 / 10.73 → 9.10 / 12.57 → 11.27 |
| Madalena `3/-6/-2` | 3502 / 2737 / 223 / 318 / 2154 | 157 / 12 / 0 | 0 / 0 / 0 | 9.10 / 10.90 → 9.10 / 13.03 → 9.89 |
| Ribeirinha `3/-7/-1` | 1002 / 685 / 3688 / 1780 / 529 | 79 / 6 / 0 | 0 / 0 / 0 | 9.10 / 9.10 / 9.10 |
| Vila Franca `4/-1/2` | 3686 / 3341 / 358 / 962 / 1956 | 198 / 11 / 0 | 0 / 0 / 0 | 9.10 / 9.10 / 12.07 → 10.96 |
| Oito Arcos `4/-2/3` | 6941 / 6456 / 313 / 1008 / 4180 | 180 / 9 / 0 | 0 / 0 / 0 | 11.30 → 9.10 / 11.66 → 10.90 / 13.24 → 12.77 |

L0 `0/0/21/-240` changes from 16,384 grass samples to 16,384 oak
samples. Baked tree points stay at zero. The High/detail 1 Props builder
places 747 → 804 procedural trees in the tile. Cork instances, including
stripped trunks, rise from 401 to 657, and holm instances fall from 346 to
147. The class encodes oak cover and uses the existing procedural mix.

The camera owners at Santa Cruz das Flores, Madalena and Vila Franca
keep 25, 26 and 26 apartment archetypes. Their above-three-storey counts
fall from 17, 24 and 22 to zero. Flores retains the mapped two-storey
apartment. Its 30.52 m² substation falls from 7.79 m to 3.81 m.

The supplemental three-cell pilot separately exercised the regenerated
COS input in 26.836 s. It emitted 822 tiles, including three partial L3
parents. Its L0 `GRASS` → `CORK_OAK` and `FOREST_MIXED` → `CORK_OAK`
counts versus v9 were 1,273,368 and 362,813 in `0/1/-15`, 1,677 and
388,645 in `0/-2/-15`, and 36,120 and 79,711 in `0/8/-17`. All L0–L2
counts and non-height vector fields stayed equal to v9 in that pilot.

### Reproduction

```powershell
$cells = @('1/-1/-1','4/-2/3','4/-1/2','3/-7/-1','1/5/2','0/-7/-17',
  '0/2/-35','0/3/-37','0/-1/-14','0/3/-36','0/-8/-16','0/-9/-16',
  '0/2/-23','0/6/-28','0/1/-15','0/-2/-15','0/-11/-13','0/-5/19',
  '2/0/-2','3/-6/-2','0/8/-17')
$selection = foreach ($cell in $cells) { '--cell'; $cell }
node pipeline/bake/run.mjs --features data/features-v4 --terrain data/terrain-v7 --enrich data/enrich --out pipeline/bake/.w187/p --threads 1 @selection
node pipeline/bake/compare-pilot.mjs data/tiles-v9 pipeline/bake/.w187/p
```

For browser replay on the integration host, use `evora-montado` and
`ribeira-quay` from `tour-national.json`, `montemor-o-novo-montado-near`
from `wave18-W127.json`, and `santa-cruz-flores-eye`, `madalena-pico-eye`
and `vila-franca-do-campo-eye` from `wave29-islands.json`. Use the saved
camera positions, civil times and dates at High. Browser captures remain
unverified.

### Timing

Paired thread-CPU and wall timings against `0c38c21` alternate execution
order in one Node 24.19.0 process under workspace load. Three warm-up
batches precede 12 pairs of 20 calls. The raster calls use the same
prepared feature and enrichment inputs. Classification batches process
the same 150 candidate footprints and share their spatial indexes.
The measurements exclude tile encoding, file writes and preparation.

| Operation | Baseline → candidate wall p50/p95, ms | Baseline → candidate CPU p50/p95, ms | Median paired wall / CPU |
|---|---|---|---|
| Évora montado raster | 0.49/0.66 → 0.53/0.72 | 0.75/0.80 → 0.80/0.80 | 1.088 / 1.067 |
| Baixa raster | 2.16/2.25 → 2.13/2.30 | 2.35/2.35 → 2.35/2.35 | 0.995 / 1.000 |
| Ribeira raster | 7.43/7.90 → 7.45/8.24 | 7.05/7.85 → 7.75/7.85 | 1.021 / 1.000 |
| Vila Franca raster | 1.56/1.92 → 1.55/1.82 | 1.55/2.35 → 1.55/1.60 | 0.956 / 0.969 |
| Baixa classification | 5.20/6.41 → 5.19/6.31 | 4.70/5.50 → 4.70/5.50 | 0.988 / 0.989 |
| Ribeira classification | 5.59/6.31 → 5.37/6.23 | 5.45/6.30 → 4.70/5.50 | 0.987 / 0.982 |
| Vila Franca classification | 3.88/4.48 → 3.95/4.27 | 3.15/4.65 → 3.90/3.95 | 1.009 / 1.013 |

### Validation

```powershell
node --test --test-concurrency=1 'test/bake/*.test.js' test/bake/index.js 'test/dem/*.test.js'
$suite = @(rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs' | Sort-Object)
$suite += 'test/buildings/benchmark.mjs'
node --test --test-concurrency=1 @suite
node --test --test-concurrency=1 --test-name-pattern '30 ms L0 budget' test/ground/waterfront.test.js
```

The final focused run passed 95 tests in 46.602 s, with two skips for
unavailable raw Copernicus TIFFs and zero failures.

The full serial run used 164 entry files and took 573.906 s. It reported
2,141 passes, two raw-TIFF skips and four failure entries. Three v7
waterfront controls measured above 30 ms CPU batch p95, which also failed
their parent test. These fixtures use the existing v7 tiles and unchanged
Ground code. The isolated rerun passed all six checks in 43.592 s.

| v7 Ground fixture | Full-suite CPU batch p95, ms/build | Isolated CPU batch p95, ms/build |
|---|---:|---:|
| Ribeira | 31.33 | 28.67 |
| Ribeira das Naus | 28.50 | 26.00 |
| Cais do Sodré | 31.33 | 28.67 |
| Gaia | 15.67 | 13.17 |
| Aveiro | 31.33 | 26.00 |

The workspace command policy rejected recursive removal of the generated
scratch directories. The local pilot, sidecars and test logs remain under
`pipeline/bake/.w187`. The failed long-path staging attempt left
`pipeline/bake/.wave29-w187`.

### Integration requests

- Regenerate the COS sidecars with the Wave 29 crosswalk, copy in the
  other enrichment sources, and bake into a fresh output directory.
  The national bake estimate is about 49–55 minutes with four workers,
  based on v9's measured 49 minutes and the paired pilot-stage costs.
  The COS regeneration was measured separately at 96.065 s.

  ```powershell
  $enrichment = 'logs/w187-enrich'
  node pipeline/enrich/run.mjs cos --input data/raw/enrich/cos/COS2025v1-S2-gpkg/cos2025v1.gpkg --classes pipeline/bake/cos2025-oak-classes.json --out "$enrichment/landcover-cos"
  if ($LASTEXITCODE) { throw 'COS regeneration failed' }
  Copy-Item -LiteralPath 'data/enrich/buildings-admin','data/enrich/trees' -Destination $enrichment -Recurse -ErrorAction Stop
  node pipeline/bake/run.mjs --features data/features-v4 --terrain data/terrain-v7 --enrich $enrichment --out data/tiles-v10 --threads 4
  ```

- In `shared/archetypes.js`, expose the common parser for positive
  `height` and nonnegative `building:levels`/`levels` so Bake and the
  classifier can use the same source validity checks. Accept optional
  settlement limits and historic/wall evidence in the classifier context
  so capped storeys are chosen before floor, wall and roof heights are
  calculated. Keep the existing rules as the default context.
- In `shared/tilecodec.js` and its format spec, add an optional per-building
  source section indexed by building ordinal at L0/L1. Store the source
  `building` type and a height source (OSM height, OSM levels, reconciled
  OSM tags, LiDAR, census prior, or heuristic). Preserve valid raw
  height and levels when both were present and reconciliation discarded
  one. Leave absent metadata undefined for older tiles. Update the client
  vernacular selection to preserve explicitly typed apartments and treat
  reconciled dimensions as mapped. The current building record and flags
  cannot express these distinctions.

### Enum requests

No new landcover or flag is needed for this bake. Add a height-source
enum alongside the optional provenance section if that integration is
approved.
