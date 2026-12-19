# W03 core library

`tilecodec.js` implements PTT1 tile encoding, decoding and debug validation using
standard JavaScript APIs. [TILE_FORMAT.md](TILE_FORMAT.md) records the wire layout,
quantisation and forward compatibility rules. The projection and hash modules passed
their tests with their existing implementations.

## Public API

| Export | Signature |
|---|---|
| `tilecodec.js` | `encodeTile(tile) → Uint8Array` |
| | `decodeTile(bytes: Uint8Array \| ArrayBuffer) → tile` |
| | `emptyTile(zone, level, x, y) → tile` |
| | `validateTile(tile) → string[]` |
| `geo.js` | `ZONES` |
| | `zoneForLonLat(lon, lat) → zoneId` |
| | `project(zone, lon, lat) → [x, y]` |
| | `unproject(zone, x, y) → [lon, lat]` |
| | `tileOf(level, x, y) → [tx, ty]` |
| | `tileBounds(level, tx, ty) → {minX, minY, maxX, maxY, size}` |
| | `l2CellOf(x, y) → [bx, by]` |
| | `metresPerDegree(lat) → {lat, lon}` |
| `hash.js` | `hash32(...ints) → uint32` |
| | `mulberry32(seed) → () => number` in [0, 1) |

`emptyTile` initializes zero-height sea terrain with `LC.SEA` and fresh arrays.
`validateTile` returns an empty list for a valid tile, or a list of field-specific
problems. The codec throws for invalid binary structure or input values outside the
wire representation.

## Run and results

```sh
node --test test/shared/
node --test --test-name-pattern "dense tile benchmark" test/shared/
```

Node v24.19.0 on Windows passed all 15 tests, including 2,000 seeded tile round trips.
The full run took 2.650 s. The independent TM projection check used a longitude-power
expansion and numerical integration of the GRS80 meridian arc. Reference separations
were 3.306e-8 m in Lisbon, 3.612e-10 m in Porto and 1.637e-9 m in Faro. Across 2,205 points
in the five zones, the largest measured round-trip error was 3.532e-9 m. The hash test
observed three collisions in 65,536 inputs and chi-square statistics of 220.51 and
253.51 for the low and high byte respectively (256 buckets). The PRNG statistic was
247.19 over 256 buckets.

The isolated dense L0 benchmark used 1,500 buildings with 12 vertices each, 400 roads,
300 areas and 2,000 points. It produced 451,516 raw bytes and 192,874 gzip bytes with
Node's default gzip settings. After 20 warm-up iterations, it timed 60 operations
each on the raw payload. The maximum measured decode time was below the 15 ms budget.

| Operation | Minimum (ms) | Median (ms) | p95 (ms) | Maximum (ms) |
|---|---:|---:|---:|---:|
| Encode | 1.252 | 1.455 | 2.115 | 2.274 |
| Decode | 0.705 | 0.838 | 1.104 | 1.446 |

## Integration details and limits

- The decoded landcover grid aliases the input buffer. Treat the encoded bytes as
  immutable while using that grid. Aligned little-endian inputs are read through
  native views of the quantised values. Conversion to metre-based Float32 arrays
  requires separate arrays for terrain, road elevations and coordinate lists.
- Coordinates use centimetres. Heights use a common tile range at a resolution of
  1 cm or coarser, with half a quantisation step of rounding error plus Float32
  rounding where applicable. Independent tile ranges can yield slightly different
  decoded values for a shared terrain edge even when input samples are identical.
  Geometry smaller than the coordinate resolution can collapse during quantisation.
- Debug ring checks cover vertex count, finite coordinates, repeated vertices,
  signed area and winding. Hole containment and general polygon self-intersection
  checks are outside the validator's scope.
- Timing and size measurements use synthetic data in Node. Browser execution and
  the bake of real Lisbon tiles remain integration checks.

## Enum requests

None.

## Wave 6

