# Art-direction review: national tour w31 (40 poses) and street survey (14 poses)

Reviewer: critical art-direction pass, read-only, at HEAD `d0ce764`. Every `tour-w31/*.png` and
`street-w31/*.png` was viewed at full resolution. For comparison, `tour-w30/{sintra-overcast,horta,angra,monsanto,
ponta-delgada}.png` were also checked. Crops are in `logs/rv31/`, and the colour sampler is `rv31/px.mjs`
(mean sRGB over a box).

Excluded as instructed:
- W220 (waterfront first-build cost; square paving, including the grid fallback seen at Évora, Nazaré, Serpa,
  Faro and Belém);
- W222 (far-field landcover staircase, the Roca slope, Pico's cone stripes, the montado grid);
- defects 47 and 52;
- every entry still open in `briefs/FINDINGS-WAVE4.md`, for example 30 (drawdown band), 45 residual (faceted
  Marinha and Piedade cliffs), 26 (Sagres sea-sky line), 53, 62 and 156.

Coordinates are WGS84 for poses, as in `tour-national.json`. Yaw 0 faces north and +π/2 faces west. Pixel regions
are `x0-x1, y0-y1` in the 1280×720 frame.

## Ranked defects

| # | Defect | Owner | Severity | Confidence |
|---|---|---|---|---|
| 1 | Town ground at eye level is a blurry beige slab between the kerb and the façade | client/ground | Critical | High (image + code) |
| 2 | Roof edges render as dotted white stitching, and roofs are flat single-colour sheets | client/buildings | Major | Medium (cause inferred) |
| 3 | Far terrain glows pale after sunset, brighter than the sky behind it | client/sky | Major | Medium-high (code) |
| 4 | The Arrábida maquis is still a carpet of lily-pad discs (scrub kept at HEAD by W216) | client/landscape | Major | High (code + notes) |
| 5 | Granite uplands: Monsanto tors are stacked mushrooms; Estrela tors are evenly sprinkled; the ground is camouflage | client/landscape | Major | High (code) for the shape |
| 6 | In Sintra fog the sea shows as a clear sky-blue band at the horizon | client/ocean | Major | Medium |
| 7 | Street-tree crowns at eye level are low-poly gems with flat lime-green undersides | client/props | Major | Medium |
| 8 | Cabo Girão reads as two stacked walls with a green sawtooth seam | client/landscape | Major | Medium (cause inferred) |
| 9 | Ribeira: the Cubo fountain is a cyan lake blob with a sand shore on granite paving | client/ocean (lakes), client/ground | Major | Medium |
| 10 | The Mondego at Coimbra is an opaque mint-green sheet with no reflection | client/ocean | Minor | Medium |
| 11 | Sé de Évora: "granite" reads as orange sponge, and the rose window as a wagon wheel | client/landmarks/sul | Minor | Medium |
| 12 | Shadow-map stair-steps along pavement shadows at eye level | client/render | Minor | Medium |
| 13 | Breaking surf inside the sheltered Marina da Horta | client/ocean | Minor | Medium-low |

Lower priority (noted, not briefed): 14, Espichel's two grey wedge boxes are still present (w30 item 11, never
filed); 15, raised cream slabs lying on paving at Chaves, Serpa and Castelo de Vide; 16, a leaning tower at
Ponta Delgada.

---

### 1. Town ground at eye level is a blurry beige slab between the kerb and the façade

