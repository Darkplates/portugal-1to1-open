import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { Cdp } from './cdp.mjs';
import { connectPipe } from './pipe.mjs';
import { connectWebSocket } from './websocket.mjs';
import { findProfileProcesses, listWindowsProcesses, POWERSHELL_TIMEOUT_MS, PROFILE_OWNER, reapWindowsProfile,
  WINDOWS_LOCAL_PATH, windowsPowerShell, windowsTempDirs } from './windows-processes.mjs';

const MAX_STARTUP_MS = 20_000;
const PROFILE_PREFIX = 'ptqa-';
const MAX_STDERR = 32_768;
const windowsProcessControl = { list: listWindowsProcesses, reap: reapWindowsProfile };

const WINDOWS_POLICY_KEYS = new Map([
  ['msedge.exe', 'Microsoft\\Edge'], ['chrome.exe', 'Google\\Chrome'], ['chromium.exe', 'Chromium'],
]);

export async function findBrowser(explicit, { edgeOnly = false } = {}) {
  const { env, platform } = process;
  const win = platform === 'win32';
  const names = win ? ['msedge.exe', 'chrome.exe'] : ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'];
  const standard = win ? [
    ...[env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean)
      .flatMap(dir => [join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')]),
  ] : platform === 'darwin' ? [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ] : [];
  const candidates = explicit ? [resolve(explicit)] : [
    ...standard, ...(env.PATH ?? '').split(delimiter).filter(Boolean).flatMap(dir => names.map(name => join(dir, name))),
  ];
  for (const candidate of candidates) {
    if (edgeOnly && !/^(?:msedge\.exe|microsoft[ -]edge(?:-stable|-beta|-dev)?)$/i.test(win32.basename(candidate))) continue;
    try { await access(candidate, constants.X_OK); }
    catch { continue; }
    requireChromium(candidate);
    return candidate;
  }
  if (edgeOnly) throw new Error('Microsoft Edge was not found');
  throw new Error(explicit ? `Browser executable unavailable: ${explicit}` : 'Install Edge or Chrome, or pass --browser');
}

export function devToolsEndpoint(state) {
  const [port, path] = state.trim().split(/\r?\n/);
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535 ||
      !/^\/devtools\/browser\/[\w-]+$/.test(path)) return null;
  return `ws://127.0.0.1:${port}${path}`;
}

function requireChromium(executable) {
  const name = win32.basename(executable).toLowerCase();
  if (!WINDOWS_POLICY_KEYS.has(name) &&
      !/^(?:chrome|google chrome|google-chrome(?:-stable|-beta|-unstable)?|chromium(?:-browser)?|microsoft edge|microsoft-edge(?:-stable|-beta|-dev)?)$/.test(name)) {
    throw new Error('QA requires a Chrome, Edge or Chromium executable');
  }
}

function validProfilePath(path, platform) {
  // Chromium's early Windows profile resolution uses a MAX_PATH buffer.
  return !/["\0]/.test(path) && (platform === 'win32'
    ? WINDOWS_LOCAL_PATH.test(path) && path.length < 260
    : isAbsolute(path));
}

export function buildBrowserArgs(executable, profile, {
  platform = process.platform, transport = platform === 'win32' ? 'port' : 'pipe', software = false,
} = {}) {
  if (!['pipe', 'port'].includes(transport)) throw new Error('--transport must be pipe or port');
  if (!validProfilePath(profile, platform)) throw new Error('Expected a short, absolute browser profile path');
  const args = [
    '--headless=new', '--no-startup-window', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--enable-logging=stderr', '--mute-audio',
  ];
  if (/^(?:msedge\.exe|microsoft[ -]edge(?:-stable|-beta|-dev)?)$/i.test(win32.basename(executable))) {
    const disabled = ['msEdgeStartupBoost', 'msEdgeOnRampImport', 'msEdgeOnRampReimport', 'msEdgeContinuousMigrationExperience'];
    args.push(`--disable-features=${disabled.join(',')}`);
  }
  if (software) args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  if (transport === 'pipe') args.push('--remote-debugging-pipe');
  else args.push('--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0');
  return args;
}

async function createProfile() {
  const { platform } = process;
  const candidates = new Set([tmpdir(), ...(platform === 'win32' ? windowsTempDirs() : [])]);
  const failures = [];
  for (const candidate of candidates) {
    if (!candidate || !isAbsolute(candidate)) continue;
    if (platform === 'win32' && !WINDOWS_LOCAL_PATH.test(candidate)) continue;
    try {
      const parent = await realpath(candidate);
      const prefix = join(parent, PROFILE_PREFIX);
      if (!validProfilePath(prefix + '000000', platform)) throw new Error('unsafe profile path');
      return { parent, path: await mkdtemp(prefix) };
    } catch (error) { failures.push(error.code ?? error.message); }
  }
  throw new Error(`Could not create a short, private browser profile in a temporary directory (${failures.join(', ') || 'no absolute temp path'})`);
}

async function checkWindowsProfilePolicy(executable, timeout) {
  if (process.platform !== 'win32') return;
  const key = WINDOWS_POLICY_KEYS.get(win32.basename(executable).toLowerCase());
  if (!key) throw new Error('Cannot verify profile isolation for this Windows browser executable');
  // Both Chrome and Edge can take UserDataDir from policy before reading the switch.
  // Check for the value without reading its contents or changing browser policy.
  const command = `
    $ErrorActionPreference = 'Stop'
    foreach ($policyHive in @('LocalMachine', 'CurrentUser')) {
      foreach ($policyView in @('Registry64', 'Registry32')) {
        $policyRoot = [Microsoft.Win32.RegistryKey]::OpenBaseKey($policyHive, $policyView)
        $policyKey = $policyRoot.OpenSubKey('SOFTWARE\\Policies\\${key}')
        if ($policyKey -and $policyKey.GetValueNames() -contains 'UserDataDir') { exit 3 }
      }
    }
  `;
  try { await windowsPowerShell(command, { timeout }); }
  catch (error) {
    const reason = error.code === 3 ? 'Windows UserDataDir policy overrides the isolated profile' :
      'Could not verify the Windows UserDataDir policy';
    throw new Error(reason, { cause: error });
  }
}

const PROBE = `(() => {
  const userAgent = navigator.userAgent;
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl) return { userAgent, graphics: null };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return { userAgent, graphics: {
    renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
    vendor: gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
  } };
})()`;

export async function startBrowser(executable, {
  startupTimeout = MAX_STARTUP_MS, transport = process.platform === 'win32' ? 'port' : 'pipe', software = false,
} = {}, spawnProcess = spawn, processControl = process.platform === 'win32' ? windowsProcessControl : null) {
  const started = performance.now();
  const deadline = started + Math.min(MAX_STARTUP_MS, startupTimeout);
  const stoppedSignal = new AbortController();
  let phase = 'checking the browser executable';
  let profile, browser, argv, exit, failure, client, version, userAgent, graphics, startupMs, cleanup;
  let reapedPids, processTrackingWarning, cleanupMs, relaunchAccepted = false;
  let stderr = '', exited, stderrEnded, closePromise, stopped = false, closing = false;
  const diagnostics = () => ({
    argv, transport, requestedRenderer: software ? 'swiftshader' : 'default', phase, startupMs,
    exit, stderr: stderr.trim(), failure: failure?.message, version, userAgent, graphics, cleanup,
    launcherPid: browser?.pid, relaunchAccepted,
    reapedPids, processTrackingWarning, cleanupMs,
  });

  function remaining() {
    if (failure) throw failure;
    const time = Math.ceil(deadline - performance.now());
    if (!(time > 0)) throw new Error(`Startup deadline reached while ${phase}`);
    return time;
  }

  function waitForExit(ms) {
    const timer = new AbortController();
    return Promise.race([exited, delay(ms, undefined, { signal: timer.signal })]).finally(() => timer.abort());
  }
  function stop(error) {
    stopped = true;
    if (!closing) failure ??= error;
    stoppedSignal.abort();
    client?.close();
  }

  async function terminateLauncher() {
    if (stopped) return;
    browser.kill('SIGKILL');
    // A killed Edge launcher can take over 15 s to exit on Windows (GPU teardown).
    await waitForExit(process.platform === 'win32' ? 30000 : 1500);
    if (!stopped) throw new Error('The isolated browser launcher did not exit after termination');
  }

  async function shutdown() {
    closing = true;
    if (browser) {
      try {
        let tracked = [];
        if (processControl && browser.pid) {
          try { tracked = findProfileProcesses(await processControl.list(), profile.path); }
          catch (error) { processTrackingWarning = error.message; }
        }
        if (version) await client.send('Browser.close', {}, { timeout: 750 }).catch(() => {});
        client?.close();
        if (!stopped && version) await waitForExit(500);
        if (processControl && browser.pid) {
          // A launcher missing from the table can still use its child handle.
          // Stop it before the sweep so it cannot create children afterwards.
          if (!stopped && !tracked.some(row => row.pid === browser.pid)) {
            browser.kill('SIGKILL');
            await waitForExit(500);
          }
          try { reapedPids = await processControl.reap(profile.path, tracked); }
          finally {
            await terminateLauncher();
          }
        } else await terminateLauncher();
        await Promise.race([stderrEnded, delay(150)]);
      } finally {
        browser.stderr.destroy();
        browser.unref();
      }
    }
    if (!profile) return;
    const target = await realpath(profile.path).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!target) return;
    if (dirname(target) !== profile.parent || target !== profile.path) throw new Error('Invalid temporary profile path');
    await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }

  function close() {
    if (closePromise) return closePromise;
    const closingAt = performance.now();
    return closePromise = shutdown().then(() => { cleanup = null; }, error => {
      cleanup = error.message;
      throw error;
    }).finally(() => { cleanupMs = performance.now() - closingAt; });
  }

  try {
    requireChromium(executable);
    executable = resolve(executable);
    if (!['pipe', 'port'].includes(transport)) throw new Error('--transport must be pipe or port');
    phase = 'checking Windows profile policy';
    await checkWindowsProfilePolicy(executable, Math.min(POWERSHELL_TIMEOUT_MS, remaining()));
    if (processControl) {
      phase = 'checking Windows process discovery';
      await processControl.list(Math.min(POWERSHELL_TIMEOUT_MS, remaining()));
    }
    phase = 'creating a temporary profile';
    profile = await createProfile();
    if (processControl) await writeFile(join(profile.path, PROFILE_OWNER), String(process.pid), { flag: 'wx' });
    const args = buildBrowserArgs(executable, profile.path, { transport, software });
    argv = [executable, ...args];
    phase = 'launching the browser';
    remaining();
    const stdio = ['ignore', 'ignore', 'pipe'];
    if (transport === 'pipe') stdio.push('pipe', 'pipe');
    browser = spawnProcess(executable, args, { cwd: dirname(executable), windowsHide: true, shell: false, stdio });
    exited = new Promise(resolveExit => {
      browser.on('error', error => {
        if (!browser.pid) { stop(error); resolveExit(); }
        else if (!closing) failure ??= error;
      });
      browser.once('exit', (code, signal) => {
        exit = { code, signal };
        if (transport === 'port' && code === 0) stopped = true;
        else stop(new Error(`Browser exited (${code ?? signal})`));
        resolveExit();
      });
    });
    stderrEnded = new Promise(resolveEnd => browser.stderr.once('close', resolveEnd));
    browser.stderr.setEncoding('utf8');
    browser.stderr.on('data', data => { stderr = (stderr + data).slice(-MAX_STDERR); });

    if (transport === 'pipe') {
      phase = 'connecting to DevTools pipe';
      client = new Cdp(connectPipe(browser.stdio[3], browser.stdio[4]));
    } else {
      phase = 'waiting for DevToolsActivePort';
      let endpoint;
      while (!endpoint) {
        remaining();
        const state = await readFile(join(profile.path, 'DevToolsActivePort'), 'utf8').catch(error => {
          if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error;
          return '';
        });
        endpoint = devToolsEndpoint(state);
        if (!endpoint) await delay(Math.min(remaining(), 100), undefined, { signal: stoppedSignal.signal });
      }
      phase = 'connecting to DevTools port';
      client = new Cdp(await connectWebSocket(endpoint, Math.min(5000, remaining()), { signal: stoppedSignal.signal }));
    }

    const send = (method, params, sessionId) => client.send(method, params, { sessionId, timeout: remaining() });
    version = (await send('Browser.getVersion')).product;
    phase = 'opening about:blank and checking WebGL2';
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: PROBE, returnByValue: true,
    }, sessionId);
    ({ userAgent, graphics } = result?.value ?? {});
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    if (!graphics?.renderer) throw new Error('The renderer did not expose WebGL2');
    if (!userAgent) throw new Error('The renderer did not report a user agent');
    await send('Target.closeTarget', { targetId });
    remaining();
    relaunchAccepted = transport === 'port' && exit?.code === 0;
    startupMs = performance.now() - started;
    phase = 'ready';
    return { client, close, diagnostics };
  } catch (error) {
    // EOF can reach the CDP pipe before the child process exit event.
    if (browser && !stopped && !version) await waitForExit(150);
    const handoff = !version && exit?.code === 0;
    const cause = failure ?? error;
    startupMs = performance.now() - started;
    await close().catch(() => {});
    const gpuDenied = /GPU process exited unexpectedly: exit_code=(?:-1073741790|3221225506|0xc0000022)/i.test(stderr);
    const gpuUnusable = /GPU process isn't usable/i.test(stderr);
    const reason = handoff ? 'Browser exited (0) before CDP replied (probable hand-off without a working private endpoint)' :
      gpuDenied ? 'GPU process exited with Windows access denied (0xC0000022)' :
      gpuUnusable ? 'Chromium reported an unusable GPU process' : cause.message;
    const startupError = new Error(`Headless browser startup failed while ${phase}: ${reason}`, { cause });
    startupError.diagnostics = { ...diagnostics(), failure: reason };
    throw startupError;
  }
}
