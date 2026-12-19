// Bottoms sampled at the four corners, side centres and middle of the
// regional shafts in v10. Keep the exposed section shape and its top joint.
const footings = {
  'ponte-sao-joao': [[225,0,-2.3],[304,0,7.4],[382,0,29.1]],
  'ponte-do-freixo': [
    [-300,9.025,15.7],[-230,-9.025,1.4],[-230,9.025,1.2],
    [-155,-9.025,-.3],[-155,9.025,-.3],[159,-9.025,-.3],[159,9.025,-.3],
    [236,-9.025,3.7],[236,9.025,3.6],[304,-9.025,11.2],[304,9.025,12.5],
  ],
};

export function douroFoundations(g, id, includeFreixoDetails = false) {
  const freixo = id === 'ponte-do-freixo';
  const span = freixo ? 352.5 : 574.82, deck = freixo ? 26.8 : 64.8;
  for (const [station, offset, bottom] of footings[id] ?? []) {
    const join = deck * Math.max(.25, Math.abs(station) / span * .75);
    g.box('concrete', station, bottom, offset, freixo ? 4.3 : 6.4, join - bottom, freixo ? 9.36 : 6.24);
  }
  if (freixo && includeFreixoDetails) freixoEdges(g, span, deck);
}

function freixoEdges(g, half, deck) {
  // The retrofit's grey mesh fencing runs just outside the original
  // railing. Retain the frame at distance. Individual wires are subpixel.
  for (const side of [-1,1]) {
    const z=side*18.01;
    g.box('concrete',0,deck+1.91,z,2*half,.09,.11,0,.49);
    for (let i=0;i<15;i++) {
      const x=-half+1+(2*half-2)*i/14;
      g.box('concrete',x,deck-.035,z,.13,2.035,.13,0,.49);
    }
    // Keep the expansion-joint end plates on the outside of each deck.
    // The central running surfaces and their transition heights are untouched.
    for (const x of [-half+.67,half-.67])
      g.box('concrete',x,deck-.31,side*17.84,.34,.47,.29,0,.48);
  }
}
