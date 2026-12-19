# W22 Audio

The audio plugin builds a procedural soundscape from visible tiles. Traffic follows weighted road length and falls back at night. Footsteps follow distance travelled, cadence, road materials, calçada sidewalks, and area or landcover materials. Church and chapel bells follow the simulation's local civil clock in the current Portuguese time zone. The coast uses sea and freshwater masks, harbours, piers, and the optional ocean service. Regional and seasonal rules shape birds, cicadas, crickets, and frogs. Food points within the shared Alfama/Mouraria and Bairro Alto style masks can emit an original Portuguese-guitar phrase after dark.

Samples and reverb impulses are synthesized at runtime. A dedicated module worker generates mono PCM and transfers it to the main thread. The mixer keeps up to 48 sample buffers and uses native Web Audio nodes for playback. Positioned sounds use HRTF with the camera as listener. The building occlusion ray tests prisms with holes and height limits, then reduces gain and applies a low-pass filter. The room mix fades between generated alley, plaza, and countryside impulse responses. Priority strikes and thunder duck the ambience bus. A compressor catches simultaneous peaks. The four quality presets cap live and releasing sources at 12, 18, 24, and 32 voices respectively.

## Run

```powershell
node --test test/audio/
node test/audio/benchmark.mjs
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open [the standalone preview](http://localhost:8080/audio/preview.html). The default scene is synthetic. Use [the Lisbon preview](http://localhost:8080/audio/preview.html?tiles=1) to load a 3×3 L0 neighbourhood around Alfama. Press **Start soundscape**, move with WASD or the arrow keys, sprint with Shift, or click the map to move the listener. The controls set heading, local time, weather, swell, quality, master volume, and mute. Each sound and each supported footstep surface has an audition button. Web Audio starts on a user gesture. The [self-test URL](http://localhost:8080/audio/preview.html?selftest=1) checks a native offline stereo mix, renders three map frames, and reports `SELFTEST OK` or the error in the browser console.

## Public API

```js
// client/audio/plugin.js
// Default plugin with id 'audio' and order 60.
plugin.init(ctx)                              // -> void, sets ctx.services.audio
plugin.onTileAdded(key, group, payload)        // -> void
plugin.onTileRemoved(key)                      // -> void
plugin.update(dt, ctx)                         // -> void
plugin.selftest()                              // -> Promise<{ok: true, frames, peak, stereoDifference}>
plugin.dispose()                               // -> void

// ctx.services.audio (Soundscape)
audio.setVolume(value)                         // -> void, volume in [0, 1]
audio.setMuted(muted)                          // -> void
audio.unlock()                                 // -> Promise<boolean>, call from a gesture if needed
audio.stats()                                  // -> {state, voices, limit, room, tiles, surface}
audio.volume                                   // number
audio.muted                                    // boolean
audio.state                                    // 'locked' or native AudioContext state
audio.audition(name, {surface, position, variant = 0, duration = 4, gain = 0.9} = {})
                                               // -> Promise<boolean>, position is optional {e, n, h}

