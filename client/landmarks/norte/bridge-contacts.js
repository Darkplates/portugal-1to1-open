// Absolute running heights and bridge-way endpoints in the shared bridge
// frame. Stations come from the clipped v10 OSM ways, not the tile terrain
// under the river or from the road nodes on the lower banks.
export const NORTE_BRIDGE_CONTACTS = [
  {
    id: 'ponte-sao-goncalo', ways: [150016241],
    span: [-34.397, 34.392], height: 72.22,
  },
  {
    id: 'ponte-metalica-da-regua', ways: [93750325],
    span: [-149.297, 149.303], height: 63.17,
  },
].map(({ height, ...site }) => ({
  ...site, knots: site.span.map(station => [station, height]),
}));

// The Régua footway meets the unchanged upper pavement. W354 fits both
// Amarante banks and activates its approaches from the 72.22 m deck profile.
export const NORTE_BRIDGE_JOINS = [
  ['ponte-metalica-da-regua', 1456577777, [-149.297, 0], [-156.181, .89, 65.44]],
].map(([id, way, [x, z], end]) => [
  id, way, [x, z, NORTE_BRIDGE_CONTACTS.find(site => site.id === id).knots[0][1]], end,
]);
