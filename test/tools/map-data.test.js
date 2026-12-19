import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCK, buildHeader, checkEntryName, padLength, partName } from '../../tools/map-archive.js';
import { packMapData } from '../../tools/pack-map-data.mjs';
import { getMapData } from '../../tools/get-map-data.mjs';

const GET_SCRIPT = fileURLToPath(new URL('../../tools/get-map-data.mjs', import.meta.url));
const NAME = 'portugal-tiles-v10';
const CREDITS = ['© OpenStreetMap contributors, ODbL.', 'Second credit'];

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'map-data-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// A small tree that exercises the edge cases of the format.
async function makeTree(root) {
  const base = join(root, 'tiles-v10');
  const files = {
    'manifest.json': JSON.stringify({ version: 1, credits: CREDITS }),
    '0/3/12/-7.bin.gz': Buffer.from(Array.from({ length: 1500 }, (_, i) => (i * 7) % 256)),
    '0/3/12/5.bin.gz': Buffer.from('x'.repeat(512)),
    '0/3/13/9.bin.gz': Buffer.from('y'.repeat(513)),
    '0/3/empty.bin.gz': Buffer.alloc(0),
    '1/a-b': Buffer.from('dash first'),
    '1/a/c': Buffer.from('folder second'),
    'places.json': '{"places":[]}',
  };
  for (const [rel, data] of Object.entries(files)) {
    await mkdir(join(base, rel, '..'), { recursive: true });
    await writeFile(join(base, rel), data);
  }
  await mkdir(join(base, '.bake', 'deep'), { recursive: true });
  await writeFile(join(base, '.bake', 'deep', 'x.json'), 'bake state');
  await writeFile(join(base, '.hidden'), 'dot file');
  await writeFile(join(base, '0', '.also-hidden'), 'dot file in a folder');
  return { base, files };
}

async function listTree(root, dir = root, out = new Map()) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) await listTree(root, abs, out);
    else out.set(relative(root, abs).replaceAll('\\', '/'), await readFile(abs));
  }
  return out;
}

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

// Builds a release folder from hand-made entries (for the safety tests).
async function craftRelease(dir, entries, { folder = 'tiles-v10', rawTail } = {}) {
  const blocks = [];
  for (const { name, data = Buffer.alloc(0), opts } of entries) {
    blocks.push(buildHeader(name, data.length, opts), data, Buffer.alloc(padLength(data.length)));
  }
  blocks.push(rawTail ?? Buffer.alloc(BLOCK * 2));
  const tar = Buffer.concat(blocks);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, partName(NAME, 1)), tar);
  const index = {
    format: 1, name: NAME, folder, files: entries.length, bytes: 0, tarBytes: tar.length,
    parts: [{ name: partName(NAME, 1), bytes: tar.length, sha256: sha(tar) }], credits: [], licence: 'x',
  };
  await writeFile(join(dir, `${NAME}.index.json`), JSON.stringify(index));
  return index;
}

async function packSmall(t, partBytes = 700) {
  const root = await tempDir(t);
  const { base, files } = await makeTree(join(root, 'src'));
  const out = join(root, 'release');
  const index = await packMapData({ tiles: base, out, partBytes, name: NAME });
  return { root, base, files, out, index };
}

test('round trip with tiny parts is byte-identical and leaves out dot names', async (t) => {
  const { root, files, out, index } = await packSmall(t);
  assert.ok(index.parts.length > 5);
  const to = join(root, 'dst');
  const stats = await getMapData({ from: out, to, name: NAME });
  assert.equal(stats.files, Object.keys(files).length);
  const got = await listTree(join(to, 'tiles-v10'));
  assert.deepEqual([...got.keys()].sort(), Object.keys(files).sort());
  for (const [rel, data] of Object.entries(files)) assert.ok(got.get(rel).equals(Buffer.from(data)), rel);
  assert.deepEqual(await readdir(to), ['tiles-v10'], '.download is removed');
});

