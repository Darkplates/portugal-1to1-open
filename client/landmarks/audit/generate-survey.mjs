import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectW234Controls } from '../sul/w234-survey.mjs';
import { collectW345Controls } from '../sul/w345-survey.mjs';
import { W274_PLANS } from '../norte/w274-plans.js';
import { supplementalControls } from '../norte/w274-survey.mjs';
import { sources } from './sources.mjs';
import { collectSurveyControls, surveySites } from './survey-controls.mjs';

const defaultFeatures = fileURLToPath(new URL('../../../data/features-v4/', import.meta.url));
const wave7Controls = new URL('./wave7-controls.json', import.meta.url);
const fixture = new URL('../../../test/landmarks/survey-centres.json', import.meta.url);

export function mergeSurveyControls(legacy, surveyed, ids) {
  const expected = new Set(ids);
  if (expected.size !== ids.length) throw new Error('Duplicate landmark ID in the registries');
  const controls = [...legacy, ...surveyed];
  const seen = new Set();
  for (const [id, zone, ...coordinates] of controls) {
    if (!expected.has(id)) throw new Error(`Survey control for unknown landmark ${id}`);
    if (seen.has(id)) throw new Error(`Duplicate survey control for ${id}`);
    if (!Number.isInteger(zone) || zone < 0 || zone > 4 ||
        ![2, 4].includes(coordinates.length) || !coordinates.every(Number.isFinite)) {
      throw new Error(`Invalid survey control for ${id}`);
    }
    seen.add(id);
  }
  const missing = ids.filter(id => !seen.has(id));
  if (missing.length) throw new Error(`Missing survey controls for ${missing.join(', ')}`);
  return controls.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export async function generateSurvey(featuresDirectory = defaultFeatures) {
  const legacy = JSON.parse(await readFile(wave7Controls, 'utf8'));
  const surveyed = await collectSurveyControls(surveySites, featuresDirectory);
  const southern = [...await collectW234Controls(featuresDirectory), ...await collectW345Controls(featuresDirectory)];
  // The registry supplies IDs only. Its coordinates cannot enter any fixture row.
  const ids = Object.values(sources).flatMap(source => source.LANDMARKS.map(({ id }) => id));
  return mergeSurveyControls(legacy, [...surveyed.map(({ control }) => control), ...southern, ...supplementalControls(W274_PLANS)], ids);
}

export function formatSurvey(controls) {
  return '[\n' + controls.map(control => '  ' + JSON.stringify(control)).join(',\n') + '\n]\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const check = args[0] === '--check';
  if (check) args.shift();
  if (args.length > 1 || args[0]?.startsWith('-')) {
    throw new Error('Usage: node client/landmarks/audit/generate-survey.mjs [--check] [features-directory]');
  }
  const start = performance.now();
  const controls = await generateSurvey(args[0]);
  const output = formatSurvey(controls);
  if (check) {
    if (await readFile(fixture, 'utf8') !== output) throw new Error('Survey fixture differs from its sources');
  } else {
    await writeFile(fixture, output);
  }
  console.log(`${controls.length} survey controls ${check ? 'verified' : 'generated'} in ${Math.round(performance.now() - start)} ms`);
}
