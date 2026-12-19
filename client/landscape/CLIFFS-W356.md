# Round 13 (W356) — coastal cliffs

## Scope

The changes use the existing coastal surveys, formations and regional rock IDs. No edits to ground samples, measured crests, toe anchors, beach masks, survey coordinates, coastline polygons, zone projections or triangle allocation. No hook needed in Landscape build, materials, models or plugin. The points between the toe and the rim move horizontally. The exposed face is a reconstruction between survey controls, not a resurvey of individual cavities.

* `cliff-relief.js` adds shared fold axes on the schist, block shoulders and broken toe aprons on the Sagres plateau and western marl bluffs, and deeper joints between basalt ribs. The extra relief fades to zero at sea datum and on both boundary rings. The original survey mesh stays byte-identical on the four Wave 19 controls. An early deeper Algarve pocket variant missed the 80% steep-area minimum at Albandeira. A shallower variant met the slope criterion but moved surveyed vertices. The final cave shading follows existing recesses with a joint-driven occlusion term.
* `cliff-lithology.js` separates ochre calcarenite, pale Setúbal limestone, warmer southern limestone, sandy marl and blue-grey schist. Filtered oblique joints interrupt folded or dipping beds. Shelves carry patchy vegetation above the spray line, while the base has wet shading and lighter talus. The shared volcanic material contrasts dark dense cores with rusty clinker and green ledges on both cut faces and continuous terrain. Existing marine and slope masks still control where it applies. No additional sampler or draw call.
* `coastal-survey.js` recesses the inside edges of mapped arch openings, breaks the crown into irregular facets and shades the soffit within the existing 48 triangles. Standalone stacks keep their mapped anchors, rings and existing fractured geometry. The sculpted cave at Benagil and the named Algarve arch models belong to Landmarks Sul. Their geometry and materials are untouched. No new holes were punched in the terrain.

## Headless review

`tools/qa/cameras/polish-w356-r13.json` contains 18 absolute-altitude views including a surveyed beach at Marinha, sea approaches and 300 m views at Odeceixe, São Vicente, Cabo Girão and Capelinhos. To reproduce the proof on Windows from the repository root with the local ANGLE runtime:

```powershell
$env:W356_CLIFFS = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_CLIFFS
```

A comma-separated list such as `piedade,benagil,marinha-beach` selects individual shots. The only PNG outputs are the 18 same-name 960×540 frames in `test/landscape/cliffs-w356-r13/`. The diagnostic uses the project's native offscreen EGL runner without its timing pass. It projects real v10 tiles with the High cliff patch, shore overlays, open sea, mapped water, roads, buildings, nearby props, Heritage, Landscape scatter and the Sul sea formations at Piedade, Benagil and Marinha. All geometry shares one depth buffer. The rock fragment code comes from the client. The continuous island DEM uses a slope approximation of the cover mask. Surrounding materials, sea, daylight, atmospheric distance and landmark texture treatment are simplified. These are scene checks, not browser screenshots or frame-time measurements. The two counts per view are visible coastal rock/formation pixels across the image and in the central 419×319 window. The island totals include exposed basalt slopes.

| Camera suffix | Absolute h (m) | Visible | Central |
| --- | ---: | ---: | ---: |
| piedade | 3 | 39977 | 16088 |
| benagil | 3 | 71282 | 35218 |
| marinha | 3 | 211435 | 97079 |
| marinha-beach | 2.5 | 77098 | 38895 |
| castelejo | 4 | 201549 | 89048 |
| odeceixe | 300 | 53167 | 20989 |
| sagres | 4 | 122201 | 55995 |
| vicente | 300 | 28682 | 18185 |
| espichel | 6 | 216286 | 77923 |
| arrabida | 4 | 139888 | 55058 |
| nazare | 3 | 118170 | 56809 |
| peniche | 3 | 100641 | 43335 |
| girao | 300 | 295916 | 104172 |
| moniz | 5 | 29041 | 18054 |
| ferraria | 3 | 30484 | 10372 |
| capelinhos | 300 | 31858 | 9744 |
| mosteiros | 4 | 83149 | 41218 |
| marinha-stack | 4 | 52978 | 18959 |

## Checks

