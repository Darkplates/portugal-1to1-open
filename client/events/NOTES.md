# W48 Seasons and festivities

## Wave 5

The worker prepares compact decoration anchors from PTT1 tiles. The main
thread evaluates the local civil calendar, materializes only the selected
layers and disposes their geometry after a date change or tile removal.
Dates can change without fetching or rebuilding the tile. The only steady
out-of-season frame work is reading the clock and comparing the cached
calendar mask. Eligible tile jobs still prepare and retain placements so the
date can change immediately.

- **Santos Populares.** Santo António on 12–13 June in Alfama, Mouraria,
  Bairro Alto and Graça. São João on 23–24 June in Ribeira, Miragaia,
  Fontainhas and central Braga. São Pedro on 28–29 June in Póvoa de Varzim,
  Seixal and Montijo. Paper pennants, curled streamers and bulbs hang from
  opposing facade edges at clearance above the draped street. Manjerico pots
  sit on modeled sills aligned to the W05 bay grid. Arraial stalls sit beside
  the street on suitable open ground, with striped awnings, grills, sardines
  and a wind-driven GPU smoke plume. Bulbs follow `uNight`.
- **Christmas.** The inclusive period is 1 December through 6 January.
  Rua Augusta gets snowflake-style arrays, Rua do Carmo gets arches,
  Avenida da Liberdade gets dove-shaped patterns and the Aliados get star
  motifs. Funchal gets ribbons in its central avenues, waterfront and Rua
  Fernão de Ornelas. Installations use baked, named road lines. Wide
  streets can use slim supports. Thirty-metre trees stand in Praça do
  Comércio and Praça do General Humberto Delgado. L1 can carry the tree
  before L0 arrives. Village and hamlet labels in the L0 tile enable warm
  divided panes on a seeded selection of nearby houses in non-urban styles.
- **Funchal on New Year's Eve.** An eight-minute display begins at civil
  midnight. Sixteen authored launch sites span the waterfront, water and
  amphitheatre. A single GPU Points batch evaluates ascent, bursts and
  trails from the simulation instant and static seeded attributes. The
  scene-wide show works without streamed tiles, follows the floating
  origin and is available within 9 km of the bay reference point. A paused
  game clock freezes the show at its current phase. The preview advances
  the clock within the show automatically.
- **Carnival.** Marching routes carry illuminated masks in Torres Vedras
  and Ovar, using Easter minus 47 days as Carnival Tuesday. Torres Vedras
  runs Friday through Ash Wednesday and Ovar runs Saturday through Tuesday.
- **Jacarandas.** The Lisbon layer runs 21 May through 30 June. Petals
  use the W06 triangle sampler and mapped `PT.TREE / TREE.JACARANDA`
  points. The existing engine hook is the tile group's instanced child
  with `userData.meshKey === 'prop.jacaranda'` or `'prop.jacaranda@far'`.
  The plugin applies a bloom material derived from that child's material.
  The existing vertex palette provides a canopy mask for both LODs, with
  an optional explicit `aJacarandaFoliage` attribute. The material chains
  the original compile callback and is restored on removal or season exit.

## Public interfaces

```js
// client/events/build.js (worker-safe, independent of date)
build(tile, opts = {}) // {} | { data: EventsTile }
// opts = { level?: number, quality?: 'low'|'medium'|'high'|'ultra' }
// The engine passes EventsTile as payload.plugins.events.
// EventsTile = { zone, level, originX, originY, size, mask,
//   spans?, pots?, stalls?, trees?, panes?, petals? }
// Every optional column is a Float32Array with the following row layout.
// x and y are local easting and northing, h is absolute elevation.
// angle is radians, from +east towards +north.
// spans: [event, motif, x0, y0, h0, x1, y1, h1, ground0, ground1, seed16]
//        motif -1 is Santos. ground -10000 marks a facade rather than a pole.
// pots:   [event, x, y, h, angle]
// stalls: [event, x, y, h, angle]
// trees:  [x, y, h, height, diameter, style]
// panes:  [x, y, h, angle, apertureWidth, apertureHeight]
// petals: [x, y, h, variation]

// client/events/calendar.js
EVENT // bit flags for tile layers
easterSunday(year) // UTC date-token timestamp for Gregorian Easter Sunday
eventsOnDay(day) // YYYY-MM-DD civil date -> event mask
createCalendar() // (date: Date, zone: number) -> { mask, fireTime }
// fireTime is civil seconds since the start of the active display, otherwise -1.

// client/events/plugin.js
export default { id: 'events', order: 43, init, onTileAdded, onTileRemoved, update, selftest, dispose }
createEventsPlugin() // independent plugin object
isJacarandaBatch(mesh) // boolean, checks the W26 renderer's prop batch tag
floweringMaterial(source, explicitMask = false) // owned Three.js material clone
// init(ctx); onTileAdded(key, group, payload); onTileRemoved(key);
// update(dt, ctx); selftest() -> { ok, mask, tiles, batches, triangles, tint, fireworks }; dispose()
```

