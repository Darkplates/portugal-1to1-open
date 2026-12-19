# W25 Characters

The characters plugin supplies the local player model, remote avatar replacements and
procedural hero NPCs. It uses no external models, textures or motion data. Near and mid
models use one indexed, vertex-coloured SkinnedMesh with an 18-bone rig. The far model is
a two-triangle sprite with a four-angle impostor rasterized from the same appearance.
The shared skinned material uses scene lighting, W11 atmosphere and weather when available,
and W13 cascaded shadows when available.

The creator supports height, body build and feminine-to-masculine proportions, adult age,
six face shapes, eight skin tones and eight hair styles and colours. Five everyday outfits
combine shirts, T-shirts, jackets, a dress, trousers, shorts and shoes. The six contextual
outfits are tourist, hi-vis worker, tram driver, fishmonger, lifeguard and generic police
without insignia. The role looks are stylized interpretations.

Movement blends idle, walk, run, sprint, and turn-in-place by speed and heading. The rig
also supports jumping, falling, landing, sitting, head look-at, wave and point emotes.
The analytic two-link leg solve adjusts each foot to a short downward ray and tilts the
sole to the contact normal. The plugin indexes rendered L0 road ribbons and tread tops
in 8 m bins, and intersects the terrain heightfield through the engine sampler. It uses
zone coordinates for the ground probe, including across tile edges and origin rebases.

The default cast has four actors. Two greet near Praça Luís de Camões, one stands by
Mercado da Ribeira, and one stands at Praia de Carcavelos. Anchors are derived from local
OSM areas and points. The cast waits for dry, unobstructed ground and releases regional
actors as the player leaves their range. The bulk pedestrian population remains with W20.

## Run

```powershell
node --test test/characters/
node server/server.mjs --port 8080 --tiles data/tiles-lisbon-flat
```

Open `http://localhost:8080/characters/preview.html`. Use the sliders or the preset seed
and select flat paving, a ramp or stairs. Drag to orbit and scroll to zoom. Change
movement or LOD, try Jump, Wave and Point, and toggle foot IK and head tracking.
The preview loads no baked data by default. `?tiles=1` adds a surface using the Lisbon
bake, and `?selftest=1` exercises the three LODs on all synthetic surfaces, checks that
the character drew, and reports `SELFTEST OK` or details in the browser console.
The local server and the project's pinned Three.js r170 import map are sufficient.

In the game, **V** toggles the shoulder camera. **B** opens the creator and shows the
character while editing. **G** waves and **H** points. Changes persist under the
`portugal.characters.appearance` localStorage key when available.

## Public API

```js
// appearance.js — environment-neutral, suitable for server-side validation
normalizeAppearance(value = {}) // Appearance
seededAppearance(seed = 25, outfitIndex) // Appearance
encodeAppearance(value) // string, canonical ten-character p1 code
decodeAppearance(code) // Appearance | null
appearanceForPlayer(id, code) // Appearance, deterministic ID fallback when absent or invalid
APPEARANCE_CODE_LENGTH // 10
SKIN, HAIR, HAIRSTYLES, FACE_SHAPES, OUTFITS // frozen tables
// Appearance = { seed, height, build, age, frame, face, skin, hair, hairColor, outfit }
// height: 145–208 cm; age: 0–31 (18 + 2 * age years); build: 0–31; frame: 0–15

// geometry.js
buildHumanoid(appearance, lod = 'near')
// { bones: [{name, parent, position:[x,y,z]}], positions: Float32Array,
//   colors: Float32Array, indices: Uint16Array, skinIndex: Uint16Array, skinWeight: Float32Array }

// model.js
createCharacterMaterial(THREE) // THREE.MeshStandardMaterial
selectLod(distance, quality = 'high', previous) // 'near' | 'mid' | 'far'
new Character(THREE, appearance, material) // .object, .appearance, .height, .lod, .animation
character.update(dt, input = {}, view = {}) // void; root uses local Three.js metres
// input: { speed?, turn?, grounded?, verticalSpeed?, sit?, look?: [x, y, z] }
// view: { quality?, distance?, lod?, camera?: Vector3, probe?: (x,z,feet)=>hit|null, allowBuild?: lod=>boolean }
character.setAppearance(value) // boolean, whether the model changed
character.emote(name) // boolean; 'wave' | 'point'
character.dispose() // void

// plugin.js — default wave-2 plugin id 'characters', order 55
createCharactersService(ctx) // also available from ctx.services.characters after init
service.appearanceCode // read-only string
service.local // Character
service.thirdPerson // read-only boolean
service.setAppearance(value) // accepts an Appearance or code; returns whether it was accepted
service.setThirdPerson(enabled) // boolean
service.openCreator() // void
service.placeCamera() // boolean, camera was overridden successfully
service.createRemote(id, code) // Actor
service.createNpc(appearance) // Actor; takes an Appearance or code
service.addTile(key, payload) // void
service.removeTile(key) // void
service.update(dt) // void, called by the plugin once per fixed update
service.dispose() // void
// Actor = { object, height, setPose(pose), setAppearance(value), emote(name), dispose() }
// Pose = { zone, e, n, h, yaw, mode, speed?, pitch?, grounded?, verticalSpeed?, sit? }
```

The service attaches actors to the scene and owns their resources. Supply fresh
interpolated poses in projected metres and radians, then let the plugin update them.
For NPCs, pass `seededAppearance(seed, outfitIndex)`. A missing pose hides an actor.
`setAppearance` on a remote actor accepts the wire code and falls back to its ID-based
preset if the code is missing or invalid. Remote resources are materialized in bounded
per-step batches, with separate allowances for impostors and skinned meshes.

| Quality | Near / mid nominal range | Near / mid pose updates | Feet IK | Near shadow |
|---|---:|---:|---:|---:|
| Low | 8 / 27 m | 30 / 10 Hz | 9 m within near LOD | Off |
| Medium | 16 / 48 m | 40 / 15 Hz | 15 m | 10 m |
| High | 27 / 78 m | 60 / 20 Hz | 22 m | 18 m |
| Ultra | 42 / 120 m | 90 / 30 Hz | 38 m | 35 m |

The near and mid distances have transition hysteresis. Pose updates are upper targets
and remain bounded by the engine's update rate. Each impostor holds one 32 KiB RGBA
atlas, with transparent padding. Mid models keep the same bone layout and skip ground
probes. Only the active render representation is retained.

## Integration requests

**W09 server.** Accept an optional `appearance` string in `{type:'hello', name, appearance}`.
Use `decodeAppearance` above, or equivalent validation of the version and reserved enum
values. Ignore an absent or invalid appearance while accepting the existing hello.
Store valid codes on the player roster and include them in `welcome.players[]` and
`join`; keep the 10 Hz snapshots unchanged. Existing clients can ignore the extra
roster property. The code encodes 48 bits as eight base64url characters following
`p1`. Its packed fields, from high to low, are seed 12, height minus 145 in 6,
build 5, age 5, frame 4, face 3, skin 3, hair 3, hair colour 3 and outfit 4 bits.

