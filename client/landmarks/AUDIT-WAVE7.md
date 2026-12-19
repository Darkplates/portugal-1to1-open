# Wave 7 landmark placement audit

Measured 547 entries in the six registries using local OSM features-v4, tiles-v5, and the existing procedural models at High. 17 anchors moved by more than 5 m. 298 building records differ from the live bake in 36 owning L2 cells.

- **Offset** is the projected distance from the root to the selected OSM polygon centroid, length-weighted line centre or point. The major bridges use paired spans. The Bom Jesus stairway uses the Pórtico–Adro chord. The Torre Vasco da Gama uses the shaft as origin and the shaft-to-hotel alignment as bearing control. The Pena entries use the red and yellow component centres. Raw PBF controls supplement missing whitelisted ways at the Águas Livres, Água de Prata and Almendres.
- **Generic overlap** gives `vertical / plan` counts of distinct L0 building IDs, followed by up to four IDs with the most measured vertical overlap. The model mesh projection uses 0.75 m samples, coarsened for the longest models to about 1,400 samples per axis. The test respects building holes, the baked height interval, and visibility exclusions for underground objects, replaced buildings and outlines with parts. The second count also includes objects passing above or below the model. The projected min/max height is an envelope, so individual cavities and sub-sample overlaps still require visual review.
- **Bearing** gives model/grid bearings clockwise from north modulo 180°. A dash means either envelope is near-square, point-like or lacks an interpretable long axis. For compound layouts the model bearing covers the full silhouette and the survey bearing may describe one component. The registry keeps the surveyed frame when rotating the whole model would displace individually fitted components.
- **Sea datum** gives the terrain under the root and the absolute model height range in metres. A sea root is at 0 m. Many builders deliberately add a deck, bridge or terrain offset internally.
- The measurements describe the current models against the already published L0 tiles. The changes column lists the rebake effect separately. Models continue to use their existing anchor-tile lifetime and coarser tile fallback.
- OSM data © OpenStreetMap contributors, ODbL. Elevations come from the Copernicus-derived tiles-v5.

## Ten largest horizontal corrections

Use the rebaked data in the integrated client at High, with clear weather on 4 December 2026 at 15:00 local time. Teleport exactly to the new anchor, allow L0 tiles to finish streaming, then set the fly camera. The bearing is clockwise from grid north from the anchor towards the camera. Heights are absolute metres.

| Landmark | Move m | Teleport lat, lon | Camera bearing | Distance m | Camera height m | Aim height m |
|---|---:|---|---:|---:|---:|---:|
| `aqueduto-das-aguas-livres` | 507.3 | 38.72998255, -9.17010533 | 235 | 330 | 145 | 88 |
| `torre-vasco-da-gama` | 157.2 | 38.77474450, -9.09133580 | 132 | 220 | 110 | 63 |
| `bom-jesus-do-monte` | 111.1 | 41.55432972, -8.37931971 | 252 | 240 | 397 | 345 |
| `casa-da-musica` | 90.9 | 41.15885198, -8.63078250 | 135 | 105 | 117 | 98 |
| `torre-da-universidade-de-coimbra` | 53.8 | 40.20779536, -8.42647930 | 137 | 52 | 137 | 114 |
| `mosteiro-da-batalha` | 52.1 | 39.65878866, -8.82582314 | 232 | 150 | 115 | 86 |
| `mosteiro-dos-jeronimos` | 48.2 | 38.69757100, -9.20643800 | 181 | 220 | 62 | 20 |
| `convento-de-cristo-charola` | 48.0 | 39.60360941, -8.41900407 | 116 | 68 | 153 | 130 |
| `farol-do-cabo-de-sao-vicente` | 46.2 | 37.02297332, -8.99653455 | 250 | 96 | 64 | 32 |
| `monumento-a-luis-de-camoes` | 46.0 | 38.71057382, -9.14347839 | 140 | 30 | 57 | 51 |

Use the same date and time for two additional checks. At the Gil Eannes, teleport to `(41.69012310, -8.83031210)` and use bearing 135°, distance 115 m, camera 45 m and aim 8 m. At Cabo Girão, teleport to `(32.65648094, -17.00445271)` and use bearing 194°, distance 65 m, camera 607 m and aim 584.75 m. Check the deck join from the landward path as well.

With `?manual=1`, call `game.step(1, 0)` between worker turns and allow the target L0 group to finish streaming before setting the camera.

```js
const { project, zoneForLonLat } = await import('/shared/geo.js');
const game = window.__game;
await game.teleport(lat, lon, { exact: true });
game.setTime(15);
// After streaming the destination, set the fly pose.
const [e, n] = project(zoneForLonLat(lon, lat), lon, lat);
const angle = bearing * Math.PI / 180;
const de = Math.sin(angle) * distance, dn = Math.cos(angle) * distance;
Object.assign(game.player, {
  mode: 'fly', e: e + de, n: n + dn, h: cameraHeight,
  yaw: Math.atan2(de, -dn), pitch: Math.atan2(aimHeight - cameraHeight, distance),
});
game.step(1, 0);
```

## L2 cells requiring a rebake

The cells use the baker’s building bbox ownership rule. The signed IDs show which records set or clear `BF.LANDMARK` relative to v5. Regenerate `places.json` for the moved anchors. Coordinates-only and rotation-only edits do not by themselves require new tile flags.

| Cell | Set replacement | Restore generic |
|---|---|---|
| `0/-2_24` | `346365691, 807304448, 807304449, 807304450, 807304451, 807304452, 807304453, 807304454` | — |
| `0/-3_-1` | `462184109` | — |
| `0/-3_9` | `622679723` | — |
| `0/-3_25` | `953084306, 1539539849` | — |
| `0/-4_-34` | `810164986, 810164987, 810164988, 810164989, 810164990` | — |
| `0/-4_7` | `115574903, 1067045035, 1067045036, 1067045037, 1067045038, 1067045039, 1067045042, 1067045043, 1067045044, 1067045045, 1067045046, 1575137019, 1575137021` | — |
| `0/-5_19` | `-20081531, 98835889, 226919392, 1038770627, 1431136435, 1431136436, 1431136437, 1434651965, 1434651966, 1434651967, 1434651968, 1466745150, 1466752226, 1467992292, 1499793856` | — |
| `0/-5_20` | `125513778, 125513780, 125513781, 385795745, 385795746, 395125610, 396800618, 673147201, 673147202, 673147203, 1094734109, 1094734110, 1094734111, 1094734114, 1094734116, 1094734117, 1094734118, 1094734119, 1362066460, 1427108120, 1427108121, 1427108122, 1427108123, 1427108126, 1427108127, 1452661429, 1452661430, 1452661431, 1452661432, 1466745145, 1466745151, 1467992293, 1468761217, 1560552259, 1560552260, 1560552261, 1560552262, 1560552263, 1560552264, 1560552265, 1560552266, 1560552268, 1560552269, 1560552270, 1560552271, 1560552272, 1560552273, 1560552274, 1560552275, 1560552276, 1560552277, 1560552278, 1560552279, 1560552280, 1560552281, 1560552282, 1584611734` | — |
| `0/-6_-1` | `159969942, 359248790, 359248795, 359248796, 1258380908` | `-13774232, 359248783, 359248789, 359248791, 359248792, 359248793, 359248794` |
| `0/-6_-35` | `93158518, 766531698` | — |
| `0/-6_3` | `1343864727` | — |
| `0/-6_13` | `1308519397, 1349880912, 1349880913, 1349880914, 1349880915, 1349880916` | — |
| `0/-6_20` | `603359226, 1038322383, 1038322384, 1038322385, 1038322386` | `200493985, 1314938952` |
| `0/-7_22` | `397633056, 445237335, 445237336, 445237337, 445237338, 445237339, 445237340, 445237341, 445237342, 445237343, 445237344, 445237345, 445237346, 445237347, 1431954133` | — |
| `0/-8_-1` | `444670162, 444670163` | — |
| `0/-8_1` | `-10486872, -10483228, -10483227, -10483226, -10483225, -10483224, -10483223, -10482692, -10482691, -10482690, -10482689, -10482688, -10482687, -10482686, -10482685, -10482684, -10482683` | — |
| `0/-10_-1` | `758131656` | — |
| `0/-10_-36` | `156529305, 304565175` | — |
| `0/-11_-5` | `1275468648, 1275468649` | — |
| `0/-11_-12` | `297727868, 297727871` | — |
| `0/-11_-13` | `-21570052, -19151180, -19135703, 39735033, 41683195, 244936539, 244936566, 246699977, 246699978, 246699988, 683006891, 709779004, 709779008, 759763392, 1046307664, 1046307665, 1046307667, 1069599990, 1069599991, 1268291335, 1268291336, 1268291337, 1387098204, 1387099961, 1387099962, 1387099963, 1387099964, 1387099965, 1387099966, 1387100761, 1387100762, 1388114626, 1388114627, 1388114628, 1388124954, 1388124955, 1388126153, 1416113140, 1416113141, 1416113142, 1416113143, 1416113144, 1416113146, 1416113147, 1416113159, 1416113162, 1433747980, 1433747981, 1433747982, 1433747983, 1561006349, 1561006350, 1561006351, 1561006352, 1566332175, 1566332176, 1566332178, 1566332184, 1566332185, 1566332189, 1570044503, 1571587396` | `96595180` |
| `0/-12_-14` | `-20078783, -20078782, -11318401, 118490305, 205986120, 551530666, 696047686, 696047687, 801885031, 1334311196, 1334311197, 1386962089, 1466520766, 1466520767, 1466520768` | `675571483` |
| `0/-14_-12` | `-5877463, 118487634, 118487635, 175811091, 175811093, 175811095, 175811097, 389974175, 390123983, 390123990, 390175388, 390376662, 390566115` | — |
| `0/1_-35` | `304951869, 304951871, 304951874, 304951876` | — |
| `0/2_13` | `616359883, 616359884` | — |
| `0/3_-36` | `1367293659, 1367293660, 1367293661, 1367293662` | — |
| `0/5_-35` | `1578263110` | — |
| `0/6_-35` | `1369706107, 1369706108` | — |
| `0/6_20` | `1216924709, 1216924710, 1216924711` | — |
| `0/7_-6` | `1230166616, 1230166617, 1230166622` | — |
| `0/8_-17` | `135078085` | — |
| `0/10_-11` | `612300131, 1157657264, 1157657265` | — |
| `0/10_9` | `816451091, 816451092` | — |
| `1/-2_-3` | `546446458, 1501558739, 1501558740, 1501558741` | — |
| `3/-9_-1` | `1410189627, 1410189628, 1410189629, 1410189630, 1410189631` | — |
| `4/-1_2` | `1210597131` | — |

## Per-landmark measurements

