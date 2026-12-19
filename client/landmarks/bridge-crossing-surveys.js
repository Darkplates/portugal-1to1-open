// Bridge-local [station, road datum, centre offset] metres. The EN10 axis
// follows way 29103113. The five 103.5 m steel spans start after the
// right-bank approach and have a short concrete viaduct on the left bank.
export const CARMONA_PATH = [
  [-609.262,6.73,0], [-570,6.78,-17], [-520,6.84,-31.9],
  [-465,6.91,-39.9], [-432,6.95,-40.3], [-320,7.08,-35.9],
  [-149.262,7.28,-29.2], [0,7.46,-23.35], [180,7.67,-15.4],
  [368.238,7.9,-8.65], [609.262,8.18,0],
];
export const CARMONA_STEEL_START = -149.262;
export const CARMONA_STEEL_SPAN = 103.5;

// V10 main deck samples from ways 278457026 and 278456056. Keep the two
// carriageways independent, including the crossfall on the north bank.
export const EDGAR_GRADES = [
  [[-202.5,4.62],[-136.16,4.6],[-128.6,8.25],[-113.46,7.21],[-90.74,5.84],
    [-75.6,5.2],[-60.71,4.97],[122.42,5],[137.15,4.71],[144.51,5.68],
    [159.23,9.99],[166.59,4.5],[202.5,4.49]],
  [[-202.5,5.97],[-133.97,5.47],[-126.16,7.71],[-110.56,6.54],[-94.96,5.67],
    [-71.55,5.06],[126.12,5],[134,4.78],[141.88,5.07],[157.64,8.15],
    [165.5,3.33],[202.5,3.05]],
];

export const SALGUEIRO_GRADES = [-1,1].map(side => [-285,285].map(x =>
  [x, 17.42 - .00285 * x + (side < 0 ? .35 : 0)]));

// First access supports beyond the joints, [station, road datum, offset,
// footing]. Each column sits under its own v10 carriageway. The first bay
// keeps the 42 m rhythm; the shorter bays connect to the existing tile piers.
export const SALGUEIRO_ACCESS_SUPPORTS = [
  [-352,18.428,6.454,12.91], [-352,18.720,-5.721,14.20],
  [-325.5,18.330,6.457,12.45], [-325.5,18.632,-5.741,12.74],
  [325.5,16.510,6.446,10.57], [325.5,16.894,-5.262,9.38],
  [352,16.419,6.443,7.98], [352,16.804,-5.237,7.32],
];

export const SANTA_CLARA_GRADE = [
  [-94.8,21.58],[-79,21],[-60,20.94],[60,20.94],[79,20.87],[86.9,22.64],[94.8,24.22],
];

// Two surveyed carriageways with independent levels at the east approach.
export const RAINHA_SANTA_ISABEL_GRADES = [
  [[-96,22.28],[0,21.39],[16,21.47],[31,21.95],[155,22.12],[170,22.19],
    [177.69,23.79],[185.39,27.26],[193,23.51],[223,28.5],[231,29.8]],
  [[-96,22.97],[8,19.95],[15.45,19.72],[23,23.53],[30.93,21.89],[39,21.81],
    [54,22.01],[139,22.01],[155,22.26],[170,24.01],[178.11,24.89],[186,27.79],
    [193.62,26.64],[201,27.52],[231,30.72]],
];
