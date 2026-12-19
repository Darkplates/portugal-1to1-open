import { readFileSync, writeFileSync } from 'node:fs';

const [before, after, figueiraBefore, figueiraAfter, output] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const prior = new Map(read(before).map(row => [row.name, row]));
const promenades = read(after).map(row => ({
  name: row.name,
  zone: row.zone,
  before: prior.get(row.name),
  after: row,
}));
const figueira = { before: read(figueiraBefore), after: read(figueiraAfter) };
writeFileSync(output, JSON.stringify({
  datum: 'Absolute elevations in metres. Coordinates are the native zone easting and northing.',
  wetOrBuriedThresholdM: 0.02,
  figueira,
  promenades,
}, null, 2) + '\n');
