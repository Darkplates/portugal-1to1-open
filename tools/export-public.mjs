#!/usr/bin/env node
// Builds the public copy of this repository: the tracked files, without the
// internal work orders, research notes and test screenshots that no code
// reads. The copy is then scanned for anything that names a person, a
// machine or a secret. Publishing the copy is a separate step: this script
// never talks to a Git remote.
//
//   node tools/export-public.mjs --out <new folder outside the repository>
//
// Exit code 0: copy written and clean. 2: copy written, hard findings listed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

// Paths that stay in the private repository, with the reason shown in the summary.
export const EXCLUDED = Object.freeze([
  [/^briefs\//, 'work orders'],
  [/^research\//, 'research notes'],
  [/^AGENTS\.md$/, 'agent instructions'],
  [/^logs\//, 'logs'],
]);

const CODE = /\.(?:js|mjs|cjs|html|bat|json)$/i;
const TEXT = /\.(?:js|mjs|cjs|html|css|bat|json|md|txt|csv|yml|yaml|svg|glsl)$/i;
const IMAGE = /\.(?:png|jpe?g|webp)$/i;
const SCAN_LIMIT = 3 * 1024 * 1024;

// A hard finding stops a release. A soft one is listed for a person to read.
export const RULES = Object.freeze([
  ['hard', 'private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['hard', 'access token', /\b(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{24,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})\b/],
  ['hard', 'local user path', /(?:file:\/\/\/)?[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/],
  ['hard', 'local file URL', /file:\/\/\/[A-Za-z]:/],
  ['hard', 'e-mail address', /\b[\w.+-]+@(?!(?:[\w-]+\.)*(?:example\.(?:com|org|net)|noreply\.github\.com|anthropic\.com)\b)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i],
  ['soft', 'private project', /TROPICAL_LAGOON|Tropical Lagoon|[A-Za-z]:\\AI\\/],
  ['soft', 'owner by name', /\bPedro(?:'s\b|\s+(?!de\b|do\b|da\b|dos\b|das\b|e\b)[a-z])/],
  ['soft', 'private network address', /\b(?:192\.168|10\.\d{1,3})\.\d{1,3}\.\d{1,3}\b/],
  ['soft', 'agent tooling', /\b(?:deepseek|opencode|quota|subscription)\b/i],
]);

// Which tracked files go out. `read` returns a file's text; it is only called for code files.
export function planExport(files, read) {
  const dropped = new Map(), keep = [];
  const drop = (reason) => dropped.set(reason, (dropped.get(reason) ?? 0) + 1);
  const candidates = [];
  for (const file of files) {
    const rule = EXCLUDED.find(([pattern]) => pattern.test(file));
    if (rule) drop(rule[1]);
    else candidates.push(file);
  }
  const images = new Set(candidates.filter(file => file.startsWith('test/') && IMAGE.test(file)));
  const named = new Set();
  if (images.size) {
    for (const file of candidates) {
      if (!CODE.test(file)) continue;
      for (const [name] of read(file).matchAll(/[\w.@-]+\.(?:png|jpe?g|webp)/gi)) named.add(name.toLowerCase());
    }
  }
  for (const file of candidates) {
    // A screenshot under test/ goes out only if some code names it.
    if (images.has(file) && !named.has(basename(file).toLowerCase())) drop('test images no code reads');
    else keep.push(file);
  }
  return { keep, dropped };
}

// Findings for one text. The matched text is never returned: only where it is and which rule.
export function scanText(file, text) {
  const findings = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    for (const [level, rule, pattern] of RULES) {
      if (pattern.test(lines[index])) findings.push({ level, rule, file, line: index + 1 });
    }
  }
  return findings;
}

function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' }, 'allow-dirty': { type: 'boolean', default: false } } });
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (!values.out) throw new Error('Give --out <new folder outside the repository>.');
  const out = resolve(values.out);
  if (!relative(root, out).startsWith('..')) throw new Error('--out must be outside the repository.');
  if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty.`);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  if (!values['allow-dirty'] && git('status', '--porcelain', '--untracked-files=no').trim()) {
    throw new Error('Tracked files have uncommitted changes. Commit them, or pass --allow-dirty.');
  }
  const files = git('ls-files', '-z').split('\0').filter(Boolean);
  const { keep, dropped } = planExport(files, file => readFileSync(join(root, file), 'utf8'));
  let bytes = 0;
  const findings = [];
  for (const file of keep) {
    const from = join(root, file), to = join(out, file);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    const size = statSync(from).size;
    bytes += size;
    if (TEXT.test(file) && size <= SCAN_LIMIT) findings.push(...scanText(file, readFileSync(from, 'utf8')));
  }
  const hard = findings.filter(finding => finding.level === 'hard');
  const report = [`Public copy of ${git('rev-parse', 'HEAD').trim()}`, `${keep.length} files, ${(bytes / 1048576).toFixed(1)} MB`,
    ...[...dropped].map(([reason, count]) => `left out: ${count} ${reason}`), '',
    ...['hard', 'soft'].flatMap(level => {
      const rows = findings.filter(finding => finding.level === level);
      return [`${level.toUpperCase()} findings: ${rows.length}`, ...rows.map(row => `  ${row.rule}: ${row.file}:${row.line}`), ''];
    })].join('\n');
  writeFileSync(`${out}-report.txt`, report);
  console.log(report.split('\n').slice(0, 3 + dropped.size).join('\n'));
  console.log(`hard findings: ${hard.length}, soft findings: ${findings.length - hard.length} (see ${out}-report.txt)`);
  if (hard.length) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
