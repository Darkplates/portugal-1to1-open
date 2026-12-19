import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cosCoverage, readCosGrid } from './cos.js';
import { cellKey } from './inputs.js';
import { readSurveyTree } from './municipal-trees.js';

const text = value => typeof value === 'string' && value.trim() ? value : null;
const positive = value => Number.isFinite(value) && value > 0 ? value : null;

export const ENRICHMENT_SOURCES = [
  {
    key: 'bgri', dir: 'buildings-epoch',
    credit: 'Instituto Nacional de Estatística, I.P. — Censos 2021, BGRI (adapted as building priors).',
    fields({ epoch, floorsEst }) {
      epoch = text(epoch);
      floorsEst = positive(floorsEst);
      return epoch || floorsEst ? { epoch, floorsEst } : null;
    },
  },
  {
    key: 'caop', dir: 'buildings-admin',
    credit: 'Direção-Geral do Território — CAOP (parish and municipality names joined to building footprints), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.',
    fields({ freguesia, municipality, parishCode, municipalityCode }) {
      freguesia = text(freguesia);
      municipality = text(municipality);
      parishCode = text(parishCode);
      municipalityCode = text(municipalityCode);
      return freguesia || municipality || parishCode || municipalityCode ?
        { freguesia, municipality, parishCode, municipalityCode } : null;
    },
  },
  {
    key: 'lidar', dir: 'buildings-height',
    credit: 'Direção-Geral do Território — LiDAR DSM and DTM (adapted as building height priors), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/.',
    fields({ height, samples, coverage }) {
      return positive(height) && Number.isSafeInteger(samples) && samples > 0 &&
        positive(coverage) && coverage <= 1 ? { height, samples, coverage } : null;
    },
  },
  {
    key: 'cos', dir: 'landcover-cos', suffix: '.bin',
    credit: 'Direção-Geral do Território (DGT) — COS 2025, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Rasterised and combined with OpenStreetMap and the Copernicus water mask.',
  },
  {
    key: 'lisbonTrees', dir: 'trees/lisbon', suffix: '.ndjson.gz', trees: true,
    credit: 'Câmara Municipal de Lisboa (CML) — Arvoredo, CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/.',
  },
  {
    key: 'portoTrees', dir: 'trees/porto', suffix: '.ndjson.gz', trees: true,
    credit: 'Câmara Municipal do Porto (CMP) — Identificação e Caracterização do Arvoredo do Município do Porto, CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/.',
  },
];

export const SPATIAL_SOURCES = ENRICHMENT_SOURCES.filter(source => source.suffix);
const COS = SPATIAL_SOURCES.find(source => source.key === 'cos');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function neighbouringKeys({ zone, bx, by }) {
  // Match feature-store priority, with the primary cell before its eight halo neighbours.
  const keys = [cellKey(zone, bx, by)];
  for (let y = by - 1; y <= by + 1; y++) {
    for (let x = bx - 1; x <= bx + 1; x++) {
      if (x !== bx || y !== by) keys.push(cellKey(zone, x, y));
    }
  }
  return keys;
}

async function loadSource(dir, key, source) {
  const path = join(dir, source.dir, key + (source.suffix ?? '.ndjson.gz'));
  try {
    const bytes = await readFile(path);
    return { source, path, bytes, key, digest: [source.dir, key, sha256(bytes)] };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function loadBucket(dir, key) {
  const files = await Promise.all(ENRICHMENT_SOURCES.map(source => loadSource(dir, key, source)));
  return files.filter(Boolean);
}

function combinedHash(digests) {
  return digests.length ? sha256(JSON.stringify(digests)) : null;
}

export function createEnrichmentFingerprint(dir) {
  const cache = new Map();
  function digests(key) {
    if (!cache.has(key)) cache.set(key, loadBucket(dir, key).then(files => files.map(file => file.digest)));
    return cache.get(key);
  }
  async function details(job) {
    const buckets = await Promise.all(neighbouringKeys(job).map(digests));
    const files = buckets.flat();
    const sources = {};
    for (const { key, dir } of ENRICHMENT_SOURCES) {
      const hash = combinedHash(files.filter(([source]) => source === dir));
      if (hash) sources[key] = hash;
    }
    return { hash: combinedHash(files), sources };
  }
  const fingerprint = async job => (await details(job)).hash;
  fingerprint.details = details;
  fingerprint.matchesRemoteCos = async remote => {
    const matches = await Promise.all(Object.entries(remote).map(async ([key, expected]) => {
      if (!/^[0-4]\/-?\d+_-?\d+$/.test(key)) return false;
      const digest = (await digests(key)).find(([dir]) => dir === COS.dir);
      return (digest?.[2] ?? null) === expected;
    }));
    return matches.every(Boolean);
  };
  return fingerprint;
}

function parseSidecar(file, load) {
  try {
    return load(file.bytes);
  } catch (error) {
    throw new Error(`Invalid enrichment sidecar ${file.path}: ${error.message}`, { cause: error });
  }
}

function* rows(bytes) {
  for (const line of gunzipSync(bytes).toString('utf8').split('\n')) {
    if (line.trim()) yield JSON.parse(line);
  }
}

export async function loadCellEnrichment(dir, job) {
  const keys = neighbouringKeys(job);
  const buckets = await Promise.all(keys.map(key => loadBucket(dir, key)));
  const buildings = new Map(), trees = new Map();
  const grids = new Map(keys.map(key => [key, null]));
  const remoteCos = {};
  const files = buckets.flat();
  const hash = combinedHash(files.map(file => file.digest));
  if (hash !== (job.enrichmentHash ?? null)) throw new Error('Enrichment sidecars changed during the bake');
  for (const file of files) {
    const { source, key } = file;
    if (source === COS) {
      grids.set(key, parseSidecar(file, readCosGrid));
      continue;
    }
    parseSidecar(file, bytes => {
      if (source.trees) {
        const [bx, by] = key.split('/')[1].split('_').map(Number);
        for (const row of rows(bytes)) {
          const tree = readSurveyTree(row, bx, by, source.key);
          if (tree && !trees.has(tree.id)) trees.set(tree.id, tree);
        }
        return;
      }
      for (const row of rows(bytes)) {
        if (!Number.isSafeInteger(row?.id) || row.id === 0) continue;
        let context = buildings.get(row.id);
        if (context?.[source.key]) continue;
        const fields = source.fields(row);
        if (!fields) continue;
        if (!context) buildings.set(row.id, context = {});
        context[source.key] = fields;
      }
    });
  }
  // Keep the main 3 × 3 window independent of any later remote endpoint reads.
  const cos = cosCoverage(job.zone, new Map(grids));
  async function cosAround(cell) {
    const around = await Promise.all(neighbouringKeys(cell).map(async key => {
      if (!grids.has(key)) {
        const file = await loadSource(dir, key, COS);
        grids.set(key, file ? parseSidecar(file, readCosGrid) : null);
        remoteCos[key] = file?.digest[2] ?? null;
      }
      return [key, grids.get(key)];
    }));
    return cosCoverage(cell.zone, new Map(around));
  }
  return { buildings, cos, cosAround, remoteCos, trees: [...trees.values()] };
}
