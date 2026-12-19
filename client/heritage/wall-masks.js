// Surveyed OpenStreetMap ways covered by their landmark curtains.
// Map data © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright
const mainland = {
  'castelo-dos-mouros': [169389713],
  'monsaraz': [157691212, 157691214, 157691216, 157691218, 322438649, 722255865],
  'castelo-e-muralhas-de-obidos': [64880896, 475653576, 1276263174, 1276266197],
  'castelo-de-marvao': [35801345],
  'forte-de-santa-luzia': [1157657257],
  'muralhas-seiscentistas-de-elvas': [741062184, 163994419, 163994415, 163994416, 741777252, 741777253,
    742148009, 157180405, 741063353, 1156136475, 1156136485, 1051151965, 741740057, 742142170,
    1157887848, 866477685, 743180649],
  'fortaleza-de-santa-catarina': [1144636066],
  'castelo-de-santa-maria-da-feira': [808700448, 808700449, 1080102159, 1080102583, 1433640670, 1433640679],
  'citania-de-briteiros': [176845321, 448104412, 448104413],
  'forte-de-nossa-senhora-da-queimada': [159309869],
  'fortaleza-de-valenca': [110154942, 187311931, 187311932, 187311933, 187311934, 187311935,
    404777666, 404777667, 404777668, 404777669, 405004545, 405004547, 405004550,
    492139620, 751625620, 1145089318, 1145089319, 1218233750],
  'fortaleza-de-almeida': [98870506, 98870552, 98870560, 98870567, 491943200, 491966855,
    491966856, 491966857, 491966858, 491966859, 491966860, 491966861, 491966862, 491966863,
    491966864, 491969060, 491970378, 491970379, 1154318797, 1154318798, 1154327696],
  'castelo-de-montemor-o-velho': [115109056, 759203569, 761039904, 761039918, 767835056,
    767835058, 767835064, 767835066, 767835067, 767835070, 767835079],
  'castelo-de-leiria': [535287037, 535289756, 725984740, 758164214, 758164217, 758164227,
    758164233, 758168861, 758172290, 758260921, 758270468, 758270469, 758270472, 758270473,
    758270482, 758270492, 758270493, 758273274, 758335719, 758358585, 758358586],
  'castelo-de-monsanto': [383410737, 1115700622, 1346669742, 1346669746, 1346669751, 1346669770],
  'castelo-de-belmonte': [163145175],
  'castelo-de-penela': [911547651, 1282056201, 1423067030],
  'castelo-de-linhares-da-beira': [202666112, 202672616],
  'castelo-de-sortelha': [163145487, 626667959, 628252098, 628261555],
  'castelo-de-torres-vedras': [150090314],
  'fortaleza-de-peniche': [411115811, 411115824, 411115826, 411115852, 411115864,
    411115891, 411115954, 411115959],
  'castelo-rodrigo': [1355092547, 1355092551, 1355092552, 1355092554, 1355093051, 1355093052],
  'castelo-de-marialva': [642578088, 1434695506],
  'muralhas-e-portas-de-trancoso': [215345544, 338218531, 338220231, 645325946, 645325953],
  'castelo-de-abrantes': [127654558, 742627797],
  'castelo-do-sabugal': [816446452],
  'castelo-de-pinhel': [150275881, 1393282020],
  'castelo-mendo': [
    625681935, 625681949, 625681944, 625681947, 625681958, 625685133,
    625688909, 625681957, 625681941, 625732347, 625732346, 625681956,
    625681955, 625732343, 625681940, 625732315, 625732314, 625732341,
    625681939, 625732340, 625681954, 625681953, 625732337, 625732336,
    625681938, 625732335, 625681952, 625732334, 625686106, 625686107,
    625681951, 625732331, 625732332, 625681937, 625732330, 625732324,
    625732325, 625735945, 625735934, 625735946, 625735933, 625689335,
    625735928, 625735949, 625735950, 625735952, 625732319, 625685567,
    625732316, 625732317, 627112271, 627112274, 627112272, 625732355,
    625689147,
  ],
  'castelo-de-sao-jorge': [83388538, 83388539, 169004519, 169004521],
  'castelo-de-palmela': [1098963374, 1098963386, 1098963439, 1100597028],
  'castelo-de-sesimbra': [139772291, 734176481],
  'castelo-de-lindoso': [187416703],
  'castelo-de-braganca': [768978923, 768980219, 768980220, 768980221, 768980796, 768983603, 770035725],
  'muralhas-fernandinas': [210544154, 211301150, 211308094, 459911510,
    1497812607, 1497812608, 1497812609, 1497812610, 1497815516, 1497819082],
  'forte-santiago-da-barra': [1091914383, 1091914384, 1091914385, 1091914386,
    1091914387, 1091914388, 1091914389, 1091914390],
  'paco-dos-condes-barcelos': [833475466, 1135920710],
  'castelo-de-vide': [706735765, 842113260, 1232413998, 1232505197],
  'castelo-de-mertola': [297538986],
  'castelo-de-sines': [187999718, 766575414, 766581552, 766581560, 766581561, 766581566, 766581567],
  'castelo-de-silves': [55470193],
  'fortaleza-de-sagres': [1328757660, 1328757665, 1328757666, 1328757667],
  'castelo-de-castro-marim': [542036248],
  'castelo-de-alcoutim': [340247876],
  'castelo-de-evoramonte': [161749926, 496741112, 496741117],
  'castelo-de-arraiolos': [445233841, 445233842],
  'castelo-de-moura': [289526754, 489778509],
  'muralhas-e-aqueduto-de-serpa': [289954615],
  'castelo-de-santiago-do-cacem': [808128159, 1344477984, 1344477990],
  'castelo-de-alcacer-do-sal': [142286520, 142286528, 142286531, 159141990],
  'fortaleza-de-juromenha': [157290217, 157291249, 157291551, 157291553, 158683994],
  'muralhas-de-lagos': [71505012, 92691910, 92965738, 302921208, 373791254],
  'castelo-de-noudar': [338652992, 338653001, 489783180],
  'castelo-de-viana-do-alentejo': [115604680],
  'castelo-de-paderne': [92442254],
  'castelo-de-tavira': [1347026217, 1347026218],
};
const entries = Object.entries(mainland).map(([id, ids]) => [id, { zone: 0, ids }]);
entries.push(['fortaleza-do-monte-brasil', { zone: 3, ids: [169221629] }]);
const byLandmark = new Map(entries);
const byZone = new Map();
for (const [landmark, { zone, ids }] of entries) {
  if (!byZone.has(zone)) byZone.set(zone, new Map());
  for (const id of ids) byZone.get(zone).set(id, landmark);
}

