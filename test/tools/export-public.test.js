import test from 'node:test';
import assert from 'node:assert/strict';
import { planExport, scanText } from '../../tools/export-public.mjs';

test('the public copy leaves out internal material and unread test screenshots', () => {
  const files = ['README.md', 'AGENTS.md', 'briefs/W1.md', 'research/a.md', 'client/a.js', 'test/x/used.png', 'test/x/loose.png',
    'test/x/a.test.js', 'client/landmarks/evidence/kept.png'];
  const texts = { 'client/a.js': '', 'test/x/a.test.js': "readFileSync('test/x/used.png')" };
  const { keep, dropped } = planExport(files, file => texts[file] ?? '');
  assert.deepEqual(keep, ['README.md', 'client/a.js', 'test/x/used.png', 'test/x/a.test.js', 'client/landmarks/evidence/kept.png']);
  assert.deepEqual(Object.fromEntries(dropped),
    { 'agent instructions': 1, 'work orders': 1, 'research notes': 1, 'test images no code reads': 1 });
});

test('the scan says where a finding is and never repeats what it matched', () => {
  const user = ['C:', 'Users', 'someone', 'x'].join('\\');
  const text = ['fine', `const at = '${user}';`, 'mail me: a.person@' + 'mail.test.pt', 'bot <noreply@anthropic.com>', 'São Pedro do Sul',
    'Pedro' + "'s own window"].join('\n');
  const findings = scanText('a.js', text);
  assert.deepEqual(findings.map(({ level, rule, line }) => [level, rule, line]),
    [['hard', 'local user path', 2], ['hard', 'e-mail address', 3], ['soft', 'owner by name', 6]]);
  assert.deepEqual(Object.keys(findings[0]).sort(), ['file', 'level', 'line', 'rule']);
});
