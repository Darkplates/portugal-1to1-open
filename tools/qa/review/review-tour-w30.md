# Art-direction review: national tour w30 (40 poses) and recent close views

Reviewer: critical art-direction pass, read-only. Every `tour-w30/*.png` was viewed at full resolution, plus
`w2091-cand/*`, `w209-cand/faro`, `w211-cand3/tomar-convent-60m`. Crops are in `scratchpad/rv30/`.
Excluded as instructed: lake/lagoon shores and dusk light (W212), Batalha/Tomar/Bom Jesus (W211), pools on
slopes (W209), the night sky (W208), pedestrians and crowds (W213/W214), and defects 47 and 52.

Coordinates: zone metres from `shared/geo.js`. Yaw 0 faces north and +π/2 faces west. Pixel regions are
`x0-x1, y0-y1` in the 1280×720 frame.

## Ranked defects

| # | Defect | Owner | Impact | Confidence |
|---|---|---|---|---|
| 1 | Forest canopy drawn as huge pancake crowns | client/landscape | 5 | High (code) |
| 2 | Far-field landcover is a 256 m / 32 m staircase | client/landscape | 4 | High (code) |
| 3 | Praça do Comércio has no Pombaline arcades | client/buildings | 4 | High (code + image) |
| 4 | Explicit OSM roof colours bypass the W207 paint guard | client/buildings | 3 | High (code + data) |
| 5 | Cabo da Roca: steep coastal slope is a pale tan sheet under a hanging granite curtain | client/landscape | 4 | Medium-high |
| 6 | Pico's cone is striped like a sedimentary sea cliff | client/landscape | 3 | High (code) |
| 7 | Lisbon's large squares fall back to the generic wave calçada (Comércio) | client/ground | 3 | Medium |
| 8 | Montado is a near-regular lattice carpet to the horizon | client/landscape | 3 | High (code) |

Lower priority (noted, not briefed): 9 Cabo Girão two-tier face; 10 Estrela plateau evenly sprinkled
small tor stacks; 11 Espichel stair-stepped terrain facets and two grey wedge boxes on the headland.

---

### 1. Forest canopy drawn as huge pancake crowns

- **Images:**
  - `tour-w30/arrabida.png` 0-1040, 280-640 (crop `rv30/arr.png`);
  - `tour-w30/fanal.png` 90-1000, 280-700;
  - `w211-cand3/tomar-convent-60m.png` 0-1280, 520-720;
  - `tour-w30/sete-cidades.png` 90-370, 395-500 and 745-1110, 500-700;
  - `tour-w30/sintra-overcast.png` (whole frame).
- **What is wrong:** every closed forest seen from more than about 115 m is a field of smooth, flattened
  discs, 20–35 m across. They read like lily pads (Arrábida) or giant mushrooms (Fanal, Tomar's Mata dos
  Sete Montes). They have no crown texture, no gaps and no trunks.
  - The real Arrábida is a dense Mediterranean maquis and woodland, 2–8 m tall, with a fine, rough
    texture from the air.
  - Pine, eucalyptus and oak stands have crowns of 6–14 m with dark gaps between them.
  - Laurisilva canopy is fine-grained and lumpy.
- **Impact:** 5. Forest is in almost every rural and mountain view (Sintra, Arrábida, Buçaco, Gerês,
  Madeira, Azores), and the aerial LOD is what players see from any flight height.
- **Cause (confirmed):**
  - `client/landscape/canopy.js:83-86` `AERIAL_DIMENSIONS` gives median aerial crown widths of
    22.3–24.4 m and heights of 12.5–18.5 m.
  - `client/landscape/models.js:211-215` `canopy()` is one ellipsoid lobe with radii (0.59, 0.36, 0.57).
    The drawn diameter is therefore 1.18 × width, about **28 m** for the broadleaf median, against a crown
    depth of 0.72 × 13.2 = 9.5 m. That is a 3:1 pancake. The log-width spread of 0.30 sends p90 to about
    40 m.
  - `canopy.js:50-52` places one aerial crown per 16 m square. Each 28 m disc covers about 615 m², so
    the crowns overlap about 2.4× and merge into blobs.
  - `client/landscape/plugin.js:18-21,61-62`: on High the aerial layer replaces near trees beyond
    `forestNear` = 115 m of **3-D** distance. Any camera more than 115 m above the canopy therefore sees
    only aerial discs.
  - The near layer is `0.58 × 24 = 14 m` (`forestDimensions`, `aerial ? 1 : 0.58`), so the swap at 115 m
    also doubles the crown size.