* The combined run of the cliff, material, headland, national, sculpted, worker, island artefact, sampler budget and new relief tests passed 51/51. All four historical patch hashes match. The 19/19 additional checks covered Berlenga beach preservation, volcanic LOD and Calheta, the terrain shader, sea stacks, Rocha and far-field material compatibility. Memory pressure interrupted earlier grouped runs. Headlands and Wave 20 passed on isolated reruns.
* Maximum +3,198 triangles per L0 tile, with 618 at Cabo Girão. The 70° face fractions in the Algarve controls range from 87.6% at Albandeira to 98.2% at Marinha. In Sagres 0/60 offshore probes show sand above the water surface after the existing shore correction. Calheta L0/L1 had zero uncovered steep triangles. The combined terrain shader measured 76,029 additional characters, 23,972 tokens and two loops against limits of 78,500, 24,200 and two. The shared terrain token budget therefore has little spare capacity.
* No browser, rebake, full suite, waterfront/dense benchmark or commit. The cliff preparation timing test was excluded. The shared machine is unsuitable for a performance conclusion.

## Round 14

### Bedding and relief

* Sedimentary faces now have individual beds around a 2.45 m mean interval, narrow dark contacts, a lit lip and oblique joint breaks. Filtering uses derivatives before wrapping the height coordinate. Folded schist follows the existing fold axes. Basalt gets sharper clinker seams in both the cliff material and the continuous island terrain finish.
* The southern limestone plateau has grey and ochre blocks. Where the triangle allocation permits, paired rows straddle major contacts, with a tidal recess at 1.45 m, a projecting lip at 3.85 m and a last shoulder 0.54 m below the rim. Oblique joint families break up the walls on scales of tens of metres. The erosion field varies the intermediate vertices of eligible southern limestone, western marl, basalt and unprotected calcarenite cuts. Caves are shaded blind recesses. No through tunnels or new surveyed features.
* All toe and crest anchors, terrain heights, coastlines and handmade models are unchanged. The four historical mesh controls keep their original buffers. Protected outcrops such as Espichel gain material detail only. The existing coarse terrain outline and some angular transitions near the water remain visible in the close views of São Vicente.
* High and Ultra can spend up to 96 spare triangles on four groups of three angular boulders. Every group requires a low, gently sloping rock or mapped beach cell entirely seaward of the cut. The first single-distance probe found no qualifying cells near the camera positions. Checking five distances on the seaward normal found two groups on the Odeceixe beach in the final 103 distinct tiles around the camera targets. The other views have no new freestanding blocks. The tests cover the real Odeceixe tile and a synthetic dry platform with an open-water control.

### Scene evidence

`tools/qa/cameras/polish-w356-r14.json` retains all 18 camera transforms from Round 13 and adds four approaches with absolute altitudes. All 22 passed the pose check. The same native ANGLE scene diagnostic and approximations described above apply. The 20 PNGs in `test/landscape/cliffs-w356-r14/` comprise 18 individual images and two vertical pairs named `sagres-close` and `vicente-close` with the water view above the rim view. Each frame has at least 9,478 central rock or formation pixels. The updated Odeceixe frame has 53,178 visible and 21,000 central pixels.

| Close view | Absolute h (m) | Visible | Central |
| --- | ---: | ---: | ---: |
| sagres-water | 2.7 | 187443 | 83209 |
| sagres-rim | 24 | 170653 | 60005 |
| vicente-water | 2.7 | 323464 | 123541 |
| vicente-rim | 38 | 329093 | 114003 |

```powershell
$env:W356_R14 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R14
```

The aerial diagnostic at Odeceixe shows an isolated sand-coloured polygon offshore both before and after the rockfall adjustment. Check the beach and water overlays in the architect's renderer before attributing it to a specific layer. No overlay or coastline edits here.

### Validation

The 56 module checks and 19 directly related regression checks passed. Maximum measured L0 addition was 3,198 triangles. The combined terrain shader added 76,270 characters, 24,023 tokens and two loops against limits of 78,500, 24,200 and two. No new texture samplers. No browser, rebake, full suite, performance benchmark or commit.

## Round 15

### Changes