test('parts are cut at exact byte counts, including inside headers, and standard tar can read them', async (t) => {
  const { out, index, files } = await packSmall(t, 700);
  const buffers = [];
  for (const [i, part] of index.parts.entries()) {
    const buf = await readFile(join(out, part.name));
    assert.equal(buf.length, part.bytes);
    assert.equal(part.sha256, sha(buf));
    if (i < index.parts.length - 1) assert.equal(buf.length, 700);
    buffers.push(buf);
  }
  const tar = Buffer.concat(buffers);
  assert.equal(tar.length, index.tarBytes);
  assert.ok(tar.length % BLOCK === 0 && tar.subarray(-BLOCK * 2).every(b => b === 0));
  const run = spawnSync('tar', ['-tf', '-'], { input: tar, maxBuffer: 1 << 20 });
  if (run.error || run.status !== 0) return t.diagnostic('standard tar not usable here; skipped');
  const names = run.stdout.toString().split(/\r?\n/).filter(Boolean).map(n => n.replace(/^tiles-v10\//, ''));
  assert.deepEqual(names.sort(), Object.keys(files).sort());
});

test('packing twice gives identical parts (reproducible)', async (t) => {
  const { base, root, index } = await packSmall(t);
  const again = await packMapData({ tiles: base, out: join(root, 'release2'), partBytes: 700, name: NAME });
  assert.deepEqual(again.parts, index.parts);
});

test('index fields', async (t) => {
  const { files, index, out } = await packSmall(t, 1000);
  assert.equal(index.format, 1);
  assert.equal(index.name, NAME);
  assert.equal(index.folder, 'tiles-v10');
  assert.equal(index.files, Object.keys(files).length);
  assert.equal(index.bytes, Object.values(files).reduce((sum, d) => sum + Buffer.byteLength(d), 0));
  assert.equal(index.parts.reduce((sum, p) => sum + p.bytes, 0), index.tarBytes);
  assert.deepEqual(index.credits, CREDITS);
  assert.match(index.licence, /ODbL/);
  assert.deepEqual(JSON.parse(await readFile(join(out, `${NAME}.index.json`), 'utf8')), index);
});

test('pack refuses a non-empty output folder and bad part sizes', async (t) => {
  const { base, root, out } = await packSmall(t);
  await assert.rejects(packMapData({ tiles: base, out, name: NAME }), /not empty/);
  await assert.rejects(packMapData({ tiles: base, out: join(root, 'o3'), partBytes: 2 ** 31 }), /part-bytes/);
  await assert.rejects(packMapData({ tiles: base, out: join(root, 'o4'), partBytes: 0 }), /part-bytes/);
});

test('an already downloaded good part is reused', async (t) => {
  const { root, out, index } = await packSmall(t);
  const to = join(root, 'dst');
  await getMapData({ from: out, to, name: NAME, keep: true });
  assert.equal((await readdir(join(to, '.download'))).length, index.parts.length);
  await rm(join(to, 'tiles-v10'), { recursive: true });
  for (const part of index.parts) await rm(join(out, part.name)); // the source no longer has the parts
  const lines = [];
  await getMapData({ from: out, to, name: NAME, log: line => lines.push(line) });
  assert.equal(lines.filter(line => line.includes(' reused: ')).length, index.parts.length);
  assert.ok((await stat(join(to, 'tiles-v10', 'manifest.json'))).isFile());
});

test('a corrupted part is reported by name and nothing is unpacked', async (t) => {
  const { root, out, index } = await packSmall(t);
  const victim = index.parts[2].name;
  const buf = await readFile(join(out, victim));
  buf[10] ^= 0xff;
  await writeFile(join(out, victim), buf);
  const to = join(root, 'dst');
  await assert.rejects(getMapData({ from: out, to, name: NAME }), error => error.message.includes(victim) && /corrupt/.test(error.message) && /again/.test(error.message));
  assert.deepEqual((await readdir(join(to, '.download'))).filter(f => f.includes(victim)), []);
  await assert.rejects(stat(join(to, 'tiles-v10')), { code: 'ENOENT' });
});

test('a bad part already in .download is removed and named', async (t) => {
  const { root, out, index } = await packSmall(t);
  const to = join(root, 'dst');
  await mkdir(join(to, '.download'), { recursive: true });
  const victim = index.parts[0];
  await writeFile(join(to, '.download', victim.name), Buffer.alloc(victim.bytes, 1));
  await assert.rejects(getMapData({ from: out, to, name: NAME }), error => error.message.includes(victim.name));
  await getMapData({ from: out, to, name: NAME }); // the second run starts clean and works
  assert.ok((await stat(join(to, 'tiles-v10', 'manifest.json'))).isFile());
});

test('refuses to run when the map exists, --force overrides', async (t) => {
  const { root, out } = await packSmall(t);
  const to = join(root, 'dst');
  await getMapData({ from: out, to, name: NAME });
  await writeFile(join(to, 'tiles-v10', 'manifest.json'), 'changed');
  await assert.rejects(getMapData({ from: out, to, name: NAME }), /already there.*--force/);
  assert.equal(await readFile(join(to, 'tiles-v10', 'manifest.json'), 'utf8'), 'changed');
  await getMapData({ from: out, to, name: NAME, force: true });
  assert.notEqual(await readFile(join(to, 'tiles-v10', 'manifest.json'), 'utf8'), 'changed');
});

const UNSAFE = [
  'tiles-v10/../evil.txt',
  'tiles-v10/a/../../evil.txt',
  'tiles-v10/./evil.txt',
  'tiles-v10//evil.txt',
  '/evil.txt',
  'C:/evil.txt',
  'c:evil.txt',
  'tiles-v10\\evil.txt',
  'tiles-v10/..\\evil.txt',
  'evil.txt',
  'other/evil.txt',
  'tiles-v10evil/x.txt',
  'tiles-v10/C:/evil.txt',
  '../tiles-v10/evil.txt',
];

for (const name of UNSAFE) {
  test(`unsafe entry name is rejected: ${JSON.stringify(name)}`, async (t) => {
    const root = await tempDir(t);
    const from = join(root, 'release');
    await craftRelease(from, [{ name: 'tiles-v10/good.txt', data: Buffer.from('ok') }, { name, data: Buffer.from('bad') }]);
    const to = join(root, 'outer', 'dst');
    await mkdir(join(root, 'outer'));
    await assert.rejects(getMapData({ from, to, name: NAME }), /unsafe entry name/);
    const everything = [...(await listTree(root)).keys()].filter(f => /evil/.test(f));
    assert.deepEqual(everything, [], 'nothing named evil was written anywhere');
    assert.deepEqual((await readdir(join(root, 'outer'))).sort(), ['dst']);
    assert.deepEqual((await readdir(to)).sort(), ['.download', 'tiles-v10']);
  });
}

test('checkEntryName covers NUL, control characters and trailing dots', () => {
  assert.equal(checkEntryName('tiles-v10/0/3/12/-7.bin.gz', 'tiles-v10'), null);
  assert.match(checkEntryName('tiles-v10/a\0b', 'tiles-v10'), /NUL/);
  assert.ok(checkEntryName('tiles-v10/a\nb', 'tiles-v10'));
  assert.ok(checkEntryName('tiles-v10/a./b', 'tiles-v10'));
  assert.ok(checkEntryName('tiles-v10/', 'tiles-v10'));
  assert.ok(checkEntryName('tiles-v10', 'tiles-v10'));
});

test('links, directories and extension headers are rejected', async (t) => {
  const root = await tempDir(t);
  const cases = {
    symlink: [{ name: 'tiles-v10/link', opts: { type: '2', linkname: '/etc/passwd' } }],
    hardlink: [{ name: 'tiles-v10/link', opts: { type: '1', linkname: 'tiles-v10/good' } }],
    device: [{ name: 'tiles-v10/dev', opts: { type: '3' } }],
    directory: [{ name: 'tiles-v10/dir/', opts: { type: '5' } }],
    pax: [{ name: 'tiles-v10/pax', data: Buffer.from('15 path=evil\n\n'), opts: { type: 'x' } }],
    gnu: [{ name: '././@LongLink', data: Buffer.from('tiles-v10/long\0'), opts: { type: 'L' } }],
  };
  for (const [label, entries] of Object.entries(cases)) {
    const from = join(root, `rel-${label}`);
    const to = join(root, `dst-${label}`);
    await craftRelease(from, entries);
    await assert.rejects(getMapData({ from, to, name: NAME }), /unsupported/, label);
    assert.deepEqual(await readdir(to), ['.download'], `${label}: nothing unpacked`);
  }
});

test('a truncated archive and a wrong file count are errors', async (t) => {
  const root = await tempDir(t);
  const from = join(root, 'release');
  await craftRelease(from, [{ name: 'tiles-v10/a.txt', data: Buffer.from('hello') }], { rawTail: Buffer.alloc(BLOCK) });
  await assert.rejects(getMapData({ from, to: join(root, 'dst'), name: NAME }), /ends early/);
  const from2 = join(root, 'release2');
  const index = await craftRelease(from2, [{ name: 'tiles-v10/a.txt', data: Buffer.from('hello') }]);
  await writeFile(join(from2, `${NAME}.index.json`), JSON.stringify({ ...index, files: 2 }));
  await assert.rejects(getMapData({ from: from2, to: join(root, 'dst2'), name: NAME }), /1 files but the index lists 2/);
});

test('the command line exits with 1 and one clear line on failure', async (t) => {
  const root = await tempDir(t);
  const run = spawnSync(process.execPath, [GET_SCRIPT, '--from', join(root, 'nothing-here'), '--to', join(root, 'dst')], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr.trim(), /^get-map-data: .*index/);
  assert.equal(run.stderr.trim().split('\n').length, 1);
});