- **Images:** this shows in 8 of the 14 street poses.
  - `street-w31/castelo-de-vide-eye.png` 690-1280, 370-720 (crop `rv31/cdv-front.png`): a narrow calçada strip
    with dark kerb bands runs down the middle of the street. Between it and the façade lies a 3–4 m smooth,
    grainless slab, sRGB (75, 91, 98) in shade.
  - `alcoutim-eye.png` 700-1280, 420-720 (crop `rv31/alc-front.png`): the same layout.
  - `moura-eye.png` 700-1050, 380-720 (crop `rv31/moura-front.png`), `montalegre-eye.png` 750-1280, 340-480
    (crop `rv31/montalegre-front.png`) and `mogadouro-eye.png` 0-480, 380-560 (crop `rv31/mogadouro-front.png`):
    a beige compacted-earth band between the pavement and the houses.
  - `marvao-eye.png` 0-520, 490-720 (crop `rv31/marvao-ground.png`, (137, 131, 115)), `chaves-eye.png` 0-620,
    260-720 (crop `rv31/chaves-bank.png`, (161, 152, 133)) and `vinhais-eye.png` 0-560, 200-460 (crop
    `rv31/vinhais-ground.png`): whole open lots are a smeared sand-coloured surface with low-frequency blotches,
    no grain, stones, weeds or kerbs.
- **What is wrong:** in Portuguese towns the pavement runs up to the façade. In the Alentejo and the Algarve
  (Castelo de Vide, Marvão, Alcoutim, Moura) that is limestone and basalt calçada or granite setts, often with a
  whitewashed or painted *barra* at the foot of the wall. In Trás-os-Montes (Chaves, Montalegre, Mogadouro,
  Vinhais) it is granite setts or slabs. Open lots inside towns are gravel, weedy grass, *hortas* or paved
  *largos*, never a clean, untextured sand sheet. At eye level this surface fills a third of the frame, and it is
  the first thing that reads as "unfinished game".
- **Scale:** larger than the open records describe. Defect 104 was closed "in villages" by W164, and the
  architect noted only the Chaves slope (FINDINGS "Wave 30 street survey"). The frontage band appears wherever
  a mapped footprint stands back from the OSM road centreline plus the default sidewalk width, which is typical
  of historic centres.
- **Cause:**
  - **Confirmed:** `client/ground/settled-surface.js:30-62` (`facingFrontage`, W175) traces rays from the street
    raster to the first footprint and gives those samples full "yard" weight. `:264` writes it as
    `data[k+1] = 255`. The shader `groundSettledSurface` (`:276-290`) maps yard weight 1 to
    `compacted = mix(tilled*1.18, vec3(0.28,0.271,0.242), …)`, a flat earth tone with no paving branch.
  - **Confirmed:** the settled mask is `SETTLED_MASK_SIDE = 64` per tile (`:6`), so its texels are metres
    wide. Open lots get `openLot`, which is dry grass or tilled soil, and in the dry-climate styles (`dryClimate`,
    `:194-201`, 0.96 for the Alentejo and the Algarve) that renders as the beige smear.
  - **Inferred:** the W205 near-field triplanar grain does not reach this settled branch. The ground carries no
    detail at the feet.
- **Fix direction:**
  - In urban and historic-centre context, turn the street-to-façade frontage into **paving**: extend the
    sidewalk surface, using the region's calçada, sett or slab material and its kerb, up to the first façade.
    Keep compacted earth only in rural hamlets (rank-0 places outside a historic-centre polygon).
  - Give the remaining open settled lots a material with near-field grain: gravel, sparse weeds, worn paths and
    stones. Reuse the W205 detail layer, and break the 64² mask with sub-texel noise.
  - Add an eye-level QA metric: the share of frame below the horizon covered by settled-earth weight, at the
    14 `wave30-street.json` poses. The target is under 5 % in historic centres.
- **Verify poses:** `castelo-de-vide-eye`, `marvao-eye`, `chaves-eye` and `moura-eye` from
  `tools/qa/cameras/wave30-street.json`. For example:
  `{"name":"castelo-de-vide-eye","lat":39.416022,"lon":-7.455811,"yaw":-1.201,"pitch":-0.04,"time":11,"date":"2026-06-21","wait":70,"weather":"clear_nortada","mode":"fly"}`.

### 2. Roof edges render as dotted white stitching, and roofs are flat single-colour sheets