* Sedimentary bedding uses two superposed depth variations around a 2.65 m mean spacing. Contact strength falls from 0.64 to 0.31. The lip is softer and the colour change fades with the joint. Local slip steps the beds across fractures, with the same screen-space filtering as Round 14. These changes apply to the rock material, including the protected Espichel mesh.
* Sagres and São Vicente use intersecting planes with broad projecting fronts, steep returns and a displaced upper slab. The cut reuses existing intermediate rows, including a shoulder in two-band columns and paired rows either side of the slip in five-band columns. Exposed faces take part of their geometric normal for side lighting. The toe and crest rings remain fixed. The resulting overhangs are procedural. The sparse columns and tight coves still produce some angular transitions, particularly at the bottom of the São Vicente rim view.
* The same four-cluster, 96-triangle allowance can now seat angular fallen blocks at submerged limestone toes. The three blocks of a group project out from the cut with their lower tips below its foot. No extra batch or terrain height change. The precise coastline and handmade models are unchanged.
* The isolated patch in the Odeceixe aerial was a sand overlay above water, with a sample 74 m offshore. The correction in `headlands.js` is bounded to this deposit on the mainland and requires a precise marine classification. It preserves land vertices and the near-shore fringe of mapped beach. Six regression rays now hit water, including the former detached patch and the sand speckles farther north. A control on the dry beach remains at 0.62 m.

### Proof

All 22 absolute camera poses in `tools/qa/cameras/polish-w356-r15.json` match Round 14 and passed the pose check. The same headless scene, simplified lighting, water and island mask limitations apply. All 20 PNGs are in `test/landscape/cliffs-w356-r15/`. The paired sheets have water above rim. Every central window contains at least 9,478 visible rock or formation pixels.

| View | Visible | Central |
| --- | ---: | ---: |
| odeceixe | 53178 | 21000 |
| espichel | 216286 | 77923 |
| sagres-water | 187511 | 83288 |
| sagres-rim | 171596 | 60444 |
| vicente-water | 323569 | 123500 |
| vicente-rim | 330082 | 114270 |

```powershell
$env:W356_R15 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R15
```

### Validation

60 module tests and 19 directly related checks passed. The 60 module checks were repeated after the final adjustment of the four- and five-band shoulders, and the six affected poses were recaptured. The four historical v10 controls retained identical mesh buffers. Peak additional L0 triangles stayed at 3,198. Sagres remained at five cliff draws in the national test window. The shared terrain shader measured 76,307 additional characters, 24,089 tokens and two loops against limits of 78,500, 24,200 and two. No full suite, waterfront or dense benchmark, browser, rebake or commit.

## Round 16

### Odeceixe diagnosis and routing

I replayed the v10 tile at zone 0, L0, x −116, y −483 through `buildTilePayload`, `cliffMountInput` and `prepareCliffMount`. The two sand-coloured surfaces have different owners. The following rays use the original 300 m pose with 1280 × 720 reference pixels.

* At (550,582) and (573,558), about 74 m seaward, the only sand hit comes from `AREA.SAND` 1242990214. Building that area alone with `client/ground/areas.js` reproduces both hits. The landcover at the hit is SEA. At (418,287) the offshore extension belongs to `AREA.SAND` 1242990215. The Round 15 Landscape correction put the `gnd.sand` overlay at −1.35 m, still present under transparent water. Its absence behind the previous diagnostic's opaque water was insufficient evidence of removal.
* The Landscape worker now filters triangles wholly below the marine floor in the precise Odeceixe deposit mask. The synchronous position-only path seats the offshore interior below that floor. The worker removed 10,354 triangles from the combined sand batch and retained 10,381. Even with the test water plane at −100 m, the three offshore rays now miss sand. The dry beach at (800,535) remains at 0.62 m. No changes to the area records, landcover, OSM coast or terrain heights.
* **Ground follow-up for the architect.** A separate narrow pale strip survives at (702,437), 37.439370° N, 8.800363° W, about 15 m seaward, with a second sample at (725,448), 37.439236° N, 8.800376° W. This is `gnd.platform`, sand style 1, over `AREA.BEACH` 1242990213. The first hit is at 1.41 m ASL above SEA cover. Route to `client/ground/platforms.js` (`buildCoastalPlatforms`, substrate and terrace height, called by `client/ground/terrain.js`). Check marine-side triangles against the precise shore while retaining the onshore beach. At Odeceixe the Landscape mount receives only `gnd.sand`. Platform overlays are passed only for Sagres. No changes to Ground or the mount plugin. A real-client recapture is still needed to match the architect's exact pixels.