- **Fix direction:**
  - Bring the aerial crowns to real canopy scale: species medians of about 8–13 m, and a crown aspect
    (diameter / depth) of at most about 1.6.
  - Restore closure with density, not with size: more, smaller crowns per tile, or a multi-lobe clump
    instance that carries three to five sub-crowns in one draw, so the instance count stays bounded.
  - Keep dark inter-crown gaps; the terrain's canopy tint already supplies the gap colour.
  - Match the near and aerial median sizes at the `forestNear` boundary.
  - The Fanal open-park til (`park` weight, 28 m) can stay large, but only inside the park core.
- **Verify pose:**
  `{"name":"arrabida-forest-noon","lat":38.475,"lon":-8.981,"h":230,"yaw":0.72,"pitch":-0.16,"time":15,"date":"2026-06-21","weather":"clear_nortada"}`
  and the tour `fanal` pose (`"lat":32.815,"lon":-17.144,"h":1250,"yaw":0,"pitch":-0.43,"time":13`).

### 2. Far-field landcover is a 256 m / 32 m staircase

- **Images:**
  - `tour-w30/monsanto.png` 100-1050, 220-340 (crop `rv30/mons.png`): dark forest patches with
    right-angled, stair-stepped outlines across the whole Beira Baixa plain;
  - `tour-w30/pico.png` 640-760, 560-690 (crop `rv30/pico.png`): a rectangular dark forest block, and
    vertical straight edges on the basalt/grass boundary;
  - also visible in `serra-da-estrela.png` (far ridges) and `alqueva.png` (far shore).
- **What is wrong:** real woodland and field edges are organic and follow hedges, streams and contours.
  Here they are pixel staircases with steps of about 50–250 m, which read as a low-resolution game map.
- **Impact:** 4. It shows in every view of more than about 2 km, which means every mountain, aerial or
  flight view.
- **Cause (confirmed):**
  - `client/landscape/build.js:182` `const side = level === 0 ? 128 : level === 1 ? 64 : 32`. This
    down-samples the tile's 128² landcover (`shared/TILE_FORMAT.md` §2) to 64² at L1 (32 m texels on a
    2048 m tile) and to 32² at L2 (**256 m** texels on an 8192 m tile).
  - `client/landscape/materials.js:552` (`apply()`) creates the mask with
    `minFilter = magFilter = THREE.NearestFilter`.
  - In `lsShadeTerrain` the closed-canopy branch uses a near-black canopy tint, (0.055, 0.109, 0.044)
    linear. That gives the hard edge its maximum contrast against dry grass.
- **Fix direction:**
  - Keep the full 128² mask at L1 and L2. The memory cost is 64 KB RGBA per tile.
  - Break the staircase in the shader: warp the mask lookup by a 0.6–1 texel noise offset, as
    `lsShadeGranite` already does with `shift`.
  - Blend the two nearest categorical results across a feathered boundary instead of a hard texel switch.
  - At L2/L3, soften the canopy-to-grass contrast with distance, so far forest reads as a tone rather
    than as black cut-outs.
- **Verify pose:** `{"name":"monsanto-far","lat":40.039,"lon":-7.115,"h":820,"yaw":3.14,"pitch":-0.3,"time":12,"date":"2026-06-21"}`,
  and `pico` at 14:00 (`"lat":38.499,"lon":-28.406,"h":1450,"yaw":-2.973,"pitch":0.22,"time":14`).

### 3. Praça do Comércio has no Pombaline arcades

- **Images:** `w2091-cand/comercio-eye.png` 0-1000, 220-330 (crop `rv30/com.png`). The north wing
  either side of the Arco da Rua Augusta has a flat ground floor with dark rectangular doors. Also
  `tour-w30/baixa-noon.png` 850-1210, 280-380 from above.
- **What is wrong:** the three wings of the Terreiro do Paço (north, east and west, down to the
  torreões) stand on a continuous ground-floor arcade of round arches. It is the defining feature of
  Portugal's most photographed square, and it is missing.