- **Images:**
  - `tour-w31/baixa-noon.png` 700-920, 540-650 (crop `rv31/baixa-eave.png`, ×5): every roof perimeter carries a
    dashed cream-and-dark line, like stitching.
  - The same line shows across the whole Baixa (crop `rv31/baixa-roofs.png`) and on the Alfama eaves in
    `alfama-golden.png` 820-1100, 470-560 (crop `rv31/alfama-roofs.png`).
  - The roofs themselves are uniform terracotta planes with no tile courses, weathering or patching (Baixa,
    Alfama, `braga-rain` crop `rv31/braga-roofs.png`, Coimbra, Nazaré, Évora, Pinhão).
- **What is wrong:**
  - Seen from 100–300 m, a Lisbon roofscape is the defining view of the city. Its eaves are a thin dark shadow
    line under a projecting *beirado*, never a dotted white outline.
  - The tiles themselves read as fine parallel courses. Roofs vary from fresh orange to grey-brown with lichen
    and soot; skylights, dormers (*trapeiras* in the Baixa) and chimneys break them up.
  - Here every roof is a cardboard slab with a sewn hem.
- **Impact:** every aerial city frame (6 of the 40 tour poses, plus all flight).
- **Cause:**
  - **Inferred:** `client/buildings/build.js:978` adds a historic cornice box 0.17 × 0.18 m in the trim
    colour, and `:979-983` add eave courses 0.08 m high. At 150 m in this frame one pixel spans about 0.13 m, so
    these sub-pixel boxes alias into alternating trim and shadow dashes.
  - **Inferred:** the tile relief (`ROOF_SURFACE`, `client/buildings/appearance.js:50`) is filtered out at
    distance, and nothing replaces it with a far-field tile-course or weathering term, so the roof collapses to
    its base colour.
- **Fix direction:**
  - Fade the cornice and eave-course boxes out by screen size, or fold them into the façade or roof shader as an
    anti-aliased line beyond about 40 m. The dark under-eave shadow should survive; the cream highlight should
    not.
  - Add a far-field roof term: anti-aliased tile courses along the slope, plus a per-roof and per-pitch
    weathering variance in hue, value and lichen patches.
  - Make chimneys and dormers read at 150 m in the Baixa. The code exists (`build.js:846-1010`); check their
    probability and size there.
- **Verify pose:** the tour `baixa-noon`
  (`{"name":"baixa-noon","lat":38.7098,"lon":-9.1446,"h":155,"yaw":-1.35,"pitch":-0.29,"time":12.5,"date":"2026-06-21"}`),
  with `alfama-golden` as a second control.

### 3. Far terrain glows pale after sunset, brighter than the sky behind it

- **Images:**
  - `tour-w31/faro.png` 300-1000, 215-285 (crop `rv31/faro-horizon.png`, ×2) at 21:15: the Serra do Caldeirão
    is a pale mauve-grey band, (107, 98, 97), above the lit city. The twilight sky just above it is darker,
    (101, 78, 75).
  - `tour-w31/horta.png` 540-1140, 220-330 (crop `rv31/horta-pico.png`) at 21:42: Pico is a flat
    putty-coloured cone, (95, 89, 88), against a dark sky, (41, 37, 51), and a dark sea, (54, 59, 67). It is
    unchanged from w30.
  - It is milder at `angra.png` 380-1280, 195-260 (21:33).
- **What is wrong:** after sunset, distant mountains seen away from the afterglow are dark blue-grey
  silhouettes, darker than the sky behind them. Pico from Horta at blue hour is an indigo cone with, at most,
  a faint pink summit. A pale glowing island reads as a painted backdrop.
- **Impact:** every dusk and blue-hour aerial view, which covers 4 of the 40 tour poses (Faro, Horta, Angra
  and Belém at the edge) and the default "sunset flight".
- **Cause:**
  - **Confirmed:** `client/sky/atmosphere.js:83-87` `diffuseSkyLight().fogColor` adds a warm term,
    `warm*0.31` (red), with `warm = smooth(-9,0,elev)*(1-smooth(5,27,elev))`. That term peaks between 0° and −9°
    solar elevation and is the same in every view direction. At −3° it gives a linear fog colour of about
    (0.39, 0.28, 0.26).
  - **Confirmed:** `client/sky/plugin.js:499` then keeps 35 % of it whatever the light:
    `multiplyScalar(lerp(1, light.diffuse, 0.65))`.
  - **Inferred:** `client/sky/chunks.js:113-120` mixes every distant terrain fragment towards this constant
    colour, so far land converges to a bright warm grey that does not depend on azimuth.
