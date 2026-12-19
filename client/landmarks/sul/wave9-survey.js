// OpenStreetMap node 4648519604 anchors the opening of the sea arch.
// The directed coastline way 1254570615 controls the alignment of the ribs.
export const albandeira = {
  id: 'arco-natural-da-albandeira',
  name: 'Arco da Albandeira',
  zone: 0,
  lat: 37.0902006,
  lon: -8.4007785,
  rotationDeg: 0,
  heightRef: 'sea',
  heightM: 20,
  radius: 34,
  mode: 'structure',
  osmIds: [],
  rebakeCells: [],
  sourceRefs: [['p', 4648519604]],
  match: { names: ['Arco da Albandeira'] },
  notes: 'Sea arch on the Lagos–Portimão Formation. Anchor from OSM, height and aperture estimated.',
};

export const wave9Layouts = {
  [albandeira.id]: { parts: { opening: { osm: ['p', 4648519604], rings: [[[0, 0, 0]]] } } },
};
