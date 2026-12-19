# W09 server, multiplayer and launchers

The Node 24 server streams client assets, shared modules and layered gzip tiles. It serves
place search and status over HTTP and uses a dependency-free RFC 6455 endpoint for
multiplayer. The Windows launchers are under `tools/`.

## Run

```powershell
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat --tiles data/tiles
node --test test/server/
node server/bot.mjs --url http://localhost:8080 --bots 200 --seconds 15 --warmup 2
```

Server defaults are `--port 8080 --host localhost --tiles data/tiles --root .`. The tiles
option is repeatable and the directories are searched in argument order. Port zero selects
a free port. On Windows, `--open` opens the default browser after a successful listen on
`localhost:8080`. Use `--host` to choose another listening interface.

- `tools/run-server.bat` checks the client and baked data, then starts the server and opens
  the browser. The layer order is the terrain-backed Lisbon slice, the full bake and the
  flat Lisbon slice.
- `tools/bake-lisbon.bat` uses mainland bbox `-9.24,38.67,-9.07,38.80` and prefers the Lisbon
  feature subset. When the terrain store is absent, it writes to `data/tiles-lisbon-flat`
  using the baker's `--terrain none` mode.
- `tools/bake-all.bat` requires the full feature and terrain stores and targets `data/tiles`.
- `tools/run-tests.bat` discovers repository tests with Node's test runner.

## Public API

```js
// server/server.mjs
createGameServer({
  root = '.', tiles = ['data/tiles'], idleMs = 30_000, logger = console,
} = {}) // Promise<{ server: http.Server, close: () => Promise<void> }>

// server/places.mjs
createPlaceSearch(lists) // { search(query = '', limit = 10): Place[], count: number }
readTileMetadata(directory, name, onError = console.warn) // Promise<JSON value | null>

// server/multiplayer.mjs
createMultiplayer({ idleMs = 30_000 } = {}) // { attach(peer): void, stop(): void, playerCount: number }

// server/websocket.mjs
acceptKey(key) // string
handshakeStatus(request) // 101 | 400 | 403 | 426
encodeFrame(opcode, payload = Buffer.alloc(0)) // Buffer
new FrameDecoder(onFrame) // push(chunk: Buffer), onFrame(opcode, textOrBuffer)
new WebSocketPeer(socket, key) // feed(data), send(text, { snapshot = false } = {}), close(code = 1000, reason = '')
MAX_MESSAGE_BYTES // 1048576
```

`createGameServer` loads metadata and returns an HTTP server that the caller can listen on.
The CLI starts listening and handles SIGINT and SIGTERM. `close()` stops updates, sends
WebSocket close code 1001 and drains connections with a bounded shutdown deadline.
`WebSocketPeer` emits `text` and `close` events. Its `send()` returns whether the frame was
queued.

| HTTP route | Response |
|---|---|
| `GET /`, `GET /client/` | `client/index.html` |
| `GET /client/*`, `GET /*`, `GET /shared/*` | Assets from their static mounts with MIME types and negotiated text gzip |
| `GET /tiles/:zone/:level/:x/:y.bin` | Stored gzip bytes, weak ETag, one-day cache, and CORS. Conditional requests can receive 304. Missing tiles receive 404. |
| `GET /api/places?q=&limit=10` | Array of place records `{n,k,z,x,y,lat,lon,p}`, capped at 20 |
| `GET /api/status` | `{tiles:{sources,places}, uptime, players, cpu:{user,system}}`. Uptime is in seconds and CPU counters are in microseconds. The sources array follows tile layer order, with null for an unavailable manifest. |

Places use NFD diacritic removal and case-insensitive matching. Exact names come first,
followed by name prefixes and ordered word-start matches. Within each match grade the bake
index's kind order, population and source order resolve ties. Duplicate names at identical
zone coordinates keep the first record.

### WebSocket JSON

Upgrade `GET /ws` using version 13. Browser connections must be same-origin. Node clients
may omit the Origin header. Client frames must be masked. The transport accepts fragmented
UTF-8 text up to 1 MiB per message and handles control ping, pong and close.