- **Fix direction:**
  - Make the twilight fog colour follow the view azimuth relative to the sun, as the aerial LUT already does
    (`portugalSkyAngles`): warm towards the sunset and blue-grey and dark on the anti-sun side.
  - Never let far-terrain in-scatter exceed the sky radiance just above the horizon in the same direction.
  - Scale the 35 % floor by `uNight`.
- **Verify poses:** the tour `faro` (`"lat":37.0122,"lon":-7.935,"h":80,"yaw":0.12,"pitch":-0.2,"time":21.25`)
  and `horta` (`"lat":38.529,"lon":-28.628,"h":150,"yaw":-1.45,"pitch":-0.1,"time":21.7`). Use `alfama-night`
  as a control that must keep its dark horizon.

### 4. The Arrábida maquis is still a carpet of lily-pad discs

- **Images:** `tour-w31/arrabida.png` 0-1040, 280-640 (crop `rv31/arr.png`, ×2). Flat, glossy ovals 15–30 m
  across, each with a lit rim and a dark skirt, cover the whole near slope. The far slope (upper third) has the
  right fine grain.
- **What is wrong:** the Serra da Arrábida's south face is a dense, knee-to-head-high Mediterranean maquis of
  kermes oak, lentisk, wild olive, strawberry tree and *Phillyrea*. From 230 m it is a fine, rough, dark-olive
  texture with grey limestone showing through, not floating discs.
- **Status:** not open in the list. W216 closed defect 147 for trees, but its round-4 scope decision returned
  the Arrábida scrub to HEAD byte-identical (FINDINGS W216 row; `client/landscape/NOTES.md`, "W216", round 4).
  The tour's most iconic forested coast therefore still shows the original defect.
- **Cause (confirmed):**
  - `client/landscape/canopy.js:52-60` `arrabidaCrownWeight` sends the generic broadleaf envelopes on the
    massif to `MAQUIS_CANOPY`. Those use `AERIAL_DIMENSIONS` widths of 22–24 m (`:96-99`) with the `SCRUB`
    scatter shader and mesh (NOTES, W216 round 4).
  - The result is one 20–30 m smooth lobe per stand envelope.
- **Fix direction:**
  - Give the maquis its own scale: 1.5–4 m shrub clumps at high density, with a canopy-tint ground term between
    them, and limestone outcrops on steep ground.
  - Alternatively, render the stand as a textured canopy surface (a rough height or normal field) rather than
    instances.
  - Keep the W216 tree results unchanged, and add an Arrábida-only lobe-diameter metric (median below 5 m).
- **Verify pose:**
  `{"name":"arrabida-forest-15h","lat":38.475,"lon":-8.981,"h":230,"yaw":0.72,"pitch":-0.16,"time":15,"date":"2026-06-21","weather":"clear_nortada"}`,
  plus the tour `arrabida` at 19:57.

### 5. Granite uplands: Monsanto tors are stacked mushrooms; Estrela tors are evenly sprinkled; the ground is camouflage

- **Images:**
  - `tour-w31/monsanto.png` 380-980, 320-620 (crop `rv31/mons-tors.png`, ×2): about a hundred near-identical
    pale-grey "mushrooms", a domed cap on a narrower waist, are scattered at even spacing over a smooth pale-grey
    hill. The hill carries square-edged green and grey camouflage blotches.
  - The same frame at 220-620, 280-430 (crop `rv31/mons-walls.png`) shows the castle on the bare grey dome. The
    image is unchanged from w30.
  - `serra-da-estrela.png` 0-1040, 360-720 (crop `rv31/estrela.png`): small, equal stacks sit 40–80 m apart over
    the whole plateau like litter, on a grey and green blotch noise.