- **Impact:** 4. This is an eye-level hero location, and the new crowds (W210/W214) now draw players
  into it.
- **Cause (confirmed):**
  - `client/buildings/arcades.js:64-97` `planArcadeFrontages` emits arcades only for the Alentejo town
    path (`finish.town`, kinds `alentejo` and `giraldo`), the Guimarães `sobrado` and Porto
    (`PORTO_WALL.arcade` spans). There is no Lisbon or Pombaline path.
  - OSM has no arcade or `covered` tags on these buildings: `rv30/near.mjs` within 260 m of
    38.7075, −9.1365 finds none. The square is mapped as `place=square` way 677181958.
- **Fix direction:**
  - Add a curated `terreiro` arcade kind: buildings whose frontage faces the Praça do Comércio square
    outline get a walkable arcade through the W152 planner (`genericArcades`/`arcadeFront`, colliders and
    teleport included).
  - Use researched bay, pier, rise and depth values, and keep the arches continuous around the corners
    and under the torreões.
  - Do not change the Arco da Rua Augusta landmark.
- **Verify pose:** `{"name":"comercio-eye","lat":38.708,"lon":-9.1365,"eye":1.7,"yaw":0,"pitch":0,"time":17,"date":"2026-05-15"}`,
  plus `{"name":"comercio-east-wing-eye","lat":38.7076,"lon":-9.1372,"eye":1.7,"yaw":-1.57,"pitch":0,"time":11,"date":"2026-05-15"}`.

### 4. Explicit OSM roof colours bypass the W207 paint guard

- **Images:**
  - `tour-w30/baixa-noon.png` 850-1210, 280-370: the Praça do Comércio and Arsenal roofs are a neon
    orange, `#F56F42` on OSM 96315908, 96315931 and 96315948;
  - the same image at 1220-1280, 435-450: a pure red slab, crop `rv30/baixa-red.png`;
  - `tour-w30/coimbra.png` 1110-1150, 385-392: a magenta roof, OSM 340306920 `roof:colour=magenta`,
    Av. Emídio Navarro, crop `rv30/coimbra-mag.png`.
- **What is wrong:** Portuguese roofs are weathered terracotta, grey fibre-cement or zinc. CSS `red`,
  `magenta` and the iD preset orange `#F56F42` render as saturated paint and pop out of every aerial city
  view.
- **Impact:** 3, nationwide, from the air.
- **Cause (confirmed):**
  - `shared/archetypes.js:512` `roofColor: colour(tags['roof:colour'])` parses CSS keywords. Then
    `client/buildings/build.js:1138-1142` (and the eave course at `:860`) use `building.roofColor`
    verbatim.
  - W207 added the plausibility mapping only for facades (`build.js:237-257` → `paint.js:72-84`).
  - Data (`rv30/roofscan.mjs` over `data/features-v4`): of 17 251 explicit `roof:colour` values, 6 462
    (37 %) have S > 0.6 and V > 0.6. These include `#f56f42` 2 668, `red` 1 521, `#ff6633` 714 and
    `orange` 362.
- **Fix direction:**
  - Map explicit roof colours through a roof-specific plausibility function, analogous to
    `facadePaintSource`.
  - Hue-preserving desaturation and darkening into the researched roof gamut: terracotta, slate,
    fibre-cement grey and zinc.
  - Keyword families should map to their material: `red`, `orange` and `#f56f42` to terracotta tones
    with weathering variance; `magenta`, `blue` and `green` to painted-metal tones at low saturation.
  - Keep the near-neutral greys as they are.
- **Verify pose:** the tour `baixa-noon` (`"lat":38.7098,"lon":-9.1446,"h":155,"yaw":-1.35,"pitch":-0.29,"time":12.5`)
  and `coimbra` (`"lat":40.205,"lon":-8.431,"h":110,"yaw":-0.97,"pitch":-0.12,"time":12.5`).

### 5. Cabo da Roca: the steep coastal slope is a pale tan sheet under a hanging granite curtain

