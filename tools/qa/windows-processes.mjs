import { execFile } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import { join, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const runFile = promisify(execFile);
const BROWSERS = ['msedge.exe', 'chrome.exe', 'chromium.exe', 'crashpad_handler.exe',
  'chrome_crashpad_handler.exe', 'msedge_crashpad_handler.exe'];
export const PROFILE_OWNER = '.ptqa-owner';
export const WINDOWS_LOCAL_PATH = /^[a-z]:[\\/]/i;

export function windowsTempDirs(env = process.env) {
  return [...new Set([env.TEMP, env.TMP, env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'Temp')]
    .filter(path => path && WINDOWS_LOCAL_PATH.test(path)))];
}

// PTQA_PS_TIMEOUT_MS raises the PowerShell/WMI budget on heavily loaded machines (default 5000 ms).
export const POWERSHELL_TIMEOUT_MS = Number(process.env.PTQA_PS_TIMEOUT_MS) > 0 ? Number(process.env.PTQA_PS_TIMEOUT_MS) : 5000;

export function windowsPowerShell(command, { timeout = POWERSHELL_TIMEOUT_MS, env = process.env } = {}) {
  const executable = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return runFile(executable, ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, timeout, env });
}

function normalizedLocalPath(path) {
  if (!WINDOWS_LOCAL_PATH.test(path) || /["\0:*?<>|]/.test(path.slice(2)) ||
      path.split(/[\\/]/).some(part => part === '.' || part === '..')) return null;
  const normal = win32.normalize(path);
  return (normal.length > 3 ? normal.replace(/\\+$/, '') : normal).toLowerCase();
}

// Windows argv quotes can wrap the entire switch or only its value. Consume
// the whole argument, including any quoted text in unrelated switch values.
function windowsArgs(line) {
  const args = [];
  let arg = '', quoted = false, started = false, escapedQuote = -1;
  for (const { 0: part, index } of line.matchAll(/\\*"|\\+|[ \t]+|[^ \t"\\]+/g)) {
    if (index === escapedQuote) continue;
    if (part.endsWith('"')) {
      const slashes = part.length - 1;
      arg += '\\'.repeat(Math.floor(slashes / 2));
      if (slashes % 2) arg += '"';
      else if (quoted && line[index + part.length] === '"') {
        arg += '"';
        escapedQuote = index + part.length;
      } else quoted = !quoted;
    } else if (!quoted && /^[ \t]/.test(part)) {
      if (started) args.push(arg);
      arg = '';
      started = false;
      continue;
    } else arg += part;
    started = true;
  }
  if (quoted) return null;
  if (started) args.push(arg);
  return args;
}

function processProfile(row) {
  if (!row.commandLine) return;
  const parsed = windowsArgs(row.commandLine);
  if (!parsed) return null;
  const args = parsed.slice(1);
  const end = args.indexOf('--');
  const switches = end < 0 ? args : args.slice(0, end);
  const profiles = switches.filter(arg => /^--user-data-dir=/i.test(arg));
  if (profiles.length) return normalizedLocalPath(profiles.at(-1).slice('--user-data-dir='.length));
  const crashpad = row.name.toLowerCase().includes('crashpad') || switches.includes('--type=crashpad-handler');
  if (!crashpad) return;
  const database = switches.find(arg => /^--database=/i.test(arg));
  const path = database && normalizedLocalPath(database.slice('--database='.length));
  return path && ['crashpad', 'crash reports'].includes(win32.basename(path)) ? win32.dirname(path) : null;
}

function validRow(row) {
  return Number.isInteger(row.pid) && row.pid > 0 && /^\d{17,19}$/.test(row.created ?? '') &&
    BROWSERS.includes(row.name?.toLowerCase());
}

function parentFirst(rows) {
  const byPid = new Map(rows.map(row => [row.pid, row]));
  const seen = new Set(), ordered = [];
  function visit(row) {
    if (seen.has(row.pid)) return;
    seen.add(row.pid);
    const parent = byPid.get(row.parentPid);
    if (parent && BigInt(parent.created) <= BigInt(row.created)) visit(parent);
    ordered.push(row);
  }
  for (const row of rows) visit(row);
  return ordered;
}