PTT1 remains version 1. BUILDINGS byte 55 now carries the fixed
version 1 appearance codebook. Zero and unknown codes use the legacy
default path. A variant code overrides an era code. Existing readers can
skip the new FERRY_GUIDES, HERITAGE and SITE_HINTS sections. Each has an
independent u16 version and is omitted when empty. Exact types, layouts and
optional object fields are in [TILE_FORMAT.md](TILE_FORMAT.md).

The existing `encodeTile(tile) → Uint8Array`,
`decodeTile(bytes: Uint8Array | ArrayBuffer) → tile` and
`validateTile(tile) → string[]` signatures are unchanged. The shared
`appearance-code.js` exports:

- `encodeAppearanceCode(era, variant) → number`. An unsupported or absent
  profile returns 0.
- `decodeAppearanceCode(code) → { appearanceCode?, appearanceEra?, appearanceVariant? }`.
  The result is empty for reserved and unspecified codes.
- `isAppearanceCode(code) → boolean`. Zero and known assigned values are valid.

Run `node --test test/shared/`. The standalone test run with the two
bake integration fixtures passed 20 tests. On the 1,500-building synthetic
codec benchmark, median encode and decode were 2.892 ms and 1.423 ms.
In the loaded slice comparison, Lisbon tile `0/0/-161/-218` contained 1,291
buildings. With 20 warm-ups and 80 measurements per decoder, the v3 build
and decoder measured 0.864 ms median and 2.502 ms p95. The Wave 6 build
and decoder measured 1.218 ms median and 2.193 ms p95. These runs used
Node v24.19.0 on Windows while other workspace processes were active.
The full serial suite passed 1,174 tests and skipped one raw-DEM test.
Its synthetic decode was 1.833 ms p95. A parallel suite hit 25.799 ms
p95 under contention and a focused rerun passed at 4.312 ms p95.
All 1,556 new slice tiles decoded with the pre-W57 code, and all 1,556
matching v3 tiles decoded with the new code.

### Integration requests

Life consumes `tile.ferryGuides` and keeps the timetable fallback for legacy
tiles and incomplete relation fragments. Heritage can read the original tag
markers directly. Landscape can use `area.angleByte` across clipped parcel
seams. Regional renderer and publication checks are listed in
[Bake NOTES](../pipeline/bake/NOTES.md#integration-requests-2).

### Enum requests

None.

## Wave 7

PTT1 remains at version 1. The optional
[FEATURE_METADATA section](TILE_FORMAT.md#feature_metadata-13-version-1)
stores addresses grouped by street, compact building administration runs
and a per-fragment landmark ID for claimed lines. The fixed BUILDINGS and
ROADS layouts are unchanged. `decodeTile(bytes)` still decodes v3 and v4
tiles and their SITE_HINTS v1 administration rows. Older readers load
geometry and the sections they recognize from the new tiles.

```js
building.address // optional { houseNumber?: string, street?: string }
building.caop // optional { freguesia?, municipality?, parishCode?, municipalityCode? }
tile.decor?.houseNumbers // optional Record<OSMBuildingId, string>
tile.decor?.streetNames // optional Record<OSMBuildingId, string>
tile.decor?.buildings // optional Record<OSMBuildingId, Building['caop']>
line.landmarkId // optional string
```

`encodeTile(tile)`, `decodeTile(bytes)` and `validateTile(tile)` retain
their public signatures. Validation accepts city walls through L1. Compact
metadata tests cover signed IDs, sparse addressing, administration runs,
unknown versions and malformed records. Run `node --test test/shared/`.
See [Bake NOTES](../pipeline/bake/NOTES.md#wave-7) for the real tile sizes.

### Integration requests

- The new codec reads both layouts. Use it for the first publication that
  needs runtime access to addresses and compact CAOP metadata.
- Older readers skip section 13 and use their normal decor fallbacks.
  Keep the existing CAOP and house-number maps when passing the decoded
  tile to Decor.

### Enum requests

None.