Seasonal scenery uses at most two mesh draws and one smoke draw per selected
tile. The preset tile limits are 4, 7, 10 and 14. The firework batches at
Low, Medium, High and Ultra contain 2,336, 3,872, 8,224 and 12,320 points
respectively. This includes trail samples and both shell schedules at each
station. The renderer applies normal depth testing and draws the point
positions on the GPU. Standard scenery uses the W12 atmosphere and W13
cascade material hooks when present.

## Run

```powershell
node --test test/events/
node test/events/audit.mjs data/tiles-v2 high
node test/events/browser.mjs data/tiles-v2
node server/server.mjs --port 0 --tiles data/tiles-v2
```

On the server's reported loopback port, use `/events/preview.html`.
The import map pins Three.js r170. The default preview uses synthetic
geometry and exposes seven scenes, local date/time and four quality presets.
Add `?tiles=1` for one real L0 tile per scene, with an explicit synthetic
fallback for 404. Add `?selftest=1` for the scene sweep and the
`window.__eventsQA` result. The browser test starts its own loopback server and
uses the Wave 5 launcher for both modes. Its optional second argument is a
specific installed Chromium executable.

## Verification

Node v24.19.0 passed 10 W48 tests and 93 combined tests across events,
engine, decor, props and shared. The tests cover the civil boundaries and
Easter, exact firework start/end and seeking, facing facade rays, negative
tiles and seam phasing, the date-independent worker extension, particle
budgets, scene attachment, lighting and cleanup, material composition, and
rebasing.

A read-only audit built 3×3 L0 samples from `data/tiles-v2` at High. Counts
are pre-culling submissions and the buffer total includes placements for
every applicable season. The empty baseline adds zero event geometry. All
dates and times below are local civil time.

| Site and time in 2026 | Spans | Pots | Stalls | Trees | Panes | Petals | Draws | Triangles | Payload bytes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Alfama, 12 Jun 21:30 | 162 | 286 | 21 | 0 | 0 | 0 | 21 | 55,082 | 14,612 |
| Praça do Comércio, 12 Dec 19:00 | 30 | 0 | 0 | 1 | 0 | 0 | 4 | 22,846 | 8,468 |
| Rua do Carmo, 12 Dec 19:00 | 63 | 0 | 0 | 1 | 0 | 0 | 6 | 38,494 | 15,576 |
| Avenida da Liberdade, 12 Dec 19:00 | 119 | 0 | 0 | 0 | 0 | 0 | 8 | 56,584 | 14,224 |
| Aliados, 12 Dec 19:00 | 19 | 0 | 0 | 1 | 0 | 0 | 4 | 17,390 | 5,280 |
| Funchal, 12 Dec 19:00 | 128 | 0 | 0 | 0 | 0 | 0 | 8 | 66,592 | 5,632 |
| Estrela, 28 May 16:00 | 0 | 0 | 0 | 0 | 0 | 224 | 2 | 448 | 8,688 |
| Piódão, 12 Dec 20:00 | 0 | 0 | 0 | 0 | 6 | 0 | 1 | 24 | 144 |
| Ovar, 17 Feb 20:00 | 45 | 0 | 0 | 0 | 0 | 0 | 10 | 24,100 | 1,980 |
| Torres Vedras, 17 Feb 20:00 | 32 | 0 | 0 | 0 | 0 | 0 | 6 | 17,060 | 1,408 |

The same nine Alfama tiles at High went through the extension path in
alternating pairs. Thirty measured batches per case followed eight warm-ups.
With no builder the extension cost **0.001 ms p50 / 0.004 ms p95 per tile**.
With W48 it cost **1.195 ms p50 / 2.570 ms p95 per tile**. These measurements
exclude decoding, other builders, attachment, WebGL and GPU rendering.