- **What is wrong:**
  - Monsanto, "the most Portuguese village", is defined by colossal rounded corestones, 5–20 m, piled and wedged
    against each other. Houses are built under and between them, and the hill between the boulders is scrub,
    oak and olive, not a bald grey dome.
  - The Torre plateau shows glacially scoured granite pavements, boulder fields and big outcrops on cervunal
    grass, clustered on rises and in hollows.
  - A repeated mushroom silhouette and a uniform sprinkle read as procedural.
- **Status:** defect 85 was "closed for the aerial view" and 37 was folded into it. The mushroom form is new
  information, and both hero poses still fail at first glance.
- **Cause:**
  - **Confirmed:** `client/landscape/models.js:347`. The tor profile
    `[[0,0.92],[0.23,1],[0.49,0.69],[0.69,0.88],[0.9,0.60]]` pinches to 0.69 at half height and re-widens to
    0.88. That makes every tor a cap on a stem. The comment at `:345-346` calls it "a recessed course".
  - **Confirmed:** `client/landscape/monsanto.js:80-90` places Monsanto clusters on a 31 m pitch over a circular
    hill mask. `visitUplandGraniteTors` (`:94-135`) uses one jittered candidate per 37 m cell with sizes of
    3.5–7.7 m. Nothing clusters them or produces large outcrops.
  - **Uncertain:** whether the near-field camouflage is the L0 rock-exposure mask or W222's landcover raster.
- **Fix direction:**
  - Replace the waisted profile with rounded corestones: convex, sometimes split and sometimes stacked offset,
    without a neck.
  - Add a size distribution with a heavy tail (a few 10–20 m blocks at Monsanto) and cluster placement with
    boulder fields and bare gaps.
  - At Monsanto, put scrub, oak and olive cover between the boulders instead of the bare dome tint.
- **Verify poses:** the tour `monsanto`
  (`{"name":"monsanto","lat":40.039,"lon":-7.115,"h":820,"yaw":3.14,"pitch":-0.3,"time":12,"date":"2026-06-21"}`)
  and the tour `serra-da-estrela`.

### 6. In Sintra fog the sea shows as a clear sky-blue band at the horizon

- **Images:** `tour-w31/sintra-overcast.png` 0-1280, 228-268 (crop `rv31/sintra-band.png`). The band samples
  (143, 180, 212) at 100-300, 240-255, against the fog above it, (153, 163, 174), and the fogged land below,
  (158, 169, 180). It is identical in w30.
- **What is wrong:** inside a Sintra fog bank, where the nearest crowns already fade within 300 m, the Atlantic
  10 km away cannot be seen. Here it reads as a clear summer sea seen through a gap, which breaks the fog
  showcase.
- **Cause (medium confidence):**
  - `client/ocean/horizon.js:86-96` `seaSkyHorizon` fogs the sea's horizon radiance over a fixed 6 300 m path.
    It caps the mix at `0.86 - 0.48*smoothstep(0,0.35,ray.y)` and uses the ocean's own `oFogBase`, `fogScale`
    (`:113-120`).
  - The terrain is fogged by `portugalLocalFog` with the sky's `uSkyFogBase`, which is set from the ground under
    the camera (`client/sky/plugin.js:650-655`).
  - Land and sea at the same distance therefore receive different fog.
- **Fix direction:**
  - Fog the ocean surface and its horizon with exactly the terrain's path integral: the same base, the same
    height scale and the real distance. Remove the 0.86 cap when the density exceeds the fair-air range.
  - Add a test that terrain and sea pixels at equal distance differ by under 2 % in luminance under
    `fog_sintra` and `morning_mist_douro`.
- **Verify pose:**
  `{"name":"sintra-fog-west","lat":38.786,"lon":-9.388,"h":540,"yaw":1.571,"pitch":-0.05,"time":13,"date":"2026-06-21","weather":"fog_sintra"}`,
  plus the tour `sintra-overcast`.

