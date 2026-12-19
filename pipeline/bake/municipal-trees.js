import { PT, TREE } from '../../shared/enums.js';
import { l2CellOf } from '../../shared/geo.js';
import { contains, SpatialIndex } from './geometry.js';
import { mapPoint, nameOf, treeSpecies } from './mappings.js';

export const TREE_MATCH_METRES = 2;
const LIMIT_SQ = TREE_MATCH_METRES ** 2;
const speciesValues = new Set(Object.values(TREE));

export function readSurveyTree(row, bx, by, source) {
  const { id, kind, x, y, dir, name, species, attr } = row ?? {};
  if (!Number.isSafeInteger(id) || id > -(2 ** 48) || id <= -(2 ** 49) ||
      kind !== PT.TREE || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const [col, north] = l2CellOf(x, y);
  if (col !== bx || north !== by) return null;
  return {
    id, x, y, source, box: { minX: x, minY: y, maxX: x, maxY: y },
    attrs: {
      kind, name: nameOf(name),
      attr: treeSpecies({ species }) ?? (!nameOf(species) && speciesValues.has(attr) ? attr : TREE.BROADLEAF),
      dir: dir >= 0 && dir < 360 && Number.isFinite(dir) ? dir : -1,
    },
  };
}

function nearest(index, { x, y }) {
  const r = TREE_MATCH_METRES;
  const box = { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
  let best, distance = Infinity, tied = false;
  for (const point of index.search(box)) {
    const squared = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (squared > LIMIT_SQ) continue;
    if (squared < distance - 1e-8) {
      best = point;
      distance = squared;
      tied = false;
    } else if (Math.abs(squared - distance) <= 1e-8) {
      tied = true;
    }
  }
  return { best, tied };
}

export function mergeMunicipalTrees(points, trees, box) {
  const osmIndex = new SpatialIndex(points.filter(point => point.tags.natural === 'tree'), 16);
  const surveys = new SpatialIndex(trees, 16);
  function match(index, reverse, point) {
    const { best, tied } = nearest(index, point);
    if (!best || tied) return undefined;
    const reciprocal = nearest(reverse, best);
    return !reciprocal.tied && reciprocal.best === point ? best : undefined;
  }
  const merged = points.filter(point => contains(box, point.x, point.y) &&
    (point.tags.natural !== 'tree' || !match(surveys, osmIndex, point)));
  for (const point of surveys.search(box)) {
    if (!contains(box, point.x, point.y)) continue;
    const osm = match(osmIndex, surveys, point);
    if (!osm) {
      merged.push(point);
      continue;
    }
    // The existing point ID preserves the OSM identity in PTT1 after relocation.
    const { name, dir } = mapPoint(osm.tags);
    merged.push({ ...point, id: osm.id, attrs: {
      ...point.attrs, name: name || point.attrs.name, dir: dir >= 0 ? dir : point.attrs.dir,
    } });
  }
  return { points: merged, coversSample: point => Boolean(nearest(surveys, point).best) };
}
