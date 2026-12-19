import { readFile } from 'node:fs/promises';
import { lowerProperties, property } from './vectors.js';

const KEY_NAMES = ['bgri2021', 'bgri21', 'bgri', 'subseccao', 'subsecao', 'dtmnfrsec21', 'geo_cod'];

export function censusKey(row, field) {
  const raw = property(row, ...(field ? [field] : KEY_NAMES));
  const key = String(raw ?? '').trim();
  return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/, '') : key;
}

function* csvRows(text, separator) {
  let quoted = false, field = '', fields = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && (quoted || field === '')) {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (ch === separator || ch === '\n' || ch === '\r')) {
      fields.push(field);
      field = '';
      if (ch !== separator) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        if (fields.length !== 1 || fields[0].trim()) yield fields;
        fields = [];
      }
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error('Unclosed quote in census CSV');
  if (fields.length || field.trim()) yield [...fields, field];
}

export async function readCensusTable(path, keyField) {
  const text = (await readFile(path, 'utf8')).replace(/^\uFEFF/, '');
  const header = text.split(/\r?\n/, 1)[0];
  const separator = header.includes(';') ? ';' : header.includes('\t') ? '\t' : ',';
  const rows = csvRows(text, separator);
  const fields = rows.next().value?.map(name => name.trim());
  if (!fields?.length) throw new Error('Census CSV requires a header');
  if (new Set(fields.map(field => field.toLowerCase())).size !== fields.length) {
    throw new Error('Duplicate field names in census CSV');
  }
  const byCode = new Map();
  for (const cells of rows) {
    if (cells.length !== fields.length) throw new Error('Unexpected column count in census CSV');
    const row = lowerProperties(Object.fromEntries(fields.map((name, i) => [name, cells[i].trim()])));
    const key = censusKey(row, keyField);
    if (!key) throw new Error('Missing census unit identifier in CSV; verify --stats-key');
    if (byCode.has(key)) throw new Error(`Duplicate statistical unit ${key} in census CSV`);
    byCode.set(key, row);
  }
  if (!byCode.size) throw new Error('Census CSV contains no statistics');
  return byCode;
}