export const wallLandmarkIds = Object.freeze([...byLandmark.keys()]);
export const wallMeshPrefix = 'heritage.wall.';

// The v3 survey found shared edges between the keep and the circuit at Óbidos,
// and between the west bastion and the keep arc at Monsaraz.
const sharedWays = new Map([[64880896, 475653576], [722255865, 135069846]]);

export function deduplicateWallSegments(zone, walls) {
  if (zone !== 0 || !walls.some(({ line }) => sharedWays.has(line.id))) return { walls, removed: 0 };
  const segments = new Set();
  function key(id, owner, pts, i, layer) {
    const a = `${pts[i - 2]}/${pts[i - 1]}`, b = `${pts[i]}/${pts[i + 1]}`;
    return `${id}/${owner ?? ''}/${layer ?? 0}/${a < b ? `${a}/${b}` : `${b}/${a}`}`;
  }
  for (const { line, owner } of walls) {
    const otherId = sharedWays.get(line.id);
    if (otherId === undefined || !line.pts) continue;
    const { pts, layer } = line;
    for (let i = 2; i < pts.length; i += 2) segments.add(key(otherId, owner, pts, i, layer));
  }
  let removed = 0;
  const pieces = walls.flatMap(wall => {
    const { owner, line } = wall;
    if (line.id !== 475653576 && line.id !== 135069846) return [wall];
    const { pts, z, layer } = line;
    if (!pts || !z || pts.length !== 2 * z.length) return [wall];
    const runs = [];
    let start = 0;
    const append = end => {
      if (end - start < 4) return;
      if (start === 0 && end === pts.length) runs.push(wall);
      else runs.push({ ...wall, line: { ...line, pts: pts.slice(start, end), z: z.slice(start / 2, end / 2) } });
    };
    for (let i = 2; i < pts.length; i += 2) {
      if (!segments.has(key(line.id, owner, pts, i, layer))) continue;
      append(i);
      start = i;
      removed++;
    }
    append(pts.length);
    return runs;
  });
  return { walls: pieces, removed };
}

