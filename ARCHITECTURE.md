# Portugal 1:1 — Architecture (contract for all workers)

Architect: Claude (Opus). Implementers: Codex workers (gpt-6.2-sol), one module each.
This document is the contract. Where it is precise, follow it exactly. Where it is silent,
choose the simplest design that satisfies it, and record the choice in your `NOTES.md`.

## 0. Goal

A browser game world that reproduces **all of Portugal at 1:1 scale**: mainland, Madeira and
the Azores. It uses real geography from open data. Every real building appears in its real
footprint and height, and looks *plausibly like itself* through procedural archetypes and
regional styles. Buildings are not modelled one by one. A short list of national landmarks
gets bespoke procedural models.

The world streams in tiles around the player. It must stay interactive at 60 fps on a mid-range
GPU (RTX 4060 class) in the densest area (Baixa/Chiado, Lisbon).

## 1. Hard rules (all workers)

1. **Zero third-party dependencies.** Only Node 24 built-ins (`zlib`, `fs`, `worker_threads`,
   `http`, `crypto`, …) and browser APIs. The one exception is the client, which loads
   **three.js 0.170.0** from `https://cdn.jsdelivr.net/npm/three@0.170.0/` through an importmap
   (`three` and `three/addons/`). Do not run `npm install`, pip or any downloader. No network
   access is needed or allowed.
2. **Write only inside the paths you own** (section 9). Read anything. Never edit
   `shared/enums.js` or this file. If you need a change there, write it in your `NOTES.md`.
3. Use ES modules everywhere (`package.json` has `"type": "module"`). Code in `shared/` must be
   **isomorphic**: no Node-only imports and no DOM, so it runs in Node, in browsers and in Web
   Workers.
4. Write all code, comments, docs and filenames in English.
5. Tests use `node --test` and live in `test/<your-area>/`. Every module ships tests. Tests that
   need large data must skip cleanly, with a message, when the data is absent.
6. Data sources and licences:
   - Map data: © OpenStreetMap contributors, ODbL.
   - Terrain: Copernicus DEM GLO-30. "Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014
     and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union
     and ESA."
   - The client must show both credits.
   - Never embed copyrighted textures or models. All visuals are procedural or authored by you.
7. Determinism. Anything random is seeded from the feature id (`seed = hash32(id)`), so the same
   building always looks the same, on every machine and every load.
8. Finish by writing `NOTES.md` in your area. It covers:
   - what you built;
   - the public API, with exact signatures;
   - how to run it;
   - test results with real numbers;
   - known limitations;
   - enum requests.

## 2. Coordinate systems

All geometry is in **zone metres** from a Transverse Mercator projection on the GRS80
ellipsoid. Mainland uses the official PT-TM06 (EPSG:3763). The islands use custom TM zones with
the same formulas.

| ZONE | id | lat0 | lon0 | k0 | FE | FN | lon range assigned |
|---|---|---|---|---|---|---|---|
| MAINLAND | 0 | 39.66825833 | -8.13310833 | 1.0 | 0 | 0 | lon > -12 |
| MADEIRA | 1 | 32.85 | -16.80 | 1.0 | 0 | 0 | -20 < lon ≤ -12 |
| AZORES_W | 2 | 39.55 | -31.15 | 1.0 | 0 | 0 | lon ≤ -30 |
| AZORES_C | 3 | 38.65 | -28.00 | 1.0 | 0 | 0 | -30 < lon ≤ -26.5 |
| AZORES_E | 4 | 37.55 | -25.40 | 1.0 | 0 | 0 | -26.5 < lon ≤ -20 |

- In zone metres, x is easting and y is northing.
- Projection accuracy must be better than 1 mm against EPSG:3763 for the mainland. Use the full
  Krüger series (n-series), not a crude approximation. Test points: Lisbon (38.7107, -9.1424),
  Porto (41.1456, -8.6110), Faro (37.0194, -7.9304).