### 7. Street-tree crowns at eye level are low-poly gems with flat lime-green undersides

- **Images:**
  - `street-w31/braganca-cidadela-eye.png` 840-1280, 200-500 (crop `rv31/brag-tree.png`, ×2): a large,
    perfectly flat, bright lime polygon forms the underside of a crown over the pavement. The faceted lobes
    show hard planar faces, and a trunk ends in a sharp horizontal cut.
  - `vinhais-eye.png` 0-560, 100-240 (crop `rv31/vinhais-trees.png`), `moura-eye.png` 590-770, 180-300 and
    `vila-vicosa-eye.png` 0-210, 100-240 show the same cut-gem crowns.
- **What is wrong:**
  - Under a plane or lime tree in Bragança you see a dark, dappled leaf mass with light gaps and branches; the
    underside is the darkest part of the crown.
  - A flat sunlit facet under the crown is physically inverted, and the 7-sided lobes read as gemstones.
- **Status:** defects 27 and 34 were closed as "stylised, not faceted" from an aerial pose
  (`d27-d34-rossio-trees`). At eye level, which is where these props are seen, the facets dominate.
- **Cause:**
  - **Confirmed:** `client/props/crowns.js:22-47` builds each near lobe with `sides = 7` (5 or 8 tapered) and a
    small `bulge`.
  - **Inferred:** the flat underside is the lobe's bottom cap, lit by the hemisphere ground colour or a
    flipped normal.
- **Fix direction:**
  - Darken and occlude crown undersides: an AO term by latitude and a normal bent upward toward the crown
    centre.
  - Raise the lobe resolution for the near LOD, or add alpha-cut leaf cards or a dithered leaf mask on the lobe
    silhouettes so the outline breaks up.
  - Keep the far LOD as it is.
- **Verify poses:** `braganca-cidadela-eye`
  (`{"name":"braganca-cidadela-eye","lat":41.802797,"lon":-6.755524,"yaw":1.5,"pitch":-0.04,"time":11,"date":"2026-06-21","weather":"clear_nortada","mode":"fly"}`)
  and `vinhais-eye`.

### 8. Cabo Girão reads as two stacked walls with a green sawtooth seam

- **Images:** `tour-w31/cabo-girao.png` 80-980, 250-510 (crop `rv31/gir.png`). A lower cliff sheet with a
  green, toothed crest line runs across the face at about one third of its height, in front of a darker upper
  face. Both have the same evenly spaced horizontal red bands, so the cliff reads like a layer cake.
- **What is wrong:** Cabo Girão is one continuous, 580 m, near-vertical basalt and tuff face. It is dark grey and
  brown with irregular reddish scoria beds, vegetated ledges and gullies, and the terraced *fajãs* sit only at
  its foot. A mid-height crest line makes it look like two props.
- **Status:** this was w30's lower-priority item 9; it was never filed and is unchanged.
- **Cause (inferred):** the coastal-survey cliff mesh (`client/landscape/cliffs.js`) ends below the DEM crest,
  and the terrain's steep-slope finish carries the rest. The green sawtooth is the terrain's vegetation edge
  showing between the two finishes.
- **Fix direction:**
  - Extend the cliff mesh to the DEM crest (or blend the terrain finish into the cliff's albedo and bands
    across the seam).
  - Suppress vegetation on slopes over about 60° on volcanic scarps.
  - Vary the bed spacing and thickness on volcanic scarps so they do not read as a regular stripe.
- **Verify pose:** the tour `cabo-girao`
  (`{"name":"cabo-girao","lat":32.6422,"lon":-17.005,"h":300,"yaw":0,"pitch":0,"time":12.5,"date":"2026-06-21"}`).

### 9. Ribeira: the Cubo fountain is a cyan lake blob with a sand shore on granite paving

- **Images:** `tour-w31/ribeira-quay.png` 690-770, 380-415 (crop `rv31/rq-cyan.png`, ×5). An irregular,
  raster-edged turquoise patch with a pale beige rim lies flat on the grey Praça da Ribeira paving, 40 m from
  the camera, in the middle of the tour's hero frame.