**W07/W26 client.** The current W26 integration injects `getCharacters`, creates a
character instead of displaying the remote capsule, gives it an interpolated pose
before the plugin update, and disposes it when the remote leaves. Keep the existing
capsule fallback and extend `client/engine/multiplayer.js` as follows:

1. In the socket's open handler, send
   `{type:'hello', name:this.name, appearance:this.getCharacters()?.appearanceCode}`.
2. Keep the optional appearance by player ID alongside names. Fill it from
   `welcome.players[]` and `join`; clear it on `leave` and socket close.
3. Pass the roster code to `characters.createRemote(id, code)` and pass later roster
   information to `avatar.actor?.setAppearance(code)`. The plugin attaches the
   actor; the multiplayer client continues owning the overlay label.
4. List V, B, G and H in the control help. For gameplay jump, pass authoritative
   `grounded` and `verticalSpeed` to the actors when the player controller supports
   them. The animation consumes those values without owning character physics.

The local character updates immediately from the creator. The proposed hello-only
transport makes a modified appearance visible to peers on the next connection.
W25 leaves server and engine files in their owners' folders.

## Verification

- Node v24.19.0 on Windows. All 14 W25 tests passed. The suite covers all 4,096 preset seeds, 88 outfit/hair
  variants at both skinned LODs, animation state changes, constrained head and leg IK,
  raster silhouettes, camera clearance, the cast, actor lifecycles and bounded crowd
  initialization. Maximum measured geometry was **5,548 near** and **2,274 mid**
  triangles. The full near budget is 8,000 triangles.
- The decoded flat Lisbon start tile produced **2,628 road contacts** from 10,609
  downward rays over **2,339 occupied bins**. A W09 loopback smoke test returned HTTP 200
  for both preview routes, their checked JavaScript and CSS, and the Lisbon tile.
  The HTTP-decoded tile was 237,764 bytes, with 759 buildings and 16,641 terrain samples.
- All W25 JavaScript modules passed `node --check`. W25, engine, server, ground and
  shared passed 86 of 86 tests in 10.192 s with `--test-concurrency=1`. A first concurrent
  run exceeded the existing W06 ground p95 threshold at 30.80 ms. The serial rerun passed
  the same W06 check.

### CPU measurements

Windows, Node v24.19.0, AMD Ryzen 7 7800X3D. Geometry and atlas samples cycle through all
11 outfits with ponytail and maximum age. Geometry and atlas results use 30 warm-up runs
and 100 samples. Road cases use 15 warm-up runs and 50 samples. The service test warmed
up the real runtime using a Three.js scene-graph test double, then timed 180 frames with
a local actor and 200 remote poses: 8 near, 24 mid and 168 far.

| Operation | p50 (ms) | p95 (ms) | Maximum (ms) |
|---|---:|---:|---:|
| Near geometry buffers | 1.668 | 5.563 | 11.846 |
| Mid geometry buffers | 0.644 | 2.461 | 21.510 |
| Four-angle far raster, from prebuilt mid buffers | 1.286 | 3.183 | 8.562 |
| Index the real Lisbon road meshes | 4.784 | 11.461 | 16.278 |
| 10,609 vertical rays against the existing index | 1.553 | 2.257 | 2.819 |
| Warm service update including 200 pose writes | 0.688 | 1.833 | 7.217 |

Timing excludes the production renderer, shader compilation, GPU upload, skinned draw
cost and the first-frame crowd allocation. The browser self-test and 1440p frame-rate
target still need a browser/GPU run. Costume overlap at extreme poses, grade separation
on complex crossings, stair collision physics, and emote replication are outside the
headless verification. Deep or discontinuous stair jumps still require player physics
and authoritative elevation. The far sprite represents four static directions with
body-height motion, and the supplied heroes are a small fixed cast.

## References