```js
// Client to server
{ type: 'hello', name }
{ type: 'state', zone, e, n, h, yaw, mode, t, teleport?: boolean }
{ type: 'chat', text }
{ type: 'ping', t }

// Server to client
{ type: 'welcome', id, players: [{ id, name }] }
{ type: 'join', id, name }
{ type: 'leave', id }
{ type: 'snap', t, players: [{ id, zone, e, n, h, yaw, mode }] }
{ type: 'chat', id, name, text }
{ type: 'pong', t }
```

Send hello once before other messages. IDs are strings, snapshot time is Unix milliseconds
and yaw is in radians. Welcome, join and leave carry roster names and IDs. Snapshots contain
other positioned players within 2,000 horizontal metres in the same zone and are scheduled
at 10 Hz. Chat reaches the sender and nearby players, with a burst of three messages and
one message per second replenished. Idle sessions close after 30 seconds without an
accepted application message.

Movement uses server elapsed time. The caps are 6 m/s walking, 120 km/h driving and
2,000 m/s flying, with up to 350 ms of saved movement allowance. Ground modes allow
elevation changes up to twice the horizontal displacement before spending additional
movement allowance. Flight uses three-dimensional distance. Send `teleport: true` once
with the final pose for a zone or discontinuous position change, including a large
fly-to-ground snap. The server accepts these at most once per second per player.

## Validation

- `node --test test/server/` passed 15 of 15 tests, including the symlink check, with no
  skips. The final run took 1,007 ms. It covers the RFC handshake, masked framing through
  1 MiB, fragmentation, control and close frames, HTTP traversal, MIME and gzip, tile
  overlay precedence and 304 responses, search, interest, chat, movement and shutdown.
- With the flat Lisbon bake, HTTP returned the client index, client JavaScript and
  shared enums with their expected MIME types and text gzip. Search returned Lisboa
  and status reported 1,134 places and 5,632 L0 tiles.
- The real Praça Luís de Camões tile `/tiles/0/0/-172/-207.bin` returned 79,854 gzip
  bytes. The browser-equivalent HTTP fetch yielded 237,680 decoded bytes and the shared
  codec loaded 758 buildings, 403 roads and 63 areas.
- Both bake launcher argument vectors passed the baker's parser. The global suite
  via `tools/run-tests.bat` ran 65 tests with 60 passes and five failures in that
  checkout state. Two failures were in `test/bake/` and three in `test/ground/`.
  The launcher reported the failure and reached its pause.

### 200-bot benchmark

Windows, Node v24.19.0, AMD Ryzen 7 7800X3D. A separate Node process hosted the server
on localhost with the flat Lisbon tile directory. All bots walked around Praça Luís de
Camões within the same interest radius. After a two-second warm-up, the bot process
sampled for 15.010326 seconds. All 200 bots stayed connected and each received 150
snapshots.

| Metric | Measured |
|---|---:|
| Snapshots received | 30,000 |
| Snapshot rate per client | 9.9931 Hz |
| Total snapshot payload | 679,424,789 bytes |
| Snapshot payload per client | 226,319.13 bytes/s |
| Server CPU time | 2.906 s |
| Server CPU utilisation | 19.36% of one logical core |

Payload measurements cover UTF-8 snapshot content. CPU uses server-process counters
over 15.013496 seconds and excludes the bot process.

## Limits

Manifest and place metadata are loaded at startup. Restart after a bake to refresh
metadata. The server validates multiplayer kinematics, and the client handles terrain
and building collisions. Dense player groups generate large snapshot traffic because
each nearby player appears in every recipient's snapshot. Slow consumers can miss
snapshots or be closed when their write queue grows.

Validation used real HTTP and WebSocket clients on loopback. Browser rendering, the
Windows browser opener and end-to-end execution of the two bake launchers were outside
the exercised paths.

## Enum requests

None.

## Wave 3

The server validates the optional W25 appearance code with `decodeAppearance`.
Valid codes travel in roster entries and join notifications. The 10 Hz state
snapshot retains the Wave 2 shape. A missing, malformed or reserved code leaves
the player on the normal ID-seeded appearance path. Creator changes reach others
on the next WebSocket connection.

### Interfaces

