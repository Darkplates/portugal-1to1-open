# PTT1 binary tile format

This document defines version 1 of the raw tile payload. Storage and HTTP transport apply
gzip outside this format. All multibyte values use little-endian byte order. Floats are
IEEE 754 binary64. Offsets and lengths are in bytes.

## Header and section table

| Offset | Type | Field |
|---:|---|---|
| 0 | 4 bytes | ASCII magic `PTT1` (hex `50 54 54 31`) |
| 4 | u16 | Version, currently 1 |
| 6 | u8 | Zone id |
| 7 | u8 | Tile level 0–3 |
| 8 | i32 | Tile x index |
| 12 | i32 | Tile y index |
| 16 | f64 | Origin X in zone metres |
| 24 | f64 | Origin Y in zone metres |
| 32 | u16 | Section count |

Side lengths for levels 0 through 3 are 512, 2048, 8192 and 32768 metres. The origins
are the signed tile indices multiplied by the side length.

The table starts at byte 34 and contains one 10-byte entry per section.

| Entry offset | Type | Field |
|---:|---|---|
| 0 | u16 | Section type |
| 2 | u32 | Payload offset from the start of the tile |
| 6 | u32 | Payload length, excluding padding between sections |

Sections lie after the table, inside the tile buffer, with disjoint byte ranges. The encoder
writes the terrain first, then landcover, strings and the present feature and extension sections.
Each start is aligned to a multiple of four with zero padding.
Readers use the table offsets, accept entries in any order, and skip unknown types by their
offsets and lengths. A recognized section can occur at most once.

| Type | Section | Presence |
|---:|---|---|
| 1 | TERRAIN | Required if TERRAIN_PRED is absent |
| 2 | LANDCOVER | Required |
| 3 | STRINGS | Required |
| 4 | BUILDINGS | Optional |
| 5 | ROADS | Optional |
| 6 | AREAS | Optional |
| 7 | POINTS | Optional |
| 8 | BLOCKS | Optional |
| 9 | TERRAIN_PRED | Alternative to TERRAIN |
| 10 | FERRY_GUIDES | Optional, L0 |
| 11 | HERITAGE | Optional |
| 12 | SITE_HINTS | Optional, emitted by the baker at L0 |

An omitted feature section represents an empty array. A present feature section starts
with a u32 record count followed immediately by the records for that type. Each record
table below uses offsets relative to the record start.

## Shared representations

- Coordinates inside a tile are local to its southwest origin. X points east and Y points
  north. An i32 coordinate is the metre value multiplied by 100 and rounded to the nearest
  integer, with ties towards positive infinity. Decode by dividing by 100.
- A coordinate list is a u32 vertex count followed by that many i32 X/Y pairs. A ring uses
  this representation. The last vertex joins the first implicitly. Outer rings run
  counterclockwise and holes run clockwise. A ring list starts with a u32 ring count
  followed by its coordinate lists.
- All height fields use a shared u16 quantisation. Across terrain, road elevations and
  all scalar height fields, let the minimum and maximum input values be `minH` and
  `maxH`. Set `scale = max((maxH - minH) / 65535, 0.01)`. Encode a height by rounding
  `(height - minH) / scale` to the nearest integer, with ties towards positive infinity.
  Decode a code as `minH + code * scale`. Both absolute elevations and relative building
  and block heights participate in this range. Terrain heights, road elevations and
  coordinate lists are exposed as Float32 arrays by the JavaScript decoder.
- Feature IDs are signed integers in the JavaScript safe integer range, encoded exactly
  as f64. The normal OSM convention uses positive way IDs and negative relation IDs.
- String references are u32 indices in STRINGS. An index of 0 selects the empty string.
- Enum and flag values follow [enums.js](enums.js). Encode reserved fields and road
  alignment padding as zero. Decoders ignore those bytes.

## TERRAIN (1)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | `minH` |
| 8 | f64 | `scale` |
| 16 | 16,641 × u16 | Quantised elevations, 129 rows of 129 samples |