### Intertidal rock

High and Ultra may reserve up to two 60-triangle benches within the existing L0 allocation after mandatory cuts, seams and prior rockfalls. Each bench uses 24 rim and top triangles and two rounded boulders of 18 triangles each. Selection uses natural coastal cuts with submerged toes, offshore sea cells and mapped beach rejection. The buffers around authored Algarve grottoes are excluded. The ledges taper into the toe and vary in breadth, contour and surface elevation. Ocean's existing tide and time uniforms drive broken foam along the waterline in the cliff material. No new texture, draw batch or ocean surface simulation.

### Replay

`tools/qa/cameras/polish-w356-r16.json` retains six Round 15 poses and adds six low-tide views at Sagres, São Vicente, Carvoeiro, Castelejo, Amado and Odeceixe. Each low view targets a generated bench. The headless replay uses the client tide function at the supplied UTC hour (−0.899 m at 20:00 on June 21), removes the static marine batch, keeps inland water and renders the rock shader with the clock fixed at four seconds. The sea plane remains opaque and flat. The worker ray test checks the submerged polygon independently. All PNGs are under `test/landscape/cliffs-w356-r16/`.

```powershell
$env:W356_R16 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R16
```

### Validation

All 12 poses passed the position check and were inspected as 960 × 540 frames. The six low-tide views have 76,005, 77,491, 70,433, 80,475, 81,577 and 91,704 rock pixels in the central 419 × 319 window respectively. The silhouettes remain angular up close under the 60-triangle limit. The final low Odeceixe view avoids most of the existing terrain handoff at the upper left.

63 module tests and 19 related regression checks passed. The three new worker, tide uniform and geometry checks also passed after the final camera adjustment. Peak addition was 3,198 triangles per L0 tile. The four historical v10 controls retained identical mesh buffers. The shared terrain shader measured 76,307 additional characters, 24,089 tokens and two loops. No browser, rebake, full suite, waterfront or dense benchmark, or commit.

## Round 17

### Platform chains

The intertidal mesh follows sections of the existing cliff toe. A transverse sample stays on the same coastal branch by checking the rock type, alignment and distance from the local toe. The mesh tapers at both ends, turns round the shore, and varies its width with exposure and available wet cells. A lower ledge, a higher rock deck, narrow gullies and recessed pools break up the surface. The geometry is confined to the source tile. Authored grottoes and mapped beaches retain their existing exclusions.

The bench uses its parent rock draw and the existing per-tile triangle allowance. The allocator reserves mandatory cuts and seams before accepting a complete bench. It admits up to two chains per High or Ultra tile from the available allowance. Independently seeded blocks vary in size, outline, orientation, facets and submergence. The six target chains have 7–11 blocks each. Darkened bases add contact contrast to the larger blocks.

### Material

The wave-cut rock follows the regional palette. Pale limestone at Sagres, creamy ochre at Belixe, warm calcarenite at Carvoeiro and grey-brown on the western cliffs come from the bench pigment. At São Vicente that pigment applies to the ledge alone and preserves the existing cliff lithology. Height relative to the live tide drives wet darkening. Green algae track the low-water zone and filtered barnacle speckling finishes the rock above it. Inset pools use a view-dependent sky colour and reduced roughness to approximate reflection. The foam moves with the Ocean clock, tide and swell. Travelling patches and fine breaks interrupt its waterline. The existing colour vertex buffer carries the bench surface selection, with no additional geometry attribute, draw, sampler or planar reflection. The new material branch applies only to the intertidal geometry, with the foam shared at the immediate cliff waterline.

### Evidence

The first six camera poses match Round 16. The six low-tide views use absolute altitudes of 25–27 m and stand 65–72 m from their targets. The native ANGLE replay includes the scene around each platform and uses the existing flat tide plane with a fixed swell and clock for repeatability. The replay has simplified shading, water and reflections. For actual shader composition the automated checks also cover the live Ocean uniform references, the Three view varying and the roughness hook. The offshore sand in Odeceixe remains with Ground.

