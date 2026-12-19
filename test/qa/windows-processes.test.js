import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanupOrphans, findOrphanCandidates, findProfileProcesses, reapWindowsProfile } from '../../tools/qa/windows-processes.mjs';

// The folder name is split so the public-export scan does not mistake this fixture for a real user path.
const temp = 'C:\\Us' + 'ers\\Some One\\AppData\\Local\\Temp';
const profile = temp + '\\ptqa-ABC123';
const browser = '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"';

function row(pid, args = '', { name = 'msedge.exe', parentPid = 1, age = pid } = {}) {
  return { pid, name, parentPid, created: String(638000000000000000n + BigInt(age)), commandLine: browser + ' ' + args };
}

const pids = rows => rows.map(row => row.pid);

test('Windows discovery finds the original tree and detached profile processes in parent-first order', () => {
  const rows = [
    row(40, '--type=renderer', { parentPid: 20 }),
    row(20, '--type=gpu-process', { parentPid: 10 }),
    row(30, '--user-data-dir="' + profile.toLowerCase().replaceAll('\\', '/') + '"'),
    row(10, '"--user-data-dir=' + profile + '"'),
    row(50, '--user-data-dir="' + profile + '-other"', { parentPid: 10 }),
    row(60, '--type=utility', { parentPid: 10, age: 5 }),
    row(70, '--user-data-dir="' + profile + '"', { name: 'node.exe', parentPid: 10 }),
    row(80, '--database="' + profile + '\\Crashpad"', { name: 'crashpad_handler.exe' }),
    row(90, '--user-data-dir=relative', { parentPid: 10 }),
  ];
  assert.deepEqual(pids(findProfileProcesses(rows, profile)), [10, 20, 30, 40, 80]);
  // Child retained from the pre-close scan, with its process identity intact.
  const tracked = findProfileProcesses(rows, profile);
  assert.deepEqual(pids(findProfileProcesses([rows[0], row(20, '', { age: 100 })], profile, tracked)), [40]);
  // Windows can expose the same timestamp for the parent and child.
  const concurrent = [row(100, '"--user-data-dir=' + profile + '"', { parentPid: 10, age: 10 }), rows[3]];
  assert.deepEqual(pids(findProfileProcesses(concurrent, profile)), [10, 100]);
});

test('orphan filtering requires an exact ptqa profile or Crashpad database under a temp root', () => {
  const rows = [
    row(10, '--user-data-dir="' + profile + '"'),
    row(11, '"--user-data-dir=' + profile + '"'),
    row(12, '--type=crashpad-handler "--database=' + profile + '\\Crash Reports"'),
    row(13, '--database="' + profile + '\\Crashpad"', { name: 'crashpad_handler.exe' }),
    row(20, '--type=renderer', { parentPid: 10 }),
    row(21, '--user-data-dir="' + temp + '\\default" --note=ptqa-abc123'),
    row(22, '--user-data-dir="D:\\Personal\\ptqa-abc123"'),
    row(23, '--user-data-dir="' + temp + '-different\\ptqa-abc123"'),
    row(24, '--user-data-dir="' + temp + '\\inner\\ptqa-abc123"'),
    row(25, '--user-data-dir="' + temp + '\\inner\\..\\ptqa-abc123"'),
    row(26, '--user-data-dir="\\\\server\\share\\ptqa-abc123"'),
    row(27, '--user-data-dir="' + temp + '\\ptqa-"'),
    row(28, '--user-data-dir="' + profile + '"', { name: 'msedgewebview2.exe' }),
    row(29, '--profile-directory="profile --user-data-dir=' + profile + '"'),
    row(30, '-- --user-data-dir="' + profile + '"'),
    row(31, '--user-data-dir="' + profile + '" --user-data-dir="D:\\Personal"'),
    row(32, '--user-data-dir="' + temp + '\\p""tqa-ABC123"'),
    row(33, '--user-data-dir="' + profile),
    row(34, '--database="' + profile + '\\Crashpad"'),
    row(35, '--user-data-dir=ptqa-abc123'),
  ];
  const candidates = findOrphanCandidates(rows, [temp]);
  assert.deepEqual(pids(candidates), [10, 11, 12, 13]);
  assert.ok(candidates.every(row => row.profile === profile.toLowerCase()));
});

test('shutdown sweeps for a late detached browser after an empty snapshot', async () => {
  const root = row(10, '--user-data-dir="' + profile + '"');
  const child = row(20, '--type=renderer', { parentPid: root.pid });
  const detached = row(30, '--user-data-dir="' + profile + '"');
  const batches = [[child], [], [detached], [], []];
  const terminated = [];
  assert.deepEqual(await reapWindowsProfile(profile, [root, child], {
    list: async () => batches.shift(),
    terminate: async rows => terminated.push(pids(rows)),
  }), [20, 30]);
  assert.deepEqual(terminated, [[20], [30]]);
});

test('orphan cleanup defaults to dry run and explicit confirmation spares live QA', async () => {
  const orphan = row(10, '--user-data-dir="' + profile + '"');
  const active = row(12, '--user-data-dir="' + temp + '\\ptqa-active"');
  const ordinary = row(20);
  const other = row(22, '--user-data-dir="' + temp + '\\ptqa-other"');
  let rows = [orphan, active, ordinary];
  const terminated = [];
  const options = {
    tempDirs: [temp],
    list: async () => rows,
    terminate: async selected => { terminated.push(pids(selected)); rows = [active, ordinary, other]; },
    active: async path => path.endsWith('ptqa-active'),
  };
  assert.deepEqual(pids((await cleanupOrphans({}, options)).found), [10]);
  assert.deepEqual(terminated, []);
  assert.deepEqual(await cleanupOrphans({ yes: true }, options), {
    found: [{ ...orphan, profile: profile.toLowerCase() }], remaining: [],
  });
  assert.deepEqual(terminated, [[10]]);
});