- [Three.js r170 SkinnedMesh and bind modes](https://github.com/mrdoob/three.js/blob/r170/src/objects/SkinnedMesh.js)
- [Three.js r170 Raycaster](https://github.com/mrdoob/three.js/blob/r170/src/core/Raycaster.js)
- [Three.js r170 sprite shader](https://github.com/mrdoob/three.js/blob/r170/src/renderers/shaders/ShaderLib/sprite.glsl.js)
- [Khronos Vulkan Documentation Project, procedural animation and IK](https://github.khronos.org/Vulkan-Site/tutorial/latest/Advanced_glTF/Procedural_Animation_IK/01_introduction.html)
- [Museu da Carris, collection note on tram uniforms](https://museu.carris.pt/wp-content/uploads/2021/03/Newsletter-number-15_December-of-2020.pdf)
- [Instituto de Socorros a Náufragos, uniform colour and garment reference](https://www.amn.pt/ISN/Documents/25_Manual_Procedimentos_homologa%C3%A7%C3%A3o_lojas_material_equipamentos.pdf)
- [Diário da República, waterproof fish-stall apron example](https://files.dre.pt/gratuitos/2s/2016/01/2S002A0000S00.pdf#page=100)
- [ModaLisboa na Avenida, contemporary Lisbon styling reference](https://modalisboa.pt/en/modalisboa-base/modalisboa-na-avenida/)
- Local OpenStreetMap features and place indexes supplied with Portugal 1:1, © OpenStreetMap contributors (ODbL).

## Enum requests

None.

## Wave 5

The characters plugin stages eight animated street scenes. A winter chestnut
vendor turns toward a smoking cart. A news vendor handles folded papers beside
a kiosk. The Ribeira varina stands at a basket of fish. Four seated players
play Sueca in Monsaraz. Fishers mend nets in five harbours. A seated shoeshine
works at Rossio, a guitarist plays at Santa Luzia, and two people sit at an
esplanada. The cast also includes caped students in Coimbra and Porto and a
woman in layered skirts at Nazaré. These are fictional encounters. [Research
and data attribution](RESEARCH.md).

Seventeen surveyed anchors cover the named locations. The existing ranked
place endpoint reads the bake's `places.json` and supplies nearby squares,
villages and landmarks. L0 worker points supply café, kiosk, bench, village
and transit stop candidates. A single projected query window is retained,
with abort on window replacement and a bounded retry delay. Placement uses
stable feature-derived seeds and verifies dry terrain, footprint clearance
and height differences for the cast and the main prop. Authored sites
outrank inferred sites. Places or points absent from older bakes simply
reduce the number of inferred encounters.

City commuters, visitors, interior villagers, university students and fishing
communities draw from weighted looks. The weights respond to civil time,
season, campus/landmark/beach/harbour proximity and shared wind and wetness.
Tourist opportunities increase near landmarks in summer. Academic costumes
appear on weekdays in an approximate recurring term window. Island rain
layers account for Madeira and Azores separately. Weather and civil-clock
windows also gate appropriate street scenes.

New scene-local fields `wardrobe` and `handheld` are optional. The canonical
ten-character W29 appearance string still round-trips the original fields
and sends the original outfit as the fallback. The original cast remains
available. New encounters are capped at 6, 10, 16 and 24 people across low,
medium, high and ultra. They use the existing full and reduced skinned rigs,
then two-triangle four-view impostors. Seated encounters bake a seated
silhouette for the far representation. Props use one indexed mesh per
encounter, with one additional draw for the 12-particle chestnut plume.
Props and characters release their render resources when they leave their
respective distance envelopes.

### Interfaces

```js
// appearance.js
WARDROBES // frozen lookup keyed by scene-local wardrobe id
normalizeAppearance(value = {}) // Appearance & { wardrobe?: string, handheld?: string }
encodeAppearance(value) // original p1 string, with the original outfit field
decodeAppearance(code) // Appearance | null, same as W29

// population.js
populationClock(date, zone) // { month, day, hour, weekday }, civil time, weekday 0 = Sunday
inAcademicTerm(clock) // boolean
appearanceWeights(context = {}) // Record<string, number>, relative weights
appearanceForLook(seed, look) // extended Appearance
regionalAppearance(seed, context) // extended Appearance, deterministic weighted selection
// Context includes zone, metro ('lisbon' | 'porto'), landmark, campus, beach,
// harbour, interior, wetness, wind (m/s), date or clock.

// build.js, worker-safe
build(tile) // { data?: { points: [{ id, kind, e, n, dir }] } }
// Point kind is 'cafe' | 'newspaper' | 'stop' | 'village' | 'bench'.
// The engine exposes this as payload.plugins.characters. e/n are in zone metres.

// plugin.js, ctx.services.characters
service.appearanceAt(seed, { zone, e, n }) // extended Appearance for scene use
service.populationStats() // { encounters, actors, draws, triangles, bufferBytes,
                          //   tilePoints, placeEntries, near, mid, far }
// Actor poses additionally accept activity, activityTime (seconds) and activitySeed.
// Actor and Character expose renderCost: { lod, triangles, bufferBytes }.
```

### Run and verification

```powershell
node --test test/characters/
node --test --test-concurrency=1 test/characters/ test/engine/ test/server/ test/life/
node client/characters/benchmark.mjs
node server/server.mjs --port 8081 --tiles data/tiles-v2
```

`/characters/preview.html` includes the Street scene selector. With
`?selftest=1`, it exercises the existing surface and LOD cases, draws each
new scene, checks for shader errors and switches each scene to impostors.
Launch browser validation through the project's isolated QA helper.

- Node v24.19.0 on Windows passed **25 character tests** and **95 tests**
  across characters, engine, server and life. The character tests tested
  weighted appearance, the p1 fallback, role motions, seated silhouettes,
  placement and teardown. **17/17** surveyed anchors settled against the
  national bake's terrain and footprint collision. The variant sweep
  measured a maximum of **5,272 near** and **2,158 mid** triangles across the
  sampled Wave 5 wardrobe configurations. Existing W25 maxima stayed at
  5,548 and 2,274 triangles in its sweep.
- A free-port loopback server returned HTTP 200 for the preview and its
  checked assets. The scoped place request returned **155** rows including
  Santa Luzia. The production worker extension read **68** contextual points
  from the national Camões tile and retained them through structured cloning.
  All owned JavaScript passed `node --check`.
- Both Edge and Chrome used `tools/qa/browser.mjs`, with temporary profiles.
  Windows denied GPU process creation with **0xC0000022** before WebGL2
  validation completed. The helper reported successful profile cleanup on
  both attempts. Browser render, GPU shader validation and frame rate remain
  unverified.

### CPU and memory measurements

The before/after benchmark loads the original character service from
`bd6de69` and the Wave 5 service against the same national L0 tiles, ground
and place index. It uses **4 December 2026, 14:00 civil time**, **High**,
180 warm-up steps and 720 measured fixed steps per variant. Counts are from
the settled scene. The Three.js test double exercises JavaScript geometry,
pose updates and lifecycle without GPU submission.

| Place | W25 / W46 total character models | Update p50 / p95 before (ms) | Update p50 / p95 after (ms) | W46 model + prop draws | W46 triangles | W46 render buffers (bytes) |
|---|---:|---:|---:|---:|---:|---:|
| Praça Luís de Camões | 2 / 4 | 0.0281 / 0.0696 | 0.0366 / 0.1575 | 4 | 6,778 | 268,632 |
| Rossio, near Café Nicola | 0 / 6 | 0.0007 / 0.0012 | 0.0261 / 0.1675 | 8 | 12,434 | 516,536 |
| Miradouro de Santa Luzia | 0 / 8 | 0.0007 / 0.0007 | 0.0796 / 0.2526 | 11 | 20,274 | 870,736 |
| Largo do Castelo, Monsaraz | 0 / 7 | 0.0004 / 0.0005 | 0.0573 / 0.1195 | 8 | 20,758 | 874,168 |

Across those four views the scheduler held 5–597 tile points and 14–296
place records. Buffer totals cover typed vertex attributes, indices and
impostor atlases. They exclude JavaScript object overhead, skeleton matrices
and GPU copies. Draw counts cover render representations and smoke points
before frustum culling and exclude shadow passes.

Representative per-person geometry is measured below, using 20 warm-ups
and 100 cold representation builds per role and LOD. Each entry is
triangles / buffer bytes / build p50 in milliseconds. One far actor is two
triangles and 32,768 bytes in every case. The prop cost is shared by the
whole encounter and is incurred only within the prop range.

| Role | Near | Mid | Far p50 (ms) | Props triangles / bytes |
|---|---:|---:|---:|---:|
| Chestnut vendor | 4,560 / 172,560 / 0.773 | 1,806 / 68,976 / 0.339 | 1.061 | 364 / 25,488 |
| Newspaper vendor | 4,650 / 176,460 / 0.790 | 1,932 / 74,412 / 0.337 | 1.144 | 120 / 9,360 |
| Varina | 4,512 / 170,952 / 0.767 | 1,858 / 71,208 / 0.342 | 1.180 | 276 / 19,800 |
| Sueca player | 4,600 / 174,480 / 0.796 | 1,846 / 70,896 / 0.333 | 1.073 | 548 / 41,736 |
| Fisher | 4,652 / 175,752 / 0.813 | 1,922 / 73,992 / 0.356 | 1.186 | 456 / 34,704 |
| Shoeshine | 4,620 / 175,680 / 0.793 | 1,854 / 71,664 / 0.346 | 1.176 | 112 / 8,448 |
| Guitarist | 4,628 / 175,248 / 0.925 | 1,910 / 73,200 / 0.378 | 1.249 | 24 / 1,872 |
| Café patron | 4,674 / 177,084 / 0.828 | 1,956 / 75,036 / 0.636 | 1.718 | 472 / 34,368 |

### Limits

Schedules and appearance weights are representative. The game has no source
for business opening times, port shifts or annual university calendars.
Proximity and collision use the baked surfaces and may omit an encounter
whose valid standing area is smaller than the terrain grid. Role-specific hand
gestures are procedural and can miss the exact edge of a prop at body-size
extremes. Distant figures hold static four-view silhouettes. The guitarist
has animation and a visible instrument. Live instrument audio belongs to the
audio module.

### Integration requests

- **Life.** In this checkout `client/life/plugin.js:updateModels` passes a
  walker seed directly to its instanced pedestrian models and has no
  appearance callback. To extend the bulk pedestrians, query
  `ctx.services.characters?.appearanceAt(person.seed, {zone: player.zone,
  e: at.e, n: at.n})` when assigning a look. Cache the result at spawn and
  refresh on a civil-time or context boundary. Map the original outfit and
  optional wardrobe into bounded instanced silhouette and palette batches.
  Keep the existing seeded style when the service is absent. The W46 cast
  runs independently in the current game.

### Enum requests

None.

## Wave 25 (W155)

The character worker now derives local shopping routes from baked retail and food
points. The planner samples mapped pedestrian streets and tagged sidewalks of
commercial cross streets. It also checks paved plaza polygons and their holes.
There are no street-name rules. The two sides of each pedestrian corridor leave
the centre available for walking and terrace furniture. Quiet residential roads
without commerce receive no supplemental walkers.

The existing cast sites drive individual street scenes and route locations have
no bearing on where those actors appear. Bulk pedestrians come from Life. At the six
survey poses, the unmodified Life graph reached 962 walkers at 11:00 and 1,244 at
16:00 across the loaded catchment. Its bounded random lane search spreads them over
thousands of routes. Braga yielded zero at both times despite 12 walkable graph
edges from the four nearby roads. Santa Catarina had three edges and 44 commercial
points within 50 m. The Conceição camera had 61 nearby graph edges and 21 points.
The CPU replay found some occupants in the Lisbon and Porto strips, so the survey's
empty view is a framing and distribution problem as well as a population problem.

`shoppingActivity(clock)` takes the civil clock from `populationClock(date, zone)`.
The busiest pedestrian lanes target up to 16 supplemental occupants per 100 m per
side at peak. Tagged commercial sidewalks reach up to 11.5 per side. The local
cap is 20, 44, 84 or 132 at low, medium, high or ultra. These are game occupancy
targets. Comparable observed pedestrian counts per 100 m were unavailable.
Municipal references establish shopping intensity and street use in the
[Baixa](https://informacao.lisboa.pt/fileadmin/portal/temas/urbanismo/planos_pormenor/baixa_pombalina/pecas_escritas/relatorio_anexos/pp_baixa_pombalina_relatorio_05_relatorio_setorial_carac_espaco_publico.pdf#page=40),
[Santa Catarina](https://backoffice.visitporto.travel/pt-PT/percurso-das-lojas-historicas-do-porto)
and [Rua do Souto](https://www.cm-braga.pt/pt/1201/conhecer/historia-e-patrimonio/patrimonio-cultural/patrimonio-edificado/item/item-1-604).
Positions and names are from OpenStreetMap contributors, ODbL.

### Interfaces

```js
build(tile) // {} | { data: { points, shopping } }
// shopping: [{ seed, style, x, y, length, density, trace: Float32Array }]
// trace stores [tile-local east, tile-local north, absolute height, station] per vertex.
shoppingActivity({ hour, weekday }) // activity between 0 and 1
service.shoppingStats() // { draws, triangles, instances } for the shopping walkers
```

Shopping walkers reuse the instanced Life near and far pedestrian meshes and the
regional wardrobe palette. They add at most two draws. The existing individual
cast continues to use its skinned meshes and sprite impostors. The supplemental
walkers reverse at short route boundaries. They do not participate in the
Life graph's crowd avoidance.

### Verification

```powershell
node --test --test-concurrency=1 test/characters/shopping.test.js test/decor/shopping.test.js test/buildings/wave23.test.js test/landmarks-sul/index.js
node client/characters/measure-shopping.mjs e0e3741
node --test --test-concurrency=1 'test/**/*.{js,mjs,cjs,ts,mts,cts}' client/landmarks/lisboa/wave7-registry.test.mjs client/landmarks/sul/wave7.test.js
```

The harness loads nine real v8 L0 tiles per pose and advances 60 seconds at 12 Hz.
Each occupancy is from a 100 m by 14 m strip aligned to the survey camera. It
includes walkers within 3 m in elevation of the street and on either side of
the camera. Date is Monday, 22 June 2026. Quality is High.
The synthetic 100 m Baixa fixture rendered 18, 25 and 1 supplemental walkers
at 11:00, 16:00 and 03:00. The quiet residential control rendered zero at
all three times.

| Survey pose | 11:00 before → after | 16:00 before → after | 03:00 before → after |
|---|---:|---:|---:|
| Rua da Conceição | 4 → 14 | 4 → 19 | 1 → 1 |
| Rua de Santa Catarina | 5 → 24 | 4 → 27 | 0 → 2 |
| Rua do Souto | 0 → 21 | 0 → 28 | 0 → 0 |
| Praça do Bocage | 3 → 6 | 8 → 13 | 0 → 0 |
| Cais da Ribeira | 6 → 30 | 4 → 31 | 1 → 3 |
| Portas da Cidade | 6 → 6 | 17 → 17 | 0 → 0 |
| Rua Augusta towards the arch | 3 → 26 | 3 → 31 | 0 → 0 |

The CPU harness uses the existing Life Three.js double and a view wedge for
pedestrian and road-traffic submission. p95 measures the last 360 updates, with the
same underlying Life state for both readings. Decor draw counts and triangles
are the potential submissions in its 180 m tile window, before fine culling.

| High, 16:00 | Life draws | Life triangles | Life update p95 (ms) | Decor draws | Decor triangles |
|---|---:|---:|---:|---:|---:|
| Rua Augusta towards the arch | 8 → 9 | 131,784 → 142,152 | 2.175 → 2.247 | 26 → 24 | 119,986 → 119,993 |
| Rua de Santa Catarina | 7 → 9 | 158,796 → 166,428 | 2.571 → 2.637 | 26 → 26 | 119,967 → 119,972 |

These are CPU update times and headless mesh submissions. GPU frame times,
on-screen signage legibility and rendered appearance await the isolated browser
run in the architect's environment. The seven checked camera definitions are in
[`wave25-W155.json`](../../tools/qa/cameras/wave25-W155.json).

The serial suite recorded 2,108 passes, 2 skips and 3 failures in 473.9 s.
The failures were the Ribeira and Cais do Sodré Ground budget subtests and
their parent. Both subtests reached 31.17 ms CPU batch p95 against 30 ms.
An isolated run passed all six checks. Ribeira measured 28.67 ms and
Cais do Sodré measured 26.00 ms using the same metric.
The original unscoped invocation spent over eight minutes in discovery.
The command above scopes discovery to the repository test tree and the two
colocated landmark tests. The targeted character, decor, arcade and bridge
regressions passed.

### Integration requests

The generic bridge builder needs to consume the shared grade profile for
fallback meshes and can use it for the independently observed Santa Clara
approach discontinuity. See [landmark notes](../landmarks/NOTES.md#wave-25-w155).

### Enum requests

None.

## Wave 26 (W157)

The W155 shopping population uses the shared Life humanoids, distance fades
and distance-driven gait. Its three instanced batches are each allocated for
the existing Ultra cap. The regional appearance callback still supplies the
shopping palette and now supplies the hairstyle index for the crowd mesh.
See [Life's Wave 26 notes](../life/NOTES.md#wave-26-w157) for measurements,
tests and camera poses. The encounter actors still use their skinned meshes.

### Integration requests

None.

### Enum requests

None.

## Wave 29 (W186)

Outdoor café occupancy starts thinning at 21:00. Each mapped food point gets
a stable closing time in the W185 window of 23:00–01:00 civil time, with the
same 14.4-minute transition width. A venue's schedule comes from its OSM ID;
the facade still uses its own bay seed. Occupancy is sparse by 00:30. Wet
surfaces and active rain clear the outdoor cafe and bar groups.

Standing groups of two to four people can gather between 21:30 and 02:00
when four distinct mapped food points fall within 60 m. Friday and Saturday
have more candidate groups, larger groups and a higher concurrent cap. The
evening weekday continues after midnight. For example, 00:10 on Sunday uses
Saturday's turnout. The placement shares Decor's road and exposed-wall
index and checks for dry, unobstructed ground and room outside mapped traffic
lanes. A venue with no usable frontage can still contribute to the cluster.

Evening café guests and standing groups use Shopping's existing instanced
near, mid and far character batches. The same draw carries the held cup and,
where applicable, the chair and café table from the procedural scene props.
Only a batch that contains guests includes these vertices in its draw range.
The daytime café actors continue using the daytime encounter path.

### Interfaces

```js
venueCloses(id) // decimal civil hour, with 24–25 denoting the next morning
venueActivity(id, hour) // number in [0, 1], given civil time in [0, 24)
outdoorDiningWeather(ctx) // boolean, from weather service and uWetness
build(tile) // existing characters point/shopping data with optional data.venues
// venues: [{ id, e, n, front?: { e, n, yaw, night } }], zone metres and radians
encounterDefinition(role) // scene definition, including 'night'
settleEncounter(world, site, count?) // { center, cast, platform } | null
createEncounters(ctx, spawn, createProps?, spawnCrowd?) // encounter scheduler
// spawnCrowd(appearance, seed, mode) returns { setPose, setAppearance, dispose }
// mode 1 carries a drink, 2 adds a chair, and 3 adds the shared table
```

### Verification

```powershell
node --test --test-concurrency=1 test/characters/ test/life/ test/characters/shopping.test.js test/characters/venue-encounters.test.js 'test/life/*.test.js'
node client/characters/measure-venue-crowd.mjs 4751682 data/tiles-v8
```

The tests cover a mapped café at 22:30 and 01:30, a four-point cluster and
an isolated venue, Saturday versus Tuesday, Saturday after midnight, active
rain, residual wetness, tile removal, and batched accessory submission.
All 61 targeted tests pass. The four camera definitions pass the complete QA
schema. A production-worker transfer check on the Atalaia tile preserved all
276 food IDs with each of the v5, v6, v7 and v8 bakes. The venue shader hook
compiled and linked in 66 ms on native ANGLE/D3D11 (RTX 5080) with a minimal
standard-material scaffold. The check covers the shader source, with full
Three.js frame composition reserved for the integrated capture.

The paired Node replay runs on nine v8 L0 tiles per camera at High quality,
with a fixed local clock, clear weather, a 67° vertical FOV and a 16:9
frustum. It draws through a Three.js test double with traffic and transit
disabled. The comparison loads `4751682` with `git show`, warms both variants
for 1,800 updates at 60 Hz and times 24 alternating pairs of 480 updates.
Wall and thread-CPU values represent milliseconds per update, summarized
across the batches and measured under current machine load. The timed work
covers encounter scheduling, walker simulation, and crowd instance writes.

| Rua da Atalaia, Saturday 22:30 | Baseline p50 / p95 (ms) | W186 p50 / p95 (ms) | Median paired ratio |
|---|---:|---:|---:|
| Wall time | 0.23300 / 0.26608 | 0.26595 / 0.30103 | 1.121× |
| Thread CPU | 0.22917 / 0.26042 | 0.26042 / 0.29375 | 1.120× |

| Camera | Seated guests, total / in frustum | Standing guests, total / in frustum | Life walkers before → after |
|---|---:|---:|---:|
| Rua da Atalaia, Saturday 22:30 | 8 / 6 | 8 / 4 | 368 → 368 |
| Rua da Atalaia, Tuesday 22:30 | 8 / 6 | 4 / 0 | 368 → 368 |
| Rua das Flores, Saturday 23:00 | 8 / 4 | 6 / 6 | 281 → 281 |
| Rua Augusta, Saturday 15:00 | 0 / 0 | 0 / 0 | 1,204 → 1,204 |

The baseline had zero evening guests in these views. Sampling the Saturday
Atalaia frame counted 3 → 4 active crowd draws and 25,756 → 38,436 submitted
triangles. The added submission activates the existing near batch. Shopping
still has a three-batch ceiling and the individual encounter renderer submits
zero additional meshes for the guests. The Rua Augusta control retains five
crowd draws, 62,008 triangles and 24 Life walkers within 80 m of the camera.

The full serial source suite ran 163 entry files in 613.282 s. It reported
2,128 passes, two skips for unavailable raw Copernicus TIFFs and five failure
entries. All failures are in the Ground waterfront timing group: Ribeira
36.50 ms, Ribeira das Naus 31.33 ms, Cais do Sodré 36.33 ms, Aveiro 36.50 ms
and their parent test. The limit is 30 ms CPU batch p95 per build. The dense
L0 Ground benchmark reported 23.25 ms CPU batch p95. The test selection was
`rg -l 'node:test' test client pipeline shared tools -g '*.js' -g '*.mjs' -g '*.cjs'`
and `test/buildings/benchmark.mjs`, using `node --test --test-concurrency=1`.
The isolated waterfront group reproduced the four failures at 33.83,
31.33, 34.00 and 33.83 ms respectively, with Gaia passing at 18.33 ms.

### Integration requests

- Share W185's food closing bounds between the facade shader and
  `venue-hours.js`. Its GLSL-only bounds currently have named copies here.
  An eventual real timetable or venue-to-bay binding should drive both.
- Replay [the four reference poses](../../tools/qa/cameras/wave30-W186.json)
  through the isolated QA capture tool at High with v8. Check the raised
  cups, seated poses, placement beside existing Decor furniture, and full
  nighttime material and lighting. The sandbox run covers placement and
  submissions in Node. Browser appearance and GPU timings await capture.

### Enum requests

None.

## Wave 30 (W198)

Shopping uses Life's per-frame rain response when available and samples the
same weather service in standalone hosts. A seeded subset of its original
slots remains active, keeping each shopper's lane spacing and identity.
Its walking clock integrates the current pace for continuous movement through
weather changes. The shopping and venue batches share the Life
hood, umbrella and posture shader. Venue geometry still draws the original
accessory range for seated or standing guests.

Outdoor café and nighttime venue occupancy follow the existing rain and
wetness gate. Benches and other outdoor leisure encounters also clear while
rain is active or surface wetness is at least 0.35. When rain is at least
0.20, nearby rendered bus shelters can host two standing passengers
between 07:00 and 23:00. The encounter derives its location, cover orientation
and floor height from the streamed `bus-shelter` instance matrix, checks
ground and collision, and stays within the normal actor caps. Bus shelters
are the supported cover type. At this rain threshold, ordinary commuter
stop candidates are suppressed, including on tiles without shelter
instances. The commuter schedule already has no noon attendance at Rossio.

```js
ShoppingCrowd#update(dt) // advances the pace-weighted walking clock; same call signature
createEncounters(ctx, spawn, createProps?, spawnCrowd?) // same call signature
// addTile(key, payload) may use existing payload.instances bus-shelter matrices.
```

The resume replay uses the real ordered Characters plugin after Life, with
the same weather service snapshot and `uWetness` published before both plugin
hooks. At the December Rossio pose, shopping and venue guests contribute
zero instances within 69 m in either preset. The archive's visible café
cast falls from two in clear weather to zero in the front. Shelters create
independent standing actors from the rendered stop instances. They do not
take Life or shopping walkers from the square. In the wet candidate the
torso visibility probe sees four character actors at Rossio, in addition
to the Life and Shopping submissions.

The targeted tests cover deterministic shopping turnout and pace, disposal
of wet outdoor café and seated scenes, shelter orientation and the return
to a dry draw range. The plugin replay also checks the near-observer Life
count and umbrella submissions. The instanced dry digests match on all
three clear survey poses. See [Life's Wave 30 notes](../life/NOTES.md#wave-30-w198)
for the capture sequence and counts.

The Shopping and venue variants now share the packed `lifePartData` vertex
layout. When a batch adds the cup, chair and table, the accessory vertices
use the same tint, joint and pivot layout, and the cup keeps its left-arm
pivot. The shader guard counts 15 vertex attribute locations in each of the
three extended LODs. All three linked in the native ANGLE smoke test with
Sky and venue material hooks enabled.

### Integration requests

Check passenger placement under the rendered shelter roof in the Rossio rain
and night-storm poses during the next architect capture. The resume replay
tests the placement and submission path in Node.

### Enum requests

None.

## Wave 30 (W213)

Life, shopping and venue pedestrians retain their instanced LODs. Seeded
swatches vary tops, bottoms and trim across the regional wardrobe, including
the warm visitor outfit. Warm-weather dresses and skirts, four shoe colours,
darker winter swatches and longer winter jackets add variation at street
distance. Regional hair styles use body frame and age. The p1 codec, seeded
player appearance and W25 skinned mesh palette retain their defaults.

The near head has separate eye sockets, sclera, iris, pupil, highlight, brows,
nose, lips and ears. Each hairstyle has a scalp mesh. Fringe, curls, bun
and ponytail geometry follow the same style index. The mid mesh has brows,
eyes and short and long hairlines. The far head retains its original mesh.
The torso has shaped shoulders, cuffs, collar and hem. Walkers flex their
forearms and counter-rotate their chest. Standing guests shift weight,
drift their arms and turn their heads on a seeded cycle.

Near and mid share the colour pass deformation in the depth and distance
passes. The incoming LOD takes sole shadow ownership at the 21–29 m fade
midpoint. The mid caster retires halfway through the mid-to-far fade.
All three receive shadows. The nominal instance anchor still sits 22 mm
above the floor to preserve existing pose and probe coordinates. The sole
offset cancels that lift within 4 mm over the supported stature range.

### Interfaces

```js
garmentColors(appearance = {}) // { top, bottom, trim }, packed sRGB integers
crowdHair(appearance, seed = appearance.seed) // frame- and age-conditioned appearance copy
crowdLook(appearance) // existing render look plus shoe, trim, packedShape and packedStyle
crowdFeet(phase, width, feet) // writes four foot components and returns the cycle in [0, 1)
crowdHipDrop(cycle, feet) // pelvis Y offset in metres, using unadjusted foot targets
crowdKneeAngle(cycle, feet, offset, drop = crowdHipDrop(cycle, feet)) // radians
createCrowdShadowMaterial(THREE, uniforms, umbrellaOpen, point = false)
```

W25 uses the palette defaults. Instanced looks opt into swatches with a finite
seed. In `lifeLook.x`, the integer section retains the original garment flags
and venue mode. The binary fraction carries the high logical flags for shoes,
body shape, jacket length and dress trim. `lifeLook.w` packs the original
three-bit hair index and a five-bit trim value per colour channel. The three
display LODs use the same pose, weather and appearance fields in a crossfade.

### Verification

| LOD | Submitted dry / wet before | Submitted dry / wet after | Maximum active triangles with rain gear |
|---|---:|---:|---:|
| Near | 976 / 1,074 | 2,756 / 2,854 | 1,974 |
| Mid | 512 / 586 | 498 / 572 | 509 |
| Far | 190 / 224 | 190 / 224 | 214 |

These are pedestrian meshes. Venue furniture remains in the existing shared
batch when present. The six display programs use 15 attribute locations.
Native ANGLE linked the six display variants and four depth/distance variants
on the RTX 5080 D3D11 backend. Each population can submit three colour batches
and two caster batches per cascade, or six caster submissions with three
cascades at High.

| 2,000 seeds per setting | Distinct top/bottom pairs | Largest pair | Top three | Mean top luma |
|---|---:|---:|---:|---:|
| Rossio, 15 May at 17:00 | 5 → 279 | 1.70% | 90% → 4.90% | 160.82 |
| Rossio, 10 December at 12:30 | 5 → 137 | 2.05% | 76% → 6.10% | 82.13 |
| Batalha, May | 271 | 1.35% | 3.95% | 154.96 |
| Rural interior, May | 367 | 1.25% | 3.35% | 117.85 |

December top luma is 48.9% lower. All sampled settings contain four shoe
colours. Rossio's shaved share is 2.30%, down from 11.8%, with zero shaved
feminine frames. Frames 0–6 select long cuts in 79.0% of the sample.
Frames 10–15 select styles 1–3 in 88.1%. All 4,096 p1 round trips passed.

Across widths 0.85–1.15, the level-ground leg solve reduces mean and maximum
stance flexion from 24°/34° to 9.17°/9.17°. Peak swing flexion is 58.83°.
Sampled stance slip is below 0.001 mm. The pavement replay measured a 3 mm
maximum sole gap over 1,163 stance shoes at Linhares da Beira and 2,849 at
Ervedosa do Douro.

```text
node test/characters/crowd-capture.mjs
node client/life/measure-crowd.mjs --baseline=7f921bc
node --test --test-concurrency=1 test/characters/ test/life/
```

The directory-index command passed 46 tests. The final focused run passed 95
tests across both indices and the individual character and Life test files,
with `wave5.test.js` loaded once, through the character index.

The serial repository run over 264 files passed 2,488 tests, skipped 2
Copernicus TIFF cases and recorded 4 failures in 836.395 s. The Ribeira
waterfront timing test exceeded its W181 ratios (wall 1.115, CPU 1.056) and
its parent failed too. `measure-urban-infill.mjs` and `measure-urban-pool.mjs`
reported instance-buffer differences for `horta-centre` and `olive` against
their pinned baselines. All four entries are outside the W213 files. The
run used explicit test paths after root discovery spent over 17 minutes
scanning the large data tree without reporting a test result. The focused
run subsequently verified the final winter wardrobe.

```powershell
$tests = @(rg --files test -g '*.js' -g '*.mjs' -g '*.cjs') + @(
  'client/landmarks/sul/wave7.test.js', 'client/landmarks/lisboa/wave7-registry.test.mjs'
)
node --test --test-concurrency=1 @tests
```

The paired High replay used v10, nine L0 tiles per camera, 1,200 timed frames
per run after 2,400 warm-up frames, and three alternating pairs under shared
machine load. Rua Augusta used 22 June 2026 at 16:00 and Rossio used 15 May
2026 at 17:00, both in clear weather. The replay holds the running tree's
simulation, routes and placement constant. Wall values are per-frame p95.
Thread values are p95 of 30-frame batch means.

| Camera | Instances before → after | Colour draws | Submitted triangles before → after | Wall p95 before → after (ms) | Median paired wall ratio | Median paired thread ratio |
|---|---:|---:|---:|---:|---:|---:|
| `lisboa-augusta-arco` | 427 → 427 | 5 | 139,428 → 227,602 | 1.770–2.456 → 1.982–2.041 | 0.913 | 1.000 |
| `rossio-crowd-close` | 422 → 422 | 5 | 119,576 → 168,660 | 1.996–2.274 → 1.900–2.082 | 0.916 | 0.968 |

One Rua Augusta wall pair reached 1.120. Its thread ratio was 1.000.
These replays measure CPU work in the Node adapter and count submission
before GPU culling.

The native fixture rendered the production deformation and colour hooks
under a fixed directional light. The four PNG contact sheets contain 16
looks at 1.5, 4, 25 and 80 m. The 25 and 80 m sheets crop the centre of each
view. The 3 × 3 standing group shows nine shadows across the near and mid
LODs. Comparing it with the no-shadow control gives 31,274 pixels darkened
by more than 16 levels in the red channel. Output for this run is in
`%TEMP%/portugal-w213-contact-nCsMFi`. The fixture uses simple directional
fill and a depth texture. The live game's atmosphere, shadow filter,
exposure and GPU time require an integrated capture.

### Integration requests

Capture the three existing `tools/qa/cameras/wave30-characters.json` poses
and `bomjesus-upper-stair-eye` at High. Check face readability, near and mid
shadows, and the +0.8 ms main-plus-shadow GPU target at
`rossio-crowd-close-shadows`. No browser was started by this worker.

### Resume appearance and arm deformation

The pre-fix walk reproduces a nearly horizontal forearm with City casual,
frame 15, build 31, 145 cm stature and shaved hair. At cycle 0, the
shoulder pitched 0.34 rad forward and the elbow added up to 0.75 rad.
The forearm reached 76.69° from vertical. In the 32-phase pre-fix sweep,
a right hand on that look also moved 65.40 mm from phase 19/32 to 20/32.
The screenshot contains no seed or pose attributes. The first row of the
walk strip recreates the failure with the synthetic look above and dark
skin, alongside five deterministically sampled pedestrians.

The walking shoulder now pitches up to 0.29 rad and the elbow flexes up to
0.38 rad. The near sleeve has support rings at both ends of the elbow
blend, and both LODs have a straighter bind wrist. The chest applies the
same yaw to the shoulder, cuff and hand. The torso and sleeve meet
farther inward at the shoulder and lower on the outside of the arm.
The bob and shoulder-length hair taper into the nape, with a layered hem
and two loose locks on the shoulder-length style. Mid has individual
meshes for the bob, ponytail, bun and shoulder-length styles.

| CPU position sweep | Observed maximum | Limit |
|---|---:|---:|
| Hand-to-shoulder distance, at reference stature | 0.53045 m | 0.80 m |
| Adjacent samples outside leg swing | 0.04650 m | 0.05 m |
| Adjacent samples during leg swing | 0.10338 m | 0.12 m |
| Horizontal bounding box, farthest corner from pelvis | 0.67779 m | 0.90 m |
| Walking forearm angle from vertical | 52.61° | 55° |

The Node test executes the position path of the production GLSL on the CPU.
It covers 43 outfit variants, 16 body frames, 8 hairstyles and 2 LODs,
with 64 phases of walking and 32 each of idle, standing and sitting.
That gives 1,761,280 pose samples. Reusing shared geometry and identical
static inputs gives 177,408 pose evaluations, including the walk wrap,
and 116,433,504 active vertex evaluations. The check includes the largest
build for each frame and uses the supported stature extremes for reach
and movement. A separate collapse check verifies each inactive variant.

| LOD | Submitted dry / wet before | Submitted dry / wet after | Maximum active triangles with rain gear |
|---|---:|---:|---:|
| Near | 2,756 / 2,854 | 2,898 / 2,996 | 2,058 |
| Mid | 498 / 572 | 761 / 835 | 576 |
| Far | 190 / 224 | 190 / 224 | 214 |

Each of the six display programs uses 15 attribute locations. Native
ANGLE links the display and shadow variants. The standing fixture recorded
30,983 pixels darkened by more than 16 red-channel levels.

The paired CPU replays hold simulation and placements constant. For
427 submissions at Rua Augusta the median paired wall p95 change was
−7.4%. For 429 submissions at Rossio it was +3.0%. The median paired
thread change was 0.0% at both. Wall-time ratios ranged from 0.835 to
1.103 for Rua Augusta and from 1.020 to 1.152 for Rossio.

The native ANGLE RTX 5080 fixture times the main pass and three shadow
passes using 150 instances with resident vertex and index buffers. In
three paired runs, each with 120 GPU queries, the median of the GPU p95s
rose from 0.045 ms to 0.049 ms (+0.004 ms). The combined median GPU time rose
from 0.038 ms to 0.041 ms (+0.003 ms). The fixture uses a 1088 × 608 colour
pass and a 1024 × 1024 shadow target. In-game GPU timing at High remains
an integrated capture task.

`node test/characters/crowd-capture.mjs --profile` writes the six front,
back and three-quarter views at 1.5 m and 4 m, the two-LOD hair review,
the 96-view walk strip and the standing shadow comparison. Rendered
output and before comparisons are in `logs/w213-evidence/resume/`.
The 103 focused Characters and Life tests passed. The complete serial
suite ran once over 266 paths in the shared worktree. It passed 2,497
tests, skipped two Copernicus TIFF cases and recorded four failures in
864.284 s. The same failures appeared on the previous run. The Ribeira
waterfront timing check and its parent exceeded the W181 limits
(wall ratio 1.124 and CPU ratio 1.099). The urban infill and pooling
probes reported instance-buffer differences against their pinned
baselines. The log is `logs/w213-evidence/suite.txt`. A focused rerun
also passed with the additional assertion that visible vertices may
never collapse to the instance origin.

### Enum requests

None.

## Wave 40 (W351)

### Audit and changes

The local avatar, remote players and hero NPCs share the same procedural model.
The reference is fc5bb30. Measurements below use the indexed bind pose with
seed 25, height 175 cm, build 16, frame 8, age 10, oval face, shoulder-length
hair and Atlantic layers. Extents are rounded to the nearest millimetre.

| Feature | Before | Current |
| --- | ---: | ---: |
| Near triangles | 4,336 | 3,890 |
| Mid triangles | 1,726 | 1,726 |
| Far triangles | 2 | 2 |
| Head vertices | 1,084 | 1,002 |
| Hand depth including thumb | 48 mm | 84 mm |
| Lowest finger above floor | 771 mm | 755 mm |
| Shoe width / depth | 106 / 254 mm | 110 / 262 mm |

- The stacked eye ellipsoids projected forward from a smooth face. Curved
  sockets, sclera, matched irises, pupils, catchlights, upper eyelids and
  faceted brows now follow the skull. The bridge narrows above the nose tip.
  Inner ears, lip pigment and crease shading add contrast at close range.
- The palm ended at the long cuff with no overlap, with just an index and
  a small thumb. The new wrist extends 12 mm inside the sleeve. The palm
  branches into a thumb, an articulated index and two finger groups.
- A steep fringe on the long cuts could cross the eyes. The new temple
  transition opens the face and the layered sections follow each cut.
  Shaved heads stay bare. The frontal depth test checks both pupil centres
  across the six face shapes and eight hair options with the driver cap.
- Shirt edges looked flat, collars used a fixed depth and shoes lacked
  a pronounced sole edge. The hem folds under, collars scale with build,
  jackets have lapels, cuffs have a shaded edge and the waist has pocket
  welts. The sole flares below a lighter rim and a broader, lower toe.
- The 18 bones and material are unchanged. Linear blend weights are rounded
  to multiples of 1/65536 before taking their complements, so each stored
  pair sums to exactly one. Mid uses the simplified updated silhouette and
  colours at the same triangle count. Far still generates four 32 x 64 views
  from mid at runtime. All 20 test atlases changed against the reference.

### API and validation

No public interface or appearance code changes. `buildHumanoid(appearance, lod = 'near')`
accepts 'near' and 'mid' and returns { bones, positions, colors, indices,
skinIndex, skinWeight }. The far path calls `bakeImpostor(mesh, height)` as before.

- `node --test test/characters/` passed 25/25. The 88 existing variants
  peaked at 5,098 near triangles (previously 5,548) and 2,274 mid.
  Regional tests peaked at 5,162 (previously 5,612) and 2,338 mid.
- `node --test test/characters/polish.test.js` passed 3/3. All 528 face,
  outfit and hairstyle tuples built at both LODs, varying sliders and
  colours. An additional local sweep crossed those tuples with all 64
  skin and hair colour pairs. All 33,792 near builds had finite colours
  and coordinates. Slider values and seeds were sampled across this sweep,
  not exhaustively multiplied together.
- CPU skinning across both sides, four outfits and two build extremes
  exercised raised shoulders, elbow flexion, wrist rotation, finger curl
  and deep knee bends. Maximum edge stretch was 1.487x (limit 2x).
  Maximum nearest shoulder-to-torso vertex distance was 20.44 mm rounded
  up (limit 40 mm). This measures proximity, not a watertight surface.
- `node test/characters/polish-angle.mjs fc5bb30` uses installed ANGLE DLLs
  and the existing CrowdCapture timer, without starting a browser. Twenty
  separate near draws dropped from 95,328 triangles and 50,634 vertices
  to 86,616 triangles and 50,554 vertices. On RTX 5080 D3D11 under load,
  120 GPU queries per batch in ABBA order gave p95 0.548 / 0.422 / 0.447 /
  0.420 ms. Paired changes were -0.126 and +0.027 ms (ratios 0.770 and
  1.064), within +0.15 ms. This High proxy uses a 1920 x 1080 viewport,
  three 1024-square shadow passes, actual indices, colours and blend weights,
  simplified vertex bends and flat fragment shading. Full Three.js skinning,
  lighting and in-game GPU timing remain unverified.

### Camera checks and integration requests

`tools/qa/cameras/polish-w351.json` contains five views at 14:00 on
21 June 2026 in clear weather. Check eyes and hair on the Camões tourist
and driver portraits, jacket details on the wider driver view, apron and
hands at Ribeira and the full silhouette at Carcavelos. All four hero
spawns retained their original coordinates in a v10 CollisionWorld replay.
The following check reported zero bad poses and zero relocations. Use a
fresh output path on each run.

```
node tools/qa/pose-check.mjs tools/qa/cameras/polish-w351.json --fix --out test/characters/poses-w351.checked.json
```

No browser capture, tile rebake, new dependency or enum request. Visual
review should include hats over curls, shoulder overlap while waving and
the near-to-mid transition at High.

### Integration tests

Both isolated runs of
`node --test --test-name-pattern="v7 waterfront terrain" test/ground/waterfront.test.js`
passed 7/7 in 148.272 s and 144.781 s. Under shared load, paired wall p50
ratios against a7d71b8 for Ribeira, Ribeira das Naus, Cais do Sodre, Gaia
and Aveiro were 1.028/1.008/0.978/0.921/0.986 and
1.013/1.013/1.010/0.953/1.016. Ribeira CPU batch p50 was 31.33 and
31.17 ms per build. The relative test passed even though these absolute
medians exceeded 30 ms.

The full suite ran once with NODE_OPTIONS=--max-old-space-size=4096 and
`node --test --test-concurrency=1 "test/**/*.js" test/buildings/benchmark.mjs`.
In 1,903.262 s, 3,259 of 3,265 passed, four failed and two were skipped.
Ribeira and its enclosing waterfront budget test failed (wall ratio 1.080
against 1.055 and CPU ratio 1.032 against 1.020). The other failures
were High crenellations in test/heritage/polish.test.js:68 and the Óbidos
curtain comparison in test/heritage/wave27.test.js:23. No character
test failed. The shared worktree contained concurrent heritage changes.
The cause of those failures was not isolated.

Final module-wide check with `node --test "test/characters/*.js"` passed
50/50 in 97.756 s, including the new deformation and visibility probes.