- **three.js world frame:** X = east, Y = up (metres above sea level), Z = **south**.
  A zone point (E, N, h) maps to `(E - originE, h, -(N - originN))`, where `origin` is the
  client's floating origin.

## 3. Tile pyramid

| Level | Side (m) | Terrain grid | Content |
|---|---|---|---|
| 0 | 512 | 129² (4 m) | everything: buildings, roads, areas, points, landcover |
| 1 | 2048 | 129² (16 m) | simplified buildings (area ≥ 40 m², no holes), roads class ≤ TERTIARY, landcover |
| 2 | 8192 | 129² (64 m) | `blocks` (urban mass boxes), roads class ≤ PRIMARY, landcover |
| 3 | 32768 | 129² (256 m) | terrain + landcover only |

- Tile `(zone, L, x, y)` covers `[x*S, (x+1)*S) × [y*S, (y+1)*S)` in zone metres. `x` and `y`
  may be negative.
- Parent: `(floor(x/4), floor(y/4))` at level L+1.
- Terrain samples include both edges: sample (i, j) sits at
  `origin + (i*S/128, j*S/128)`, with i along x (east) and j along y (north), row-major by j.
  Neighbouring tiles therefore share identical edge samples.
- Landcover cell (i, j) covers `[i*S/128, (i+1)*S/128)` and is row-major by j.
- Storage:
  - Files live at `<tilesDir>/<zone>/<L>/<x>/<y>.bin.gz`, holding the gzip of the encoded tile.
  - A tile with no land and no features is not written (absent means open sea).
  - `<tilesDir>/manifest.json` records:
    `{version, generated, zones:{<zone>:{levels:{<L>:{count, minX, maxX, minY, maxY}}}}, credits}`.
- HTTP: `GET /tiles/<zone>/<L>/<x>/<y>.bin` returns the stored bytes with
  `Content-Encoding: gzip` and `Content-Type: application/octet-stream`, or 404. The browser
  therefore hands the decoder raw encoded bytes.

## 4. The decoded tile object (central contract)

`shared/tilecodec.js` converts between this object and bytes. The pipeline builds it; the
client consumes it. Coordinates inside a tile are **tile-local metres**: `(x, y) = zone metres
minus (originX, originY)`. Elevations are absolute metres above sea level.

```js
tile = {
  v: 1, zone, level, x, y,
  size,                 // TILE_SIZE[level]
  originX, originY,     // zone metres of the SW corner (= x*size, y*size)
  terrain: { n: 129, heights: Float32Array(n*n) },        // metres, ground (DTM), sea = 0
  landcover: { n: 128, cls: Uint8Array(n*n) },             // LC enum
  buildings: [ Building ],  // L0 and L1
  roads:     [ Line ],      // L0, L1, L2 (by class filter)
  areas:     [ Area ],      // L0 only
  points:    [ Point ],     // L0 only
  blocks:    [ Block ],     // L2 only
}

Building = {
  id,            // number: OSM way id (positive) or -relation id (negative)
  ring,          // Float32Array [x0,y0,x1,y1,...] outer ring, CCW, not closed
  holes,         // Array<Float32Array>, CW, may be empty
  height,        // metres from groundZ to the top of the roof
  minHeight,     // metres from groundZ to the bottom of the walls (building:part / min_height)
  roofHeight,    // metres (0 for FLAT)
  roofShape,     // ROOF enum
  roofDirection, // degrees clockwise from north, or -1 for automatic
  levels,        // integer >= 0 (floors above ground)
  baseZ,         // min ground elevation under the footprint (walls extend down to baseZ - 0.5)
  groundZ,       // mean ground elevation under the footprint (height measured from here)
  archetype,     // ARCH enum
  style,         // STYLE enum
  material,      // MAT enum
  facadeColor,   // 0xRRGGBB, or -1 = let the style choose
  roofColor,     // 0xRRGGBB, or -1
  seed,          // uint32 = hash32(id)
  flags,         // BF bitfield
  landmark,      // '' or a landmark id from client/landmarks registry
  name,          // '' or OSM name
}

Line = {
  id, cls,       // ROAD enum
  pts,           // Float32Array [x,y, x,y, ...] tile-local, clipped to the tile square
  z,             // Float32Array, one absolute elevation per vertex (draped, or interpolated on bridges)
  width,         // metres of carriageway / track gauge / water width
  lanes,         // integer, 0 = unknown
  surface,       // SURF enum (resolved, never UNKNOWN in baked tiles)
  flags,         // RF bitfield
  layer,         // integer (OSM layer)
  name,          // '' or name
}

Area  = { id, cls /* AREA enum */, rings: [Float32Array outer CCW, ...holes CW], z /* mean elevation */, name }
Point = { id, kind /* PT enum */, x, y, z, dir /* degrees or -1 */, attr /* int, meaning per kind */, name }
Block = { x, y, w, d, h, style }   // axis-aligned box centred at (x, y), w along x, d along y, h metres, on terrain
```

