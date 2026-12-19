# W23 open-data enrichment

The five Node 24 joiners generate versioned files aligned to W01 L2 buckets. They consume local inputs, and publish each complete result directory with a manifest. [DATA_SOURCES.md](../../research/data/DATA_SOURCES.md) records priorities, exact access routes, size evidence, data limitations and licence terms.

## CLI

Run from the repository root. An existing output directory is protected from replacement. For an AOI pilot, point the building joiners at the appropriate W01 slice.

```powershell
node pipeline/enrich/run.mjs --help
node pipeline/enrich/run.mjs bgri --input data/raw/enrich/BGRI2021_1106.gpkg --features data/features-lisbon
node pipeline/enrich/run.mjs cos --input data/raw/enrich/COS2025v1.gpkg
node pipeline/enrich/run.mjs caop --input data/raw/enrich/CAOP_Continente_2025.gpkg --input data/raw/enrich/CAOP_RAM_2025.gpkg --input data/raw/enrich/CAOP_RAA_OCI_2025.gpkg --input data/raw/enrich/CAOP_RAA_CEN_ORI_2025.gpkg
node pipeline/enrich/run.mjs lidar --dsm data/raw/enrich/MDS-2m --dtm data/raw/enrich/MDT-2m --features data/features-lisbon
node pipeline/enrich/run.mjs trees --city lisbon --input data/raw/enrich/lisbon-0.geojson --input data/raw/enrich/lisbon-2000.geojson
node pipeline/enrich/run.mjs trees --city porto --input data/raw/enrich/porto.geojson
node --test test/enrich/
```

Use the actual extracted file names in the examples. The vector readers accept GeoPackage, a GeoJSON FeatureCollection, or one GeoJSON Feature per line in NDJSON or .geojsonl, with optional gzip for either JSON form. ZIP archives must be extracted first. GeoPackages use Node's built-in SQLite read-only API. GeoJSON defaults to EPSG:4326. Recognised CRS declaration variants and the `--crs` override support EPSG:3763, 4326, 4258, 3857, 5014–5016 and WGS84 UTM 25N, 26N, 28N and 29N. Use a WGS84 export for other systems. The PTRA08 conversions use the common GRS80 ellipsoid and omit the time-dependent transformation between ITRF93 and WGS84.

Every command accepts `--out NEW_DIR` and `--zone 0..4`. LiDAR is zone 0 only. Vector commands accept repeatable `--input FILE`, with optional `--layer NAME` and `--crs EPSG`. Building commands accept `--features DIR`, defaulting to `data/features`. LiDAR accepts repeatable `--dsm PATH` and `--dtm PATH`, as individual TIFFs or directories, plus `--min-samples 3` and `--min-coverage 0.6`. The rasters must share pixel size, alignment and datum. An explicit `--crs 3763` is available for files with missing CRS keys after inspection.

For BGRI, prefer the definitive GeoPackage with counts joined to the matching geometry. A separate UTF-8 census synthesis table can be supplied through `--stats FILE` as comma-, semicolon- or tab-delimited text. Use `--stats-key` and `--geometry-key` to identify the full statistical unit code in each source. Statistics must be unique per unit and use the same geography and year. For alternate column names use `--schema` with a JSON field map, for example `{"epochs":{"N_BEFORE_1919":"before-1919","N_1919_1945":"1919-1945"},"floors":{"N_1_2":2,"N_3_4":4,"N_5_PLUS":5}}`. Custom bins must be disjoint. Recognised cumulative 3+ and 5+ floor bins are reconciled before taking a median. A missing or suppressed count blocks that distribution. Normalized exports can provide `epoch` and `floorsEst` directly. Use section geometry where the required distribution is only published at section level. The CLI fails if it finds no usable BGRI distributions.

COS accepts `--classes` with a JSON dictionary of provider codes to LC enum names or values, for example `{"5.1.1.1":"CORK_OAK"}`. The deepest matching label supplies the default class. Unmatched codes and label counts are listed in the manifest. Use an explicit crosswalk for regional codes. Tree imports accept `--id-field` and `--species-field` for alternative survey fields. Lisbon's published ESPECIE_VA and COD_SIG fields are recognised.