export function findProfileProcesses(rows, profile, tracked = []) {
  const path = normalizedLocalPath(profile);
  if (!path) throw new Error('Expected an absolute local Windows profile path');
  const known = new Map(tracked.map(row => [row.pid, row.created]));
  const candidates = rows.filter(validRow).map(row => ({ row, profile: processProfile(row) }));
  const selected = new Map();
  for (const candidate of candidates) {
    const { row } = candidate;
    if (candidate.profile === path || (candidate.profile === undefined && known.get(row.pid) === row.created)) {
      selected.set(row.pid, row);
    }
  }
  // Only follow browser children of a verified live parent. Creation time
  // prevents a recycled parent PID from claiming an older process.
  for (let added = true; added;) {
    added = false;
    for (const { row, profile: ownProfile } of candidates) {
      if (ownProfile !== undefined || selected.has(row.pid)) continue;
      const parent = selected.get(row.parentPid);
      if (parent && BigInt(parent.created) <= BigInt(row.created)) {
        selected.set(row.pid, row);
        added = true;
      }
    }
  }
  return parentFirst([...selected.values()].sort((a, b) => a.created.localeCompare(b.created)));
}

export function findOrphanCandidates(rows, tempDirs) {
  const roots = new Set(tempDirs.map(normalizedLocalPath).filter(Boolean));
  const candidates = rows.filter(validRow).flatMap(row => {
    const profile = processProfile(row);
    return isTempProfile(profile, roots) ? [{ ...row, profile }] : [];
  }).sort((a, b) => a.created.localeCompare(b.created));
  return parentFirst(candidates);
}

function isTempProfile(path, roots) {
  return path && /^ptqa-[a-z0-9_-]+$/i.test(win32.basename(path)) && roots.has(win32.dirname(path));
}

export async function listWindowsProcesses(timeout) {
  const filter = BROWSERS.map(name => `Name = '${name}'`).join(' OR ');
  let stdout;
  try {
    ({ stdout } = await windowsPowerShell(`
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $rows = @(Get-CimInstance Win32_Process -Filter "${filter}" | ForEach-Object {
      if ($_.CreationDate) {
        @{
          pid = $_.ProcessId
          parentPid = $_.ParentProcessId
          created = $_.CreationDate.ToUniversalTime().Ticks.ToString()
          name = $_.Name
          commandLine = $_.CommandLine
        }
      }
    })
    ConvertTo-Json -InputObject $rows -Compress
    `, { timeout }));
  } catch (error) {
    const detail = error.stderr?.match(/Get-CimInstance : ([^\r\n]+)/)?.[1]?.trim();
    throw new Error(detail ? `Cannot read Win32_Process: ${detail}` : 'Cannot read Win32_Process from PowerShell', { cause: error });
  }
  try {
    const rows = JSON.parse(stdout);
    if (Array.isArray(rows)) return rows;
  } catch { /* Do not include process command lines in errors. */ }
  throw new Error('PowerShell returned an invalid Windows process table');
}

export async function terminateWindowsProcesses(rows) {
  if (!rows.length) return;
  // Hold a process handle across identity verification and Kill. CIM dates
  // have microsecond precision, whereas the handle reports 100 ns ticks.
  await windowsPowerShell(`
    $ErrorActionPreference = 'Stop'
    $targets = ConvertFrom-Json $env:PTQA_PROCESS_TARGETS
    $failed = @()
    foreach ($target in $targets) {
      try { $proc = [Diagnostics.Process]::GetProcessById([int]$target.pid) }
      catch { if ($_.Exception.InnerException -is [ArgumentException]) { continue }; throw }
      try {
        $null = $proc.Handle
        if (!$proc.HasExited -and [Math]::Abs($proc.StartTime.ToUniversalTime().Ticks - [long]$target.created) -lt 10) {
          $proc.Kill()
        }
      } catch {
        try { $gone = $proc.HasExited } catch { $gone = $false }
        if (!$gone) { $failed += $target.pid }
      } finally { $proc.Dispose() }
    }
    if ($failed.Count -gt 0) { throw "Could not terminate PIDs $($failed -join ', ')" }
  `, { env: { ...process.env, PTQA_PROCESS_TARGETS: JSON.stringify(rows.map(({ pid, created }) => ({ pid, created }))) } });
}