### national (27)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `aqueduto-das-aguas-livres` | `w/95408926` | 0.0 | 11/17 (`1097474630`, `424224967`, `1097775395`, `1097775396`) | 147.4° / 147.4° (0.0°) | — | moved 507.3 m ? yaw +72.4° ? Fit the raw PBF pipeline’s length-weighted centre and overall axis. The straight model approximates a bent arcade. |
| `arco-da-rua-augusta` | `b/41683195` | 0.0 | 6/6 (`41683195`, `-3282309`, `96313048`, `1046307665`) | 71.0° / 73.4° (2.4°) | — | moved 6.9 m ? 4 flag changes |
| `basilica-de-fatima` | `b/1029122076` | 0.0 | 8/8 (`359248790`, `359248795`, `359248796`, `159969942`) | 46.9° / 46.9° (0.0°) | — | moved 14.7 m ? yaw +58.9° ? 12 flag changes ? Aligned the nave and bell tower. Restore adjacent sanctuary and colonnade footprints. |
| `bom-jesus-do-monte` | `b/1539539849` | 0.0 | 3/6 (`1329012950`, `1329048133`, `737049073`) | 76.2° / 76.2° (0.0°) | — | moved 111.1 m ? yaw -11.8° ? structure → replace ? 1 flag changes ? Fit the Pórtico–Adro chord. Preserve adjacent chapels. |
| `casa-da-musica` | `b/603359226` | 0.0 | 1/1 (`603359226`) | — | — | moved 90.9 m ? 3 flag changes ? Use the exact envelope ID. Preserve the oblique model’s yaw and restore unrelated legacy matches. |
| `castelo-de-guimaraes` | `l/346365692` | 2.1 | 11/11 (`346365691`, `807304449`, `807304450`, `807304454`) | 178.3° / 146.7° (31.7°) | — | structure → replace ? 8 flag changes ? Keep the already surveyed wall trace. The envelope bearing includes tower projections. |
| `castelo-dos-mouros` | `a/750508253` | 0.0 | 0/2 | 62.0° / 61.6° (0.4°) | — | moved 19.8 m ? yaw -12.9° |
| `convento-de-cristo-charola` | `b/462184109` | 0.0 | 3/3 (`-6826254`, `462184109`, `462184108`) | — | — | moved 48.0 m ? 1 flag changes ? Replace the rotunda. Keep the parent convent polygon, which also supplies the unmodelled cloisters and wings. |
| `cristo-rei` | `b/87891338` | 0.0 | 0/0 | — | — | moved 24.3 m |
| `elevador-de-santa-justa` | `b/-19134074` | 0.8 | 0/1 | 71.0° / 74.3° (3.3°) | — | Retain surveyed placement |
| `farol-do-cabo-de-sao-vicente` | `p/199182482` | 7.1 | 2/2 (`304565175`, `156529305`) | — | — | moved 46.2 m ? yaw +142.8° ? 2 flag changes ? The lighthouse tower is at local (5.1, −4.9) m. The shifted root places it on the surveyed point. |
| `monumento-a-luis-de-camoes` | `p/5457851239` | 0.0 | 0/0 | — | — | moved 46.0 m |
| `mosteiro-da-batalha` | `b/444670164` | 8.5 | 2/2 (`444670163`, `444670162`) | — | — | moved 52.1 m ? 2 flag changes ? The model nave centre is 8.5 m along local −Z. Its 88° nave axis is within 4.1° of OSM. |
| `mosteiro-dos-jeronimos` | `b/-11318401` | 40.1 | 2/2 (`-11318401`, `-11317880`) | 72.4° / 73.0° (0.6°) | — | moved 48.2 m ? yaw -16.2° ? 2 flag changes ? Fit the church and south front. The full monastery extends north and west of the model. |
| `padrao-dos-descobrimentos` | `b/152327819` | 2.0 | 0/0 | 168.0° / 168.0° (0.0°) | — | yaw -15.0° |
| `palacio-da-pena` | `b/-5877463` | 0.0 | 9/9 (`-5877463`, `390376662`, `389974175`, `390175388`) | 35.9° / 35.9° (0.0°) | — | moved 14.9 m ? yaw +121.9° ? 9 flag changes |
| `ponte-25-de-abril` | `l/22286596` | 0.0 | 5/9 (`205986120`, `696047686`, `551530666`, `696047687`) | 170.8° / 170.8° (0.1°) | 0.0 / 0.0 to 190.5 | structure → replace ? 5 flag changes ? Use paired central spans for placement. The exact building matches cover modelled supports. |
| `ponte-da-arrabida` | `l/460839288` | 0.1 | 4/4 (`1034888768`, `1034888766`, `1034888765`, `1034888767`) | 169.8° / 169.8° (0.0°) | -0.0 / 0.0 to 72.0 | Retain surveyed placement |
| `ponte-dom-luis-i` | `l/98835981` | 0.2 | 7/20 (`1354913354`, `238911300`, `1079535082`, `488671345`) | 167.0° / 166.8° (0.2°) | 0.0 / 0.0 to 63.8 | Retain surveyed placement |
| `ponte-vasco-da-gama` | `l/405372510` | 0.2 | 2/2 (`297727871`, `297727868`) | 98.9° / 98.9° (0.0°) | -0.0 / 0.0 to 150.0 | structure → replace ? 2 flag changes ? Use the paired main carriageways. Replace the two modelled pylon buildings. |
| `se-de-lisboa` | `b/-19372558` | 37.4 | 10/10 (`1416113140`, `1416113162`, `1416113141`, `1416113147`) | 98.0° / 95.9° (2.1°) | — | moved 7.5 m ? 10 flag changes ? Fit the west towers. The OSM relation extends behind the represented nave. |
| `se-do-porto` | `b/210461448` | 2.6 | 24/24 (`1466745145`, `217548857`, `-20081531`, `1466745150`) | 94.7° / 88.8° (5.9°) | — | yaw -3.3° ? 8 flag changes ? Align the nave’s local Z axis to the mapped frontage and nave. The combined cloister and cathedral envelope has a different axis. |
| `templo-romano-de-evora` | `b/92158127` | 0.1 | 0/0 | 149.6° / 149.6° (0.0°) | — | yaw -12.4° |
| `torre-da-universidade-de-coimbra` | `b/115574903` | 0.0 | 1/1 (`115574903`) | — | — | moved 53.8 m ? 1 flag changes ? Align the tower to its own footprint. Its near-square plan has no unique long axis. |
| `torre-de-belem` | `b/-19133566` | 0.0 | 5/7 (`118490305`, `1386962089`, `-20078782`, `-20078783`) | 10.2° / 10.2° (0.0°) | — | moved 5.1 m ? yaw +10.2° ? 7 flag changes |
| `torre-dos-clerigos` | `b/-19151212` | 3.1 | 2/2 (`-19135485`, `247168257`) | — | — | Keep the tower’s existing survey match and retain the adjoining church and house. |
| `torre-vasco-da-gama` | `b/1387099961` | 0.2 | 18/18 (`-19135703`, `-19151180`, `709779008`, `1388124955`) | — | — | moved 157.2 m ? yaw +158.0° ? 19 flag changes ? Place the shaft on its mapped part and orient the Myriad wing towards the mapped hotel. |