## Outputs and public API

| CLI | Default result path under data/enrich | Payload per L2 cell |
|---|---|---|
| bgri | buildings-epoch | Gzip NDJSON with `{id, epoch: string \| null, floorsEst: number \| null}`. Epoch is the modal period and floor estimate is the median bin representative. |
| caop | buildings-admin | Gzip NDJSON with `{id, freguesia, municipality, parishCode, municipalityCode}`. The official names are preserved. Missing code/name values use null. |
| lidar | buildings-height | Gzip NDJSON with `{id, height, samples, coverage}`. Height is the median of paired pixel differences in metres, rounded to 0.01 m. Coverage is the share of footprint pixel centres with valid paired samples. |
| cos | landcover-cos | Binary `Uint8Array(16384)`, 128 × 128, 64 m per cell, x first and row-major south to north. Values use LC; 255 means no override. |
| trees | trees/lisbon or trees/porto | Gzip NDJSON with `{id, kind, x, y, z, dir, attr, name, species, source, sourceId}`. Coordinates are absolute zone metres rounded to 0.01 m, kind is PT.TREE, attr is TREE and z is null pending ground sampling. |

Result files are `<zone>/<bx>_<by>.ndjson.gz` or `<zone>/<bx>_<by>.bin`. Missing files indicate zero matched records or no COS coverage. The manifest contains the sidecar version, command, counts and payload bytes. Building results use signed OSM IDs. Each bucket holds only its matching source records, including replicas of an ID that appeared in overlapping W01 buckets. BGRI and CAOP use an interior point of the largest shell, keeping the decision consistent for a multipart relation. LiDAR samples all shells, excluding holes and counting overlapping shells once. Municipal tree IDs are stable safe integers in the negative range from −2^49+1 through −2^48. Provider namespaces keep the two cities independent.

```js
// run.mjs
main(args, log = console.log) // Promise<stats | null>

// thematic.js
joinBgri({ inputs, features, out, zone?, crs?, layer?, schema?, stats?, statsKey?, geometryKey? }) // Promise<stats>
joinCaop({ inputs, features, out, zone?, crs?, layer? }) // Promise<stats>
rasterizeCos({ inputs, out, zone?, crs?, layer?, classes? }) // Promise<stats>
estimateCensus(properties, schema?) // { epoch: string | null, floorsEst: number | null } | null
classifyCos(properties, classes = {}) // LC number | NO_OVERRIDE
NO_OVERRIDE // 255
COS_STEP // 64

// lidar.js
joinLidar({ dsm, dtm, features, out, zone?, crs?, minSamples?, minCoverage? }) // Promise<stats>

// trees.js
convertTrees({ inputs, out, city, zone?, crs?, layer?, speciesField?, idField? }) // Promise<stats>

// vectors.js and io.js
readVectors(path, { layer?, crs?, pickLayer? } = {}) // AsyncGenerator<{geometry, properties, crs, layer?}>
readLines(path) // AsyncGenerator<object>
```

`inputs`, `dsm` and `dtm` are arrays of paths. Outputs are sorted by numeric ID. Publish stages beside the requested destination and renames the entire directory after successful completion. Use a new directory when retrying successful runs with a different source edition.

## Integration requests

W04/W05 are frozen for this worker. The sidecars can be generated without the integration patches below.