// Rescan even when the launcher has exited. A late detached root can start
// children after the initial snapshot and during graceful shutdown. A killed
// Edge process can take many seconds to leave the process table on this host
// (GPU teardown), so wait on a deadline instead of a fixed number of scans.
export async function reapWindowsProfile(profile, tracked, {
  list = listWindowsProcesses, terminate = terminateWindowsProcesses,
  timeoutMs = 30000, intervalMs = 250, retryMs = 3000,
} = {}) {
  const deadline = performance.now() + timeoutMs;
  let clear = false;
  let terminationError;
  const targeted = new Map();
  for (;;) {
    tracked = findProfileProcesses(await list(), profile, tracked);
    if (!tracked.length && clear) return [...targeted.keys()];
    clear = tracked.length === 0;
    const now = performance.now();
    if (now >= deadline) break;
    const due = tracked.filter(({ pid }) => !targeted.has(pid) || now - targeted.get(pid) >= retryMs);
    if (due.length) {
      for (const { pid } of due) targeted.set(pid, now);
      try { await terminate(due); }
      catch (error) { terminationError = error; }
    }
    await delay(intervalMs);
  }
  throw new Error(tracked.length
    ? `Isolated browser processes still running: ${tracked.map(row => row.pid).join(', ')}`
    : 'Could not verify that all isolated browser processes exited', { cause: terminationError });
}

async function liveProfileOwner(profile) {
  let pid;
  try { pid = Number(await readFile(win32.join(profile, PROFILE_OWNER), 'utf8')); }
  catch (error) { return error.code !== 'ENOENT'; }
  if (!Number.isInteger(pid) || pid <= 0) return true;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}

export async function cleanupOrphans({ yes = false } = {}, {
  list = listWindowsProcesses, terminate = terminateWindowsProcesses,
  tempDirs = [process.env.TEMP].filter(path => path && WINDOWS_LOCAL_PATH.test(path)),
  active = liveProfileOwner,
} = {}) {
  if (!tempDirs.length) throw new Error('Orphan cleanup requires an absolute local %TEMP% path');
  const aliases = await Promise.all(tempDirs.map(path => realpath(path).catch(() => path)));
  const roots = new Set([...tempDirs, ...aliases].map(normalizedLocalPath).filter(Boolean));
  async function candidates() {
    const rows = findOrphanCandidates(await list(), [...tempDirs, ...aliases]);
    const profiles = [...new Set(rows.map(row => row.profile))];
    const protectedProfiles = new Set((await Promise.all(profiles.map(async profile => {
      // Protect live launches and reject junctions that resolve outside the
      // approved temporary roots.
      const target = await realpath(profile).catch(error => error.code === 'ENOENT' ? profile : null);
      if (!target || !isTempProfile(normalizedLocalPath(target), roots) ||
          win32.basename(target).toLowerCase() !== win32.basename(profile)) return profile;
      return await active(profile) ? profile : null;
    }))).filter(Boolean));
    return rows.filter(row => !protectedProfiles.has(row.profile));
  }
  const found = await candidates();
  if (!yes || !found.length) return { found, remaining: found };
  // Only act on profiles selected by the first inspection. Concurrent new
  // QA sessions do not become part of this cleanup.
  const profiles = new Set(found.map(row => row.profile));
  let remaining = found;
  for (let attempt = 0; attempt < 5 && remaining.length; attempt++) {
    // Termination can race with a process exiting on its own. Verify the
    // current process table before reporting any candidates as still live.
    await terminate(remaining).catch(() => {});
    await delay(150);
    remaining = (await candidates()).filter(row => profiles.has(row.profile));
  }
  return { found, remaining };
}