W09 returned HTTP 200 on loopback for both preview query modes, the three
checked JS URLs and a 258,864-byte decoded Alfama L0 tile. The installed
ANGLE D3D11 runtime linked the two native shader programs on an RTX 5080
with a minimal r170-compatible prefix, fog and log-depth chunk assembly.
This exercised the program source independently of Three.js. The Wave 5 QA
launcher started Chrome and Edge in isolated profiles. Both failed WebGL2
initialization with Windows GPU-process access denied (`0xC0000022`), and
the launcher removed the profiles. Browser screenshots, perceived visual
fidelity, bloom exposure and the 1440p frame budget remain unverified.

## Limits

- The geographic masks approximate the named neighbourhoods and selected
  São Pedro towns. The game uses fixed peak festival dates and original
  interpretations of recent festive motifs. It has no annual parade or
  installation inventory. Window and stall placements use geometry
  inferred from local tiles. Missing adjoining footprints and village
  labels can leave gaps near tile boundaries.
- The Funchal stations and launch heights are scenic placements, with no
  pyrotechnic or municipal survey. Terrain and buildings occlude sparks
  through the normal depth buffer. W48 supplies the visual display.
- W08's existing base jacaranda geometry uses a muted purple canopy year
  round. W48 brightens it during the bloom and removes its seasonal
  material and petals afterward. A green dormant canopy needs the W08
  catalogue change described below.

## Sources