| Low-tide view | Chain extent (m) | Pools | Blocks | Extra L0 tile triangles |
| --- | ---: | ---: | ---: | ---: |
| Sagres | 48.5 | 2 | 11 | 3198 |
| São Vicente | 56.7 | 2 | 8 | 3197 |
| Carvoeiro | 33.2 | 1 | 7 | 3197 |
| Castelejo | 41.8 | 2 | 10 | 3198 |
| Amado | 44.8 | 1 | 11 | 3198 |
| Odeceixe | 41.3 | 1 | 10 | 3197 |

```powershell
$env:W356_R17 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R17
```

All 12 camera positions passed `checkPose`. The 12 PNGs in `test/landscape/cliffs-w356-r17/` are 960 × 540. The six low-tide frames contain 4,068–6,076 visible bench pixels, 37–282 pool pixels and 1,137–2,029 block pixels each. The terrain above the Odeceixe bench still has a visible change of colour at the cliff-to-ground transition.

The 64 module checks and 19 related regression checks pass. Four historical v10 control windows remain byte-identical. The maximum measured allocation is 3,198 added triangles per L0 tile, and the shared terrain shader is unchanged at 76,307 source characters, 24,089 tokens and two loops. No full suite, browser, rebake, waterfront benchmark, dense benchmark or commit was run.

## Round 18

### Vicentine cliff relief

The schist and greywacke finish follows two fault families and dipping beds in absolute metres. The same field drives the material and repositions existing intermediate vertices. The geometry moves between the fixed toe and crest, with a fade across tile seams. Bed shoulders project from the cut and two fracture families leave narrow recesses. Relief above the Round 17 platforms tapers sufficiently to keep the benches seated. The platforms, boulders and shore overlays keep their Round 17 buffers.

The palette varies between grey-brown, muted rust and olive, with a wet base darkened against the live Ocean level. Weathering interrupts the narrow contacts and derivative filtering fades very dense detail. The finish feathers across upward-facing slopes and across terrain at the southeast turn of São Vicente. The cape mask follows the position and turn of the cliff rather than the lighting normals of small faces. The rest of the limestone retains the existing finish.

At the central Odeceixe panel, seven measured bed intervals on the 27 m transect fall between 2.125 and 4.75 m. Of 217 dip samples, 200 fall between 55 and 80 degrees. The frequency is blended about a local datum, which avoids crowding contacts near the hinge. Across the 42–112 m transition ring the largest sampled phase gradient is 1.605 cycles per metre. The terrain handoff at the left of the low Odeceixe view still shows the existing cut and colour discontinuities above the shore.

### Geometry and budgets

The Round 17 reference was captured in memory before editing. The same 52 v10 High L0 tiles were rebuilt for Round 18, including the Vicentine sites and unaffected Algarve control windows. The maximum increase is zero triangles over Round 17. The maximum total increase relative to base terrain remains 3,198 triangles per tile. The bench and boulder geometry and colour hashes match in all 52 tiles. Existing Algarve cut buffers outside the mask are unchanged, and there are no new draws or samplers.

In the 960 × 540 low Odeceixe view, the central panel occupies roughly x=432–590. Of 21 rays there with cliff hits in both rounds, 13 move by more than 0.25 m, with a mean shift of 0.45 m and a maximum of 1.21 m. Comparable rays at São Vicente, Arrifana, Bordeira and Monte Clérigo move by up to 2.11 m, 1.60 m, 1.92 m and 1.83 m respectively. The ray test preserves seven Round 17 intersections as a fixed geometric reference.

### Proof

The two low-tide cameras match Round 17 transforms. Arrifana, Carrapateira (Bordeira) and Monte Clérigo use absolute camera heights of 41, 46 and 36 m and plan distances of 144, 151 and 136 m. All five positions pass `checkPose`. The directory `test/landscape/cliffs-w356-r18/` contains five ANGLE PNGs of 960 × 540 pixels. The scene uses the same fixed diagnostic lighting and flat tide as the earlier rounds.

| View | Cliff pixels with folded finish | Central folded pixels |
| --- | ---: | ---: |
| São Vicente | 281018 | 76206 |
| Odeceixe | 215182 | 78250 |
| Arrifana | 76214 | 41098 |
| Bordeira | 55924 | 23080 |
| Monte Clérigo | 89444 | 42059 |