| Source | W04 bake request | W05 classifier request |
|---|---|---|
| BGRI | Add an optional enrichment root or manifest option. Load buildings-epoch in the feature store per W01 bucket. When duplicated OSM IDs are collected from source and halo buckets, retain one row keyed by zone and signed ID. Pass the census period and floor estimate in classifier context. | Use census epoch as a low-confidence prior in archetype classification where a valid OSM start_date is absent. Use the census floor estimate to bias the existing estimate for ordinary residential envelopes. Preserve explicit levels, heights and roof tags. Give parts, churches, industrial sheds and landmarks their normal specialized logic. Keep HEIGHT_ESTIMATED when a census estimate influences the height. |
| CAOP | Resolve buildings-admin while loading the same W01 buckets. Pass parish and municipality code/name to the classifier. Expose official names through a place/admin lookup for street plates. Use parish geometry or a point-to-parish index for plates away from building footprints. | Accept optional administrative context for specifically reviewed style overrides. Preserve detailed locality polygons when they already resolve a style. There is no need to change Building or the tile format just to classify the style. |
| COS | Load adjacent L2 overrides as needed for terrain halos. Use `floor(x / 8192)` and `floor(y / 8192)`, then nearest containing 64 m cell. Seed landcover and forest-ground opening before fine OSM paints. Apply explicit roads, plazas and authoritative WBM water/sea protection in the existing priority order. Include COS-only cells in discovery where coverage warrants tiles. | No classification change is required. W04 can pass LC context already derived from the raster where useful to regional defaults. |
| LiDAR | Load buildings-height per OSM ID. Pass the height, coverage and paired sample count without mutating raw tags. Preserve W02 terrain until an independent DTM seam and datum check is complete. | Prefer valid explicit height. Treat a plausible, high-coverage nDSM median as an observed roof-height prior, subject to explicit levels, part offsets and landmark checks. Count floors independently and let existing roof handling constrain roof height and minHeight to a valid envelope. The median is a roof-surface statistic and can be below the ridge or skewed by vegetation, overhangs or footprint misalignment. |
| Trees | Read trees/lisbon and trees/porto for feature and tree-only buckets. Deduplicate against OSM trees by a small validated distance across neighbouring cells. Keep survey coordinates/species for a confident match and preserve OSM provenance. Assign ground Z, transform x/y to tile-local, and emit the existing PT.TREE points at L0. | No building classifier change is required. Use the existing TREE enum and render fallback through W08. |

Include enrichment input edition or content identity in W04 resume receipts. Rebuild stale tiles when a sidecar changes and update manifest/client attribution for active sources. Preserve independently sourced provenance through the tiles and credits.

## Validation and limitations

- Node v24.19.0 on Windows. All **9 W23 tests** passed with `node --test test/enrich/` in **1.110 s**. They cover native GeoPackage/WKB, gzipped W01 buckets, signed cells, duplicate IDs, courtyards, cumulative and suppressed census counts, synthesis CSV joins, parish and municipality matching, island coordinates, COS orientation and holes, native GeoTIFF sample locations and NoData, raster seams, tree IDs and species, and cleanup after invalid inputs. A combined W23, W04, W03 and W02 run passed **67 tests** in **14.783 s** and skipped one check because raw Copernicus TIFFs were absent. All **113 W05 tests** passed separately in **0.659 s**.
- A read-only Lisbon W01 smoke test used synthetic BGRI and CAOP polygons with all 22 local OSM buckets. Both processed 87,632 building bucket records across six populated output buckets, with zero invalid footprints. BGRI took **813 ms** and wrote **287,438 bytes**. CAOP took **793 ms** and wrote **320,298 bytes**. Peak process RSS for the combined run was **134,240 KiB**. These measurements include source-stream parsing and output compression, using one covering polygon per join.
- Open [preview.html](preview.html) in a browser to view the bundled COS fixture or open an actual raw override cell. Add `?selftest=1` under a static file server to render three frames and check orientation, colour and legend. The script reported `SELFTEST OK` across three frames with a Node Canvas stand-in. Real browser execution remains for integration.
- National performance, exact provider field availability on definitive BGRI archives, Porto field variants, and compatibility with the actual LiDAR TIFFs are pending real-source validation. No provider datasets were acquired or added to the repository.
- CAOP representative points assign one parish per relation. The median and mode do not represent subgroup variation within a census polygon. A 64 m COS grid can miss narrow features. LiDAR currently requires co-registered north-up single-band mainland pixels. Municipal species outside the rendering catalogue fall back to the generic broadleaf mesh unless a standard family match exists.
- The repository's `data/` ignore rule also matches `research/data/DATA_SOURCES.md`. The report exists at its assigned path. Include it explicitly when staging W23 for integration.
- Enum requests: none.