- Lisbon's 2024 and 2025 editions establish the 30 m tree in Terreiro do
  Paço. The organizer's Chiado route crosses Rua Augusta and Rua do Carmo.
  The city's earlier installations supply the snowflakes and doves, and
  the 2025 Carmo arches inform the original light geometry.
  [Lisbon 2025](https://www.lisboa.pt/cidade-informa/noticias/detalhe/lisboa-celebra-o-inicio-do-natal) ·
  [UACS Chiado](https://uacs.pt/geral/iluminacoes-de-natal-chiado/) ·
  [Lisbon motifs](https://www.lisboa.pt/cidade-informa/noticias/detalhe/luzes-de-natal-ligadas-em-lisboa) ·
  [Rua Augusta snowflakes](https://www.lisboa.pt/cidade-informa/noticias/detalhe/iluminacoes-de-natal-na-cidade) ·
  [Reported 2025 motifs](https://www.nit.pt/fora-de-casa/na-cidade/ainda-estamos-em-outubro-mas-ja-estao-a-ser-instaladas-as-luzes-de-natal-em-lisboa)
- Porto's 2025 programme places the Aliados tree at Praça do General
  Humberto Delgado. The municipal event report documents a 30 m tree
  at that location, with blue and gold lights and a star.
  [Agenda Porto 2025](https://www.agenda-porto.pt/en/page/natal-no-porto-2025/) ·
  [Porto municipal report](https://www.cm-porto.pt/files/uploads/cms/cmp/80/portolazer.pdf#page=34)
- Madeira tourism identifies Arriaga and the illuminated avenue
  corridors, and describes the eight-minute bay display. The regional
  procurement notice for the 2024–2026 editions identifies the central
  zone, seafront, Rua Fernão de Ornelas and Avenida Sá Carneiro.
  [Visit Madeira](https://visitmadeira.com/en/blog/visit-madeira/christmas-and-new-years-eve-celebrations/) ·
  [Regional procurement notice](https://diariodarepublica.pt/dr/detalhe/anuncio-procedimento/11647-2024-868471175)
- Municipal festival programmes ground the June selection and the core
  Carnival dates and routes. The Lisbon municipal tree guide documents
  the May–June jacaranda bloom.
  [Lisbon arraiais](https://www.lisboa.pt/festas-de-lisboa/arraiais) ·
  [São João in Porto](https://agoraporto.pt/noticias/cultura/entretenimento/festas-de-sao-joao) ·
  [Braga](https://www.cm-braga.pt/pt/0201/comunicacao/noticias/item/item-1-20403) ·
  [Póvoa de Varzim](https://www.cm-pvarzim.pt/municipio/juntas-de-freguesia/povoa-de-varzim/) ·
  [Seixal](https://www.cm-seixal.pt/festas-populares-1/2026/festas-populares-de-s-pedro-seixal) ·
  [Montijo](https://www.mun-montijo.pt/evento-54/festas-populares-de-sao-pedro-2026) ·
  [Torres Vedras](https://www.cm-tvedras.pt/agenda/detalhes/201675) ·
  [Ovar](https://www.cm-ovar.pt/pt/noticias/74745/carnaval-de-ovar-2025-apresenta-programacao-ambiciosa-para-bater-recordes-e-esgotar-lotacoes.aspx) ·
  [Lisbon tree guide](https://cidadania.lisboa.pt/fileadmin/atualidade/publicacoes_periodicas/ambiente/Guia_das_25_arvores_de_Lisboa.pdf#page=22)
- © OpenStreetMap contributors, ODbL. Local `data/features-v2` and
  `data/tiles-v2` provide the named roads and actual building footprints.

## Integration requests

1. **Architect / W26** — Add `events: './events'` in `client/plugins.js`.
   The existing worker discovery and staged extension carry `build.js`
   and `payload.plugins.events`. No tile bake is required.
2. **W19 / architect** — Once W48 is registered, stop emitting or showing
   the `season: 'june'` / `'december'` groups in `client/decor` in the
   integrated game. Preserve the ordinary decor. Current W19 seasonal
   groups would otherwise overlap the W48 scenery and use broader dates.
3. **W08** — If the tree should have green foliage outside bloom, give both
   `jacaranda` and `jacaranda@far` a green base canopy and add a scalar
   `aJacarandaFoliage` attribute, 1 on canopy vertices and 0 on wood.
   Preserve the W26 prop batch tag. W48 already uses the mask when present
   on the geometry. Both variants should carry the attribute so runtime
   geometry swaps keep the same material variant.
4. **QA** — Sweep the standalone preview and the registered game using
   the display, season and district checks above on a host where the
   isolated Chromium WebGL2 renderer starts.

## Events batch D1

- **Santos Populares visual depth.** `spans` rows keep their layout; motif `-2`
  marks a decorated arch (a curved top cable with green/red pennants and warm
  bulbs, at most two per tile and never the first span). Every Santos span now
  carries a second diagonal bunting strand in the season's green and red, and
  the paper palette includes those colours. `spanMeshes` writes the existing
  `paint` channel as per-vertex sway weight; the shared scenery materials read
  it as `aEventsPaint` and displace vertices with `uEventsTime` (no new draw
  calls or materials).
- **Manjericos, tables and chairs.** Sill pots gained a paper carnation and
  flag via the shared `manjerico` builder; stalls reuse it for two pots on the
  counter. A new `tables` row `[event, x, y, h, angle]` (stride 5, quality
  counts 1/2/3/4) places long tables with benches and two plastic chairs on
  open plaza ground using the existing clearance and deterministic seed rules.
- **São João balloons.** `balloonAttributes`/`makeBalloons` in `particles.js`
  provide one deterministic additive Points batch (12–54 balloons by quality)
  that rises and drifts at night within ~130 m of the player when the `joao`
  mask is active near a São João site. The plugin creates and disposes it like
  the fireworks node; `selftest()` reports `balloons`.
- **Tests and cameras.** `test/events/d1.js` covers determinism, season gating,
  per-neighbourhood density, doorway/walking-line clearance, row/triangle
  budgets and balloon lifecycle. Six cameras are in
  `tools/qa/cameras/deepseek-events-d1.json` (Alfama day/night, Porto Ribeira
  and Fontainhas, Braga). Measured on the existing 3×3 L0 samples at High:
  Alfama 8 tiles 200 spans, 345 pots, 20 stalls, 21 tables, 89,244 triangles,
  21 draws; Ribeira 68,834 triangles; Braga 55,995 triangles. No browser run
  was performed.

## Events batch D2

- **Braga regression fixed.** D1 changed the non-route road sampling spacing from
  12 m to 9 m; that shifted the hash-phased sample along roads and replaced the
  garland anchors directly in front of the Braga Rua do Souto camera (nearest
  span moved from 6.8 m to 20 m). Sampling is back to 12 m, so master anchors
  are restored, while the higher span caps, tighter span spacing, second strand
  and arches still add the extra decoration on top. The first stall candidate
  is now always tested instead of requiring `seed % 3 === 0`, so every Santos
  neighbourhood keeps at least one stall with the restored sampling phase.
- **Cameras and test.** Cameras now sit on narrow street centrelines facing
  along the street axis: Rua dos Remédios and Beco da Lapa in Alfama, Rua de O
  Comércio do Porto and Passeio das Fontaínhas in Porto, and Rua do Souto in
  Braga. `test/events/d2.js` pins the Braga São João span count against the
  master measurement (101 spans over the 3×3 sample, 34 in the centre tile)
  and verifies the camera sightline and street alignment. No browser run was
  performed.

## Enum requests

None.