- **Images:** `tour-w30/cabo-da-roca.png` 380-1080, 290-620 (crop `rv30/roca.png`). The darker
  granite cliff mesh hangs from the crest with a ragged lower edge about halfway down. Below it, a
  smooth, untextured peach-tan slope runs to the sea and reads as a giant sand dune.
- **What is wrong:** the north face of the cape above Praia da Ursa is dark grey granite and syenite with
  grey-green coastal scrub (chorão, heath) clinging to it, cut by gullies. No part of it is a uniform
  sand-coloured sheet.
- **Impact:** 4. This is the westernmost point of continental Europe and a tour hero shot, and the same
  shading applies on every steep coastal slope in the COAST biome.
- **Cause:**
  - **Confirmed:** `client/landscape/materials.js:463`:
    `if (biome == B_COAST) mineral = mix(vec3(0.29,0.26,0.21), vec3(0.57,0.44,0.31), broad)`. This is a
    pale tan, about sRGB (199, 178, 150) at the light end. It is applied by
    `rock = smoothstep(0.075, 0.45, lsSlope)` to every slope steeper than about 30°, regardless of
    `coastalLithology()`. That function returns GRANITE for Roca (`cliff-lithology.js:38`, colour
    0x8c8580), which the cliff mesh uses but the terrain does not.
  - **Confirmed relief:** the terrain-v7 profile from the lighthouse towards the north-west
    (`rv30/profile.mjs`) is 129 m at 18 m, 84 at 36, 60 at 54, 37 at 72, 22 at 90, 11 at 107 and 0 at
    143 m. That is a real 45° slope, so the geometry is plausible. The finish makes it read as sand,
    and the slope carries no scrub cover.
  - **Inferred:** the cliff mesh covers only the upper band (crest to its toe), so the two finishes
    meet in a visible ragged seam.
- **Fix direction:**
  - Drive the terrain `mineral` on coastal steep ground from `coastalLithology` (granite grey, schist
    blue-grey, limestone cream, calcarenite ochre) instead of one COAST tan.
  - Add sparse scrub cover on 30–50° coastal slopes, using the existing `C_SCRUB` tint or patches.
  - Feather the cliff-mesh toe into the terrain rock finish, so there is no colour step.
- **Verify pose:** `{"name":"roca-north-face-15h","lat":38.7827,"lon":-9.503,"h":175,"yaw":-1.75,"pitch":-0.18,"time":15,"date":"2026-06-21"}`.
  Use 15:00 to remove the sunset tint that exaggerates the peach.

### 6. Pico's cone is striped like a sedimentary sea cliff

- **Images:** `tour-w30/pico.png` 420-880, 340-560 (crop `rv30/pico.png`): regular horizontal
  red-brown bands about 20 m apart from the summit down to the vegetation line.
- **What is wrong:** Pico is a young stratovolcano. Its upper slopes are lava-flow tops, scoria and
  lapilli: black to dark grey with reddish scoria patches, and textured downslope (radial flow lobes and
  gullies), never in horizontal strata. Horizontal bedding is right for Cabo Girão's sea-cliff cross
  section (`cabo-girao.png`), but not for an open cone.
- **Impact:** 3. This is Portugal's highest mountain and an iconic silhouette.
- **Cause (confirmed):**
  - `client/landscape/cliff-lithology.js:135-140` says "Bedding follows elevation". `volcanicBeds`
    comes from `cliffToneLayers(BASALT)`, where `v0 = [0.003, 0.052, -0.002]` is dominated by height,
    giving a period of about 19 m. Scoria is tied to `bed0`.
  - `lsVolcanicWeights` applies this albedo to `inlandRock` (bare cover or slope exposure) on every
    volcanic tile, not only to marine scarps.
- **Fix direction:**
  - Use elevation bedding only where the face is a scarp: sea cliffs (`lsVolcanicMarine` and shore),
    caldera walls, and grades beyond about 1.2.
  - On open cone slopes, orient the pattern along the fall line (flow lobes and gullies) and use a
    scoria and lapilli mottling.
  - The vegetation boundary on the cone also shows hard vertical edges (defect 2 applies).
- **Verify pose:** `{"name":"pico-cone-14h","lat":38.499,"lon":-28.406,"h":1450,"yaw":-2.973,"pitch":0.22,"time":14,"date":"2026-06-21"}`,
  with `cabo-girao` as the control that must keep its strata.