export function landmarkForWall(zone, id) {
  return byZone.get(zone)?.get(id);
}

export function maskedLineIds(zone, activeLandmarks, level = 0) {
  const result = new Set();
  if (level !== 0) return result;
  for (const landmark of activeLandmarks) {
    const entry = byLandmark.get(landmark);
    if (entry?.zone === zone) for (const id of entry.ids) result.add(id);
  }
  return result;
}

// Way 135069846 encircles the village, but the model draws only its keep arc.
// The chord between reviewed vertices 36 and 70 identifies that arc; keep the other side.
const MONSARAZ_WALL = 135069846;
const KEEP_START = [65592.19, -135762.14], KEEP_END = [65674.76, -135810.43];

export function wallFragments(tile, line) {
  const owner = landmarkForWall(tile.zone, line.id);
  if (owner || tile.zone !== 0 || line.id !== MONSARAZ_WALL) return [{ line, owner }];

  const { pts, z } = line;
  if (!pts || !z || pts.length !== 2 * z.length || z.length < 2) return [];
  const e0 = (tile.originX ?? tile.x * tile.size) - KEEP_START[0];
  const n0 = (tile.originY ?? tile.y * tile.size) - KEEP_START[1];
  if (!Number.isFinite(e0) || !Number.isFinite(n0)) return [{ line }];
  const de = KEEP_END[0] - KEEP_START[0], dn = KEEP_END[1] - KEEP_START[1];
  const length = Math.hypot(de, dn);
  const side = ([e, n]) => {
    const distance = (de * (n + n0) - dn * (e + e0)) / length;
    return Math.abs(distance) <= 0.02 ? 0 : distance;
  };
  const runs = [];
  let a = [pts[0], pts[1], z[0]], da = side(a);
  function append(inKeep, start, end) {
    const previous = runs.at(-1);
    if (previous?.inKeep === inKeep) previous.points.push(end);
    else runs.push({ inKeep, points: [start, end] });
  }
  for (let i = 1; i < z.length; i++) {
    const b = [pts[2 * i], pts[2 * i + 1], z[i]], db = side(b);
    if (![...a, ...b, da, db].every(Number.isFinite)) return [];
    if (da * db < 0) {
      const t = da / (da - db);
      const seam = a.map((value, j) => value + t * (b[j] - value));
      append(da < 0, a, seam);
      append(db < 0, seam, b);
    } else {
      append(da + db < 0, a, b);
    }
    a = b;
    da = db;
  }
  const first = runs[0], last = runs.at(-1);
  if (runs.length > 1 && first.inKeep === last.inKeep && pts[0] === a[0] && pts[1] === a[1]) {
    first.points = [...last.points.slice(0, -1), ...first.points];
    runs.pop();
  }
  return runs.map(({ inKeep, points }) => ({
    owner: inKeep ? 'monsaraz' : undefined,
    line: runs.length === 1 ? line : { ...line,
      pts: Float32Array.from(points.flatMap(p => p.slice(0, 2))), z: Float32Array.from(points, p => p[2]) },
  }));
}