Point `attr` meanings:
- TREE: TREE species.
- PLACE_LABEL: PLACE rank.
- PEAK: elevation in metres.
- POI_*: unused (0).
- STREET_LAMP: 1 for a wall-mounted lamp, 0 for a post.
- Anything else: 0.

**Binary encoding** (owned by W03; must round-trip exactly, within quantisation):
- The encoding is little-endian.
- Header: magic `PTT1`, u16 version, u8 zone, u8 level, i32 x, i32 y, f64 originX, f64 originY,
  u16 sectionCount, then a section table of (u16 type, u32 offset, u32 length).
- Section types: TERRAIN, LANDCOVER, STRINGS, BUILDINGS, ROADS, AREAS, POINTS, BLOCKS. Unknown
  sections are skipped, which keeps the format forward compatible.
- Coordinates are stored as int32 centimetres relative to the tile origin.
- Heights are stored as u16 quantised, using a per-tile `minH` and `scale` with
  `scale = max((maxH - minH)/65535, 0.01)`.
- All strings are interned in STRINGS (a utf8 table) and referenced by u32 index; index 0 is
  the empty string.
- Decoding must create zero-copy typed-array views wherever alignment allows.
- **Budget:** a dense Lisbon L0 tile (about 1,500 buildings) must decode in under 15 ms in
  Node 24.

## 5. Data pipeline (Node, `pipeline/`)

Raw inputs (not in git; under `data/raw/`):
- `data/raw/portugal-latest.osm.pbf`: Geofabrik Portugal extract, 430 MB. Covers the mainland,
  Madeira and the Azores.
- `data/raw/dem/Copernicus_DSM_COG_10_<N..>_00_<W..>_00_DEM.tif`: Float32 heights.
- `data/raw/dem/Copernicus_DSM_COG_10_<N..>_00_<W..>_00_WBM.tif`: water body mask.
  Codes: 0 = land, 1 = ocean, 2 = lake, 3 = river.
- 35 tiles of 1°×1° at 1 arc-second. They are Cloud Optimized GeoTIFF, DEFLATE-compressed;
  check for a predictor and handle predictors 1, 2 and 3.
- The DEM is a **DSM**: it includes buildings and trees.

Stages and intermediate formats (all under `data/`):

**A. `pipeline/osm` (W01): PBF → feature buckets.**
- Implement a streaming OSM PBF reader:
  - Blob/BlobHeader, zlib, and PrimitiveBlock.
  - DenseNodes, Ways and Relations, with string tables and delta coding.
  - Use worker_threads for decompressing and decoding blocks.
- Node coordinates: store all nodes in sorted typed arrays (`Float64Array` ids, `Int32Array`
  lat/lon ×1e7). Resolve way refs with binary search or a merge join. RAM budget: ≤ 12 GB.
- Assemble multipolygon relations (building, landuse, natural, leisure, amenity, place,
  area:highway). Join member ways into closed rings by matching endpoints; the outer/inner role
  decides orientation. Discard invalid rings and log counts.
