import { createHash } from 'node:crypto';
import { PT, TREE } from '../../shared/enums.js';
import { l2CellOf } from '../../shared/geo.js';
import { treeSpecies } from '../bake/mappings.js';
import { publish, writeRecords } from './io.js';
import { cellKey, projectPoint } from './spatial.js';
import { lowerProperties, property, readVectors } from './vectors.js';

const ID_FIELDS = {
  lisbon: ['cod_sig_new', 'cod_sig', 'globalid', 'id', 'objectid'],
  porto: ['id_arvore', 'id_arvoredo', 'codigo_arvore', 'codigo', 'globalid', 'id', 'objectid'],
};
const SPECIES = ['especie_va', 'nome_cientifico', 'nome científico', 'especie_cientifica',
  'designacao_cientifica', 'nomecientifico', 'taxon', 'especie', 'espécie', 'species', 'nome_comum'];

export async function convertTrees(options) {
  const { city, speciesField, idField, zone } = options;
  if (!Object.hasOwn(ID_FIELDS, city)) throw new Error('Tree city must be lisbon or porto');
  const cityFields = idField ? [idField] : ID_FIELDS[city];
  const speciesFields = speciesField ? [speciesField] : SPECIES;
  const cells = new Map(), ids = new Map();
  const stats = { kind: 'trees', city, points: 0, duplicates: 0, skipped: 0, genericSpecies: 0, files: 0, bytes: 0 };
  for (const source of options.inputs) {
    for await (const { id, geometry, properties, crs } of readVectors(source, options)) {
      if (geometry?.type !== 'Point') {
        stats.skipped++;
        continue;
      }
      const point = projectPoint(crs, geometry.coordinates);
      if (zone !== undefined && point.zone !== zone) continue;
      const [x, y] = point.xy.map(value => Math.round(value * 100) / 100);
      const row = lowerProperties(properties);
      const sourceId = cityFields.map(field => property(row, field)).find(value => value && value !== '0') ?? id;
      const species = String(property(row, ...speciesFields) ?? '').trim();
      const attr = treeSpecies({ species });
      const identity = [city, sourceId == null ? ['position', point.zone, x, y] : ['source', String(sourceId)]];
      const stableId = -(2 ** 48 + createHash('sha256').update(JSON.stringify(identity)).digest().readUIntBE(0, 6));
      const previous = ids.get(stableId);
      if (previous) {
        if (previous.x !== x || previous.y !== y || previous.sourceId !== String(sourceId ?? '')) {
          throw new Error(`Conflicting ${city} tree identity ${sourceId ?? stableId}; verify --id-field`);
        }
        if (previous.attr === TREE.BROADLEAF && attr !== undefined) {
          previous.attr = attr;
          previous.species = species;
          stats.genericSpecies--;
        }
        stats.duplicates++;
        continue;
      }
      const [bx, by] = l2CellOf(x, y);
      const cell = { zone: point.zone, bx, by };
      const key = cellKey(cell);
      const record = { id: stableId, kind: PT.TREE, x, y, z: null, dir: -1,
        attr: attr ?? TREE.BROADLEAF, name: '', species, source: city, sourceId: String(sourceId ?? '') };
      if (!cells.has(key)) cells.set(key, { cell, records: [] });
      cells.get(key).records.push(record);
      ids.set(stableId, record);
      stats.points++;
      if (attr === undefined) stats.genericSpecies++;
    }
  }
  if (!stats.points) throw new Error(`No ${city} tree point geometries in the selected coverage`);
  return publish(options.out, async staging => {
    for (const { cell, records } of cells.values()) {
      stats.bytes += await writeRecords(staging, cell, records);
      stats.files++;
    }
    return stats;
  });
}
