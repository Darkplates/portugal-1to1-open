# W01 OSM extraction

## Implementation

- The extractor scans an OSM PBF three times. The node pass indexes all coordinates as sorted `Float64Array` IDs and `Int32Array` latitude and longitude columns in units of `1e-7` degrees. It also streams tagged nodes into the output and identifies relation member way IDs. The way pass resolves node references by binary search and retains the ways needed by the relation pass, including untagged ways. The relation pass assembles multipolygons and building outlines before writing the remaining standalone member ways.
- The PBF reader decodes raw and zlib blobs, header metadata, packed fields, regular and dense nodes, ways, and relations. Worker threads inflate and decode a bounded number of blocks and return them in file order. `DenseInfo` and other version metadata are skipped.
- The first node of each way or the first assembled outer ring of a relation chooses the zone. All of that feature's vertices are projected in that zone's coordinate frame, including vertices across a zone boundary. Ring orientation preserves the anchor vertex. Points use their own zone.
- Relation members join by OSM node ID and can be reversed. Geometrically invalid rings are counted and dropped. Each record keeps its negative relation ID. Its flat `rings` array stores each CCW outer followed by its associated CW holes, with no repeated closing point. The bake reader's `splitPolygonRings` handles these multi-shell records. Equivalent standalone tagged outlines are suppressed when the relation is emitted. Building parts retain their own way records.
- Geometry is rounded to centimetres before validation and bucketing. The `b`, `a`, `l`, and `p` records keep only the architecture whitelist. A feature is written once into each 8,192 m cell reached by its projected bounding box. `places.ndjson` includes tagged place nodes and Wikidata landmarks. `stats.json` reports logical records, bucket records, discards, phase timings and process RSS.
- Small batches of serialized records are appended to temporary per-bucket files. Each bucket is streamed into a single gzip member. The CLI publishes the output directory after all buckets and indexes have been written. It requires a fresh output directory to avoid replacing an earlier result.

## Public API

```text
// pipeline/osm/pbf.js
export const DEFAULT_THREADS;
export async function* readPbf(path, { threads = DEFAULT_THREADS, pass = 'all' } = {});

// pipeline/osm/extract.mjs
export async function extractFeatures({ pbf, out, bbox, threads = DEFAULT_THREADS, onProgress = () => {} });
```

`readPbf()` yields `{ header }` followed by `{ nodes, ways, relations }` for each data block. A node batch is `{ ids: Float64Array, lats: Int32Array, lons: Int32Array, tagged: [{ index, tags }] }`. Ways are `{ id, tags, refs: Float64Array }`. Relations are `{ id, type, tags, members: [{ id, kind, role }] }`, with member kinds 0 for nodes, 1 for ways, and 2 for relations. The `nodes` pass includes relations so the extractor can reserve way IDs. The `ways` and `relations` passes decode only their respective entity types. `DEFAULT_THREADS` is capped at eight.

`extractFeatures()` takes an optional geographic `[west, south, east, north]` bounding box in degrees and returns the object written to `stats.json`. The optional `onProgress(pass, elapsedMs)` callback receives the elapsed time for each pass and compression. The place record shape is `{ id, name, kind, lat, lon, zone, x, y, population }`. Unknown population is recorded as `0`.

## Run

From the repository root with Node 24:

```powershell
node --test test/osm/
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out data/features --threads 6
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --bbox -9.25,38.68,-9.08,38.80 --out data/features-lisbon --threads 6
```

The requested output directories contain the measured runs. Use a fresh `--out` directory for another run. Both CLI runs used the local 430,167,304-byte PBF and the default Node heap limit.

## Validation

- The published national run took 231,572 ms, including 24,752 ms for nodes, 119,639 ms for ways, 66,033 ms for relations and 21,148 ms for gzip. The peak process RSS was 2,997,129,216 bytes, including the worker threads. The extractor samples `process.memoryUsage.rss()` and also reports the operating system's RSS high-water mark through `process.resourceUsage().maxRSS`.
- The national run read 55,435,626 nodes, 5,651,196 ways and 119,331 relations. It retained 250,387 relation member ways. It reported 1,122 invalid rings, 173 missing relation member ways, 69 polygon relations without an assembled outer and zero missing way-node references. All 1,877 gzip files inflated and their 6,817,652 physical lines, 701,484,320 compressed bytes and 44,547 place entries matched `stats.json`.
- `node --test test/osm/` passed all 9 tests on Node v24.19.0 in 37,462 ms. The real-file test independently extracted 87,236 distinct Lisbon buildings and found Rua Garrett. Its extraction took 35,903 ms with a peak process RSS of 2,814,009,344 bytes. The test skips explicitly if the local extract is absent.
- The published Lisbon run took 35,894 ms with a peak process RSS of 2,796,650,496 bytes. Its 22 buckets contain 299,246 records and occupy 15,711,952 compressed bytes. The place index has 1,009 entries. Zone 0 contains 87,236 buildings, 32,893 areas, 78,585 lines and 98,857 points. The other four zones have zero records in this slice.
- The bake input store loaded Rua Garrett and Praça Luís de Camões from Lisbon cell `0/-11_-13`. All 22 gzip files inflated and their record count, compressed size and place count matched `stats.json`.

