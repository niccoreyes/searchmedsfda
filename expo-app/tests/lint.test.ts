/**
 * Self-tests for scripts/lint.mts.
 * Ensures the repository passes all error-level lint rules AND every rule catches its intended bug pattern.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const script = join(__dirname, '../scripts/lint.mts');

function checkSynthetic(files: { name: string; text: string }[]): { rule: string; severity: string; line: number }[] {
  const code = `
    import { lintFiles } from ${JSON.stringify(script)};
    const out = lintFiles(${JSON.stringify(files)}).map(({ rule, severity, line }) => ({ rule, severity, line }));
    console.log(JSON.stringify(out));
  `;
  const raw = execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', code], {
    encoding: 'utf8',
  });
  return JSON.parse(raw);
}

test('repository passes all error-level lint rules', () => {
  expect(() => execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script], {
    cwd: join(__dirname, '..'),
    encoding: 'utf8',
  })).not.toThrow();
});

test('every lint rule catches bad input and accepts clean input', () => {
  const bad = checkSynthetic([
    { name: 'expo-app/src/bad.tsx', text: 'const el = <div dangerouslySetInnerHTML={{ __html: x }} />;' },
    { name: 'rx-export.js', text: 'const icon = `<svg viewBox="0 0 10 10"></svg>`;' },
    { name: 'index.html', text: '<button id="realBtn"></button>' },
    {
      name: 'main.js',
      text: [
        "$('#missingBtn')?.addEventListener('click', () => {});",
        "$('#realBtn')?.addEventListener('click', () => {});",
        "$('#realBtn')?.addEventListener('click', () => {});",
      ].join('\n'),
    },
    { name: 'styles.css', text: ':root { --ok: #000; } .a { color: var(--nope); }' },
    { name: '.github/workflows/bad.yml', text: 'name: CI\non: push\njobs: {}\n' },
    { name: '.github/workflows/all.yml', text: 'name: CI\npermissions: write-all\njobs: {}\n' },
    { name: 'expo-app/src/badQuery.ts', text: "export const bad = (s: string) => s.search.includes('code');" },
    { name: 'expo-app/scripts/badRuby.mts', text: 'const env = { RUBYOPT: `-r${file}` };' },
    { name: 'expo-app/src/age/bad.ts', text: 'export const when = () => new Date().toISOString();' },
    { name: 'expo-app/src/badRegex.ts', text: 'export const re = /(?:\\s*\\d+)+$/;' },
    { name: 'expo-app/e2e/bad.spec.ts', text: "await expect(page.getByText('10 December 2026')).toBeVisible();" },
    { name: 'api/secret.ts', text: "const u = 'https://ko-fi.com/streamalerts/goaloverlay/ABCDEF123456';" },
    { name: 'api/goal.ts', text: 'export const g = { target: 500 };' },
    { name: 'expo-app/src/shell/Pane.tsx', text: '<div aria-hidden={true} />' },
  ]);

  const rules = new Set(bad.map((f) => f.rule));
  expect(rules).toEqual(new Set([
    'no-unsafe-html-injection',
    'no-inline-svg-in-js',
    'no-dangling-id-selector',
    'no-duplicate-click-binding',
    'css-custom-props-defined',
    'workflow-scoped-permissions',
    'no-raw-query-param-check',
    'no-rubyopt-path-preload',
    'no-full-iso-in-age-retention',
    'no-nested-quantifier-regex',
    'no-hardcoded-fda-date-in-e2e',
    'no-secrets-in-repo',
    'no-hardcoded-goal-amount',
    'web-hidden-pane-uses-inert',
  ]));

  const good = checkSynthetic([
    { name: 'expo-app/src/ok.tsx', text: 'export const Ok = ({ name }: { name: string }) => <div>{name}</div>;' },
    { name: 'rx-export.js', text: 'const label = "ok";' },
    { name: 'index.html', text: '<button id="realBtn"></button>' },
    { name: 'main.js', text: "$('#realBtn')?.addEventListener('click', () => {});" },
    { name: 'styles.css', text: ':root { --ok: #000; } .a { color: var(--ok); border: var(--ext, 1px solid); }' },
    { name: '.github/workflows/ok.yml', text: 'name: CI\npermissions:\n  contents: read\njobs: {}\n' },
    { name: 'expo-app/src/okQuery.ts', text: "export const ok = (s: string) => new URLSearchParams(s).has('code');" },
    { name: 'expo-app/scripts/okRuby.mts', text: "const env = { RUBYLIB: dir, RUBYOPT: '-rjson_fix' };" },
    { name: 'expo-app/src/age/ok.ts', text: 'export const when = () => new Date().toISOString().slice(0, 10);' },
    { name: 'expo-app/src/okRegex.ts', text: 'export const re = /\\d+(?:[.,]\\d+)*/;' },
    { name: 'expo-app/e2e/ok.spec.ts', text: "await expect(page.getByText(/\\d{1,2} \\w+ \\d{4}/)).toBeVisible();" },
    { name: 'api/ok.ts', text: 'const key = process.env.KOFI_GOAL_BAR;' },
    { name: 'api/goal.ts', text: 'export const g = { target: Number(raw) };' },
    { name: 'expo-app/src/shell/Pane.tsx', text: '<div aria-hidden={true} inert={true} />' },
  ]);

  expect(good).toEqual([]);
});