- **What is wrong:** the Cubo da Ribeira is a dark granite basin with José Rodrigues's bronze cube in it. The
  water is shallow, dark and reflective inside a stone kerb. It has no turquoise and no sand.
- **Cause (medium confidence):**
  - `client/ground/areas.js:600` skips `AREA.WATER` polygons, so a small mapped fountain basin goes down the
    lake path in Ocean.
  - The pale fringe matches a lake shore regime (`client/ocean/lake-shores.js`), and the soft cyan matches the
    ground-bitmap water paint, the same mechanism as the closed defect 139 for pools.
- **Fix direction:**
  - Classify urban water polygons under about 500 m² inside plazas, or tagged `amenity=fountain`, as
    *basins*: a flat water surface 10–20 cm below a stone kerb ring, with no shore band and no bitmap tint.
  - Audit the national count: water polygons inside `AREA.PLAZA` or `PARK`.
- **Verify pose:** the tour `ribeira-quay`
  (`{"name":"ribeira-quay","lat":41.1398,"lon":-8.613,"h":14,"yaw":0,"pitch":-0.1,"time":12.5,"date":"2026-06-21"}`).

### 10. The Mondego at Coimbra is an opaque mint-green sheet with no reflection

- **Images:** `tour-w31/coimbra.png` 380-1280, 500-650 (crop `rv31/coimbra-river.png`): (68, 108, 92) to
  (91, 120, 102), with fine horizontal banding. It shows no sky and no reflection of the Choupal trees on the
  far bank, at a grazing view of about 7°.
- **What is wrong:** behind the Açude-Ponte, the Mondego at Coimbra is a calm, broad mirror. At this angle it
  reflects the sky and the wooded bank strongly, and its own colour is a brown-green. Compare the Douro in
  `ribeira-bridge.png`, which reads right.
- **Cause (medium confidence):** the reach has its own profile (`client/ocean/water-optics.js:44`,
  `river-reaches.js:12`). The fresnel and sky term for `P.MONDEGO` (`water-optics.js:365` gates open-sky
  reflection on the Douro-to-Mondego range) appears to be dominated by the body pigment.
- **Fix direction:** check the Mondego against the Douro profile at the same grazing angle. Target a reflected
  share of 30 % or more at 7°, and use a darker, browner body.
- **Verify pose:**
  `{"name":"coimbra-mondego-grazing","lat":40.2035,"lon":-8.4335,"h":45,"yaw":-0.97,"pitch":-0.06,"time":12.5,"date":"2026-06-21"}`,
  plus the tour `coimbra`.

### 11. Sé de Évora: "granite" reads as orange sponge, and the rose window as a wagon wheel

- **Images:** `tour-w31/evora.png` 860-1280, 0-560 (crop `rv31/evora-se.png`): a sandy-orange wall with coarse
  0.3–0.5 m blotch noise and no ashlar coursing. The round window is eight thick spokes from a hub. The pose
  sits about 3 m from the tower, which is a pose problem as well.
- **What is wrong:** the Sé is grey granite ashlar with visible courses, warm only in raking sun. Its rose
  windows have tracery: a ring of small lights or petals, not cart spokes.
- **Owner:** `client/landmarks/sul/index.js:29` (`civic.evoraCathedral`, the `granite` palette) and the shared
  landmark granite texture (W179). Confidence medium.
- **Verify pose:**
  `{"name":"se-evora-west-50m","lat":38.5717,"lon":-7.9085,"h":360,"yaw":-1.57,"pitch":-0.2,"time":12.5,"date":"2026-06-21"}`,
  and re-aim the tour `evora` pose away from the tower.

### 12. Shadow-map stair-steps along pavement shadows at eye level

- **Images:** `street-w31/moura-eye.png` 590-760, 420-620 (crop `rv31/moura-shadow.png`, ×3). The edge of the
  building shadow on the calçada is a regular sawtooth with teeth about 0.3 m apart.
