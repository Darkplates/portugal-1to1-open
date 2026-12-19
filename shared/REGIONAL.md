# Regional assets

`shared/regional-data.js` loads static JSON for 4,096 m cells in each zone's metric
frame. Cell coordinates use mathematical floor, including west and south of the
zone origin. Query bounds are half-open in both axes.

```js
prepare(dataset, zone, { minX, minY, maxX, maxY }, signal?) // Promise<boolean>
isPrepared(dataset, zone, bbox) // boolean
cells(dataset, zone, bbox) // { x: number, y: number, data: object }[]
stats() // { entries, rawBytes, pending, maxEntries, maxBytes }
createRegionalData({ root?, read?, readSync?, maxEntries?, maxBytes?, retryMs? }?) // loader
```

`prepare` returns true for a complete query, including known empty coverage.
`cells` is synchronous and returns an empty array while any indexed file in
the query is missing, failed or evicted. The LRU is scoped to the current
window or worker and capped at 96 entries and 8 MiB of raw JSON. Raw bytes
measure the cached assets before parsing and exclude runtime indexes. Decoded
coast and lake indexes follow their shard lifetime through weak references.
Concurrent callers share file reads. Aborting a request stops its wait. Reads
already shared with other callers can complete and populate the cache. Failed
reads and invalid JSON can be retried after 15 seconds. Browser reads time out
after eight seconds.

The loader uses URLs relative to its module. The game server supports
`/client/regional/` as a static path. Node reads the same files using
`node:fs/promises`. The loader also exposes `prepareSync(dataset, zone, bbox)`
for local Node callers with synchronous builders. In browsers geometry must be
prepared asynchronously.

## Index format

`client/regional/<dataset>/index.json` contains
`{ version: 1, attribution, zones }`. Each zone maps a coverage cell key
`cx_cy` to `true` for direct storage, or to an array of physical cell keys for
a geometry that spans several cells. Each file lives at
`client/regional/<dataset>/<zone>/<cx>_<cy>.json`. A missing coverage key
describes empty coverage. A query loads each distinct physical cell at most
once and keeps all dependencies together.

## Coast

`prepareCoast(tile, signal?)` prepares the cells intersecting a tile.
`coastForTile(tile)` remains synchronous and returns
`{ index, ox, oy, precise? }` or `undefined`. Explicit fixture chains are
tile-local. The national precise and coarse indexes use zone metres. L0 and L1
use their containing cell's halo. Aligned coarser tile rasters overlay
available precise cells on the national fallback. The unchanged 32 m geometry
remains available where precise coverage is absent.

The exporter retains shared junctions and chain direction, then applies
Douglas–Peucker with 1.98 m tolerance and subdivides long edges. The shards
store centimetre deltas relative to the cell origin. Each chain is clipped
to the cell plus a 176 m halo. The halo combines the ocean's 160 m query
range and a 16 m L1 interpolation margin. West-edge winding is encoded as
north/depth change points, so clipping does not turn an offshore island or
headland into an open land boundary. Only actual coast edges enter distance
queries. The ocean, ground landcover and rock platforms query the same coast.

## Lakes

The ten existing managed outlines retain their feature IDs, order, rings,
holes and datums. Coverage follows the lake bounds. Large outlines are split
into storage cells within that coverage and fetched as a dependency set.
Covering a lake requires its full outline because the existing mesher uses
whole-ring crossings and nearest-shore queries at every LOD. A partial set
falls back to the baked water features and raster. A missing set on a tile
with no baked water polygons cannot provide a managed lake mesh.

`prepareLakes(tile, signal?)` includes the maximum shoreline reach of the
tile's terrain LOD. In a browser, `lakesForTile(tile, margin = 0)` and
`buildLakeMeshes(tile)`, `lowerLakeFloor(positions, tile)` and
`lakeLandcover(tile, landcover)` require this preparation for managed lake
geometry. Explicit lake candidates still work with `buildLakeMeshes` and
`lowerLakeFloor`. The synchronous Node tools can populate the same cache via
the local filesystem. The tile worker applies the render-bed lowering before
transfer, so the main thread does not need to fetch the outlines. Collision
continues to use the decoded terrain grid.

## Generation and additional datasets

```powershell
node pipeline/regional/export.mjs data/features-v4
node pipeline/regional/export.mjs data/features-v4 coast
node pipeline/regional/export.mjs data/features-v4 lakes
node pipeline/regional/export.mjs data/features-v4 waterfront data/terrain-v5
```

The exporter reads the local feature buckets and writes only under
`client/regional/`. It verifies the 256 kB file and 12 MB export limits before
writing. The shard indexes carry OpenStreetMap ODbL attribution. Place the
generated directory alongside the static client files on deployment.

The landscape survey can group deformation descriptors by their intersected
cells and reference shared descriptors from overlapping cells. Its worker
builder can export a `prepare(tile, signal)` hook and keep a synchronous
coarse fallback for each pass.

## Wave 19 (W132)

The waterfront exporter regenerates the W77 managed coast, quay, slipway and beach
survey from the same feature buckets and terrain sidecars. Each shard stores flat
directed endpoint pairs in absolute zone centimetres under `quays`, `ramps`,
`beaches` and `banks`. An entire segment is copied to each 4,096 m cell within its
consumer's probe radius. Keeping the original endpoints preserves the shore
classifications on cell boundaries. The separate `coast` field maps each managed
512 m tile's signed `tx_ty` key to the original tile-local coastline coordinates
in centimetres. The coverage index points directly to each cell's file.

`prepareWaterfront(tile, signal?)` returns `Promise<boolean> | undefined` and
prepares L0 and L1. The default Ocean worker's existing `prepare` hook calls the
Ground `prepareCoast` entry point, which starts the coastline and waterfront
requests together. Synchronous local Node builders can load the same files on
demand. Browser callers that use Ground without Ocean can call
`prepareWaterfront` explicitly. Decoded 64 m query bins are cached weakly against
their loaded shard. Absent or unavailable files leave baked water polygons, tagged
structures and beach areas as the local sources for cuts and protection. Coast
segments present only in the survey require their shard to generate a managed cut.

`node pipeline/regional/measure-waterfront.mjs 64abe44` checks all survey
segments and managed coast sequences against the old module in Git. It also
measures the application startup import graph with only W132's edits applied.
The 323-file graph went from 6,462,042 to 4,882,193 raw bytes and from
2,265,672 to 1,883,526 bytes with per-file gzip. The removed eager module
alone accounted for 1,584,774 raw bytes and 383,785 gzip bytes. Regional
requests for the first visible tiles are separate from this import graph.
The lazy assets total 285 files and 1,314,287 raw bytes. The index is 3,956 bytes
and the largest tile shard is 61,510 bytes. The complete asset set is
353,490 bytes when each file is compressed separately with Node's default gzip.

### Integration requests

Ship `client/regional/waterfront/` alongside the existing regional datasets.
The default worker path prepares it through Ocean. A worker configuration
that disables Ocean can wire `ground.prepareWaterfront(tile, signal)` into its
base-stage preparation if it needs the complete managed waterfront survey.

### Enum requests

None.