The grid is row-major from the southwest, with x advancing within each row and y advancing
between rows. Both outer edges are included. Total length is 33,298 bytes.

## LANDCOVER (2)

The payload is exactly 16,384 u8 LC enum values. The grid has 128 rows of 128 cells, in the
same row order as the terrain. The JavaScript decoder exposes a view of these bytes.

## STRINGS (3)

The payload starts with a u32 string count. Each entry is a u32 UTF-8 byte length followed
by exactly that many UTF-8 bytes. Entry 0 is required and has length zero. There is no
terminator or padding between entries. UTF-8 is strict and a leading U+FEFF is retained
if it is part of a string. The encoder interns strings by exact value.

## BUILDINGS (4)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | ID |
| 8 | u32 | Name string index |
| 12 | u32 | Landmark string index |
| 16 | u32 | Seed |
| 20 | u32 | Levels |
| 24 | i32 | Facade RGB colour or -1 |
| 28 | i32 | Roof RGB colour or -1 |
| 32 | f64 | Roof direction in degrees clockwise from north, or -1 |
| 40 | u16 | `height`, relative to ground |
| 42 | u16 | `minHeight`, relative to ground |
| 44 | u16 | `roofHeight`, relative to eaves |
| 46 | u16 | `baseZ`, absolute |
| 48 | u16 | `groundZ`, absolute |
| 50 | u8 | Roof shape |
| 51 | u8 | Archetype |
| 52 | u8 | Style |
| 53 | u8 | Material |
| 54 | u8 | Building flags |
| 55 | u8 | Optional appearance code (version 1 codebook below) |
| 56 | Variable | Outer ring, one coordinate list |
| After outer ring | Variable | Holes, one ring list |

Appearance code `0` means unspecified. Legacy records wrote zero in byte 55.
Codes 1–6 identify `pre-1755`, `1755-1880`, `1880-1930`, `1930-1960`,
`1960-1990`, and `1990+` respectively. A named variant takes precedence over
an era and occupies the same byte.

| Code | Variant | Code | Variant | Code | Variant |
|---:|---|---:|---|---:|---|
| 16 | pombaline | 25 | minho-solar | 34 | terceira-imperio |
| 17 | gaioleiro | 26 | montesinho-schist | 35 | church-romanesque |
| 18 | lisbon-azulejo | 27 | alentejo-monte | 36 | church-gothic |
| 19 | art-deco | 28 | olhao-terrace | 37 | church-manueline |
| 20 | casa-portuguesa | 29 | aveiro-nouveau | 38 | church-mannerist |
| 21 | estado-novo-civic | 30 | costa-nova-palheiro | 39 | church-baroque |
| 22 | postwar-apartment | 31 | funchal-quinta | 40 | church-modern |
| 23 | contemporary | 32 | santana-thatch | 41 | fort-medieval |
| 24 | porto-townhouse | 33 | sao-miguel-chimney | 42 | fort-bastioned |

Other values are reserved and have the same decoding behaviour as zero. For
a recognized nonzero code, the decoder exposes `building.appearanceCode` and
the corresponding `appearanceEra` or `appearanceVariant`. L0 and L1 use the
same code. Existing PTT1 readers ignore this byte.

## ROADS (5)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | ID |
| 8 | f64 | Width in metres |
| 16 | u32 | Name string index |
| 20 | u32 | Lane count |
| 24 | i32 | Layer |
| 28 | u8 | Road class |
| 29 | u8 | Surface |
| 30 | u8 | Road flags |
| 31 | u8 | Reserved |
| 32 | u32 | Vertex count `n` |
| 36 | `n` × (i32, i32) | X/Y pairs |
| `36 + 8*n` | `n` × u16 | Absolute elevations |
| `36 + 10*n` | 0 or 2 bytes | Pad the record length to a multiple of four |

