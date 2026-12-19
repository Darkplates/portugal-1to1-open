import { parseArgs } from 'node:util';
import { findBrowser, startBrowser } from './browser.mjs';
import { cleanupOrphans } from './windows-processes.mjs';

function show(diagnostics) {
  if (diagnostics?.argv) console.log(`argv: ${JSON.stringify(diagnostics.argv)}`);
  if (diagnostics?.userAgent) console.log(`User agent: ${diagnostics.userAgent}`);
  if (diagnostics?.graphics) console.log(`WebGL2 renderer: ${diagnostics.graphics.renderer}`);
  if (diagnostics?.relaunchAccepted) console.log('Connected to the relaunched browser in the private profile.');
  if (diagnostics?.reapedPids?.length) console.log(`Targeted isolated PIDs during shutdown: ${diagnostics.reapedPids.join(', ')}`);
  if (diagnostics?.processTrackingWarning) console.warn(`Initial process scan: ${diagnostics.processTrackingWarning}`);
  if (diagnostics?.cleanup) console.error(`Profile cleanup: ${diagnostics.cleanup}`);
}

let browser;
try {
  const { values } = parseArgs({ options: {
    browser: { type: 'string' }, transport: { type: 'string' }, software: { type: 'boolean' },
    help: { type: 'boolean' }, 'find-edge': { type: 'boolean' },
    'cleanup-orphans': { type: 'boolean' }, yes: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node tools/qa/browser-selfcheck.mjs [--browser path] [--transport pipe|port] [--software]');
    console.log('       node tools/qa/browser-selfcheck.mjs --cleanup-orphans [--yes]');
    console.log('       node tools/qa/browser-selfcheck.mjs --find-edge');
  } else if (values['cleanup-orphans']) {
    if (process.platform !== 'win32') throw new Error('--cleanup-orphans requires Windows');
    const { found, remaining } = await cleanupOrphans({ yes: values.yes });
    for (const { pid, name, profile } of found) console.log(`${pid} ${name} ${profile}`);
    if (!found.length) console.log('No orphan QA browser processes found.');
    else if (!values.yes) console.log(`Dry run: ${found.length} candidate(s). Pass --yes to terminate them.`);
    else if (remaining.length) throw new Error(`Orphan processes still running: ${remaining.map(row => row.pid).join(', ')}`);
    else console.log('The selected QA profiles have no remaining browser processes.');
  } else if (values.yes) {
    throw new Error('--yes requires --cleanup-orphans');
  } else if (values['find-edge']) {
    console.log(await findBrowser(undefined, { edgeOnly: true }));
  } else {
    const executable = await findBrowser(values.browser);
    browser = await startBrowser(executable, values);
    await browser.close();
    const diagnostics = browser.diagnostics();
    if (diagnostics.failure) throw new Error(diagnostics.failure);
    show(diagnostics);
    console.log(`PASS: ${diagnostics.version} via CDP ${diagnostics.transport} ` +
      `(${Math.round(diagnostics.startupMs)} ms). Browser closed and temporary profile removed ` +
      `(${Math.round(diagnostics.cleanupMs)} ms).`);
  }
} catch (error) {
  const diagnostics = error.diagnostics ?? browser?.diagnostics();
  show(diagnostics);
  if (diagnostics?.stderr) console.error(`Browser stderr:\n${diagnostics.stderr}`);
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
}
