# Raised urban paving

The architect's [round-two client capture](../architect-review-r2.jpg)
shows the Bela Vista turf finish reaching the facade. The v10 input for
the street pose retains the relevant boundary of building 384409353.
The new slab uses that boundary in the ordinary Ground area mesh.

The following pairs replay the High-quality client tile worker and its
payload transfer, the main-thread tile adapter and the registered
`gnd.kerb` material. All mounted static geometry, including the facades,
participates in the software depth pass with back-face culling. Identical
camera and geometry input are used for each pair, with the three new apron
styles filtered out of the first frame.

| Published camera | Slab pixels | Worn slab pixels | Kerb face pixels |
|---|---:|---:|---:|
| Bela Vista street | 7,099 | 985 | 3,946 |
| Bela Vista 150m | 16,491 | 2,592 | 879 |
| Tavira street | 1,735 | 855 | 1,327 |

These are geometric visibility measurements at 960 x 540. The preview
uses flat material colours, excludes instances and does not reproduce
the running client's lighting and terrain texture. The assembled mesh
material is checked separately, including that its apron styles are
present in the registered shader. Reproduce the pairs with
`node test/ground/urban-aprons-view.mjs`.

The targeted tests cover Low and Medium tier gating, the High and Ultra
paving mesh, an interior courtyard ring, the 0.14 m face height, and
overlaps with mapped paving and roads. The normal L0 Low paint layout
retains its compact dimensions. The 67 Ground JavaScript files ran
serially and passed 460 checks. Waterfront and dense timing cases were
excluded. The budget assertion was left intact.