- **Owner:** `client/render/shadows.js` (cascade split, filtering). Confidence medium.
- **Fix direction:** tighten the first cascade near the player at eye height, and use PCF or PCSS filtering.
- **Verify pose:** `moura-eye`.

### 13. Breaking surf inside the sheltered Marina da Horta

- **Images:** `tour-w31/horta.png` 880-980, 480-650 (crop `rv31/horta-harbour.png`). White breaking foam
  runs along the inner quay wall of the marina basin, behind the breakwater.
- **What is wrong:** the Marina da Horta is sheltered water; its walls show at most a lapping line.
- **Owner:** `client/ocean`: the shore foam needs a fetch or shelter term behind mapped breakwaters.
  Confidence medium-low.
- **Verify pose:**
  `{"name":"horta-marina-13h","lat":38.529,"lon":-28.628,"h":150,"yaw":-1.45,"pitch":-0.25,"time":13,"date":"2026-06-21"}`.

### Lower priority

14. **Espichel's grey wedge boxes** (`espichel.png` 1155-1200, 300-320 and 1235-1280, 330-355; crop
    `rv31/esp-boxes.png`, ×4). These are two open-topped grey boxes with flat blue-grey tops on the headland
    grass. They were w30's item 11 and were never filed. The flat tops suggest a pool or tank surface; check
    `client/ground/pool-terraces.js` and `areas.js:602` against OSM there. Owner: to diagnose.
15. **Raised cream slabs on paving:**
    - `chaves-eye.png` 640-670, 400-545 (crop `rv31/chaves-blocks.png`): a row of pale blocks down the street;
    - `serpa-eye.png` 140-250, 555-600 and 400-440, 450-460 (crop `rv31/serpa-planks.png`): plank-like slabs;
    - `castelo-de-vide-eye.png` 580-620, 600-620 (crop `rv31/cdv-paper.png`).

    They read as litter. One hypothesis is the manhole decor (`client/decor/build.js:231-241`: a cover plus a
    horizontal label plate 9 cm above it), but the sizes do not all match. Owner: to diagnose.
16. **A leaning tower at Ponta Delgada** (`ponta-delgada.png` 1040-1100, 185-265; crops `rv31/pd-tower.png`
    and `pd-tower-w30.png`). A 20-storey lit tower leans left at the top on the right of the frame. The camera
    pitch would lean it the other way. Low confidence; check the building record.

### Checked and not filed

- `ribeira-bridge`: the tan strip along the river is the sunlit granite Cais da Ribeira; it reads right
  (crop `rv31/rb-bank.png`).
- `angra`: the dark, flat basin inside the marina breakwater (crop `rv31/angra-marina.png`) is the same in
  w30. It is dusk water with the W212 sun-following body light. It is not clearly wrong, but it is worth a
  daytime look.
- `ria-formosa`: the lagoon reads as open water to the barrier islands. That is plausible at high tide; it is
  not filed without a tide reference.
- `nazare` beach (crop `rv31/naz-beach.png`): the wet and dry sand boundary is an 8–15 m staircase. This
  belongs to the landcover-staircase family (W222) if W222's filter also covers L0. Otherwise it is a follow-up.
- `marinha`: chocolate-brown faceted cliffs (crop `rv31/mar-cliff.png`) are covered by the open defect 45
  residual. Real Marinha calcarenite is honey-ochre; add colour to that residual when it is next worked.
- `espichel` (crop `rv31/esp-streaks.png`): diagonal soft dark streaks across the cliffs and grass are cloud
  shadows from streaky cloud. They are plausible.
- Vehicles are still boxy at eye level (Alcoutim, Mértola, Miranda). Defect 100 was closed; this is not clearly
  worse.
- `boavista` (camera inside a crown) and `evora` (camera against the Sé tower) are pose issues, owned by
  `tools/qa`.
- Square paving grids (Évora, Nazaré, Serpa, Faro, Belém) are W220 and excluded. Pico, Roca, the montado and the
  far staircases are W222 and excluded.