- Project every coordinate to its zone (by the node's longitude, per section 2). A feature
  belongs to the zone of its first node.
- **Tag whitelist** (keep only these keys):
  - `building, building:part, building:levels, building:min_level, height, min_height,`
  - `roof:shape, roof:height, roof:levels, roof:direction, roof:orientation, roof:colour,`
  - `roof:material, building:colour, building:material, colour, name, start_date, amenity,`
  - `shop, tourism, historic, religion, denomination, man_made, leisure, landuse, natural,`
  - `place, highway, railway, waterway, water, surface, width, lanes, lit, oneway, bridge,`
  - `tunnel, layer, sidewalk, footway, area, area:highway, barrier, wall, power, species,`
  - `genus, leaf_type, leaf_cycle, ele, wikidata, wikipedia, heritage, castle_type,`
  - `cuisine, office, craft, emergency, public_transport, tram, service, access, location,`
  - `covered, disused, abandoned, ruins, construction, aeroway, tower:type, direction,`
  - `support, operator, ref, population, capital, admin_level, boundary, trees, crop,`
  - `produce, sport, tracktype, smoothness, levels, parking`
- Output: newline-delimited JSON, gzip, bucketed by **L2 cell** (8192 m), at
  `data/features/<zone>/<bx>_<by>.ndjson.gz`. A feature goes into **every** L2 cell its bbox
  intersects; the id allows de-duplication. Records:
  - `{"t":"b","id":…,"tags":{…},"rings":[[[x,y],…],[…hole]]}`: buildings and building:parts.
  - `{"t":"a","id":…,"tags":{…},"rings":[…]}`: areas (landuse, natural, leisure, water, plazas,
    parking, amenity areas, place=square, area:highway, man_made=pier, aeroway areas).
  - `{"t":"l","id":…,"tags":{…},"pts":[[x,y],…]}`: lines (highway, railway, waterway,
    barrier=wall/city_wall, natural=tree_row, man_made=pier lines, aeroway lines).
  - `{"t":"p","id":…,"tags":{…},"x":…,"y":…}`: interesting nodes (any whitelisted key except
    pure `ele`).
  - Coordinates are zone metres rounded to 0.01. Relation ids are negative.
- Also write `data/features/places.ndjson`, one line per `place=*` node and per
  landmark-candidate (has `wikidata` and `historic|tourism`):
  `{id, name, kind, lat, lon, zone, x, y, population}`.
- `data/features/stats.json`: counts per type, per zone, timings.

**B. `pipeline/dem` (W02, runs on the second PC): GeoTIFF → terrain store.**
- Write a COG/GeoTIFF reader: tags, tiles or strips, DEFLATE via zlib, predictors 1/2/3,
  Float32 and UInt8, and the GeoKeys / ModelTiepoint / ModelPixelScale needed to georeference.
- Output terrain store: per zone, per L2 cell, `data/terrain/<zone>/<bx>_<by>.bin`, a grid of
  **513×513 samples at 16 m** with inclusive edges, aligned exactly to the L2 cell. It contains:
  - `dsm`: Float32, bilinear from 1″ in lat/lon, via the inverse projection;
  - `open`: Float32, the morphological opening of dsm (erosion then dilation, disc radius 48 m),
    which approximates bare ground under buildings and trees;
  - `water`: Uint8, the WBM code (nearest).
  - Header: magic `PTR1`, zone, bx, by, n, step.
  - Neighbouring cells must have identical shared edges.
- Cells fully outside every DEM file, or fully ocean, are not written.
- API `pipeline/dem/terrain-store.js`:
  - `openTerrainStore(dir) → store`;
  - `store.getCell(zone,bx,by) → {dsm,open,water,n,step,originX,originY} | null` (cached LRU);
  - `store.sample(zone, x, y, field='dsm') → number` (bicubic, across cell boundaries);
  - `store.sampleGrid(zone, x0, y0, step, n, field) → Float32Array(n*n)` (row-major by y);
  - `store.sampleWater(zone,x,y) → code`.

**C. `pipeline/bake` (W04): features + terrain → tiles.**
- Unit of work: one L2 cell, which produces its 16×16 L0 tiles, 4×4 L1 tiles and 1 L2 tile.
  L3 tiles are produced in a final pass from L2.
- CLI: `node pipeline/bake/run.mjs --features data/features --terrain data/terrain --out data/tiles [--zone Z] [--bbox lon1,lat1,lon2,lat2] [--shard i/N] [--threads K]`.
  - Sharding assigns cell (zone, bx, by) to shard `hash32(zone,bx,by) % N`.
  - It must be resumable: skip cells whose outputs exist unless `--force`.
- Ground model (DTM):
  - `ground = dsm` in open land.
  - `ground = open` where building coverage within 48 m > 15 %, or landcover is forest.
  - Blend smoothly over 32 m between the two.
  - Then resample to 4 m (bicubic) for L0.
  - Sea (`water==1`): ground = min(ground, 0) and landcover = SEA.
- Roads and rails get `z` = ground at each vertex, densified every ≤ 8 m.
  - Bridges: linear interpolation of z between the bridge's end vertices, never below
    ground + 5 m over water.
  - Tunnels: keep them, but z = ground − 8 m, and the client skips them.
- Buildings:
  - `baseZ` = min ground over the ring vertices and centroid; `groundZ` = mean.
  - `archetype/style/material/roofShape/height/levels/colors/flags` come from
    `shared/archetypes.js` (W05): `classifyBuilding(feature, ctx)`, see section 6.
  - A building is assigned to the single L0 tile containing its ring's bbox centre, and is
    not clipped.
  - HAS_SHOPS: a shop/amenity/craft/office node falls inside the footprint.
- Lines and areas are clipped to the tile square:
  - Lines: Liang-Barsky per segment; keep the pieces.
  - Areas: Sutherland-Hodgman per ring; drop rings that become degenerate.
- Landcover raster: start from WBM water and sea, then rasterise areas in priority order
  (lowest first): farmland … forest … park … builtup … plaza … water. Rasterise the road
  surface for roads of class ≤ RESIDENTIAL at their width.
- Points: convert from the whitelisted tags to PT. Sample `natural=tree_row` lines every 7 m as
  TREE points. Species comes from tags (species/genus/leaf_type), else from the regional default
  (`shared/regions.js` `defaultTreeSpecies(style, lc)`).
- L1: buildings with area ≥ 40 m², rings simplified (Douglas-Peucker 1.0 m), no holes, same
  attributes.
- L2 `blocks`:
  - Rasterise building footprints on a 32 m grid.
  - Every cell with coverage ≥ 5 % emits a block centred in the cell, with
    `w = d = 32*sqrt(coverage)`, `h` = area-weighted mean height, and style = the dominant style.
- Place index: `data/tiles/places.json`, sorted by importance:
  `[{n:name, k:kind, z:zone, x, y, lat, lon, p:population}]`. It includes cities, towns,
  villages, suburbs, neighbourhoods, squares, peaks, and landmark registry entries.
- Also write `manifest.json`, and `bake-stats.json` (tiles written, bytes, mean and max
  buildings per tile, time per cell).

## 6. Buildings: looking real at country scale (W05)

The goal: a resident should recognise their street. That means the footprint, the height and
the regional character must be right, and the details must be plausible. There are three layers:

1. **Geometry from data:** real footprint, `height` / `building:levels` /
   `roof:shape` / `building:part`.
2. **Archetype (ARCH):** the massing family, inferred from:
   - tags: building, amenity, historic, religion, shop, tourism, start_date, heritage;
   - geometry: area, compactness, aspect ratio, number of vertices, shared walls with
     neighbours (dense terraces);
   - context: style region and building density.
3. **Style (STYLE):** the regional palette and details, from `shared/regions.js`, which maps
   (zone, x, y) or (lat, lon) to STYLE through hand-authored polygons. Cover at least:
   - Lisbon: Baixa-Chiado, Alfama-Mouraria, Bairro Alto, Avenidas Novas, Belém, modern rings;
   - Porto: Ribeira / Baixa historic, modern;
   - Coimbra Alta, Évora intramuros, Aveiro, Sintra;
   - large-scale regions: Minho, Trás-os-Montes, Beira schist belt, Beira granite, Centro
     litoral, Oeste/Ribatejo, Alentejo, Algarve, Madeira, Azores;
   - SUBURBAN_GENERIC for metro suburbs.

`shared/archetypes.js` (W05) exports:

```js
hash32(n) → uint32                       // also used by everyone for seeds (shared/hash.js re-export ok)
classifyBuilding(feature, ctx) → { archetype, style, material, roofShape, roofHeight, roofDirection,
                                   height, minHeight, levels, facadeColor, roofColor, flags }
// feature = {id, tags, rings (zone metres), area, perimeter, centroid:[x,y]}
// ctx = {zone, lat, lon, density /* buildings within 100 m */, sharedWallRatio, hasShops}
estimateLevels(archetype, style, area, seed) → int
```

Rules:
- Use explicit tags first: `height` overrides levels, and levels × floor height comes next.
  Floor height depends on archetype: Pombaline about 3.6 m with a 4.5 m ground floor; modern
  about 2.9 m; industrial is a single storey of 6 to 10 m.
- Without tags, estimate from archetype, style and area, plus seeded variation, and set
  HEIGHT_ESTIMATED.
- When there is no `roof:shape`, choose by style and archetype:
  - historic towns: HIPPED, with Portuguese terracotta;
  - modern blocks: FLAT with parapet;
  - Algarve: often FLAT terrace (açoteia) with chimneys;
  - Alentejo: GABLED, low pitch;
  - churches: GABLED nave.
- Colours: if `building:colour` / `roof:colour` exist, parse them (CSS names and hex). Otherwise
  return -1 and let the client style choose with the seed.

Client side (`client/buildings/`, W05):
- `buildBuildings(tile, opts) → MeshBuffers[]` (see section 7).
- Walls are extruded from `baseZ - 0.5` to `groundZ + height - roofHeight`. Holes are respected.
- Roofs:
  - FLAT with a parapet, 0.6–1.0 m, inset;
  - GABLED, HIPPED and PYRAMIDAL from the oriented bounding box for quads and near-rectangles,
    with the straight skeleton or a robust fallback (flat-with-parapet) for complex polygons;
  - DOME, CONE and ONION as lathe shapes over the centroid;
  - SKILLION.
- Facade shader material, one material per family, never per building. It draws procedurally
  from per-vertex attributes `aStyle, aArch, aSeed, aFloorH, aGroundFloorH, aBayW, aColor`:
  - window bays and floors;
  - frames and shutters (Portuguese green/brown/white);
  - iron balconies (shadow and rail pattern);
  - azulejo tile patterns, stone corner quoins, cornices and a ground-floor band;
  - shopfronts when HAS_SHOPS;
  - lit windows at night (`uNight` uniform, seeded per window).
  Facade UVs are in metres (u along the wall, v up from groundZ) so the shader can place
  floors and bays.
- Detail levels (`opts.detail`):
  - 0: no openings;
  - 1: shader facade;
  - 2: shader facade plus geometric extras within about 150 m (cornice strip, balcony slabs,
    chimneys on old roofs, roof-tile normal pattern).
- Budget for one dense Lisbon L0 tile at detail 1: ≤ 120k triangles, ≤ 4 material groups,
  build time ≤ 40 ms in a worker.

## 7. Client (browser, `client/`)

Mesh exchange format between the Web Worker and the main thread:

```js
MeshBuffers = { key /* material key, e.g. 'bld.facade' */, positions: Float32Array, normals: Float32Array,
                uvs?: Float32Array, colors?: Uint8Array /* rgb, normalized */,
                attrs?: { [name]: { array: TypedArray, itemSize } }, indices: Uint32Array }
```

- Positions are **tile-local three.js coordinates**: `x = tile-local x`, `y` = absolute
  elevation, `z = -(tile-local y)`.
- The main thread places the mesh at `(originX - worldOriginE, 0, -(originY - worldOriginN))`.

Module ownership and interfaces:

| Module | Owner | Exports |
|---|---|---|
| `client/engine/*`, `client/index.html`, `client/main.js`, `client/workers/tile-worker.js` | W07 | app shell |
| `client/buildings/*` | W05 | `buildBuildings(tile, opts)` (worker-safe), `createBuildingMaterials(ctx)` (main) |
| `client/ground/*` | W06 | `buildTerrain(tile, opts)`, `buildRoads(tile, opts)`, `buildAreas(tile, opts)`, `buildWater(tile, opts)` (worker-safe), `createGroundMaterials(ctx)` (main), `paintGroundTexture(tile, size) → ImageBitmap` (worker, OffscreenCanvas) |
| `client/props/*` | W08 | `buildProps(tile, opts) → { instances: [{model, matrices: Float32Array, colors?: Float32Array}] }` (worker-safe), `createPropModels(ctx) → { [model]: {geometry, material} }` (main) |
| `client/landmarks/*` | W10 | `LANDMARKS` registry (data), `createLandmark(id, ctx) → THREE.Object3D` (main) |

- `ctx` passed to `create*` functions is
  `{ THREE, renderer, scene, uniforms: { uTime, uNight, uSunDir, uFogColor, uFogDensity } }`.
  The uniforms are shared `{value}` objects that the engine updates every frame.
- **Worker-safe** modules must not import three.js. They return typed arrays only. Main-thread
  modules may import `three` from the importmap.
- `opts = { detail: 0|1|2, level, time }`.

Engine (W07) responsibilities:
- Tile manager: a quadtree selection around the camera, using the target distances below.
  - L0 within 1.2 km; L1 within 5 km; L2 within 20 km; L3 within 80 km.
  - When a level's tile is visible its parent is hidden, and children replace the parent only
    once they are loaded.
- Worker pool: hardware concurrency − 1, max 6. A priority queue by distance, cancellation of
  stale requests, and a GPU memory budget with LRU eviction and geometry disposal.
- Floating origin: rebase when the camera is more than 2 km from the origin.
- Sky, sun and fog:
  - Use the real sun position for a chosen date and time in Portugal.
  - Time of day is set on a slider, and night sets `uNight`.
  - Exponential fog, so the horizon fades.
- Movement modes:
  - walk: 1.8 m capsule, collision with building footprints, terrain following, 1.4 m/s,
    shift for 6 m/s;
  - drive: a simple arcade car that snaps to terrain, up to 120 km/h;
  - fly: free camera, mouse wheel sets speed from 10 m/s to 2,000 m/s, so you can cross the
    country in minutes.
  - Keys: WASD, mouse look with pointer lock, `F` cycles mode, `T` opens teleport search.
- Collision API: `world.sampleGround(E,N)` and `world.collideCircle(E,N,r)`, from loaded L0
  tiles.
- Teleport search: `GET /api/places?q=` (W09). Results jump to the place: walk mode on the
  ground at a sensible spot.
- HUD:
  - lat/lon, nearest place name and altitude;
  - mode and speed;
  - fps, draw calls, triangles and loaded tiles per level;
  - credits line for OSM and Copernicus.
- Multiplayer client over `/ws` (W09 protocol), with interpolated remote avatars as simple
  capsules plus name labels.
- Test hook:
  - `window.__game = { world, camera, player, teleport(lat,lon), setTime(h), step(n, dt), stats() }`;
  - `step()` must advance the simulation deterministically without rAF;
  - `stats()` returns `{fps, draws, tris, tiles:{0:..,1:..,2:..,3:..}, pending, memMB}`.
- Start position: Praça Luís de Camões, Lisbon (38.7107, -9.1432), walk mode, 15:00.

## 8. Server (W09, `server/`)

- `node server/server.mjs --port 8080 --tiles data/tiles [--root .]`.
- Static files: serves `client/` at `/` and `shared/` at `/shared/`.
- Tiles: per section 3, with ETag and Cache-Control.
- `GET /api/places?q=lisb&limit=10`: accent- and case-insensitive prefix and word match over
  `places.json`, ranked by importance.
- `GET /api/status`: tiles manifest summary, uptime, players.
- WebSocket at `/ws`, a hand-written RFC 6455 implementation (text frames, ping/pong, close,
  masking, payloads over 64 KB).
  - Client to server: `hello{name}`, `state{zone,e,n,h,yaw,mode,t}` (10 Hz), `chat{text}`,
    `ping{t}`.
  - Server to client: `welcome{id,players}`, `snap{t, players:[{id,zone,e,n,h,yaw,mode}]}` at
    10 Hz with **interest management** (only players within 2 km), `join`, `leave`,
    `chat{id,name,text}` (within 2 km, rate-limited), `pong{t}`.
- Plus `tools/*.bat` one-click launchers:
  - `run-server.bat`;
  - `bake-lisbon.bat` (a bbox slice for quick tests);
  - `bake-all.bat`;
  - `run-tests.bat`.
  Each checks Node and the data, and pauses on error.

## 9. Workers and file ownership

| Worker | PC | Owns (write) | Depends on (read / interface) |
|---|---|---|---|
| W01 OSM | this PC | `pipeline/osm/`, `test/osm/` | sections 2, 5A; `shared/geo.js` (W03) API |
| W02 DEM | second PC | `pipeline/dem/`, `test/dem/` | sections 2, 5B; `shared/geo.js` API |
| W03 Core | this PC | `shared/geo.js`, `shared/tilecodec.js`, `shared/hash.js`, `test/shared/` | sections 2–4 |
| W04 Bake | this PC | `pipeline/bake/`, `test/bake/` | 5A/5B outputs, codec, archetypes |
| W05 Buildings | this PC | `shared/archetypes.js`, `shared/regions.js`, `client/buildings/`, `test/buildings/` | section 6 |
| W06 Ground | this PC | `client/ground/`, `test/ground/` | section 7 |
| W07 Engine | this PC | `client/engine/`, `client/index.html`, `client/main.js`, `client/workers/`, `test/engine/` | section 7 |
| W08 Props | second PC | `client/props/`, `test/props/` | section 7 |
| W09 Server | this PC | `server/`, `tools/`, `test/server/` | section 8 |
| W10 Landmarks | second PC | `client/landmarks/`, `test/landmarks/` | section 7 |

Shared API you can rely on before it exists. Code against these signatures; write a local stub
only inside your own folder if you need it for tests:

```js
// shared/geo.js (W03)
export const ZONES                      // table of section 2
export function zoneForLonLat(lon, lat) → zoneId
export function project(zone, lon, lat) → [x, y]      // zone metres
export function unproject(zone, x, y) → [lon, lat]
export function tileOf(level, x, y) → [tx, ty]
export function tileBounds(level, tx, ty) → {minX, minY, maxX, maxY, size}
export function l2CellOf(x, y) → [bx, by]
// shared/hash.js (W03)
export function hash32(...ints) → uint32                // stable integer hash (e.g. murmur3 fmix over 32-bit parts)
export function mulberry32(seed) → () => float in [0,1)
// shared/tilecodec.js (W03)
export function encodeTile(tile) → Uint8Array
export function decodeTile(bytes /* Uint8Array|ArrayBuffer */) → tile
export function emptyTile(zone, level, x, y) → tile
// shared/archetypes.js, shared/regions.js (W05): see section 6
export function styleAt(zone, x, y) → STYLE                // regions.js
export function defaultTreeSpecies(style, lc) → TREE       // regions.js
```

Integration (Claude, after the workers finish):
- merge;
- run all tests;
- bake the Lisbon slice, then all of Portugal, sharded across both PCs;
- test in the browser;
- fix the seams.