| National zone | Buildings | Areas | Lines | Points |
| --- | ---: | ---: | ---: | ---: |
| 0 Mainland | 1,997,414 | 876,303 | 1,862,453 | 1,409,475 |
| 1 Madeira | 119,845 | 16,292 | 60,377 | 53,537 |
| 2 Western Azores | 5,408 | 3,372 | 4,131 | 1,439 |
| 3 Central Azores | 71,675 | 41,755 | 34,229 | 29,093 |
| 4 Eastern Azores | 68,966 | 7,771 | 19,047 | 14,092 |
| **Total** | **2,263,308** | **945,493** | **1,980,237** | **1,507,636** |

## Known limitations and decisions

- The geographic bounding box selects whole features by bounding-box intersection. A selected feature can extend outside the requested box. The counts under `discarded` are diagnostics and may include ways encountered outside the slice.
- Polygon assembly follows direct member ways. A `type=building` relation needs an outline or outer member for a separate building. Its part members remain independently available. Landmark relations without an assembled polygon use a resolvable direct node or way member as the reference location.
- Landmark polygon locations use the largest shell's centroid. They may fall outside a concave outline or inside a courtyard. Historical PBFs and compression codecs other than raw and zlib are unsupported.
- Enum requests: none.

Source data attribution: OpenStreetMap contributors, ODbL.

## Wave 3

The feature buckets preserve `addr:housenumber` and `addr:street` on retained
features, including address-only nodes. Building and heritage tags include
`heritage`, `heritage:operator`, `start_date` and `building:architecture`.
`aerialway=*` ways are eligible for linear extraction. The existing railway
path continues to emit `railway=tram` and `railway=funicular`.

The extractor writes `routes.ndjson.gz` beside `places.ndjson`. Its output is
one UTF-8 NDJSON record per relation tagged `route=tram|bus|funicular|ferry|train|subway|light_rail`.
It uses this schema:

```js
{ id: -relationId, tags: { route, ref?, name?, colour?, network? }, wayIds: [wayId, ...] }
```

IDs are JavaScript safe integers. Way IDs are positive and retain direct member
order and repeats. Missing optional tags are omitted. Node and nested relation
members have no entries in `wayIds`. A full extract keeps matching relations
with zero direct member ways. With `--bbox`, a relation is included when at least
one resolvable direct member way's bounding box intersects the selection. Its
full direct way list is still retained. Some IDs can refer outside an extract
or identify untagged ways that lack a vector bucket record. The sidecar carries
membership and no independent geometries. Existing feature records and the tile
format retain their existing layouts.

`extractFeatures({ pbf, out, bbox, threads = DEFAULT_THREADS, onProgress = () => {} })`
continues to return `stats.json`'s contents. It now includes `routes` (row count)
and `routeBytes` (the compressed sidecar size). `buckets` and `compressedBytes`
still describe feature buckets only. An extract with no qualifying routes
writes a valid empty gzip stream.

### Run and verification

```powershell
node --test test/osm/
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out pipeline/osm/.wave3-national-final --threads 6
```

The combined bake and OSM suite passed 34 tests on Node v24.19.0 in 45.436 s
without skips. The real Lisbon test extracted 87,236 distinct buildings in
43.504 s and found Rua Garrett. The route fixture checks all seven supported
modes, way ordering, repeated ways, optional tags, non-way members, mode
filtering and bbox selection via an untagged member way.

The final national six-worker extraction read the local 430,167,304-byte PBF
in **260.896 s**. Its nodes, ways, relations and gzip phases took 28.762,
134.414, 73.343 and 24.377 s respectively. Peak process RSS was 2,832,707,584
bytes. These are wall-clock observations during concurrent workspace jobs.
The extract produced 2,263,308 buildings, 945,493 areas, 1,980,291 lines and
1,967,257 points. All 1,877 feature buckets inflated successfully. Their
7,277,331 physical rows and 711,434,530 gzip bytes matched the statistics.