### 7. Lisbon's large squares fall back to the generic wave calçada

- **Images:** `w2091-cand/comercio-eye.png` 0-1280, 330-720. Praça do Comércio carries Rossio-style
  black and white waves, and the paving visibly undulates (a hump at 900-1280, 290-330).
- **What is wrong:** the Rossio's "mar largo" is unique to the Rossio, and Comércio's paving is a
  geometric design, not waves. Check the real pattern against a reference photograph before tuning:
  OSM tags the square `surface=sett` and has two `fine_gravel` areas (689195838/9).
- **Impact:** 3.
- **Cause:** the fallback is confirmed: `client/ground/paving.js:57-65`. Any unlisted plaza over
  1000 m² in Lisbon returns `PAVING_MOTIF.WAVES`, and `SQUARES` (`paving.js:10-26`) has no Comércio
  entry. That the undulation is DEM relief under the plaza mesh is inferred.
- **Fix direction:**
  - Add a curated `SQUARES` record for Praça do Comércio with its real motif.
  - Make the Lisbon fallback a quieter regional motif, so the wave stays the Rossio's signature.
  - Flatten the plaza to a planar grade, as W209 levelled the pools.
- **Verify pose:** `comercio-eye`, as for defect 3.

### 8. Montado is a near-regular lattice carpet to the horizon

- **Images:** `tour-w30/evora-montado.png` 0-1280, 180-720.
- **What is wrong:** identical small oaks on a quasi-grid cover everything to the horizon on uniform
  ochre ground. The real montado has strongly varying density (clumps, glades and open cereal
  parcels), large spreading crowns, montes, tracks and dark shadow pools.
- **Impact:** 3. Alentejo is a third of the mainland.
- **Cause (confirmed):**
  - `client/landscape/build.js:470-491` plants on a 22 m world lattice, keeping cells with
    `rand ≥ 0.15`, with a jitter of 8 m and crowns of 6–11 m. There is no stand-scale density field
    (compare `visitForestCandidates`, which has 71 m patches).
  - tiles-v10 turned 148 M samples of `FOREST_MIXED` into `CORK_OAK` (FINDINGS "Tiles v10"), which
    extended the carpet.
- **Fix direction:**
  - Use a stand-scale intensity field (about 80–200 m) with glades and clumps.
  - Use full-cell jitter so no lattice peak survives.
  - Draw crown size from age classes, with p90 around 14 m.
  - Thin the montado to pasture inside mapped field parcels.
- **Verify pose:** the tour `evora-montado` (`"lat":38.564,"lon":-8.006,"h":390,"yaw":-1.65,"pitch":-0.42,"time":12.5`).

### Lower priority

9. **Cabo Girão two-tier face** (`cabo-girao.png` 80-980, 250-510, crop `rv30/gir.png`). A lower cliff
   sheet with a green sawtooth crest sits in front of the upper face at about half height. It reads as
   two stacked walls. The cause is inferred: the coastal-survey cliff mesh height stops below the DEM
   crest. Owner: landscape. Pose: tour `cabo-girao`.
10. **Estrela plateau tor stacks are evenly sprinkled** (`serra-da-estrela.png` whole lower half, crop
    `rv30/estrela.png`). Small, same-size stacks sit about 60–100 m apart, like litter. Real tors cluster
    on rises and in boulder fields. Owner: landscape (W201 follow-up).
11. **Espichel headland** (`espichel.png` 540-760, 560-720): stair-stepped terrain facets. At
    1155-1200, 300-320 and 1235-1280, 330-355 there are two grey open-topped wedge boxes on the hillside.
    Unidentified (no pool or reservoir within 900 m in OSM). Owner: to diagnose.

### Checked and not filed

- `sintra-overcast` faces south-west (yaw 2.356), away from Pena, which lies north-west of the camera.
  It is a pose issue, not a missing landmark.
- `angra`: the tall seafront slab is OSM 234733173, "Angra Marina Hotel", `building:levels=10`. The data
  is plausible.
- `sagres`: the tan apron under the west cliffs is Praia do Tonel, a real beach. Its width may be
  exaggerated; this is low confidence.
- `boavista`: the camera is inside a street crown (pose).