```powershell
$env:W356_R18 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R18
```

The targeted module run passed 67 of 68 checks and the five dedicated Vicentine checks subsequently passed, including the new ray test. The additional 19 related checks pass, bringing the unique total to 87 pass and one unrelated failure. The four historical v10 mesh controls still match byte-for-byte. The shared terrain shader remains at 76,307 added characters, 24,089 tokens and two loops.

**Ground follow-up.** The Açoteias check at `test/landscape/headlands.test.js:186` expects 0.3–0.8 m ASL at 37.0860° N, 8.1683° W. The currently mounted Ground surface is `gnd.sand` at 0.022867 m ASL. The value is identical with the Round 18 mask disabled and with or without the Landscape cut. The Ground changes are outside this round. No browser, rebake, full suite, waterfront benchmark, dense benchmark or commit was run.

## Round 19

### Bedding and rock surfaces

The west face of São Vicente and the headland at Odeceixe use three independently sampled bedding scales of 3.00, 1.14 and 0.36 m. The larger beds split irregularly into intervals between 0.2 and 3 m. Each plate keeps its own dip, strike and weathering. Filtered differences in tone replace regular outlined stripes, with equal colours on the two sides of each stratum blend. Rare broken quartz veins cross the beds. Iron stains end progressively below the joints, and lichen becomes more frequent towards the crest. The new evaluation is gated to the two headlands and leaves the approved material path in use at Arrifana, Ponta do Pau at Bordeira and Monte Clérigo.

### Fractures and budgets

The fracture field cuts the main sections into three to six plates, with 0.52–1.96 m steps between adjacent plate shoulders. Existing columns follow that field. In the two High L0 windows, 37 selected edges also received a pair of interior columns straddling a joint. These consumed 688 triangles of the existing allowance after the mandatory cuts, seams and benches. The crest and toe stay on their original boundaries.

The in-memory Round 18 reference covered 35 v10 High L0 tiles. Seven cliff mesh buffers changed and the three approved windows had no mesh changes. All bench and boulder buffers match byte-for-byte, with no new draws or samplers. The largest increase was 36 triangles over Round 18. The maximum addition over the base terrain remains 3,198 triangles per tile.

| Sightline | Common cliff hits | Moved over 0.25 m | Maximum change |
| --- | ---: | ---: | ---: |
| Low São Vicente | 28 | 13 | 1.82 m |
| Low Odeceixe | 28 | 18 | 1.17 m |

### Cameras and evidence

The first five poses retain the exact Round 18 camera transforms. The two new poses have absolute altitude 40 m and a horizontal distance of 200 m to the subject. Seven 960 × 540 PNGs were rendered by the native ANGLE replay in `test/landscape/cliffs-w356-r19/`. The diagnostic uses the same fixed lighting and flat tide as the earlier rounds. It identified 280,995 and 207,705 pixels on the revised low faces, and 107,266 and 66,095 from the two 200 m views.

Arrifana and Ponta do Pau at Bordeira match the archived Round 18 PNGs exactly. At Monte Clérigo 2,935 of 518,400 pixels differ from the archived PNG, in a zone between rows 265 and 336. An in-memory replay with the Round 18 shader branch restored and the Round 19 relief disabled reproduced the new Monte Clérigo PNG pixel for pixel. The difference is in the current scene state outside the Round 19 effect. The separate left-hand terrain handoff at Odeceixe remains visible.

```powershell
$env:W356_R19 = 'all'
node test/landscape/cliffs-w356-scene.test.js
Remove-Item Env:W356_R19
```

### Validation

The module checks passed 71 of 72 and the 19 related regression checks passed. The four new tests check plate counts and offsets, the material mask, wall depth against the Round 18 reference and the camera and tile budgets. The four historical v10 mesh controls still match byte-for-byte. The shared terrain shader remains at 76,307 additional source characters, 24,089 tokens and two loops. The only failing check is the same Ground-owned Açoteias reference at `test/landscape/headlands.test.js:186` recorded in Round 18. No browser, rebake, full suite, waterfront benchmark, dense benchmark or commit was run.