## AREAS (6)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | ID |
| 8 | u32 | Name string index |
| 12 | u16 | Absolute mean elevation |
| 14 | u8 | Area class |
| 15 | u8 | Reserved |
| 16 | Variable | Ring list, outer ring first and then holes |

## POINTS (7)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | ID |
| 8 | f64 | Direction in degrees, or -1 |
| 16 | u32 | Name string index |
| 20 | i32 | X |
| 24 | i32 | Y |
| 28 | i32 | Kind-specific attribute |
| 32 | u16 | Absolute elevation |
| 34 | u8 | Point kind |
| 35 | u8 | Reserved |

Each point record is 36 bytes.

Point `attr` by kind: TREE → TREE enum; PLACE_LABEL → PLACE enum; STREET_LAMP → 0 post, 1 wall-mounted;
PEAK → elevation in metres. For POI_OTHER, POI_SHOP, POI_FOOD, PHARMACY, ATM and KIOSK the attr is a
commercial subtype: 0 unspecified, 1 pastry, 2 cafe, 3 pharmacy, 4 post, 5 ATM, 6 tasca, 7 restaurant,
8 butcher, 9 grocery, 10 florist, 11 tobacconist, 12 kiosk (written by the bake from
`client/decor/poi.js:shopPointAttr`). Every other kind uses 0.

## BLOCKS (8)

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | Width in metres |
| 8 | f64 | Depth in metres |
| 16 | i32 | Centre X |
| 20 | i32 | Centre Y |
| 24 | u16 | Height above terrain |
| 26 | u8 | Style |
| 27 | u8 | Reserved |

Each block record is 28 bytes.

## Section 9: TERRAIN_PRED (added by the architect after the first national bake)

Same layout and length as section 1 (TERRAIN): `f64 minH`, `f64 scale`, then 129×129 u16 values,
row-major by j. The u16 values are not height codes but **residuals of the gradient predictor**,
modulo 2^16:

```
pred(i,j) = 0                                   if i = 0 and j = 0
          = code(i-1, j)                        if j = 0
          = code(i, j-1)                        if i = 0
          = code(i-1,j) + code(i,j-1) - code(i-1,j-1)   otherwise
residual  = (code - pred) mod 65536
```

Decoders reconstruct `code = (residual + pred) mod 65536` in row-major order, then
`height = minH + code * scale`. A tile carries either section 1 or section 9, never both. The
encoder writes section 9; the decoder accepts both. On real Portuguese terrain this makes the
gzipped tile about 3.2× smaller (measured: 21.5 KB → 6.6 KB on average over 186 L0 tiles), with
bit-identical heights.

## FERRY_GUIDES (10), version 1

The payload starts with a u16 extension version and u32 count. Each record contains
the following fields back to back with no alignment padding.

| Offset | Type | Field |
|---:|---|---|
| 0 | f64 | Negative OSM ferry relation ID, or 0 for a standalone way |
| 8 | f64 | Positive OSM way ID |
| 16 | u32 | Zero-based index in the relation's direct way list, or 0 for a standalone way |
| 20 | f64 | Starting arc length in metres along the oriented source way |
| 28 | u32 | Guide name string index |
| 32 | u8 | Way role, 0 unspecified, 1 forward, 2 backward |
| 33 | Variable | Local X/Y coordinate list, at least two vertices |

`tile.ferryGuides` is optional and contains
`{ relationId, wayId, memberIndex, offset, name, role, pts }` records.
`role` is `''`, `'forward'`, or `'backward'`. A backward fragment's coordinates
and offset follow its reverse travel order. Empty role uses OSM vertex order
with unspecified travel direction. Fragments are clipped at L0 tile boundaries.
Collect by relation, order by member index and offset, and check endpoint
continuity. Platform and stop roles are excluded, so member indices can skip
values. Missing ways and unmatched endpoints can leave gaps. Guide geometry is
independent of ROADS, landcover and elevation.

## HERITAGE (11), version 1