The route stream contained 4,910 distinct relations in 1,495,653 compressed
bytes. The mode counts were 4,670 bus, 132 train, 42 ferry, 22 light rail,
20 tram, 16 funicular and 8 subway. Forty-one had zero direct way members.
The stream reader checked unique signed relation IDs, positive way IDs and
the counts against the published extraction stats. No enum changes requested.

## Wave 5

W49 reviewed all 26 repository notes and checked the open requests against the
extractor, the feature reader, and the consuming mappings. Features still use
signed OSM IDs, zone metres rounded to centimetres, and version 1 NDJSON
buckets. Polygon winding, first-node zone selection, and bounding-box selection
follow the existing contract.

### Request dispositions

| Request | Disposition |
| --- | --- |
| W20 route and aerialway tags | `route` now survives on ways as well as relations and nodes. Existing `aerialway`, tram and funicular extraction was verified and retained. |
| W20 ferry ways and relations | Explicit `route=ferry` ways enter the line buckets. An otherwise unclassified direct ferry member with an empty, `forward`, or `backward` role gets a line with `route=ferry` if it has no explicit route tag and is not explicitly an area. Existing road, pier and polygon classifications take precedence over inference. A shared path is emitted once per intersected bucket under its original way ID. The sidecar retains membership and now optionally carries direct way roles for ferries. [OSM ferry mapping](https://wiki.openstreetmap.org/wiki/Tag:route%3Dferry) |
| W20 reverse one-way roads and swap sidewalks | Preserve `oneway=-1`, source vertex order, and `sidewalk`. Added `sidewalk:left`, `sidewalk:right` and `sidewalk:both`. Reversal belongs in the bake, where the one-way and sidewalk bitfields are produced. Keeping source order also preserves the route generator's interpretation of `oneway=-1`. [OSM oneway](https://wiki.openstreetmap.org/wiki/Key:oneway), [OSM direction-relative tags](https://wiki.openstreetmap.org/wiki/Forward_%26_backward,_left_%26_right) |
| W20 underground metro | Existing extraction preserves subway ways and `tunnel`, `location`, `bridge` and `layer`. Verified underground and elevated segments in the same fixture. Setting `RF.TUNNEL` is a bake operation. [OSM subway mapping](https://wiki.openstreetmap.org/wiki/Tag:railway%3Dsubway) |
| W19 decor and W04 commercial points | W03/W04 already carry the commercial point subtype in the existing attr field. The extractor already preserves `shop`, `amenity`, `cuisine`, `name`, `addr:housenumber` and `addr:street`, including address-only nodes. The decor note's missing-address report predates Wave 3. Parish names, street endpoints and runtime metadata are bake or engine concerns. |
| W23 enrichment and W04 bake notes | W23's signed-ID joins, per-L2 bucket layout, multipart shells and halo replicas need no extractor change. COS, municipal trees and building enrichment are independent bake inputs. The cliff-top request to preserve breaklines is addressed below. Changing terrain opening, survey provenance, or PTT1 attrs is outside the extractor. |
| W43 cliffs and coastlines | `natural=cliff` and `natural=coastline` ways enter the line buckets, including closed craters and island loops. Their order retains the lower or seaward side on the right. Existing `height`, `ele`, `min_height` and `surface` values survive as supplied. No elevations are inferred from the tags. [OSM cliff mapping](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcliff), [OSM coastline mapping](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline) |
| W35 pillories and other historic features | Existing extraction preserves `historic=pillory` nodes with their names and dates, and retains `historic` and related heritage tags on nodes and building outlines. The documented OSM pillar representation is a node, so there is no way-to-point conversion. [OSM pillory mapping](https://wiki.openstreetmap.org/wiki/Tag:historic%3Dpillory) |
| W35 windmills | Retain a closed `man_made=windmill` footprint as a building even when it lacks `building=*`. This also works for multipolygons. A generic standalone building outline is suppressed when its windmill relation represents the same shell. Explicit `building=no` or `area=no` disallows the new footprint inference. Windmill nodes retain their existing point representation. [OSM windmill mapping](https://wiki.openstreetmap.org/wiki/Tag:man_made%3Dwindmill) |

### Public API and output

```js
readPbf(path, { threads = DEFAULT_THREADS, pass = 'all' } = {})
extractFeatures({ pbf, out, bbox, threads = DEFAULT_THREADS, onProgress = () => {} })
```

`readPbf` remains an async generator and `extractFeatures` returns a promise
of the stats written to disk. The only new output field is optional
`wayRoles?: string[]` on ferry rows in `routes.ndjson.gz`. When any direct
way has a nonempty role, `wayRoles[i]` records the role of `wayIds[i]`,
including empty strings and repeated memberships. Older ferry rows and
rows whose ways all use the empty role omit the field. Route selection
still uses any resolvable direct member's bounds. A slice can contain
memberships whose ways lie outside the bounds, and incomplete or nested
relations can contain references without corresponding line geometry.
The sidecar does not assemble routes or determine their traversal order
through disconnected segments.

### Run and verification

```powershell
node --test test/osm/
node --test test/bake/ test/enrich/
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --bbox -9.25,38.68,-9.08,38.80 --out pipeline/osm/.wave5-lisbon --threads 8
```

Architect's national command, using a fresh output directory:

```powershell
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out data/features-v3 --threads 6
```

Allow about **4–5 minutes** at a comparable load. This is an estimate based
on the preceding 260.896 s six-worker national extraction and the measured
Lisbon slice. The national Wave 5 command was left for the architect.

- On 4 December 2026 around 15:00 Lisbon time, Node v24.19.0 on Windows passed
  **11 OSM tests in 39.629 s** with no skips. The synthetic PBF checks the new
  forms, winding, per-way identity, role order, and compatibility with older
  sidecar rows. The PBF scan and the CLI were tested without a browser.
- The real test used the 430,167,304-byte source read-only, with an eight-worker
  Lisbon bbox of `[-9.25, 38.68, -9.08, 38.80]`. Before the patch the
  extraction took **34.956 s**, peaked at **2,906,693,632 bytes RSS**, and
  emitted **87,236** distinct buildings. After the patch it took **37.793 s**,
  peaked at **2,837,602,304 bytes RSS**, and emitted **87,237** distinct
  buildings. The phases after the patch took 6.886 s for nodes, 26.591 s for
  ways, 3.544 s for relations, and 0.772 s for gzip. Other workspace jobs
  were active, so the two wall times are observations rather than an
  isolated performance comparison. No rendering preset applies.
- The final Lisbon extract produced **305,259** physical records in **22**
  buckets using **16,194,565 gzip bytes**, plus **1,040** routes using
  **483,164 gzip bytes**. Distinct feature counts include **10** ferry
  lines, **67** cliff lines, **78** coastline lines, **44** windmill
  footprints, and **1** pillory node. The extract still contains Rua Garrett.
- The current bake and enrichment suites passed **39 tests in 15.470 s** with
  no skips. These suites exercise legacy bucket and enrichment contracts. No
  national extract, rebake or browser validation was run for Wave 5.

### Integration requests

- **W32, reverse one-way roads.** In `pipeline/bake/cell.js`, after
  `mapLine` and before `lineDistances`, use a reversed copy of the points
  when `tags.oneway === '-1'`. Swap `RF.SIDEWALK_LEFT` and
  `RF.SIDEWALK_RIGHT` and retain `RF.ONEWAY` and the other flags.
  Interpret directional sidewalk tags relative to OSM order before the swap.
  Leave the source points cached by the feature store in their original order.
- **W32, subway visibility.** Remove the unconditional
  `cls === ROAD.SUBWAY` tunnel condition from `mapLine`. Set `RF.TUNNEL`
  from explicit active tunnel and underground location tags, so mapped surface
  and elevated subway guideways retain their ground meshes.
- **W32/W20, ferry ingestion.** Join `routes.ndjson.gz` to positive way IDs
  in the line buckets. Treat absent roles as empty, recognise directional
  roles, allow gaps, and separate platform ways from the sailing path. Keep
  ferry guides out of the land-road classes and waterway raster. The existing
  offline service catalogue can use these inputs with no PTT1 extension.
- **W43, relief.** Use the raw `natural=cliff` and `natural=coastline`
  lines from `data/features-v3`, including closing segments, and deduplicate
  L2 replicas by zone and way ID. Treat `height` as a vertical drop and
  `ele` as an elevation when valid. Existing v2 buckets lack these systematic
  breaklines.
- **W35/W23, refreshed inputs.** The current heritage pillory scanner can
  continue to read tagged points. Regenerate building enrichment joins from
  v3 if coverage of the newly included windmill footprints is needed.

### Enum requests

None.

## Wave 6

The extractor now classifies `natural=ridge`, `natural=arete`, and
`wall=castle_wall` as linear features, including unclosed castle-wall ways
without a separate `barrier` tag. The original source vertex direction is
retained for breaklines, one-way roads and ferry members. The Wave 5 ferry
record structure and address whitelist are unchanged.

- **Applied.** W43's request for the additional ridge and arête input.
  V3 already contains the cliff and coastline breaklines.
- **Applied.** W35's castle-wall-only source coverage. Existing pillory points,
  windmill footprints and nodes already reach the bake. The validation suite
  covers the classifications without changing node/way ownership.
- **Applied in the baker.** One-way geometry reversal, subway flagging and
  ferry membership indexing. The extractor retains raw tags and order for
  consumers that operate before the bake.
- **Applied in previous waves.** Address tags, commercial POI inputs,
  aerialway and route extraction were already present.
- **Deferred.** National source publication and refreshed windmill enrichment
  joins belong to the architect. W57 used the existing v3 extraction and
  ran a read-only real Lisbon test against the raw PBF.

The public signatures of `readPbf(path, options)` and
`extractFeatures({ pbf, out, bbox, threads, onProgress })` are unchanged.
`node --test test/osm/` remains the targeted command. The real Lisbon
extraction pass on Node v24.19.0 returned 87,237 buildings across 22 buckets,
305,259 physical records, and 1,040 routes. It took 67.470 s and peaked at
2,860,224,512 bytes RSS in the shared-load run. The regular OSM test entry has
11 tests.

### Integration requests

For a future national extraction use a fresh output directory with
`node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out data/features-v4 --threads 6`.
Allow about 4–5 minutes at a comparable load based on Wave 5, then regenerate
the dependent enrichment joins before baking from that feature directory.
The Wave 6 bake can also run immediately against `data/features-v3`.

### Enum requests

None.

## Wave 7

The feature buckets retain open ways and polygons tagged `man_made=quay`,
`leisure=slipway` and `man_made=pier`. Explicit `area=no` keeps a closed
way linear. The extractor also accepts pedestrian multipolygons whose
relation geometry already establishes their area.

An optional top-level `waterfront` field has the value `'quay'`,
`'slipway'`, `'pier'` or `'square'`. The first three identify explicitly
tagged structures. The fourth identifies a `place=square`,
`highway=pedestrian` or `area:highway=pedestrian` polygon that touches or
intersects mapped water or coastline. The test uses centimetre geometry in
the feature's zone, including the holes of multipolygons. An explicitly
unpaved square stays in the dataset with its source tags. An untagged surface
can be a candidate, and shorelines mapped with a gap do not give a contact
flag. The flag is evidence for the terrain pass, which still checks land
support, source tags, layers, elevation and shore proximity.

`extractFeatures({ pbf, out, bbox, threads, onProgress })` keeps its
signature. Its return value, CLI output and `stats.json` add
`waterfront: {quay, slipway, pier, square}`. Counts are collected before
L2 replication. The feature schema continues using `rings` for polygons
and `pts` for ways. The OSM address whitelist is unchanged.

```powershell
node --test test/osm/
node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out pipeline/osm/.wave7-features --threads 6
```

The national run on Node v24.19.0 published 1,995 buckets and 7,286,581
physical feature records. There were 2,263,405 distinct building records,
946,122 areas, 1,987,962 lines, 1,967,257 points and 4,910 routes.
Compressed feature buckets totalled 715,320,486 bytes.

| Waterfront feature | Distinct records |
|---|---:|
| Quay | 56 |
| Slipway | 238 |
| Pier | 3,198 |
| Square or pedestrian area touching water | 380 |

Elapsed time was 608.621 s and peak RSS was 2,777,817,088 bytes. The
parallel repository suite and other Wave 7 processes were active on this
machine. The focused tests exercised both line and polygon forms, shared
shoreline coordinates, a multipolygon with a dry hole and an unpaved
square. See `.wave7-features/stats.json` for the per-pass timings.

### Integration requests

- Terrain can use the optional record field `waterfront` as additional
  evidence and keep the tag-based fallback for features-v3. Use
  `data/features-v4` as the input once the national extraction is published.
- The architecture owner can run the same extraction command with
  `--out data/features-v4` into a fresh destination, then refresh dependent
  enrichment joins and profiles.

### Enum requests

None.
