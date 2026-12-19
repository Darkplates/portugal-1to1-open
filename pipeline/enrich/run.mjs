import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { joinLidar } from './lidar.js';
import { joinBgri, joinCaop, rasterizeCos } from './thematic.js';
import { convertTrees } from './trees.js';

const HELP = `Usage:
  node pipeline/enrich/run.mjs bgri --input FILE [--schema JSON] [--stats CSV] [--features DIR]
  node pipeline/enrich/run.mjs cos --input FILE [--classes JSON]
  node pipeline/enrich/run.mjs caop --input FILE [--features DIR]
  node pipeline/enrich/run.mjs lidar --dsm PATH --dtm PATH [--features DIR]
  node pipeline/enrich/run.mjs trees --city lisbon|porto --input FILE [--species-field NAME] [--id-field NAME]

All commands accept --out NEW_DIR and --zone 0..4.
Vector commands accept repeatable --input and optional --layer NAME and --crs EPSG.
BGRI accepts --stats-key NAME and --geometry-key NAME for separate statistics.
LiDAR accepts repeatable --dsm and --dtm, --crs 3763, --min-samples 3 and --min-coverage 0.6.
Input files are local. Extract downloaded archives before running the joiners.`;

const COMMANDS = {
  bgri: { run: joinBgri, folder: 'buildings-epoch',
    options: ['input', 'features', 'layer', 'schema', 'stats', 'stats-key', 'geometry-key'] },
  cos: { run: rasterizeCos, folder: 'landcover-cos', options: ['input', 'layer', 'classes'] },
  caop: { run: joinCaop, folder: 'buildings-admin', options: ['input', 'features', 'layer'] },
  lidar: { run: joinLidar, folder: 'buildings-height', options: ['dsm', 'dtm', 'features', 'min-samples', 'min-coverage'] },
  trees: { run: convertTrees, folder: 'trees', options: ['input', 'layer', 'city', 'species-field', 'id-field'] },
};

function number(raw, label, min, max, integer = true) {
  const parsed = Number(raw);
  if (!raw?.trim() || !Number.isFinite(parsed) || parsed < min || parsed > max ||
      (integer && !Number.isInteger(parsed))) throw new Error(`Invalid --${label}: ${raw}`);
  return parsed;
}

async function json(path) {
  const result = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(`Expected JSON object in ${path}`);
  return result;
}

function validateSchema(schema) {
  for (const [type, fields] of Object.entries(schema)) {
    if (!['epochs', 'floors'].includes(type) || !fields || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new Error('BGRI schema must contain epochs and/or floors field maps');
    }
    for (const value of Object.values(fields)) {
      const valid = type === 'epochs' ? typeof value === 'string' && /^(?:before-)?(?:18|19|20)\d{2}(?:-(?:18|19|20)\d{2})?$/.test(value)
        : Number.isInteger(value) && value >= 1 && value <= 100;
      if (!valid) throw new Error(`Invalid BGRI ${type} bin: ${value}`);
    }
  }
  return schema;
}

export async function main(args, log = console.log) {
  const [command, ...argv] = args;
  if (!command || command === '--help' || argv.includes('--help')) {
    log(HELP);
    return null;
  }
  if (!Object.hasOwn(COMMANDS, command)) throw new Error(`Unknown enrichment command: ${command}`);
  const spec = COMMANDS[command];
  const { values } = parseArgs({ args: argv, options: Object.fromEntries(
    ['out', 'zone', 'crs', ...spec.options].map(name => [name, { type: 'string',
      multiple: ['input', 'dsm', 'dtm'].includes(name) }])) });
  const { input, dsm, dtm, city, layer } = values;
  if (command === 'lidar' ? !dsm || !dtm : !input) {
    throw new Error(command === 'lidar' ? 'Provide --dsm and --dtm' : 'Provide --input');
  }
  if (command === 'trees' && !['lisbon', 'porto'].includes(city)) throw new Error('Provide --city lisbon or --city porto');
  const options = {
    inputs: input?.map(path => resolve(path)),
    dsm: dsm?.map(path => resolve(path)),
    dtm: dtm?.map(path => resolve(path)),
    out: resolve(values.out ?? join('data', 'enrich', spec.folder, city ?? '')),
    features: resolve(values.features ?? join('data', 'features')),
    zone: values.zone === undefined ? undefined : number(values.zone, 'zone', 0, 4),
    crs: values.crs === undefined ? undefined : number(values.crs, 'crs', 1, 999999),
    minSamples: values['min-samples'] === undefined ? undefined : number(values['min-samples'], 'min-samples', 1, 1_000_000),
    minCoverage: values['min-coverage'] === undefined ? undefined : number(values['min-coverage'], 'min-coverage', 0, 1, false),
    schema: values.schema ? validateSchema(await json(values.schema)) : undefined,
    classes: values.classes ? await json(values.classes) : undefined,
    city, layer, idField: values['id-field'], speciesField: values['species-field'],
    stats: values.stats, statsKey: values['stats-key'], geometryKey: values['geometry-key'],
  };
  const started = performance.now();
  const result = await spec.run(options);
  log(JSON.stringify({ ...result, elapsedMs: Math.round(performance.now() - started), out: options.out }, null, 2));
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(`Enrichment failed: ${error.message}`);
    process.exitCode = 1;
  }
}