// client/audio/build.js
build(tile, opts = {})                         // -> {data?: {cover, traffic, segments, areas, sources}}
```

`cover` holds a 32×32 acoustic mask where full-resolution landcover exists. `traffic` holds 8×8 weighted road lengths. `segments` is a packed `Float32Array` for nearby road surfaces, tram curvature, and waterways. `areas` store acoustic surfaces and polygon rings. `sources` store local `{x, y, z, kind, seed}` records. The engine passes this object through `payload.plugins.audio`. Sea-only payloads also use the engine's `sea` flag. L1 contributes coarse cover and main-road density. L2 and L3 coast and traffic are outside the audible tile radius.

## Integration requests

- W26's current loader, worker passthrough, origin, and volume and mute controls already match the plugin. No engine patch is required.
- W20's `services.life.getNearbyTrams(zone, e, n, radius)` and the `trambell` event drive actual trams. The audio plugin estimates curvature at the tram's location if the snapshot omits it. The event and snapshot share a bell cooldown. With no life service, the nearest baked track gets a periodic local pass-by.
- W12's `services.weather.getState()` supplies `rain`, `wind`, and `storm`. An optional `thunder` event with `detail: {zone?, e?, n?, h?, gain?}` places a transient at the reported strike. Otherwise the mixer schedules thunder from the storm level.
- W11's marine tile data includes tidal channels in the coastal mix. Audio estimates swell from the spatial variation of up to eight `services.ocean.sampleSurface(east, north)` samples and smooths that estimate in the mixer. The variance removes a uniform tide offset. A direct `getSwell(zone, e, n)` snapshot with height in metres and period in seconds takes precedence if exposed. Without either input the fallback is 1.65 m at 12 seconds.

## Validation

- Node v24.19.0 on Windows passed all 23 W22 tests. The combined serial audio, engine, ground, shared, and ocean rerun passed all 92 tests in 4.24 s. The first combined run missed the existing ground benchmark at 30.99 ms p95 against a 30 ms limit. Coverage includes real worker payload transfer, synthesis worker transfer, deterministic PCM, bell spectra and time zones, actual road and church data from Alfama, W20 event deduplication, W11 marine occupancy and swell sampling, occlusion, HRTF graph configuration, floating-origin rebasing, release, mute, and the 32-voice limit.
- The project server returned HTTP 200 for eight preview and module URLs, including both preview query modes. It served and decoded the real L0 tile `0/0/-171/-207`. The tile contained 439 roads, 644 buildings, and 103 acoustic sources.
- The benchmark used nine baked Alfama tiles with 3,454 roads, 4,639 building colliders, and 546 source records. Across those tiles, V8 serialized the audio payloads to 1,033,123 bytes including metadata and arrays. After 20 warm-ups, 200 audio builds took 1.471 ms median, 5.841 ms p95, and 16.848 ms maximum per tile. The room and environment query, including eight additional occlusion rays, took 0.311 ms median, 0.970 ms p95, and 3.869 ms maximum across 250 runs after 30 warm-ups.
- Procedural PCM generation took 0.990–31.164 ms median across the 17 sound types, with a 44.670 ms maximum across the measured samples. Each sound used two warm-ups and 15 measured runs. These are generation timings on Node. A browser normally performs that work off the game and audio threads.
- Native HRTF playback, listening quality, WebGL preview rendering, and native audio-thread CPU use still require a browser run. The test suite verifies the graph and voice cap with an API double and exercises the W11 sampler contract with the actual W11 wave equations.

## Limits and choices

- The game clock rings each hour with one to twelve main strikes. Peals follow the noon strikes daily and the 09:00 and 18:00 strikes on Sundays. This is a common schedule for the simulation. Each real parish can use a different clock, bell, and service schedule.
- OSM tiles collapse several kinds of food venue into `PT.POI_FOOD`. Eligible points therefore mark plausible emitters. They cannot establish whether a venue actually hosts fado or is open.
- Water distance has 16 m resolution from L0 and 64 m from L1. Leads across tile edges use nearest visible cells. Reverb follows building enclosure and plaza tags. It has no indoor material model.
- The procedural wildlife voices approximate timbre and call patterns by biome and season. They have no individual animal simulation or species recordings. Open-sea swell, footstep thickness, and occasional harbour calls use sound-design parameters. Footsteps use the player controller's ground height and inherit its bridge-deck physics limitation.

## Research

- Web Audio API, HRTF panning, convolver input, and native graph automation. [W3C Web Audio API](https://www.w3.org/TR/webaudio/)
- Measured church-bell modes and modal frequency relationships. [Thomas D. Rossing, Acoustics of Eastern and Western bells](https://www.jstage.jst.go.jp/article/ast1980/10/5/10_5_241/_article)
- Portuguese guitar paired steel courses, octave or unison voicing, and bright plucked attacks. [Conservatório de Música de Loulé](https://conservatoriodeloule.pt/en/our-educational-offer/instruments-and-singing/portuguese-guitar/)
- Fado harmonic vocabulary and the Lisbon neighbourhoods represented in the soundscape. The generator uses minor tonic and dominant seventh in an original eight-bar phrase. [NOVA research repository](https://run.unl.pt/server/api/core/bitstreams/03f241e4-2f53-473b-9a30-1882e06d0cf3/content#page=154), [Museu do Fado route](https://roteiro.museudofado.pt/index.php/en)
- Continuous cicada calls in the warm and dry regions of southern Portugal. [Universidade de Évora Virtual Biodiversity Museum](https://museubiodiversidade.uevora.pt/elenco-de-especies/biodiversidade-actual/animais/artropodes/insectos/cicada-barbara/)

## Enum requests

None.

## Wave 5

- Sound clocks use the civil time in each Portuguese zone. Real church and chapel footprints
  supply the emitters at L0 and L1. The clock marks each quarter, rings the Sunday 11:00 Mass
  peal and follows the daily 12:00 and 18:00 strikes with a grouped Angelus. Individual
  emitters get seeded timing offsets and sound travel delay. Distance attenuation reaches
  2.2 km where tiles are loaded. Terrain ridges and buildings muffle the signal, while a
  clear line over a valley retains the unfiltered chime.
- The W20 tram event and snapshot share a bell cooldown. Route 28E has its own synthesized
  double bell, and wheel squeal follows curvature sampled at the moving tram. The Bica,
  Glória and Lavra snapshots drive the cable loop. The Cacilhas ferry emits a horn from the
  live vessel pose once per nearby run. Harbour polygons supply rigging and coastal waters
  supply gull positions. The Baixa crowd is placed at local public-space anchors.
- Food points in Alfama, Mouraria and Bairro Alto can play a seeded Portuguese-guitar phrase
  between 21:00 and 01:00, with a permanent indoor low-pass and further attenuation through
  buildings. The Lisbon and Porto arraiais layer a crowd, original accordion tune and grill
  hiss from local anchors on the evenings of 12–13 June and 23–24 June, with the early-hours
  tail until 04:00. Sound fades by distance to each anchor.
- Surf uses reported significant wave height and period when the ocean service exposes
  them. Otherwise it derives swell from wind and storm intensity. Baked landcover and
  waterway geometry position forest wind, frogs, sheep, Azorean cattle and Madeiran levadas.
  Cicadas favour hot summer afternoons in the Alentejo and Algarve, and crickets follow the
  night mix. All sounds share the master volume, mute, reverb, priorities and quality limits.

### Interfaces

```js
audio.stats() // { state, voices, limit, activeVoices: Record<string, number>, room, tiles, surface }
oceanForAudio(service, player, sea?, weather?) // { amplitude, period }, metres and seconds
ferryForAudio(life, player) // { e, n, h, distance, speed, key } | undefined
bellTravel(distance, seed) // { delay, gain }, seconds and linear gain
terrainShadows(sampleGround, a, b) // boolean, a and b are { e, n, h }
festivalAt(player, civilTime) // { name, e, n, h, range, seed, distance } | undefined
accordionPhrase(variant = 0) // { duration, notes: { t, note, length, gain }[] }
```

The engine plugin and audition signatures above still apply. The private payload retains
its typed arrays and segment stride. Cover mask bits now include grazing, pine, eucalyptus,
wetland and probable rice. For waterway segments the ninth float marks a Madeiran levada.
L1 adds church and chapel records. L0 wins when both levels supply the same source.

### Run and verification

```powershell
node --test test/audio/
node test/audio/benchmark.mjs
node test/audio/scenes.mjs
node test/audio/native.mjs
```

The native runner starts an ephemeral loopback server backed by `data/tiles-v2` and uses
the mandatory isolated browser helper. An optional first argument selects a Chromium
executable. The existing audio preview accepts `?tiles=1` and `?selftest=1`. Its date and
time controls select the territory's local clock and its audition panel includes the new
voices. For manual serving use `node server/server.mjs --port 0 --tiles data/tiles-v2`.

Node 24.19.0 passed 29 audio tests. The serial audio, life, ocean, engine, ground and
shared run passed **130/130** in **6.65 s**, with no skips. Local HTTP returned 200 for the
two preview modes, profiling module, source module, synthesis worker, status and a national
L0 tile. The decoded tile contained 644 buildings and occupied 250,392 bytes. Nine real
Alfama tiles produced 1,033,123 serialized audio bytes. Builds took 0.848 ms p50 and
1.701 ms p95, and environment probes plus eight building rays took 0.278 ms p50 and
0.500 ms p95. PCM generation took 4.877 ms median for accordion, 7.540 ms for a church
strike and 39.415 ms for the crowd loop. The synthesis worker generates these samples.

Both scenario runs loaded the same 25 national L0 tiles per site and used High, a stationary
listener and 2,700 fixed steps over 45 seconds. The scheduler measurement uses a Web Audio
API double in Node and excludes the first second. The before readings used the original
audio modules against the same national tile fixtures. The scenarios used the baked-track
fallback for transport. The W20 event, live tram, funicular and Cacilhas paths were tested
separately.

| Scene, local civil time | Peak voices before → after | Mean voices before → after | Scheduler p95 before → after |
|---|---:|---:|---:|
| Praça Luís de Camões, 12 July 2026 at 21:59:55 | 14 → 15 | 7.02 → 8.02 | 0.216 → 0.196 ms |
| Alfama, 12 June 2026 at 21:59:55 | 19 → 22 | 9.27 → 12.27 | 0.191 → 0.232 ms |

Camões exercised wind, traffic, crowd, crickets, church bells, tram motor and curve squeal.
Alfama also exercised waves, frogs, Portuguese guitar, accordion and grill. Peak counts
include releasing voices and stayed under the 24-voice High cap.

Native audio-thread CPU, native HRTF output and listening validation remain pending.
Isolated Chromium startup failed at its mandatory WebGL2 check with Windows GPU process
error `0xC0000022`. The helper closed both browsers and removed the temporary profiles.
On a working host, the runner collects Chromium Web Audio render slices and reports
thread CPU time where the trace contains `tdur`, plus callback elapsed time separately.

### Choices and limits

- Parish ringing patterns and festival stage positions represent the simulation. A baked
  church has no individual service calendar or bell inventory. L1 can omit small chapels.
- Baked food points indicate plausible tascas. Fixed festa dates and authored emitter areas
  represent recurring events. Music and ambience use seeded procedural synthesis.
- Grass and cork-oak cover indicate possible grazing. Wetlands and low agricultural land
  in the Tagus, Sado and Mondego floodplains indicate probable frog habitat. The tile format
  lacks crop and herd identity. Madeira canal lines and watercourses named Levada supply the
  irrigation sound at L0.
- Fado and the festival can overlap in June. Source placement and frequency filtering
  keep the indoor Portuguese guitar distinct from the outdoor accordion.

### Research and provenance

- Portuguese bell calls and the Angelus tradition. [Museu da Memória Rural field study](https://museudamemoriarural.pt/revistamemoriarural/index.php/revista/article/download/120/82/#page=4)
- Tram, funicular and ferry identities use the W20 route catalogue backed by the local
  OSM extraction and the operators' route information. [Carris 28E](https://www.carris.pt/viaje/carreiras/28e/)
  · [Carris funicular fleet](https://www.carris.pt/descubra/frota/ascensores/)
  · [Transtejo Soflusa Cacilhas–Cais do Sodré](https://ttsl.pt/passageiros/horarios-de-ligacoes-fluviais/ligacao-cacilhas-cais-do-sodre/)
- Fado neighbourhoods and the Portuguese guitar tradition. [Museu do Fado route](https://roteiro.museudofado.pt/)
  · [Portuguese guitar course](https://museudofado.pt/index.php/curso-livre-de-guitarra-portuguesa)
- Festival nights and neighbourhoods, paired with local OSM place positions where available.
  [Visit Lisboa Santo António](https://www.visitlisboa.com/pt-pt/eventos/noite-de-santo-antonio-12-13-de-junho?date=2026-06-12)
  · [Ágora São João](https://www.agoraporto.pt/noticias/cinco-propostas-para-uma-noite-que-e-de-todos-e-de-cada-um)
- Grazing, rice districts and irrigation context. [Universidade de Évora montado](https://museu.uevora.pt/habitats/montados-de-quercus-spp-de-folha-perene/)
  · [Azores agricultural markets institute](https://portal.azores.gov.pt/en/web/iama/-/carne-dos-acores-igp)
  · [INIAV rice districts](https://www.iniav.pt/divulgacao-mobile/media/noticias-iniav/1383-lusosem-e-instituto-superior-de-agronomia-apresentam-livro-infestantes-de-arrozais-de-portugal-um-resultado-final-do-projecto-arroz)
  · [Visit Madeira levadas](https://www.visitmadeira.com/en/blog/ellie-green/the-best-off-the-beaten-path-levada-hikes-in-madeira/)
- Chromium's real-time render callback trace point. [Chromium source](https://chromium.googlesource.com/chromium/src/+/lkgr/third_party/blink/renderer/modules/webaudio/realtime_audio_destination_handler.cc)

### Integration requests

- W44 can expose `services.ocean.getSwell(zone, e, n) → { height, period }`, using
  local significant wave height in metres and the dominant period in seconds. Audio reads
  this optional service and already handles the weather fallback.
- W20 can formalize `services.life.getNearbyFerries(zone, e, n, radius)` with pose records
  `{ id, route, zone, e, n, h, speed }`. Audio also reads the current W20 transit snapshot.

### Enum requests

None.
