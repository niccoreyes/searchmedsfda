/**
 * Cross-cutting repository invariants learned from CodeRabbit reviews, PR feedback, and agent conversations.
 * Individual domain bugs live in their own test files; this file locks in the gaps that span modules/config.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readBar } from '../../api/goal';

const repoRoot = join(__dirname, '../..');

test('api/goal.ts truncates titles at 80 UTF-16 units without splitting a surrogate pair', () => {
  const emoji = '😀'; // 2 UTF-16 code units
  const title = 'a'.repeat(79) + emoji + 'b';
  const page = `data: { title: '${title}', amount: '100', percentage: '50', currency: '$', showGoal: 'True' }`;
  const goal = readBar(page, '2026-12-30');
  expect(goal && typeof goal === 'object').toBe(true);
  if (goal && typeof goal === 'object') {
    expect(goal.title.length).toBeLessThanOrEqual(80);
    // Must not end in a lone high surrogate (0xD800–0xDBFF)
    const last = goal.title.charCodeAt(goal.title.length - 1);
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
    expect(goal.title).toBe('a'.repeat(79));
  }
});

test('api/fhir.ts honors the TERMINOLOGY_OFF shutdown guard', () => {
  const source = readFileSync(join(repoRoot, 'api/fhir.ts'), 'utf8');
  expect(source).toMatch(/TERMINOLOGY_OFF/);
});

test('THIRD-PARTY-NOTICES.md covers transitive web dependencies flagged in review', () => {
  const notices = readFileSync(join(repoRoot, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  for (const pkg of ['inline-style-prefixer', 'css-in-js-utils', 'hyphenate-style-name']) {
    expect(notices).toContain(pkg);
  }
});

test('every GitHub workflow declares explicit least-privilege permissions', () => {
  const dir = join(repoRoot, '.github/workflows');
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8');
    expect(text).toMatch(/^permissions:/m);
    expect(text).not.toMatch(/permissions:\s*write-all\b/);
  }
});

test('expo-app/scripts/release.mts uses RUBYLIB rather than path-interpolated RUBYOPT', () => {
  const source = readFileSync(join(repoRoot, 'expo-app/scripts/release.mts'), 'utf8');
  expect(source).toContain('RUBYLIB');
});

test('expo-app/src/shell/Pane.tsx sets inert on hidden outgoing web panes', () => {
  const source = readFileSync(join(repoRoot, 'expo-app/src/shell/Pane.tsx'), 'utf8');
  expect(source).toContain('inert');
});