```js
createPlaceSearch(lists)
// { count, search(query = '', limit = 10, { zone, bounds } = {}): Place[] }
// bounds = [west, south, east, north] in zone metres
listeningURL(host, port) // -> string

// Extended WebSocket JSON
{ type: 'hello', name, appearance? }
{ type: 'welcome', id, players: [{ id, name, appearance? }] }
{ type: 'join', id, name, appearance? }
```

- `GET /api/places?q=lisboa&limit=10` retains the 20-result cap for text search
  without a zone.
- `GET /api/places?zone=0&bbox=-90000,-107000,-85000,-103000&limit=500`
  uses inclusive projected bounds. A numeric zone is required with `bbox`.
  A zone without `bbox` queries the entire zone. The scoped default and cap
  are both 500. Results retain the existing name match, kind, population
  and source priority. Invalid zones and bounds return HTTP 400.
- `GET /api/status` continues publishing each bake's `credits` with its manifest.
  The engine settings merge those arrays with the common source credits.
- On Windows, `node server/server.mjs --port 0 --open` passes the URL containing
  the bound port to the system browser handler after listening. Wildcard binds
  open the hostname `localhost`.

### Verification

`node --test test/server/` exercises a real loopback appearance handshake, the
welcome and join fields, invalid code omission, unchanged snapshots, ranked
projected bounds, HTTP 400 cases and manifest credits. The port check used an
ephemeral local listener and exercised URL construction for both hostnames and
IPv6. Launching the Windows browser handler remains a manual integration check.

### Integration requests

None.

### Enum requests

None.

## Wave 6

The Wave 3 server already implements the optional W25 appearance roster
and the ranked projected place query. W53 added protocol regression coverage.
The tests exercise the supported p1 code, reserved appearance fields, an
unknown version, a legacy hello, and the complete unchanged snapshot schema.

`GET /api/places?zone=0&bbox=west,south,east,north&limit=500` uses inclusive
bounds in zone metres. A dense fixture returned 199 ranked rows in its query
window. A whole-zone request for 900 returned the first 500, and a legacy
`q` request for 900 returned the first 20. A loopback check against
`data/tiles-v3` returned 500 rows in the Lisbon map window and 20 unscoped rows.

```powershell
node --test test/engine/ test/server/
```

The combined run passed all 69 checks on Node 24.19.0, including the loopback
HTTP and WebSocket fixtures. The repository-wide results are in the
[engine notes](../client/engine/NOTES.md#wave-6).

### Integration requests

None.

### Enum requests

None.

## Wave 7

Tile responses send the stored gzip bytes. Small bodies are buffered from
the validated open file and retained in a 16 MiB LRU, with a 512 KiB limit
per tile. Concurrent reads of the same file fingerprint share a promise.
Each request still checks the current layered file and its metadata. A
replacement file yields a new ETag and bypasses the stale cached bytes.
Large bodies use the existing stream. GET and HEAD share the tile metadata
and weak validator. Successful representations retain the one-day browser
cache lifetime. Missing and invalid tile paths are marked `no-store`, so a
later bake can fill them immediately.

`createGameServer({ root?, tiles?, idleMs?, logger?, tileProfile? } = {})`
returns `Promise<{ server, close }>`. The optional local benchmark callback
receives `{ pathname, bodyMs, bytes }` after serving a tile representation.
With the callback present, tile headers can include `Server-Timing` for file
lookup and buffered read. The compression phase is zero for precompressed
tiles. For streamed bodies, the callback's wall time covers filesystem
reading and sending. HTTP keep-alive retains Node's default behavior.

Run `node --test test/server/ test/server/tile-cache.test.js`. Real HTTP
tests cover gzip byte equality, HEAD, conditional GET, replacement,
layer precedence and missing tiles. The cache test checks coalescing,
eviction order and the byte limits. The existing loopback multiplayer
checks cover appearance, interest management, movement and disconnects.
The [engine notes](../client/engine/NOTES.md#wave-7) report v3/v4 end-to-end
timings using an independent listener on an ephemeral port.

The LRU revalidates the open file's fingerprint when the browser sends a
request. A browser with a fresh cached tile may reuse it for the original
one-day lifetime. The cache holds compressed responses in process memory.

### Integration requests

None.

### Enum requests

None.