The u16 extension version precedes three groups, in BUILDINGS, ROADS and
POINTS order. A group begins with a u32 count, then pairs of u32 zero-based
record index and u8 tag mask, in ascending index order. The record index also
distinguishes clipped fragments or multipart shells with the same OSM ID.
Bit 0 means `historic=pillory`, bit 1 `wall=castle_wall`, and bit 2
`man_made=windmill`. The decoder exposes these values in an optional
`feature.tags` object. Readers ignore other bits. A tagged pillory without
another point classification uses the existing POI_OTHER kind.

## SITE_HINTS (12), version 1

After the u16 extension version are building administration and landscape
tag groups, in that order. Each group starts with a u32 count. Each entry
contains a signed f64 OSM ID, a u8 mask and a u32 string index for each set
bit in ascending bit order. Bits 0 through 3 are:

| Group | Decoded mapping | Fields in bit order |
|---|---|---|
| Building administration | `tile.decor.buildings[id]` and `building.caop` | `freguesia`, `municipality`, `parishCode`, `municipalityCode` |
| Landscape tags | `tile.landscape.byId[id]` | `crop`, `trees`, `produce`, `species` |

A third group holds parcel bearings. Its u32 count precedes pairs of u32
zero-based AREAS record index and u8 `area.angleByte`, in ascending index order.
The bearing is derived from the longest edge of each original outer ring
before clipping. Code `q` represents `q * π / 255` radians counterclockwise
from east, modulo π. Valid codes are 0–254. Each clipped piece inherits its
source bearing.

W65 keeps reading the first group in published v3 and v4 tiles. New writes
put administration for BUILDINGS records in FEATURE_METADATA and retain
the SITE_HINTS layout for landscape and legacy by-ID rows without a building.

## FEATURE_METADATA (13), version 1

The section starts with a u16 extension version and contains three groups in
order. Counts, gaps, spans and references described as varuint are unsigned
LEB128 values in the u32 range. Feature indices below refer to the unchanged
BUILDINGS and ROADS arrays.

1. **Building addresses.** A varuint count of distinct street groups.
   Each group starts with a varuint STRINGS index (0 for a group without a
   street) and a varuint record count. Each record contains a varuint gap
   from the previous building index plus one (the first gap is its index)
   and a varuint house-number code. Zero means absent. Odd codes are
   `2 * number + 1` for canonical decimal numbers 0–9999, without leading
   zeroes. Positive even codes are `2 * stringIndex` and preserve every other
   form, including leading zeroes, suffixes and lists. A building occurs in
   at most one group. The decoder populates `building.address` with optional
   `houseNumber` and `street` fields, and mirrors them in
   `tile.decor.houseNumbers[id]` and `tile.decor.streetNames[id]`.
2. **Line landmarks.** A varuint count, then pairs of u32 zero-based ROADS
   record index and u32 nonempty STRINGS index, in ascending record-index
   order. Each indexed line gains an optional `landmarkId`. Clipped
   fragments carry the same claim. A claim describes ownership and may
   cover only part of a way. The model's deck intervals and lifetime govern
   masking. The underlying line and elevation remain available to all
   consumers.
3. **Building administration.** A varuint run count. Each run has a varuint
   gap from the previous run's exclusive end (initially 0), a positive
   varuint length, a u8 mask and one varuint per set bit among bits 0–3.
   Those bits encode the same four fields as the SITE_HINTS administration
   group. Values are nonempty STRINGS indices, except when bit 5 encodes
   the parish code as an integer, left-padded to six decimal digits. Bit 4
   derives the municipality code from the first four digits of that parish
   code when the input fields matched. It requires bit 2 and excludes
   bit 3. Administration remains available as `building.caop` and
   `tile.decor.buildings[id]`.

The baker writes per-building decor metadata at L0. It keeps city-wall lines
at L0 and L1. L1 retains the existing class cutoff for other lines.

Sections 10–13 are omitted when empty. An older reader skips unknown section
types using the table. A reader that knows the section type skips unknown
extension versions. Omitted metadata is optional on decoded tiles and features.