### lisboa (104)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `altice-arena` | `b/821784762` | 0.0 | 0/0 | 94.6° / 95.0° (0.5°) | — | Retain surveyed placement |
| `aquario-vasco-da-gama` | `b/144636459` | 0.0 | 0/0 | 95.8° / 96.7° (0.9°) | — | Retain surveyed placement |
| `basilica-da-estrela` | `b/96359439` | 0.0 | 1/1 (`-3241455`) | 14.4° / 14.4° (0.0°) | — | Retain surveyed placement |
| `basilica-dos-martires` | `b/96322177` | 0.0 | 1/1 (`96494582`) | 174.8° / 174.8° (0.0°) | — | Retain surveyed placement |
| `biblioteca-nacional-de-portugal` | `b/172222219` | 9.7 | 3/3 (`244936539`, `244936566`, `244936552`) | 158.2° / 158.2° (0.1°) | — | 2 flag changes ? Keep the surveyed assembly origin relative to its separate control footprints. |
| `boca-do-inferno` | `a/1452983198` | 0.0 | 0/0 | 140.0° / 47.7° (87.7°) | 15.1 / 0.0 to 15.0 | Retain surveyed placement |
| `campo-pequeno` | `b/-8872281` | 0.7 | 5/5 (`1268291337`, `242545120`, `1268291336`, `683006891`) | — | — | 4 flag changes |
| `casa-da-cerca` | `b/148565686` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `casa-das-historias-paula-rego` | `b/556180535` | 0.0 | 0/0 | 168.8° / 167.1° (1.7°) | — | Retain surveyed placement |
| `casa-de-santa-maria-cascais` | `b/556173472` | 1.1 | 0/0 | 167.2° / 167.2° (0.0°) | — | Retain surveyed placement |
| `casa-dos-bicos` | `b/96628628` | 0.0 | 2/2 (`96628625`, `96628611`) | 16.1° / 16.1° (0.0°) | — | Retain surveyed placement |
| `casino-estoril` | `b/28284553` | 0.0 | 0/0 | 15.9° / 15.9° (0.0°) | — | Retain surveyed placement |
| `castelo-de-palmela` | `b/1098963353` | 0.0 | 2/12 (`1098963332`, `1098963356`) | — | — | Retain surveyed placement |
| `castelo-de-sao-jorge` | `b/-19072300` | 11.0 | 9/13 (`96758906`, `246702773`, `246702772`, `662607912`) | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `castelo-de-sesimbra` | `b/461850862` | 0.0 | 2/2 (`461850094`, `734176487`) | 52.9° / 53.4° (0.4°) | — | Retain surveyed placement |
| `cemiterio-dos-prazeres` | `b/-16068546` | 0.0 | 0/0 | 71.0° / 71.2° (0.2°) | — | Retain surveyed placement |
| `central-tejo` | `b/522306708` | 0.0 | 0/0 | 87.6° / 87.6° (0.0°) | — | Retain surveyed placement |
| `centro-cultural-de-belem` | `a/-10093261` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `chalet-da-condessa-d-edla` | `b/170024773` | 0.5 | 0/0 | 33.8° / 33.8° (0.0°) | — | Retain surveyed placement |
| `cidadela-de-cascais` | `a/22947630` | 0.0 | 1/1 (`556173691`) | — | — | Retain surveyed placement |
| `cinema-sao-jorge` | `b/96766860` | 0.0 | 1/1 (`96851683`) | 146.0° / 146.3° (0.3°) | — | Retain surveyed placement |
| `coliseu-dos-recreios` | `b/96390844` | 0.0 | 4/6 (`1561006352`, `1561006351`, `96390839`, `1561006349`) | 142.6° / 142.6° (0.0°) | — | 4 flag changes |
| `conceicao-velha` | `b/96319788` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `convento-de-jesus-setubal` | `b/1577491220` | 0.0 | 0/0 | 82.8° / 82.2° (0.6°) | — | Retain surveyed placement |
| `convento-do-carmo` | `b/-7524055` | 0.0 | 3/3 (`-16716946`, `96301759`, `-8333591`) | 63.4° / 50.3° (13.1°) | — | Retain surveyed placement |
| `convento-dos-capuchos` | `b/172868730` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `cordoaria-nacional` | `b/-3258277` | 7.7 | 3/3 (`1334311196`, `1334311197`, `138150463`) | 79.0° / 79.0° (0.0°) | — | 2 flag changes ? Keep the surveyed assembly origin relative to its separate control footprints. |
| `elevador-da-bica` | `l/1378977865` | 0.0 | 1/1 (`757671388`) | 20.2° / 20.0° (0.2°) | — | Retain surveyed placement |
| `elevador-da-boca-do-vento` | `b/147055942` | 0.0 | 0/0 | 5.5° / 174.6° (10.9°) | 37.9 / 1.6 to 51.6 | Retain surveyed placement |
| `elevador-da-gloria` | `l/1378927509` | 0.0 | 0/0 | 26.5° / 26.9° (0.5°) | — | Retain surveyed placement |
| `elevador-da-lavra` | `l/1378960265` | 0.0 | 1/1 (`1378959195`) | 58.9° / 58.6° (0.3°) | — | Retain surveyed placement |
| `ericeira-igreja-e-arriba` | `b/-18483203` | 0.0 | 6/7 (`871438166`, `673935242`, `871604041`, `871604027`) | 53.4° / 88.6° (35.2°) | — | Retain surveyed placement |
| `estacao-de-santa-apolonia` | `b/9254766` | 0.0 | 0/1 | 41.1° / 41.4° (0.3°) | — | Retain surveyed placement |
| `estacao-do-cais-do-sodre` | `b/285355889` | 0.0 | 1/1 (`636432783`) | 91.7° / 91.7° (0.1°) | — | Retain surveyed placement |
| `estacao-do-rossio` | `b/96530649` | 0.0 | 3/3 (`1337161018`, `96530644`, `96301724`) | 56.3° / 56.1° (0.3°) | — | Retain surveyed placement |
| `estacao-fluvial-sul-e-sueste` | `b/940031675` | 0.0 | 2/2 (`678689419`, `96320882`) | 70.4° / 70.3° (0.1°) | — | Retain surveyed placement |
| `estadio-da-luz` | `b/-9143921` | 0.0 | 1/1 (`308821940`) | 156.6° / 156.8° (0.2°) | — | Retain surveyed placement |
| `estadio-jose-alvalade` | `b/-9159876` | 0.1 | 8/8 (`180926491`, `336762856`, `174189905`, `1182534528`) | — | — | Retain surveyed placement |
| `estatua-de-dom-jose-i` | `b/663318739` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `estufa-fria-de-lisboa` | `b/-13136475` | 12.8 | 2/2 (`-13136747`, `-13136746`) | 38.9° / 41.9° (3.0°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `farol-da-guia` | `b/556080730` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-de-santa-marta` | `b/556173402` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-do-bugio` | `b/-3355116` | 0.1 | 0/0 | — | 5.4 / 0.0 to 21.0 | Retain surveyed placement |
| `farol-do-cabo-da-roca` | `b/-6768086` | 0.1 | 0/0 | 32.8° / 122.4° (89.6°) | — | Retain surveyed placement |
| `fortaleza-de-santiago` | `b/461848417` | 0.0 | 0/1 | 96.6° / 96.6° (0.0°) | — | Retain surveyed placement |
| `fortaleza-de-sao-filipe` | `a/186971486` | 0.0 | 0/0 | 75.1° / 75.0° (0.0°) | — | Retain surveyed placement |
| `forte-de-santo-antonio-da-barra` | `l/27857986` | 4.5 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-sao-bruno` | `b/-6329088` | 0.9 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-sao-juliao-da-barra` | `b/155316963` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fragata-dom-fernando-ii-e-gloria` | `b/155449351` | 0.7 | 0/0 | 106.7° / 103.1° (3.7°) | — | Retain surveyed placement |
| `fundacao-champalimaud` | `b/155331041` | 0.0 | 1/1 (`1123776672`) | — | — | Retain surveyed placement |
| `gare-do-oriente` | `b/-18097447` | 0.0 | 9/9 (`39735033`, `759763392`, `884552859`, `1069599990`) | — | — | 8 flag changes |
| `gare-maritima-de-alcantara` | `b/98960366` | 2.3 | 1/2 (`1144495998`) | 77.3° / 77.3° (0.0°) | — | Retain surveyed placement |
| `gulbenkian` | `b/-17036063` | 0.1 | 3/4 (`675059024`, `1318026504`, `584401595`) | — | — | Retain surveyed placement |
| `hotel-palacio-estoril` | `b/143055976` | 9.7 | 0/0 | 16.7° / 16.6° (0.1°) | — | Keep the authored footprint frame. Its shell or oriented box centre differs from the area centroid used here. |
| `igreja-de-santo-antonio` | `b/96319696` | 0.0 | 1/1 (`96322149`) | 108.4° / 99.6° (8.8°) | — | Retain surveyed placement |
| `igreja-de-sao-domingos` | `b/95408993` | 0.0 | 8/8 (`95408982`, `95408921`, `96306172`, `96306187`) | 114.6° / 114.6° (0.0°) | — | Retain surveyed placement |
| `igreja-de-sao-roque` | `b/1350027072` | 0.0 | 4/5 (`1433472248`, `96293777`, `96293796`, `96494639`) | 177.3° / 177.4° (0.1°) | — | Retain surveyed placement |
| `igreja-e-miradouro-da-graca` | `b/246085829` | 0.0 | 0/0 | 17.4° / 106.2° (88.9°) | — | Retain surveyed placement |
| `lx-factory` | `a/221960606` | 0.0 | 0/0 | 147.8° / 147.8° (0.0°) | — | Retain surveyed placement |
| `maat` | `b/-11381632` | 0.7 | 0/0 | 85.8° / 84.9° (1.0°) | — | Retain surveyed placement |
| `mae-de-agua-das-amoreiras` | `b/95408856` | 0.0 | 1/1 (`920096903`) | — | — | Retain surveyed placement |
| `mercado-da-ribeira` | `b/39729235` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `mercado-do-livramento` | `b/558597406` | 0.0 | 0/0 | 7.1° / 7.1° (0.0°) | — | Retain surveyed placement |
| `miradouro-de-santa-luzia` | `a/169007610` | 0.0 | 0/0 | 32.5° / 39.6° (7.1°) | — | Retain surveyed placement |
| `miradouro-de-sao-pedro-de-alcantara` | `a/40705509` | 0.0 | 0/0 | 139.0° / 155.1° (16.1°) | — | Retain surveyed placement |
| `monumento-marques-de-pombal` | `b/822816252` | 0.0 | 0/0 | 146.7° / 146.7° (0.0°) | — | Retain surveyed placement |
| `museu-condes-de-castro-guimaraes` | `b/-7943775` | 0.8 | 0/1 | 89.5° / 89.5° (0.0°) | — | Retain surveyed placement |
| `museu-do-oriente` | `b/98709799` | 0.2 | 0/0 | 77.6° / 77.6° (0.0°) | — | Retain surveyed placement |
| `museu-nacional-de-arte-antiga` | `b/-22231079` | 0.0 | 0/0 | 61.0° / 61.0° (0.0°) | — | Retain surveyed placement |
| `museu-nacional-do-azulejo` | `b/1451054089` | 0.0 | 2/2 (`248100200`, `248100210`) | — | — | Retain surveyed placement |
| `museu-nacional-dos-coches` | `b/-5363219` | 0.0 | 2/2 (`-15475185`, `-15482509`) | 140.9° / 81.4° (59.5°) | — | Retain surveyed placement |
| `obelisco-dos-restauradores` | `b/663347630` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `oceanario-de-lisboa` | `b/-3084517` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `pacos-do-concelho-lisboa` | `b/95417254` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `palacio-biester` | `b/169666989` | 0.7 | 0/0 | — | — | Retain surveyed placement |
| `palacio-da-ajuda` | `b/-6053715` | 3.9 | 0/0 | — | — | Retain surveyed placement |
| `palacio-de-belem` | `b/-15475183` | 0.0 | 4/4 (`-15475185`, `-15475182`, `-15482509`, `-15482506`) | — | — | Retain surveyed placement |
| `palacio-de-mafra` | `b/-2124974` | 1.7 | 0/0 | — | — | Retain surveyed placement |
| `palacio-de-monserrate` | `b/146132549` | 0.0 | 5/5 (`175811097`, `175811095`, `175811091`, `175811093`) | 139.2° / 139.4° (0.2°) | — | 4 flag changes |
| `palacio-de-queluz` | `b/-3124941` | 1.0 | 0/0 | 144.0° / 144.0° (0.0°) | — | Retain surveyed placement |
| `palacio-de-sao-bento` | `b/-6456903` | 0.8 | 13/13 (`-21570052`, `1566332174`, `1566332184`, `1566332176`) | — | — | 9 flag changes |
| `palacio-de-seteais` | `b/169666987` | 0.0 | 0/0 | 142.8° / 142.8° (0.0°) | — | Retain surveyed placement |
| `palacio-foz` | `b/96188746` | 0.0 | 1/1 (`96188734`) | 129.0° / 145.0° (16.0°) | — | Retain surveyed placement |
| `palacio-fronteira` | `b/145116280` | 0.0 | 3/3 (`1333456025`, `1388744327`, `1388744324`) | 98.0° / 10.2° (87.7°) | — | Retain surveyed placement |
| `palacio-marques-de-pombal-oeiras` | `b/-12422065` | 0.4 | 0/0 | 160.2° / 160.2° (0.0°) | — | Retain surveyed placement |
| `palacio-nacional-de-sintra` | `b/-1633002` | 1.3 | 0/0 | — | — | Retain surveyed placement |
| `palacio-pimenta` | `b/207662487` | 2.4 | 0/0 | 69.5° / 69.5° (0.0°) | — | Retain surveyed placement |
| `panteao-nacional` | `b/9253917` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `pavilhao-carlos-lopes` | `b/33527519` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `pavilhao-de-portugal` | `b/39735031` | 0.0 | 0/0 | 4.2° / 4.2° (0.1°) | — | Retain surveyed placement |
| `pavilhao-do-conhecimento` | `b/-3232954` | 6.9 | 0/0 | 4.2° / 4.2° (0.0°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `praca-do-bocage` | `b/1112474192` | 0.0 | 0/0 | 0.7° / 102.0° (78.7°) | — | Retain surveyed placement |
| `quinta-da-regaleira` | `b/138591899` | 0.0 | 0/0 | 3.8° / 54.1° (50.2°) | — | Retain surveyed placement |
| `rossio-coluna-e-fontes` | `b/663311597` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `santuario-da-peninha` | `a/-13262271` | 0.0 | 0/0 | 86.7° / 136.4° (49.6°) | — | Retain surveyed placement |
| `santuario-do-cabo-espichel` | `b/96521128` | 0.0 | 1/1 (`473617324`) | 93.5° / 77.5° (16.0°) | — | Retain surveyed placement |
| `sao-vicente-de-fora` | `b/-3310877` | 0.6 | 3/3 (`246699988`, `246699977`, `246699978`) | 82.9° / 84.0° (1.1°) | — | 3 flag changes |
| `se-de-setubal` | `b/553359798` | 0.7 | 0/0 | 93.6° / 93.6° (0.0°) | — | Retain surveyed placement |
| `teatro-d-maria-ii` | `b/77473968` | 0.0 | 3/3 (`696491838`, `696491837`, `696491839`) | 72.5° / 72.5° (0.0°) | — | Retain surveyed placement |
| `teatro-nacional-de-sao-carlos` | `b/96321688` | 0.0 | 3/3 (`96636885`, `426369217`, `96636884`) | 174.3° / 174.4° (0.0°) | — | Retain surveyed placement |
| `tecnico-pavilhao-central` | `b/-1347832` | 0.0 | 0/0 | 178.5° / 176.1° (2.4°) | — | Retain surveyed placement |
| `telecabine-lisboa` | `l/33235559` | 0.0 | 1/1 (`1359034372`) | 4.2° / 4.2° (0.0°) | -0.0 / 0.0 to 30.0 | Retain surveyed placement |
| `torres-das-amoreiras` | `b/755751570` | 0.0 | 1/1 (`96502813`) | — | — | Retain surveyed placement |

### norte (91)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `alfandega-do-porto` | `b/-9818049` | 0.0 | 1/1 (`216272582`) | — | — | Retain surveyed placement |
| `antigos-pacos-viana` | `b/240030268` | 0.0 | 0/0 | 131.6° / 131.6° (0.0°) | — | Retain surveyed placement |
| `aqueduto-santa-clara-vila-do-conde` | `l/169908735` | 1957.3 | 1/1 (`1263810032`) | 9.7° / 9.6° (0.0°) | — | The continuous extracted way extends well beyond the elevated arcade modelled here. |
| `arco-da-porta-nova-braga` | `l/1583144516` | 0.0 | 3/3 (`446995813`, `1257535613`, `446995765`) | 172.2° / 82.2° (90.0°) | — | Retain surveyed placement |
| `avenida-aliados` | `a/227888382` | 144.4 | 0/0 | — | — | Keep the avenue ensemble’s root. The first control is the square at its north end. |
| `batalha-centro-de-cinema` | `b/213576697` | 0.0 | 0/0 | 152.3° / 152.3° (0.0°) | — | Retain surveyed placement |
| `bom-jesus-de-matosinhos` | `b/555838650` | 0.0 | 0/0 | 80.3° / 80.3° (0.0°) | — | Retain surveyed placement |
| `cafe-majestic` | `b/365042798` | 0.0 | 1/1 (`223619898`) | 111.1° / 105.7° (5.4°) | — | Retain surveyed placement |
| `camara-porto` | `b/-3012085` | 0.2 | 1/3 (`396800618`) | — | — | 1 flag changes |
| `capela-das-almas` | `b/365610859` | 0.0 | 1/1 (`294083929`) | 106.0° / 106.4° (0.4°) | — | Retain surveyed placement |
| `carmo-carmelitas` | `b/229772731` | 0.0 | 3/4 (`229772730`, `229772733`, `-3080772`) | — | — | Retain surveyed placement |
| `casa-de-cha-da-boa-nova` | `b/154931433` | 0.0 | 0/0 | 177.7° / 6.3° (8.6°) | — | Retain surveyed placement |
| `casa-de-serralves` | `b/167487331` | 0.0 | 0/0 | 103.3° / 103.3° (0.0°) | — | Retain surveyed placement |
| `casino-da-povoa` | `b/442798979` | 0.0 | 0/0 | 108.3° / 108.3° (0.0°) | — | Retain surveyed placement |
| `castelo-de-braganca` | `b/-10662351` | 4.0 | 0/1 | — | — | Retain surveyed placement |
| `castelo-de-lindoso` | `b/165549269` | 0.0 | 4/5 (`1561139517`, `1561139515`, `1561139514`, `1561139516`) | — | — | Retain surveyed placement |
| `castelo-do-queijo` | `b/160503628` | 0.0 | 0/0 | 39.7° / 26.6° (13.1°) | — | Retain surveyed placement |
| `caves-de-gaia` | `b/332930873` | 85.1 | 4/5 (`1079535290`, `332930886`, `332930892`, `332930894`) | 48.3° / 164.2° (64.2°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `coliseu-do-porto` | `b/223346220` | 0.0 | 8/9 (`223618863`, `223205915`, `223346217`, `223434425`) | 51.5° / 51.5° (0.0°) | — | Retain surveyed placement |
| `congregados-braga` | `b/121590117` | 0.0 | 1/1 (`1573164068`) | 172.4° / 172.4° (0.0°) | — | Retain surveyed placement |
| `congregados-porto` | `b/395125611` | 0.0 | 10/10 (`673147202`, `673147203`, `673147201`, `395125610`) | 13.2° / 13.9° (0.7°) | — | 5 flag changes |
| `domus-municipalis` | `b/184186609` | 0.0 | 0/0 | 101.0° / 100.9° (0.1°) | — | Retain surveyed placement |
| `edificio-transparente` | `b/108391028` | 0.0 | 0/0 | 154.0° / 154.0° (0.0°) | — | Retain surveyed placement |
| `escadario-dos-remedios` | `a/894651801` | 257.4 | 1/1 (`980867049`) | 51.1° / 54.1° (3.0°) | — | Use the author’s stair-corridor origin, with the upper terrace as one surveyed control. |
| `espigueiros-de-lindoso` | `p/14223492638` | 35.4 | 0/0 | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `espigueiros-de-soajo` | `b/165589864` | 22.7 | 0/0 | 87.9° / 28.0° (59.9°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `estacao-de-campanha` | `b/125513783` | 0.0 | 5/5 (`1362066460`, `125513778`, `125513780`, `125513781`) | 9.8° / 9.8° (0.0°) | — | 4 flag changes |
| `estacao-do-pinhao` | `b/1216924712` | 0.0 | 4/4 (`1216924709`, `1216924711`, `1216924710`, `127205618`) | 111.7° / 111.6° (0.1°) | — | 3 flag changes |
| `estadio-do-dragao` | `b/-13423683` | 0.1 | 6/6 (`1427108126`, `1427108127`, `1427108122`, `1427108120`) | — | — | 6 flag changes |
| `farol-de-leca` | `b/1424430396` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farolim-de-felgueiras` | `p/1675107645` | 0.0 | 0/0 | — | 0.0 / 2.0 to 12.0 | Retain surveyed placement |
| `fortaleza-de-valenca` | `l/110154942` | 12.4 | 0/0 | 12.9° / 10.4° (2.5°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `forte-santiago-da-barra` | `l/1091914383` | 10.6 | 0/1 | — | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `funicular-dos-guindais` | `l/31573133` | 125.1 | 1/1 (`211472232`) | 23.4° / 24.1° (0.7°) | — | Keep the corridor frame for the whole line and both stations. |
| `gil-eannes` | `b/188629658` | 0.0 | 0/0 | 56.9° / 57.2° (0.3°) | -0.0 / -1.0 to 20.9 | yaw +90.0° ? Re-express the survey in the ship’s fore–aft frame. The hull stays at the same quay and absolute datum. |
| `hospital-de-santo-antonio` | `b/218017180` | 0.0 | 26/27 (`1560552259`, `1560552276`, `1560552280`, `1560552269`) | 169.9° / 169.8° (0.0°) | — | 23 flag changes |
| `igreja-da-lapa-porto` | `b/128828528` | 0.0 | 5/5 (`1452661430`, `1452661429`, `1452661431`, `1452661432`) | 55.5° / 55.0° (0.5°) | — | 4 flag changes |
| `igreja-do-bonfim` | `b/391839915` | 0.0 | 1/3 (`391839934`) | 52.7° / 52.7° (0.0°) | — | Retain surveyed placement |
| `igreja-dos-grilos` | `b/210507308` | 0.0 | 1/1 (`-20005049`) | 147.1° / 147.0° (0.1°) | — | Retain surveyed placement |
| `igreja-romanica-cedofeita` | `b/167490112` | 0.0 | 2/2 (`1034458525`, `1034458524`) | 71.0° / 70.1° (0.9°) | — | Retain surveyed placement |
| `jardim-de-santa-barbara` | `a/22745314` | 0.4 | 0/0 | 73.2° / 77.4° (4.2°) | — | Retain surveyed placement |
| `largo-da-oliveira` | `b/167517737` | 6.3 | 0/0 | 85.6° / 85.7° (0.1°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `livraria-lello` | `b/229270821` | 0.0 | 2/2 (`229270832`, `1503193691`) | 39.0° / 39.1° (0.0°) | — | Retain surveyed placement |
| `matriz-barcelos` | `b/108362149` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `matriz-vila-do-conde` | `b/-15507398` | 0.0 | 14/15 (`445237335`, `445237347`, `445237336`, `445237338`) | 89.6° / 89.6° (0.0°) | — | 15 flag changes |
| `mercado-do-bolhao` | `b/-3046626` | 1.6 | 9/9 (`1094734111`, `1094734119`, `1094734117`, `1094734114`) | 21.4° / 21.5° (0.1°) | — | 8 flag changes |
| `mercado-do-bom-sucesso` | `b/128248156` | 0.0 | 4/5 (`1038322383`, `1038322384`, `1038322386`, `1038322385`) | 14.2° / 162.6° (31.6°) | — | 4 flag changes |
| `mercado-ferreira-borges` | `b/210580232` | 0.0 | 5/5 (`1434651965`, `1434651966`, `1434651967`, `1434651968`) | 179.1° / 179.1° (0.0°) | — | 4 flag changes |
| `mosteiro-de-tibaes` | `b/-2271296` | 1.8 | 0/0 | — | — | Retain surveyed placement |
| `mosteiro-santa-clara-vila-do-conde` | `b/41889716` | 31.1 | 1/1 (`1431961627`) | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `muralhas-fernandinas` | `l/459911510` | 98.3 | 23/25 (`211110347`, `705961453`, `1567139551`, `1567139552`) | 94.4° / 25.6° (68.8°) | — | Keep the wall-set frame across multiple surveyed wall sections. |
| `paco-arquiepiscopal-braga` | `b/-20123877` | 0.0 | 2/2 (`167197844`, `167195710`) | — | — | Retain surveyed placement |
| `paco-dos-condes-barcelos` | `l/833475466` | 28.5 | 0/0 | 93.9° / 82.7° (11.2°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `paco-dos-duques` | `b/-2433235` | 0.3 | 0/0 | — | — | Retain surveyed placement |
| `palacio-da-bolsa` | `b/-5424595` | 1.4 | 3/6 (`226919392`, `1038770627`, `1499793856`) | — | — | 3 flag changes |
| `palacio-de-cristal-porto` | `b/35341148` | 0.2 | 0/0 | — | — | Retain surveyed placement |
| `palacio-de-mateus` | `b/-2001027` | 1.0 | 0/0 | 114.5° / 114.8° (0.3°) | — | Retain surveyed placement |
| `palacio-do-raio` | `b/269246992` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `palacio-dos-carrancas` | `b/-3135010` | 3.6 | 3/3 (`233233999`, `233234968`, `233234970`) | 10.8° / 10.8° (0.0°) | — | Retain surveyed placement |
| `perola-do-bolhao` | `b/226424916` | 0.0 | 1/1 (`226424918`) | 22.5° / 22.5° (0.0°) | — | Retain surveyed placement |
| `piscina-das-mares` | `a/101311936` | 0.4 | 0/0 | 39.2° / 159.0° (60.2°) | — | Retain surveyed placement |
| `ponte-de-lima` | `l/31566172` | 61.7 | 0/0 | 105.1° / 105.1° (0.0°) | 1.5 / 1.0 to 9.0 | Keep the span origin in the modelled deck interval ? the source way includes an unequal approach or lane. |
| `ponte-de-trajano` | `l/397520227` | 0.0 | 4/4 (`1137843673`, `1113198841`, `1113198842`, `1113198843`) | 130.5° / 130.5° (0.0°) | 344.5 / 344.0 to 353.0 | Retain surveyed placement |
| `ponte-do-freixo` | `l/365315019` | 34.6 | 3/4 (`1489073082`, `408939259`, `471184017`) | 178.1° / 178.1° (0.0°) | -0.0 / 0.0 to 28.0 | Keep the span origin in the modelled deck interval ? the source way includes an unequal approach or lane. |
| `ponte-do-infante` | `l/49982592` | 3.9 | 0/0 | 171.3° / 171.3° (0.0°) | 0.0 / 0.0 to 75.0 | Retain surveyed placement |
| `ponte-eiffel-viana` | `l/37614814` | 91.5 | 0/0 | 136.3° / 136.6° (0.3°) | -0.0 / 0.0 to 16.0 | Keep the span origin in the modelled deck interval ? the source way includes an unequal approach or lane. |
| `ponte-maria-pia` | `l/97721378` | 0.1 | 0/0 | 54.4° / 54.4° (0.0°) | 0.0 / 0.0 to 61.0 | Retain surveyed placement |
| `ponte-metalica-da-regua` | `l/93750325` | 0.0 | 0/0 | 21.9° / 21.9° (0.0°) | 45.8 / 45.0 to 63.0 | Retain surveyed placement |
| `ponte-rodoviaria-da-regua` | `l/1346335316` | 0.0 | 0/0 | 20.9° / 20.9° (0.0°) | 45.0 / 45.0 to 74.0 | Retain surveyed placement |
| `ponte-sao-goncalo` | `l/150016241` | 0.0 | 0/0 | 126.0° / 126.0° (0.0°) | 60.6 / 60.0 to 73.0 | Retain surveyed placement |
| `ponte-sao-joao` | `l/14262188` | 11.5 | 2/5 (`1303356432`, `1303356421`) | 48.9° / 49.0° (0.0°) | -0.0 / 0.0 to 66.0 | Keep the span origin in the modelled deck interval ? the source way includes an unequal approach or lane. |
| `reitoria-universidade-porto` | `b/-3047226` | 0.6 | 0/0 | 10.1° / 9.4° (0.7°) | — | Retain surveyed placement |
| `sameiro` | `b/146227475` | 0.0 | 0/0 | 67.3° / 78.3° (11.0°) | — | Retain surveyed placement |
| `santa-luzia-viana` | `b/824684797` | 0.0 | 0/0 | 145.8° / 145.8° (0.0°) | — | Retain surveyed placement |
| `santo-ildefonso` | `b/213578739` | 0.0 | 1/1 (`213578736`) | 39.0° / 38.9° (0.1°) | — | Retain surveyed placement |
| `santuario-da-penha` | `b/342339768` | 0.0 | 0/0 | 102.0° / 102.0° (0.0°) | — | Retain surveyed placement |
| `santuario-dos-remedios` | `b/894651857` | 0.0 | 0/0 | 55.4° / 54.2° (1.3°) | — | Retain surveyed placement |
| `sao-bento` | `b/1159533444` | 0.0 | 6/15 (`385795746`, `385795745`, `156208929`, `1058622641`) | 95.7° / 95.8° (0.1°) | — | 2 flag changes |
| `sao-francisco-porto` | `b/210681249` | 0.0 | 1/2 (`1038770627`) | 93.1° / 93.1° (0.0°) | — | Retain surveyed placement |
| `sao-goncalo-amarante` | `b/-2022092` | 1.2 | 0/1 | — | — | Retain surveyed placement |
| `sao-miguel-do-castelo` | `b/104203858` | 0.0 | 0/0 | 67.0° / 67.0° (0.0°) | — | Retain surveyed placement |
| `se-de-braga` | `b/22746378` | 0.0 | 2/5 (`953084306`, `953084301`) | 81.6° / 98.4° (16.8°) | — | 1 flag changes |
| `se-de-miranda-do-douro` | `b/71899757` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `se-de-viana-do-castelo` | `b/1099622915` | 0.0 | 8/8 (`1099622923`, `1098139751`, `1098139749`, `1098139750`) | — | — | Retain surveyed placement |
| `serra-do-pilar` | `b/-4673533` | 49.6 | 6/6 (`1431136436`, `98835889`, `1431136435`, `332760514`) | 50.3° / 71.9° (21.6°) | — | 4 flag changes ? Keep the authored footprint frame. Its shell or oriented box centre differs from the area centroid used here. |
| `she-changes` | `a/446749682` | 0.4 | 0/0 | — | — | Retain surveyed placement |
| `teatro-nacional-sao-joao` | `b/210757796` | 0.0 | 0/0 | 24.8° / 24.8° (0.0°) | — | Retain surveyed placement |
| `theatro-circo` | `b/108153358` | 0.0 | 0/0 | 63.9° / 66.0° (2.1°) | — | Retain surveyed placement |
| `torre-da-porta-nova-barcelos` | `b/108359868` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `torre-de-menagem-chaves` | `b/1114716290` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `torre-do-relogio-caminha` | `b/142841710` | 0.0 | 2/2 (`142842312`, `162394995`) | — | — | Retain surveyed placement |

### centro (91)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `aldeia-de-monsanto` | `b/383375191` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `aldeia-do-piodao` | `b/196797310` | 0.0 | 0/0 | 102.5° / 89.0° (13.5°) | — | Retain surveyed placement |
| `antiga-capitania-de-aveiro` | `b/243901261` | 0.0 | 0/0 | 165.9° / 165.9° (0.0°) | — | Retain surveyed placement |
| `antiga-estacao-de-aveiro` | `b/152191013` | 0.0 | 3/5 (`1349880916`, `1349880914`, `1349880915`) | 18.2° / 18.2° (0.0°) | — | 5 flag changes |
| `aqueduto-da-usseira` | `b/766302832` | 0.0 | 0/0 | 168.7° / 168.7° (0.0°) | — | Retain surveyed placement |
| `aqueduto-de-sao-sebastiao` | `b/112265805` | 0.0 | 1/2 (`1409262941`) | 119.8° / 119.7° (0.2°) | — | Retain surveyed placement |
| `aqueduto-dos-pegoes` | `l/132277788` | 9.8 | 2/2 (`952158744`, `430307885`) | 93.9° / 93.9° (0.0°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `arco-de-almedina` | `b/246397825` | 0.0 | 4/4 (`841539144`, `841539147`, `841539088`, `841539148`) | — | — | Retain surveyed placement |
| `ascensor-da-nazare` | `l/151965602` | 0.0 | 0/0 | 162.3° / 163.4° (1.1°) | — | Retain surveyed placement |
| `aveiro-arte-nova` | `b/542351234` | 0.0 | 3/3 (`542351230`, `542351228`, `542351235`) | 158.0° / 2.4° (24.3°) | — | Retain surveyed placement |
| `basilica-da-santissima-trindade` | `b/159968551` | 0.2 | 0/0 | — | — | Retain surveyed placement |
| `biblioteca-joanina` | `b/51293313` | 0.0 | 0/0 | 78.0° / 77.8° (0.1°) | — | Retain surveyed placement |
| `cais-dos-moliceiros-aveiro` | `a/238371020` | 0.0 | 0/0 | 86.5° / 69.5° (17.0°) | 1.6 / 0.2 to 4.4 | Retain surveyed placement |
| `capela-da-vista-alegre` | `b/179049712` | 0.8 | 0/0 | 67.0° / 66.4° (0.6°) | — | Retain surveyed placement |
| `capela-de-sao-goncalinho` | `b/353879490` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `capelinha-das-aparicoes` | `b/159968550` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `casino-da-figueira-da-foz` | `b/113536545` | 0.0 | 0/0 | 92.5° / 92.6° (0.1°) | — | Retain surveyed placement |
| `castelo-da-lousa` | `b/221140753` | 0.7 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-abrantes` | `l/127654558` | 9.3 | 0/0 | 127.1° / 128.9° (1.7°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `castelo-de-almourol` | `b/-9331267` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-belmonte` | `l/163145175` | 3.5 | 0/2 | 33.4° / 32.5° (0.9°) | — | Retain surveyed placement |
| `castelo-de-castelo-novo` | `a/219475402` | 2.9 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-leiria` | `b/-10482681` | 0.0 | 11/21 (`-10482691`, `-10482685`, `-10482692`, `-10482690`) | 89.6° / 56.5° (33.2°) | — | 17 flag changes |
| `castelo-de-linhares-da-beira` | `l/202672616` | 5.1 | 0/1 | 88.8° / 88.8° (0.0°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `castelo-de-marialva` | `l/1434695506` | 3.4 | 0/0 | 58.7° / 58.7° (0.0°) | — | Retain surveyed placement |
| `castelo-de-monsanto` | `l/1346669746` | 2.5 | 1/1 (`1346669740`) | 28.3° / 2.1° (26.2°) | — | Retain surveyed placement |
| `castelo-de-montemor-o-velho` | `l/115109056` | 2.6 | 1/1 (`-10649635`) | 45.3° / 34.8° (10.5°) | — | Retain surveyed placement |
| `castelo-de-ourem` | `b/-9348685` | 5.9 | 0/0 | 153.5° / 153.7° (0.2°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `castelo-de-penela` | `l/911547651` | 9.3 | 0/5 | — | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `castelo-de-pombal` | `b/642938819` | 0.0 | 0/1 | 113.3° / 44.0° (69.3°) | — | 1 flag changes |
| `castelo-de-porto-de-mos` | `b/-18527729` | 1.8 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-sortelha` | `b/-10408227` | 0.0 | 0/0 | 79.8° / 76.4° (3.4°) | — | Retain surveyed placement |
| `castelo-de-torres-vedras` | `l/150090314` | 6.7 | 0/0 | 176.1° / 179.2° (3.1°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `castelo-do-sabugal` | `b/-10395591` | 1.0 | 0/2 | 118.8° / 119.2° (0.4°) | — | 2 flag changes |
| `castelo-e-muralhas-de-obidos` | `l/64880896` | 1.7 | 16/29 (`1275468648`, `298902195`, `299071369`, `1275468649`) | 8.7° / 56.8° (48.1°) | — | structure → replace ? 2 flag changes |
| `castelo-rodrigo` | `b/1355092555` | 0.0 | 0/10 | 116.2° / 179.8° (63.6°) | — | Retain surveyed placement |
| `catedral-de-idanha-a-velha` | `b/219921497` | 0.0 | 0/0 | 6.6° / 6.6° (0.0°) | — | Retain surveyed placement |
| `chales-das-penhas-douradas` | `b/496780722` | 2.1 | 0/0 | — | — | Retain surveyed placement |
| `claustro-da-manga` | `b/873267259` | 0.1 | 0/0 | — | — | Retain surveyed placement |
| `conimbriga` | `l/122078541` | 3.2 | 1/4 (`1451389524`) | — | — | Retain surveyed placement |
| `ermida-da-memoria-nazare` | `b/151964427` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `estadio-cidade-de-coimbra` | `b/-2334826` | 3.5 | 2/2 (`174739239`, `978873726`) | 0.9° / 0.8° (0.1°) | — | Retain surveyed placement |
| `fabrica-da-vista-alegre` | `b/788668431` | 10.5 | 5/5 (`788668443`, `788668433`, `524507683`, `788668450`) | 25.9° / 46.9° (21.0°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `farol-da-barra` | `b/155151383` | 0.0 | 0/0 | 178.8° / 179.3° (0.4°) | — | Retain surveyed placement |
| `farol-da-berlenga` | `p/451977164` | 0.0 | 2/2 (`410267722`, `410267735`) | — | — | Retain surveyed placement |
| `farol-do-cabo-carvoeiro` | `b/98958367` | 4.7 | 0/0 | — | — | Retain surveyed placement |
| `farol-do-penedo-da-saudade` | `b/416443593` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fortaleza-de-almeida` | `b/414028326` | 2.3 | 1/1 (`414028324`) | — | — | Retain surveyed placement |
| `fortaleza-de-peniche` | `b/411115922` | 1.9 | 12/14 (`411115949`, `411115834`, `411115915`, `411115860`) | 108.7° / 124.1° (15.5°) | — | Retain surveyed placement |
| `forte-de-santa-catarina-figueira` | `b/227817134` | 5.3 | 0/0 | — | — | Keep the authored footprint frame. Its shell or oriented box centre differs from the area centroid used here. |
| `forte-de-sao-miguel-arcanjo` | `b/463431490` | 0.0 | 0/1 | 68.1° / 68.1° (0.0°) | 0.8 / 38.5 to 51.5 | 1 flag changes |
| `forte-sao-joao-baptista-berlenga` | `b/-6137288` | 0.8 | 0/0 | 139.0° / 5.4° (46.4°) | -0.1 / -0.6 to 44.1 | Retain surveyed placement |
| `hospital-termal-caldas` | `b/740935969` | 2.0 | 0/0 | — | — | Retain surveyed placement |
| `igreja-da-graca-santarem` | `b/1340880719` | 0.8 | 1/1 (`1340880717`) | 106.7° / 106.8° (0.1°) | — | Retain surveyed placement |
| `igreja-da-misericordia-de-viseu` | `b/164953418` | 2.2 | 0/0 | — | — | Retain surveyed placement |
| `igreja-matriz-de-seia` | `b/384084806` | 1.8 | 0/0 | 54.0° / 53.2° (0.8°) | — | Retain surveyed placement |
| `igreja-matriz-de-valega` | `b/404896719` | 1.6 | 0/0 | 70.9° / 71.0° (0.1°) | — | Retain surveyed placement |
| `igreja-sao-joao-baptista-tomar` | `b/-18593779` | 1.5 | 0/0 | 73.6° / 73.6° (0.0°) | — | Retain surveyed placement |
| `jardim-botanico-de-coimbra` | `b/174514366` | 0.0 | 0/0 | 118.4° / 76.6° (41.8°) | — | Retain surveyed placement |
| `jardim-do-paco-episcopal` | `a/155326056` | 0.0 | 0/0 | 60.6° / 61.2° (0.5°) | — | Retain surveyed placement |
| `miradouro-do-sitio-da-nazare` | `p/4130550675` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `mosteiro-de-alcobaca` | `b/1120306742` | 4.3 | 0/0 | — | — | Retain surveyed placement |
| `mosteiro-de-celas` | `b/-2690807` | 2.5 | 0/0 | 65.5° / 65.5° (0.0°) | — | Retain surveyed placement |
| `mosteiro-de-lorvao` | `b/-13194201` | 18.1 | 0/0 | 81.7° / 81.7° (0.0°) | — | Keep the authored footprint frame. Its shell or oriented box centre differs from the area centroid used here. |
| `mosteiro-de-santa-cruz` | `b/204192080` | 0.0 | 7/7 (`1575137019`, `1575137021`, `-21875828`, `893606308`) | — | — | 2 flag changes |
| `mosteiro-santa-clara-a-nova` | `b/1067045047` | 0.0 | 10/16 (`1067045036`, `1067045037`, `1067045044`, `1067045038`) | 177.9° / 164.6° (13.4°) | — | 10 flag changes |
| `mosteiro-santa-clara-a-velha` | `b/122699908` | 0.0 | 0/0 | 60.6° / 60.6° (0.0°) | — | Retain surveyed placement |
| `muralhas-e-portas-de-trancoso` | `l/215345544` | 14.0 | 7/14 (`1098273832`, `1098273831`, `1098273833`, `1098273886`) | 24.8° / 148.9° (55.9°) | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `museu-nacional-de-machado-de-castro` | `b/-2334829` | 10.3 | 0/0 | 70.2° / 70.4° (0.1°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `museu-santa-joana` | `b/-18629041` | 0.0 | 0/0 | 137.0° / 136.6° (0.4°) | — | Retain surveyed placement |
| `paco-das-escolas` | `b/-2708767` | 0.0 | 1/1 (`115574903`) | — | — | Retain surveyed placement |
| `paco-dos-condes-de-ourem` | `b/-9319350` | 0.1 | 0/0 | 170.5° / 75.1° (84.6°) | — | Retain surveyed placement |
| `palace-hotel-do-bucaco` | `b/-12024437` | 8.6 | 2/2 (`622679756`, `622679723`) | 19.7° / 109.7° (90.0°) | — | 1 flag changes ? Keep the surveyed assembly origin relative to its separate control footprints. |
| `palheiros-da-costa-nova` | `b/544549474` | 0.0 | 2/2 (`544549466`, `544549463`) | 168.1° / 81.4° (86.7°) | — | Retain surveyed placement |
| `ponte-pedro-e-ines` | `l/51281237` | 0.3 | 0/0 | 67.2° / 67.5° (0.3°) | — | Retain surveyed placement |
| `pontes-do-forum-aveiro` | `l/541858221` | 0.0 | 0/0 | 79.4° / 2.1° (77.3°) | — | Retain surveyed placement |
| `porta-romana-de-idanha-a-velha` | `p/2291576280` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `portas-do-sol-santarem` | `a/546547025` | 26.9 | 1/1 (`161827690`) | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `portugal-dos-pequenitos` | `b/1221899267` | 0.0 | 0/0 | 156.7° / 158.1° (1.4°) | — | Retain surveyed placement |
| `praca-da-fruta` | `a/1083541820` | 2.5 | 0/0 | 63.2° / 63.2° (0.0°) | — | Retain surveyed placement |
| `praca-da-republica-tomar` | `a/1353712023` | 1.3 | 0/0 | 74.0° / 74.0° (0.0°) | — | Retain surveyed placement |
| `roda-do-mouchao` | `p/1839682345` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `santa-maria-maior-covilha` | `b/358205103` | 0.5 | 0/0 | 80.5° / 80.5° (0.0°) | — | Retain surveyed placement |
| `santuario-da-nazare` | `b/411306655` | 4.8 | 0/0 | 92.0° / 92.0° (0.0°) | — | Retain surveyed placement |
| `se-da-guarda` | `b/117703682` | 0.0 | 0/0 | 105.0° / 105.0° (0.0°) | — | Retain surveyed placement |
| `se-de-aveiro` | `b/237407818` | 0.0 | 1/1 (`1308519397`) | — | — | 1 flag changes |
| `se-de-viseu` | `b/285139404` | 0.0 | 5/7 (`-8526719`, `626742165`, `626742163`, `616359885`) | 118.5° / 119.4° (0.8°) | — | 2 flag changes |
| `se-nova-de-coimbra` | `b/-18051083` | 1.2 | 0/0 | 168.1° / 168.1° (0.0°) | — | Retain surveyed placement |
| `se-velha-de-coimbra` | `b/41222810` | 0.0 | 0/0 | 175.3° / 92.0° (83.3°) | — | Retain surveyed placement |
| `torre-da-serra-da-estrela` | `b/319371468` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `torre-de-menagem-da-guarda` | `b/117948604` | 0.3 | 0/0 | — | — | Retain surveyed placement |

### sul (88)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `aldeia-da-armona` | `b/519772353` | 0.0 | 1/1 (`1451478027`) | — | — | Retain surveyed placement |
| `aldeia-da-culatra` | `b/237878527` | 0.0 | 0/0 | 145.6° / 93.1° (52.5°) | — | Retain surveyed placement |
| `algar-de-benagil` | `p/5099252948` | 0.0 | 0/0 | — | 17.5 / -0.2 to 27.8 | Retain surveyed placement |
| `algar-seco` | `p/2998610926` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `anta-grande-do-zambujeiro` | `b/488481886` | 0.0 | 0/0 | 100.8° / 100.8° (0.0°) | — | Retain surveyed placement |
| `aqueduto-agua-de-prata` | `w/352101524` | 104.5 | 19/19 (`1186485449`, `1186485440`, `93405431`, `1186484893`) | 130.4° / 128.4° (2.0°) | — | The model combines the valley arcade and town continuation ? their surveyed envelope sets the root. |
| `aqueduto-da-amoreira` | `l/157188610` | 1073.0 | 1/1 (`1563880116`) | 91.6° / 94.4° (2.8°) | — | The root is on the modelled approach to Elvas. The measured way includes the extended aqueduct. |
| `arco-da-vila` | `b/1584642625` | 0.0 | 1/1 (`182973080`) | — | — | Retain surveyed placement |
| `barragem-de-alqueva` | `l/33092732` | 140.5 | 0/0 | 73.3° / 67.8° (5.5°) | 129.2 / 58.0 to 154.0 | Keep the surveyed extent or authored start point of the line ensemble. |
| `cais-palafitico-da-carrasqueira` | `p/4104616848` | 0.0 | 0/0 | — | 1.4 / -1.0 to 3.5 | Retain surveyed placement |
| `capela-dos-ossos-faro` | `b/1270587542` | 0.0 | 0/0 | 86.8° / 86.8° (0.0°) | — | Retain surveyed placement |
| `castelo-de-alcacer-do-sal` | `b/-7230305` | 0.1 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-alcoutim` | `l/340247876` | 0.5 | 3/3 (`1293682837`, `1293682838`, `449544124`) | 92.8° / 92.8° (0.0°) | — | Retain surveyed placement |
| `castelo-de-arraiolos` | `l/445233842` | 11.0 | 4/4 (`777307917`, `777307922`, `777307921`, `1007429859`) | — | — | Keep the surveyed extent or authored start point of the line ensemble. |
| `castelo-de-castro-marim` | `b/-3843715` | 39.8 | 2/2 (`79428694`, `541697059`) | — | — | The surveyed frame includes the core and outer wall. |
| `castelo-de-evoramonte` | `b/645954710` | 0.0 | 1/1 (`646131268`) | — | — | Retain surveyed placement |
| `castelo-de-loule` | `b/-7233032` | 0.0 | 1/1 (`-7175486`) | 84.6° / 84.6° (0.0°) | — | Retain surveyed placement |
| `castelo-de-marvao` | `a/35801342` | 16.7 | 7/7 (`494417591`, `494050256`, `494417587`, `494052555`) | 148.0° / 141.1° (6.8°) | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `castelo-de-mertola` | `l/297538986` | 4.5 | 0/0 | 35.0° / 35.0° (0.0°) | — | Retain surveyed placement |
| `castelo-de-montemor-o-novo` | `b/488730961` | 0.0 | 0/1 | — | — | Retain surveyed placement |
| `castelo-de-moura` | `l/489778509` | 4.1 | 0/0 | 41.9° / 167.5° (54.4°) | — | Retain surveyed placement |
| `castelo-de-noudar` | `l/338652992` | 2.1 | 0/0 | 145.4° / 145.4° (0.0°) | — | Retain surveyed placement |
| `castelo-de-paderne` | `l/92442254` | 2.3 | 0/0 | 59.7° / 59.7° (0.0°) | — | Retain surveyed placement |
| `castelo-de-santiago-do-cacem` | `l/1344477990` | 0.8 | 1/1 (`512901876`) | 148.3° / 140.9° (7.4°) | — | Retain surveyed placement |
| `castelo-de-silves` | `l/55470193` | 1.1 | 10/10 (`433030650`, `810164989`, `810164990`, `810164986`) | — | — | structure → replace ? 5 flag changes |
| `castelo-de-sines` | `a/-10627216` | 0.0 | 2/3 (`515182687`, `515195117`) | 26.3° / 29.0° (2.7°) | — | Retain surveyed placement |
| `castelo-de-tavira` | `l/1347026217` | 2.6 | 0/0 | — | — | Retain surveyed placement |
| `castelo-de-viana-do-alentejo` | `l/115604680` | 0.4 | 2/2 (`1552182342`, `923157415`) | — | — | Retain surveyed placement |
| `castelo-de-vide` | `b/706741093` | 24.1 | 5/5 (`842114345`, `1414422016`, `1232454449`, `1232454450`) | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `cemiterio-das-ancoras-do-barril` | `a/-8434229` | 7.8 | 0/0 | 54.4° / 55.9° (1.5°) | — | Keep the authored footprint frame. Its shell or oriented box centre differs from the area centroid used here. |
| `colegio-do-espirito-santo` | `b/-2173916` | 5.2 | 0/1 | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `convento-da-conceicao-beja` | `b/-22318773` | 0.0 | 0/0 | 131.4° / 131.4° (0.0°) | — | Retain surveyed placement |
| `cromeleque-dos-almendres` | `w/312396995` | 0.4 | 0/0 | 92.2° / 86.7° (5.5°) | — | Retain surveyed placement |
| `enseada-do-carvoeiro` | `a/129212171` | 0.0 | 2/2 (`1332068845`, `1529212047`) | 145.3° / 103.9° (41.5°) | — | Retain surveyed placement |
| `ermida-de-nossa-senhora-de-guadalupe` | `b/322219547` | 0.0 | 0/0 | 64.1° / 64.1° (0.0°) | — | Retain surveyed placement |
| `ermida-de-sao-bras-evora` | `b/627027059` | 0.0 | 0/0 | 83.0° / 83.0° (0.0°) | — | Retain surveyed placement |
| `falesia-do-peneco` | `l/71531120` | 4.0 | 0/8 | 50.7° / 62.3° (11.6°) | — | Retain surveyed placement |
| `farol-da-ponta-da-piedade` | `b/94834690` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-de-alfanzina` | `p/926620981` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-do-cabo-de-santa-maria` | `p/1568209292` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `foia` | `p/5584331346` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fonte-do-giraldo` | `a/365216250` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fontes-de-alte` | `p/1219435441` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fortaleza-de-juromenha` | `l/157290217` | 0.8 | 2/2 (`1149187918`, `1149187919`) | 25.3° / 25.3° (0.0°) | — | Retain surveyed placement |
| `fortaleza-de-sagres` | `b/1328757662` | 0.0 | 0/0 | 122.4° / 122.4° (0.0°) | — | Retain surveyed placement |
| `forte-da-graca` | `a/157031848` | 0.0 | 0/0 | 15.9° / 15.7° (0.2°) | — | Retain surveyed placement |
| `forte-da-ponta-da-bandeira` | `b/-3132559` | 1.2 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-cacela-velha` | `b/132676392` | 0.0 | 2/2 (`1369706107`, `1369706108`) | — | — | 2 flag changes |
| `forte-de-santa-luzia` | `b/136929793` | 0.0 | 3/3 (`1157657265`, `1157657264`, `612300131`) | — | — | 3 flag changes |
| `forte-de-sao-clemente` | `b/-10619288` | 1.7 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-sao-sebastiao` | `b/113598514` | 0.0 | 2/13 (`554721401`, `554721411`) | 78.3° / 78.3° (0.0°) | — | Retain surveyed placement |
| `igreja-da-misericordia-de-tavira` | `b/140119745` | 0.0 | 0/0 | 124.0° / 123.8° (0.2°) | — | Retain surveyed placement |
| `igreja-de-santo-antonio-lagos` | `p/1362192983` | 0.0 | 1/1 (`92927262`) | — | — | Retain surveyed placement |
| `igreja-do-carmo-faro` | `b/295463814` | 0.0 | 0/0 | 176.8° / 176.8° (0.1°) | — | Retain surveyed placement |
| `igreja-matriz-de-alvor` | `b/1138656030` | 0.0 | 0/0 | 106.1° / 106.1° (0.0°) | — | Retain surveyed placement |
| `igreja-matriz-de-cacela-velha` | `b/132676390` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `igreja-matriz-de-portimao` | `b/99359322` | 0.0 | 0/0 | 89.7° / 89.7° (0.0°) | — | Retain surveyed placement |
| `igrejas-do-castelo-de-tavira` | `b/173503052` | 19.0 | 1/1 (`1578263110`) | 18.0° / 37.2° (19.1°) | — | 1 flag changes ? Keep the combined envelope centre of the two church footprints. |
| `largo-da-igreja-de-querenca` | `b/371937131` | 0.0 | 0/0 | 55.3° / 53.5° (1.8°) | — | Retain surveyed placement |
| `mercado-de-escravos-lagos` | `b/96585011` | 0.0 | 0/0 | 151.4° / 151.0° (0.3°) | — | Retain surveyed placement |
| `mercado-de-loule` | `b/130586624` | 0.0 | 4/4 (`304951869`, `304951871`, `304951874`, `304951876`) | 30.0° / 30.0° (0.0°) | — | 4 flag changes |
| `mercados-de-olhao` | `b/100977739` | 39.9 | 4/4 (`1367293661`, `1367293659`, `1367293660`, `1367293662`) | 87.1° / 87.2° (0.1°) | — | 4 flag changes ? Keep the midpoint of the two halls. The reported distance is to the western hall. |
| `mesquita-igreja-de-mertola` | `b/184618523` | 0.0 | 0/0 | 27.5° / 27.4° (0.1°) | — | Retain surveyed placement |
| `mina-de-sao-domingos` | `b/184063479` | 0.0 | 0/0 | 61.6° / 106.7° (45.1°) | — | Retain surveyed placement |
| `monsaraz` | `l/135069846` | 9.4 | 15/19 (`135078085`, `1121947951`, `135069863`, `135069840`) | 36.1° / 22.2° (14.0°) | — | 1 flag changes ? Keep the surveyed extent or authored start point of the line ensemble. |
| `muralhas-de-lagos` | `l/373791254` | 19.5 | 20/21 (`92964761`, `460884256`, `71593716`, `71593699`) | 145.1° / 158.6° (13.5°) | — | 2 flag changes ? Keep the surveyed extent or authored start point of the line ensemble. |
| `muralhas-e-aqueduto-de-serpa` | `b/-20803577` | 27.9 | 1/3 (`672531456`) | — | — | Keep the surveyed assembly origin relative to its separate control footprints. |
| `paco-ducal-vila-vicosa` | `b/-16084786` | 0.3 | 0/0 | — | — | Retain surveyed placement |
| `palacio-de-estoi` | `b/-7522537` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ponta-da-piedade` | `p/14023832377` | 96.6 | 0/0 | — | -0.0 / -0.3 to 22.0 | Offshore origin for the stack and sea-arch group. The cape point is on land. |
| `ponte-antiga-de-tavira` | `l/171894084` | 0.0 | 0/0 | 22.1° / 22.1° (0.0°) | 0.0 / -0.2 to 7.3 | Retain surveyed placement |
| `ponte-internacional-do-guadiana` | `w/553240037` | 0.3 | 0/0 | 89.3° / 89.8° (0.5°) | 0.0 / -0.5 to 100.0 | Retain surveyed placement |
| `porta-nova-faro` | `p/446488261` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `praca-da-republica-elvas` | `a/1157887866` | 0.0 | 3/3 (`744380904`, `744346885`, `-10285766`) | 139.5° / 139.5° (0.0°) | — | Retain surveyed placement |
| `praca-marques-de-pombal-vrsa` | `a/800869146` | 0.0 | 4/6 (`285873600`, `289890908`, `289893678`, `293293755`) | — | — | Retain surveyed placement |
| `praia-da-marinha` | `a/1249287159` | 0.0 | 0/0 | 49.1° / 3.9° (45.2°) | 0.0 / -1.5 to 22.5 | Retain surveyed placement |
| `ruinas-romanas-de-milreu` | `b/433023403` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ruinas-romanas-de-troia` | `b/676277192` | 0.0 | 0/0 | 73.3° / 30.8° (42.5°) | — | Retain surveyed placement |
| `sao-francisco-evora` | `b/162376479` | 0.0 | 2/2 (`468476206`, `1185347115`) | 169.1° / 169.1° (0.0°) | — | Retain surveyed placement |
| `se-de-elvas` | `b/-10286403` | 0.0 | 0/0 | 156.8° / 157.4° (0.6°) | — | Retain surveyed placement |
| `se-de-evora` | `b/-1994209` | 3.8 | 1/1 (`1222588241`) | 57.8° / 57.6° (0.2°) | — | Retain surveyed placement |
| `se-de-faro` | `b/182814167` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `se-de-portalegre` | `b/-12538736` | 3.1 | 3/3 (`1230166616`, `1230166622`, `1230166617`) | — | — | 3 flag changes |
| `se-de-silves` | `b/92741580` | 0.0 | 0/0 | 84.7° / 85.1° (0.4°) | — | Retain surveyed placement |
| `torre-de-beja` | `b/1220453325` | 0.0 | 1/1 (`-18947324`) | — | — | Retain surveyed placement |
| `torre-de-estremoz` | `b/643914039` | 0.0 | 1/1 (`-8971750`) | — | — | Retain surveyed placement |
| `torre-do-relogio-albufeira` | `p/12483961889` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `zona-ribeirinha-de-portimao` | `a/99359336` | 0.0 | 0/0 | 25.8° / 35.9° (10.1°) | — | Retain surveyed placement |

### ilhas (146)

| Landmark | OSM control | Offset m | Generic overlap V/P | Bearing model/OSM (error) | Sea datum terrain / model m | Change or placement decision |
|---|---|---:|---|---|---|---|
| `algar-do-carvao` | `b/449686822` | 0.0 | 0/0 | 124.8° / 112.5° (12.4°) | — | Retain surveyed placement |
| `aquario-da-madeira` | `b/780942118` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `cabo-girao` | `a/985980180` | 0.0 | 0/0 | — | 559.5 / 582.5 to 585.9 | Raise the sea-referenced deck from 530.37 to 584.75 m at the v5 apron. |
| `cais-da-ponta-do-sol` | `p/3458357191` | 0.0 | 0/0 | — | -0.0 / -2.5 to 8.9 | Retain surveyed placement |
| `caldeira-do-faial` | `p/1123717809` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `caldeira-velha` | `a/1186992129` | 0.0 | 0/0 | 126.8° / 132.9° (6.2°) | — | Retain surveyed placement |
| `caldeirao-do-corvo` | `a/-5305819` | 0.0 | 0/0 | — | 387.0 / 387.1 to 390.1 | Retain surveyed placement |
| `caldeiras-das-furnas` | `a/306824186` | 0.0 | 0/0 | 59.1° / 73.4° (14.3°) | — | Retain surveyed placement |
| `camara-de-angra` | `b/171500769` | 0.0 | 0/0 | 174.2° / 174.2° (0.0°) | — | Retain surveyed placement |
| `camara-municipal-do-funchal` | `b/-8635306` | 0.0 | 1/1 (`546446458`) | — | — | 1 flag changes |
| `capelinha-do-calhau` | `b/1574427512` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `carros-de-cesto-do-monte` | `p/4811367697` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `casa-colombo` | `b/669489192` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `casa-de-abrigo-do-pico-ruivo` | `b/214474307` | 0.0 | 0/0 | 91.6° / 91.6° (0.0°) | — | Retain surveyed placement |
| `casas-de-santana` | `b/340569720` | 0.0 | 0/0 | 110.5° / 122.6° (12.2°) | — | Retain surveyed placement |
| `convento-de-sao-francisco-vila-do-porto` | `b/-12941312` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `cristo-rei-do-garajau` | `p/286734237` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `currais-da-criacao-velha` | `b/1525899733` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `eira-do-serrado` | `p/4764637164` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ermida-da-senhora-da-paz` | `b/631363533` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `estatua-cristiano-ronaldo` | `p/3242569863` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `fabrica-de-cha-gorreana` | `b/175015438` | 0.0 | 0/0 | 95.7° / 95.7° (0.0°) | — | Retain surveyed placement |
| `faja-da-caldeira-de-santo-cristo` | `b/531951091` | 0.0 | 0/0 | 76.1° / 28.9° (47.2°) | — | Retain surveyed placement |
| `faja-dos-cubres` | `b/482014184` | 0.0 | 0/0 | 130.8° / 34.3° (83.5°) | — | Retain surveyed placement |
| `farol-da-ponta-do-pargo` | `b/127727836` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-da-ribeirinha` | `b/682314593` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-de-goncalo-velho` | `b/195005094` | 0.0 | 0/0 | 72.9° / 72.9° (0.0°) | — | Retain surveyed placement |
| `farol-do-albarnaz` | `b/173692579` | 0.0 | 0/0 | 75.5° / 75.5° (0.0°) | — | Retain surveyed placement |
| `farol-do-arnel` | `b/599872568` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `farol-do-ilheu-de-cima` | `b/1244587284` | 0.0 | 0/0 | 71.1° / 72.8° (1.7°) | — | Retain surveyed placement |
| `farol-dos-capelinhos` | `b/508697744` | 0.0 | 4/5 (`1410189627`, `1410189629`, `1410189631`, `1410189630`) | 2.6° / 1.6° (1.1°) | — | 5 flag changes |
| `fortaleza-de-sao-tiago` | `b/1571749618` | 0.0 | 0/0 | 149.8° / 97.7° (52.1°) | — | Retain surveyed placement |
| `fortaleza-do-monte-brasil` | `p/1828281403` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-sao-bras` | `b/-12757981` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `forte-de-sao-bras-santa-maria` | `p/6254284114` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `furna-do-enxofre` | `p/871969848` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `gruta-do-carvao` | `b/306374680` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `hotel-monte-palace-sete-cidades` | `b/95965888` | 0.0 | 0/0 | 97.4° / 97.4° (0.0°) | — | Retain surveyed placement |
| `igreja-de-santa-maria-madalena` | `b/171456479` | 0.0 | 0/0 | 93.1° / 87.4° (5.7°) | — | Retain surveyed placement |
| `igreja-de-sao-bento-ribeira-brava` | `b/128732567` | 0.0 | 1/2 (`1108211308`) | — | — | Retain surveyed placement |
| `igreja-de-sao-miguel-arcanjo` | `b/172088962` | 0.0 | 1/1 (`1210597131`) | 81.3° / 81.2° (0.1°) | — | 1 flag changes |
| `igreja-de-sao-nicolau` | `b/168608089` | 0.0 | 0/0 | 77.1° / 76.9° (0.1°) | — | Retain surveyed placement |
| `igreja-do-colegio-do-funchal` | `b/166855654` | 0.0 | 0/0 | 130.1° / 130.2° (0.0°) | — | Retain surveyed placement |
| `igreja-do-monte` | `b/110395735` | 0.0 | 0/0 | 7.8° / 4.8° (2.9°) | — | Retain surveyed placement |
| `igreja-do-socorro` | `b/167240961` | 0.0 | 0/0 | 178.8° / 178.8° (0.0°) | — | Retain surveyed placement |
| `igreja-matriz-de-machico` | `b/130458881` | 0.0 | 0/0 | 70.7° / 70.7° (0.0°) | — | Retain surveyed placement |
| `igreja-matriz-de-sao-sebastiao` | `b/784011667` | 0.0 | 0/0 | 74.3° / 74.3° (0.0°) | — | Retain surveyed placement |
| `igreja-matriz-praia-da-vitoria` | `b/1209745539` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `igreja-matriz-santa-cruz-graciosa` | `b/332509628` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ilheu-de-vila-franca` | `p/12207153675` | 0.0 | 0/0 | — | -0.0 / -1.0 to 62.0 | Retain surveyed placement |
| `ilheus-da-ribeira-da-janela` | `p/979659443` | 0.0 | 0/0 | — | 0.0 / -2.0 to 40.0 | Retain surveyed placement |
| `ilheus-dos-mosteiros` | `l/238997836` | 2.3 | 0/0 | 77.0° / 152.4° (75.4°) | -0.0 / -1.6 to 30.8 | Retain surveyed placement |
| `imperio-da-caridade-terceira-763262395` | `b/763262395` | 0.0 | 1/1 (`763262396`) | 131.8° / 137.8° (6.0°) | — | Retain surveyed placement |
| `imperio-da-fonte-bastardo-terceira-2386919700` | `p/2386919700` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-da-freguesia-da-ladeira-grande-terceira-202522409` | `b/202522409` | 0.0 | 0/0 | 168.0° / 168.0° (0.0°) | — | Retain surveyed placement |
| `imperio-da-ribeira-do-testo-terceira-2386903190` | `p/2386903190` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-da-ribeira-seca-terceira-833230536` | `b/833230536` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-da-serra-terceira-1084487880` | `b/1084487880` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-das-merces-terceira-2386895937` | `p/2386895937` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-das-tronqueiras-terceira-2386926255` | `p/2386926255` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-de-santa-barbara-terceira-699940534` | `b/699940534` | 0.0 | 0/0 | 22.7° / 22.7° (0.0°) | — | Retain surveyed placement |
| `imperio-de-santo-amaro-terceira-2385379036` | `p/2385379036` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-de-sao-sebastiao-terceira-922939705` | `b/922939705` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-cabo-da-praia-terceira-2386923327` | `p/2386923327` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-cantinho-terceira-699927364` | `b/699927364` | 0.0 | 0/0 | 133.1° / 133.1° (0.0°) | — | Retain surveyed placement |
| `imperio-do-espirito-santo-do-lameirinho-terceira-693515510` | `b/693515510` | 0.0 | 0/0 | 175.6° / 175.5° (0.1°) | — | Retain surveyed placement |
| `imperio-do-espirito-santo-do-outeiro-terceira-864090228` | `b/864090228` | 0.0 | 0/0 | 92.1° / 92.1° (0.0°) | — | Retain surveyed placement |
| `imperio-do-espirito-santo-dos-altares-terceira-792588933` | `b/792588933` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-espirito-santo-terceira-1086460225` | `b/1086460225` | 0.0 | 0/0 | 89.5° / 89.5° (0.0°) | — | Retain surveyed placement |
| `imperio-do-galinho-terceira-2386906366` | `p/2386906366` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-meio-da-rua-terceira-2386873535` | `p/2386873535` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-parada-terceira-1087406993` | `b/1087406993` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-porto-judeu-de-baixo-terceira-2386906049` | `p/2386906049` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-do-porto-martins-terceira-688731275` | `b/688731275` | 0.0 | 1/1 (`688731274`) | — | — | Retain surveyed placement |
| `imperio-do-terreiro-de-sao-bartolomeu-terceira-649155734` | `b/649155734` | 0.0 | 1/1 (`699940673`) | — | — | Retain surveyed placement |
| `imperio-dos-inocentes-da-guarita-terceira-769365762` | `b/769365762` | 0.0 | 0/0 | 137.7° / 137.5° (0.2°) | — | Retain surveyed placement |
| `imperio-dos-regatos-terceira-853386102` | `b/853386102` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `imperio-dos-remedios-terceira-671153729` | `b/671153729` | 0.0 | 0/0 | 109.5° / 109.3° (0.2°) | — | Retain surveyed placement |
| `lagoas-das-sete-cidades` | `l/33462198` | 19.9 | 0/0 | 31.0° / 113.0° (82.0°) | — | The model covers both lakes. The central crossing way is a control for their common water datum. |
| `levada-das-25-fontes` | `p/333732579` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `marina-da-horta` | `a/605374997` | 0.0 | 0/0 | 179.5° / 3.1° (3.6°) | -0.0 / 0.0 to 3.1 | Retain surveyed placement |
| `mercado-da-graca` | `b/125959638` | 0.0 | 1/1 (`1229066938`) | 177.2° / 175.9° (1.3°) | — | Retain surveyed placement |
| `mercado-dos-lavradores` | `b/-1756819` | 0.0 | 0/0 | 82.4° / 82.4° (0.0°) | — | Retain surveyed placement |
| `miradouro-da-lagoa-do-fogo` | `p/763260035` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `miradouro-do-guindaste` | `p/11339482091` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `miradouro-dos-balcoes` | `p/1072900591` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `misericordia-de-angra` | `b/864657082` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `moinho-do-frade` | `b/1525899733` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `moinhos-da-portela` | `p/1563396602` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `moinhos-do-corvo` | `p/3615285493` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `monte-palace` | `b/133733714` | 0.0 | 0/0 | 84.0° / 83.5° (0.5°) | — | Retain surveyed placement |
| `museu-cr7` | `b/-7973588` | 0.0 | 0/0 | 52.6° / 52.6° (0.0°) | — | Retain surveyed placement |
| `museu-dos-baleeiros` | `b/658249823` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `pacos-do-concelho-praia-da-vitoria` | `b/195871889` | 0.0 | 0/0 | 112.7° / 157.5° (44.8°) | — | Retain surveyed placement |
| `palacio-de-sao-lourenco` | `b/490985447` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `palacio-dos-capitaes-generais` | `b/-9495969` | 0.0 | 1/1 (`266167452`) | — | — | Retain surveyed placement |
| `paul-da-serra-1798143791` | `p/1798143791` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143826` | `p/1798143826` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143852` | `p/1798143852` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143854` | `p/1798143854` | 0.0 | 0/1 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143877` | `p/1798143877` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143879` | `p/1798143879` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-1798143884` | `p/1798143884` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-2343842203` | `p/2343842203` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500147747` | `p/3500147747` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500147748` | `p/3500147748` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500147749` | `p/3500147749` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162059` | `p/3500162059` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162071` | `p/3500162071` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162199` | `p/3500162199` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162200` | `p/3500162200` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162219` | `p/3500162219` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500162225` | `p/3500162225` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500167816` | `p/3500167816` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500167823` | `p/3500167823` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-3500167837` | `p/3500167837` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-6266391064` | `p/6266391064` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-8915869259` | `p/8915869259` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-8915869260` | `p/8915869260` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-8915869261` | `p/8915869261` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `paul-da-serra-8915869262` | `p/8915869262` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `peter-cafe-sport` | `b/618509639` | 0.0 | 1/1 (`618509638`) | 51.6° / 83.7° (32.1°) | — | Retain surveyed placement |
| `pico-do-arieiro` | `b/1081413374` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `pico-ruivo` | `p/1832777814` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `piquinho` | `p/1070491938` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `piscinas-do-porto-moniz` | `a/-15951991` | 0.0 | 0/0 | 108.2° / 108.0° (0.2°) | 3.0 / -0.9 to 4.2 | Retain surveyed placement |
| `pocas-das-lesmas` | `a/-19727012` | 27.1 | 0/0 | — | 4.0 / -0.8 to 5.3 | Retain the model’s shoreline and linked pool placement frame. |
| `poco-da-ribeira-do-ferreiro` | `a/275541001` | 0.0 | 0/0 | 135.1° / 148.6° (13.5°) | — | Retain surveyed placement |
| `poco-do-bacalhau` | `p/2173931238` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ponta-da-ferraria` | `a/-14508484` | 0.0 | 0/0 | 19.4° / 19.4° (0.0°) | 0.0 / -0.6 to 2.9 | Retain surveyed placement |
| `ponta-de-sao-lourenco` | `b/169877344` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `ponte-dos-oito-arcos` | `l/51301544` | 0.1 | 0/1 | 68.9° / 68.9° (0.0°) | — | Retain surveyed placement |
| `portas-da-cidade` | `b/204772461` | 0.0 | 0/0 | 54.6° / 54.6° (0.0°) | — | Retain surveyed placement |
| `rocha-dos-bordoes` | `p/14081430001` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `se-de-angra` | `b/680979122` | 0.0 | 0/0 | 171.5° / 172.8° (1.3°) | — | Retain surveyed placement |
| `se-do-funchal` | `b/110317488` | 0.0 | 0/0 | 69.6° / 70.5° (0.8°) | — | Retain surveyed placement |
| `seixal-praia-do-porto` | `a/130906202` | 0.0 | 0/0 | 41.0° / 22.2° (18.8°) | 2.2 / -0.6 to 2.2 | Retain surveyed placement |
| `tanque-terra-nostra` | `a/-3434773` | 0.0 | 0/0 | 49.5° / 46.2° (3.4°) | — | Retain surveyed placement |
| `teatro-baltazar-dias` | `b/117194832` | 0.0 | 3/3 (`1501558740`, `1501558741`, `1501558739`) | 153.6° / 153.6° (0.0°) | — | 3 flag changes |
| `teleferico-funchal-monte` | `b/110361614` | 0.0 | 0/14 | 3.7° / 93.6° (89.9°) | 6.0 / 5.5 to 581.4 | Retain surveyed placement |
| `veu-da-noiva` | `p/983175006` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `vila-baleira-igreja-e-largo` | `b/668358633` | 0.0 | 1/1 (`194897079`) | 116.2° / 86.1° (30.2°) | — | Retain surveyed placement |
| `vila-do-corvo-matriz` | `b/173773361` | 0.0 | 2/3 (`672787189`, `390803383`) | — | — | Retain surveyed placement |
| `vila-do-porto-matriz` | `b/204774942` | 0.0 | 0/0 | 90.5° / 90.5° (0.0°) | — | Retain surveyed placement |
| `vista-do-rei` | `p/292977203` | 0.0 | 0/0 | — | — | Retain surveyed placement |
| `vulcao-dos-capelinhos` | `p/503415082` | 0.0 | 0/0 | — | — | Retain surveyed placement |

## Residual checks

- At the Charola, the generic parent monastery relation `-6826254` intersects the model in plan and height. It is also the only outline for significant unmodelled parts of the convent. Preserve its coverage until the baker can retire just the rotunda overlap.
- At the Águas Livres, the two mapped arcade legs bear about 136.5° and 166.5°. The straight 941 m authored geometry now follows the overall 147.4° axis. The bend remains a visible approximation that would require new geometry.
- Check the Batalha cloister, Lisbon and Porto cathedral neighbours, the two Pena masses, and the Boca do Inferno and Benagil terrain intersections in the streamed client. A whole-model and single-feature envelope comparison can differ substantially at these sites.
- Earlier terrain editions attach the Cabo Girão trail at a different elevation. The deck’s absolute origin now agrees with the current v5 apron. A terrain cut or walkable deck collision is outside this landmark change.
- The generic overlap counts are geometric measurements, not a deletion list. For example, the paths and hotels beside the Luiz I deck and the other buildings around the Camões square remain in the world.
