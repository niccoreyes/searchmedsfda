/**
 * Repository lint rules derived from past PR reviews, CodeRabbit comments, and agent sessions.
 *
 * Run from expo-app: `npm run lint`
 * Run from repo root: `npm run lint`
 *
 * Zero extra dependencies: uses Node 24's built-in TypeScript stripping plus git.
 * Every rule returns `{ rule, file, line, message, fix }` and is self-tested by `tests/lint.test.ts`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tracked as trackedSnomed } from './check-snomed.mts';

export type Severity = 'error' | 'warn';

export interface Finding {
  rule: string;
  severity: Severity;
  file: string;
  line: number;
  message: string;
  fix: string;
}

export interface FileInput {
  name: string;
  text: string;
}

export interface Rule {
  id: string;
  severity: Severity;
  description: string;
  appliesTo: (name: string) => boolean;
  check: (file: FileInput, allFiles: ReadonlyMap<string, string>) => Finding[];
}

const lineAt = (text: string, index: number): number => text.slice(0, Math.max(0, index)).split('\n').length;

const find = (
  rule: string,
  severity: Severity,
  file: string,
  text: string,
  index: number,
  message: string,
  fix: string,
): Finding => ({ rule, severity, file, line: lineAt(text, index), message, fix });

const isSource = (name: string) => /\.(ts|tsx|mts|js|mjs|cjs)$/.test(name) && !/(^|\/)(node_modules|dist|test-results|\.claude)\//.test(name);
const isAppSource = (name: string) => name.startsWith('expo-app/src/') && /\.(ts|tsx)$/.test(name) && !name.endsWith('.generated.ts');
const isApiSource = (name: string) => name.startsWith('api/') && /\.(ts|js|mjs)$/.test(name);
const isScriptSource = (name: string) => name.startsWith('expo-app/scripts/') && /\.(ts|mts|js|mjs)$/.test(name);
const isLegacyJs = (name: string) => !name.includes('/') && /\.(js)$/.test(name) && name !== 'sw.js';
const isWorkflow = (name: string) => /^\.github\/workflows\/.+\.ya?ml$/.test(name);
const isTestFile = (name: string) => /^expo-app\/(tests|e2e)\//.test(name) && /\.(ts|tsx|js)$/.test(name);

/** Collects `id="..."` values present in HTML files (and JS strings that build IDs). */
function collectHtmlIds(allFiles: ReadonlyMap<string, string>): Set<string> {
  const ids = new Set<string>();
  const html = allFiles.get('index.html') ?? '';
  for (const m of html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) ids.add(m[1]!);
  for (const [name, text] of allFiles) {
    if (!isLegacyJs(name)) continue;
    for (const m of text.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) ids.add(m[1]!);
    for (const m of text.matchAll(/setAttribute\(\s*["']id["']\s*,\s*["']([^"']+)["']\)/g)) ids.add(m[1]!);
  }
  return ids;
}

/**
 * Strips single-line and block comments while preserving line breaks so line numbers stay accurate.
 * Simple scanner suitable for JS/TS/CSS lint checks.
 */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/g, (m, prefix) => prefix + ' '.repeat(m.length - prefix.length));
}

export const RULES: Rule[] = [
  // 1. AGENTS.md + CodeRabbit PR#2: XSS / raw HTML injection
  {
    id: 'no-unsafe-html-injection',
    severity: 'error',
    description: 'Disallow raw HTML sinks (dangerouslySetInnerHTML, outerHTML, document.write, insertAdjacentHTML).',
    appliesTo: (n) => isAppSource(n) || isApiSource(n) || isLegacyJs(n),
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const sinkRe = /\b(dangerouslySetInnerHTML|outerHTML\s*=|document\.write(?:ln)?\s*\(|insertAdjacentHTML\s*\()/g;
      for (const m of clean.matchAll(sinkRe)) {
        out.push(find(
          'no-unsafe-html-injection',
          'error',
          name,
          text,
          m.index ?? 0,
          `Unsafe HTML sink \`${m[1]!.trim()}\` found.`,
          'Use React elements, HTML `<template>` cloning with `textContent`, or `createElement` + `textContent`.',
        ));
      }
      return out;
    },
  },

  // 2. AGENTS.md: No inline SVG markup in legacy JS files (use sprite `<use href="#icon-..." />`)
  {
    id: 'no-inline-svg-in-js',
    severity: 'error',
    description: 'Legacy JS files must reference SVG symbols from index.html via <use>, not embed <svg> markup.',
    appliesTo: isLegacyJs,
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      // Only flag inline `<svg` literals that are not just mentioning `<use` or an XML export template
      for (const m of clean.matchAll(/[`'"]\s*<svg\b/gi)) {
        // Allow rx-export.js SVG canvas/image export helper if explicitly annotated
        const line = text.split('\n')[lineAt(text, m.index ?? 0) - 1] ?? '';
        if (/lint-ignore:\s*no-inline-svg-in-js/.test(line)) continue;
        out.push(find(
          'no-inline-svg-in-js',
          'error',
          name,
          text,
          m.index ?? 0,
          'Inline `<svg>` string found in JavaScript.',
          'Add the `<symbol id="icon-...">` to `index.html` and reference it with `<use href="#icon-..."/>`.',
        ));
      }
      return out;
    },
  },

  // 3. CodeRabbit PR#2: Dangling `#id` selectors in legacy web app `main.js`
  {
    id: 'no-dangling-id-selector',
    severity: 'warn',
    description: 'Static `#id` selectors in legacy main.js must match an id in index.html or JS.',
    appliesTo: (n) => n === 'main.js',
    check: ({ name, text }, allFiles) => {
      const clean = stripComments(text);
      const ids = collectHtmlIds(allFiles);
      if (ids.size === 0) return [];
      const out: Finding[] = [];
      const selRe = /\$\(\s*['"]#([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)|document\.getElementById\(\s*['"]([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)/g;
      const reported = new Set<string>();
      for (const m of clean.matchAll(selRe)) {
        const id = m[1] ?? m[2]!;
        if (!ids.has(id) && !reported.has(id)) {
          reported.add(id);
          out.push(find(
            'no-dangling-id-selector',
            'warn',
            name,
            text,
            m.index ?? 0,
            `Selector \`#${id}\` does not match any id in index.html.`,
            'Verify the element ID in `index.html` matches exactly (or add `id` if created dynamically).',
          ));
        }
      }
      return out;
    },
  },

  // 4. CodeRabbit PR#3: Duplicate click listeners on same static `#id` in legacy `main.js`
  {
    id: 'no-duplicate-click-binding',
    severity: 'error',
    description: 'Avoid attaching multiple `click` listeners to the same `#id` selector in root main.js.',
    appliesTo: (n) => n === 'main.js',
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const seen = new Map<string, number>();
      const out: Finding[] = [];
      const re = /\$\(\s*['"]#([A-Za-z][A-Za-z0-9_-]*)['"]\s*\)\??\.addEventListener\(\s*['"]click['"]/g;
      for (const m of clean.matchAll(re)) {
        const id = m[1]!;
        const prev = seen.get(id);
        if (prev !== undefined) {
          out.push(find(
            'no-duplicate-click-binding',
            'error',
            name,
            text,
            m.index ?? 0,
            `Duplicate click listener on \`#${id}\` (first bound at line ${prev}).`,
            'Merge the logic into a single click handler or remove the redundant binding.',
          ));
        } else {
          seen.set(id, lineAt(text, m.index ?? 0));
        }
      }
      return out;
    },
  },

  // 5. CodeRabbit PR#3: Undefined CSS custom properties in root `styles.css`
  {
    id: 'css-custom-props-defined',
    severity: 'warn',
    description: 'Every `var(--prop)` without a fallback in legacy styles.css should be defined in styles.css.',
    appliesTo: (n) => n === 'styles.css',
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const defined = new Set<string>();
      for (const m of clean.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) defined.add(m[1]!);
      const out: Finding[] = [];
      const reported = new Set<string>();
      for (const m of clean.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*\)/g)) {
        const prop = m[1]!;
        if (!defined.has(prop) && !reported.has(prop)) {
          reported.add(prop);
          out.push(find(
            'css-custom-props-defined',
            'warn',
            name,
            text,
            m.index ?? 0,
            `CSS custom property \`${prop}\` is used without a definition or fallback.`,
            `Define \`${prop}\` in \`:root\` or provide a fallback \`var(${prop}, <value>)\`.`,
          ));
        }
      }
      return out;
    },
  },

  // 6. CodeRabbit PR#2: GitHub Actions workflows must declare scoped permissions and never use write-all
  {
    id: 'workflow-scoped-permissions',
    severity: 'error',
    description: 'GitHub Actions workflows must specify explicit permissions and must not grant write-all.',
    appliesTo: isWorkflow,
    check: ({ name, text }) => {
      const out: Finding[] = [];
      if (!/^permissions\s*:/m.test(text) && !/^\s+permissions\s*:/m.test(text)) {
        out.push(find(
          'workflow-scoped-permissions',
          'error',
          name,
          text,
          0,
          'Workflow does not declare explicit `permissions:`.',
          'Add `permissions: { contents: read }` at workflow level and grant writes only on the job that needs them.',
        ));
      }
      const writeAll = /permissions\s*:\s*write-all\b/.exec(text);
      if (writeAll) {
        out.push(find(
          'workflow-scoped-permissions',
          'error',
          name,
          text,
          writeAll.index,
          'Workflow grants `permissions: write-all`.',
          'Scope permissions to the minimum needed per job (least privilege).',
        ));
      }
      return out;
    },
  },

  // 7. CodeRabbit PR#24: Raw URL query checks for OAuth/SMART parameters miss encoded or bare params
  {
    id: 'no-raw-query-param-check',
    severity: 'error',
    description: 'Use URLSearchParams instead of raw substring/regex checks on location.search for OAuth/SMART params.',
    appliesTo: isAppSource,
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const re = /(?:search\.(?:includes|indexOf|match)\([^)]*\b(?:code|launch|iss|state)\b|\/\[?\?&\]?\([^)]*\b(?:code|launch|iss|state)\b[^)]*\)\s*=)/g;
      for (const m of clean.matchAll(re)) {
        out.push(find(
          'no-raw-query-param-check',
          'error',
          name,
          text,
          m.index ?? 0,
          'Raw string/regex check on query parameters can miss percent-encoded or bare params like `?%63ode=x` or `?code`.',
          'Parse with `new URLSearchParams(search)` and check `.has(name)`.',
        ));
      }
      return out;
    },
  },

  // 8. CodeRabbit PR#36: Ruby preload via RUBYOPT breaks when checkout path contains spaces
  {
    id: 'no-rubyopt-path-preload',
    severity: 'error',
    description: 'Do not interpolate file paths into RUBYOPT; pass directory via RUBYLIB and require by module name.',
    appliesTo: isScriptSource,
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const re = /RUBYOPT[^\n]*(?:-r\s*["']?\/|-r\$\{|-r\s*\+)/g;
      for (const m of clean.matchAll(re)) {
        out.push(find(
          'no-rubyopt-path-preload',
          'error',
          name,
          text,
          m.index ?? 0,
          'Passing a file path in `RUBYOPT` breaks when the checkout path contains spaces.',
          'Set `RUBYLIB` to the directory and pass `-r<module-name>` in `RUBYOPT`.',
        ));
      }
      return out;
    },
  },

  // 9. CodeRabbit PR#36: Privacy retention — age decline records must store only the day, not a full timestamp
  {
    id: 'no-full-iso-in-age-retention',
    severity: 'error',
    description: 'Files in expo-app/src/age/ must truncate ISO timestamps to YYYY-MM-DD (day only).',
    appliesTo: (n) => n.startsWith('expo-app/src/age/') && /\.(ts|tsx)$/.test(n),
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const re = /\.toISOString\(\)(?!\s*\.slice\(\s*0\s*,\s*10\s*\))/g;
      for (const m of clean.matchAll(re)) {
        out.push(find(
          'no-full-iso-in-age-retention',
          'error',
          name,
          text,
          m.index ?? 0,
          'Full ISO timestamp used in age-range retention module.',
          'Use `.toISOString().slice(0, 10)` so only the calendar day is stored, matching the privacy policy.',
        ));
      }
      return out;
    },
  },

  // 10. CodeRabbit PR#57: Guard against obvious nested-quantifier ReDoS regexes
  {
    id: 'no-nested-quantifier-regex',
    severity: 'error',
    description: 'Flag regex literals with nested quantifiers like `(a+)+` or `(?:\\s*\\d+)+` that can cause exponential backtracking.',
    appliesTo: (n) => isAppSource(n) || isApiSource(n),
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      // Match a quantified group `(...)[+*]` where the inner quantifier is not separated by a mandatory non-quantified char class
      const re = /\((?:\?:)?([^()\\]*(?:\\.|[^()\\])*?)[+*]([^()]*)\)[+*{]/g;
      for (const m of clean.matchAll(re)) {
        const snippet = m[0];
        const before = m[1] ?? '';
        const lineNum = lineAt(clean, m.index ?? 0);
        const line = clean.split('\n')[lineNum - 1] ?? '';
        if (!/\/.+\/[gimsuyv]*|new RegExp\(/.test(line)) continue;
        // Skip linear patterns with a mandatory disjoint separator before the inner token, e.g. `(?:[.,]\d+)*`
        if (/^\[[^\]?+*]+\](?:\\[dDwW]|[a-zA-Z0-9])$/.test(before) && !before.includes(' ')) continue;
        if (!/(\\d|\\w|\\s|\.|[A-Za-z0-9])[+*]/.test(snippet) && !/\)\+/.test(snippet)) continue;
        if (/lint-ignore:\s*no-nested-quantifier-regex/.test(text.split('\n')[lineNum - 1] ?? '')) continue;
        out.push(find(
          'no-nested-quantifier-regex',
          'error',
          name,
          text,
          m.index ?? 0,
          `Potential catastrophic backtracking in regex pattern \`${snippet.slice(0, 40)}\`.`,
          'Flatten the repetition or make separators mandatory so a failing match cannot backtrack exponentially.',
        ));
      }
      return out;
    },
  },

  // 11. T3 PR#58 CI failure: Avoid hardcoding a specific FDA CSV date in e2e assertions
  {
    id: 'no-hardcoded-fda-date-in-e2e',
    severity: 'warn',
    description: 'E2E tests should not assert a specific FDA harvest date (breaks whenever Combined_All_CPR.csv refreshes).',
    appliesTo: (n) => n.startsWith('expo-app/e2e/') && n.endsWith('.spec.ts'),
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const re = /(?:getByText|toContainText|toHaveText)\([^)]*(?:2026-12-10|10 Dec(?:ember)? 2026|December 10, 2026)[^)]*\)/g;
      for (const m of clean.matchAll(re)) {
        out.push(find(
          'no-hardcoded-fda-date-in-e2e',
          'warn',
          name,
          text,
          m.index ?? 0,
          'Hardcoded FDA list date asserted in E2E spec.',
          'Read the date dynamically from the built drug data or assert a date pattern instead.',
        ));
      }
      return out;
    },
  },

  // 12. Codex session 7534d495 + PR#37: Prevent hardcoded secrets / Ko-fi overlay keys / private keys
  {
    id: 'no-secrets-in-repo',
    severity: 'error',
    description: 'Block private keys, hardcoded bearer/API tokens, and Ko-fi streamalert overlay keys in tracked code.',
    appliesTo: (n) => (isSource(n) || isWorkflow(n)) && !isTestFile(n),
    check: ({ name, text }) => {
      const out: Finding[] = [];
      const patterns: [RegExp, string][] = [
        [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'Private key header found in source file.'],
        [/ko-fi\.com\/streamalerts\/goaloverlay\/[A-Za-z0-9]{6,}/i, 'Ko-fi streamalert overlay key must stay in KOFI_GOAL_BAR env var, never in source.'],
        [/\bsk-(?:live|proj|ant-api03)-[A-Za-z0-9_-]{20,}/, 'Possible hardcoded API secret key found.'],
        [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'Possible hardcoded GitHub token found.'],
      ];
      for (const [re, message] of patterns) {
        const m = re.exec(text);
        if (m) {
          out.push(find(
            'no-secrets-in-repo',
            'error',
            name,
            text,
            m.index,
            message,
            'Move the secret to an environment variable or secret manager and rotate it if already committed.',
          ));
        }
      }
      return out;
    },
  },

  // 13. PR#37 (user decision): Never hardcode a Ko-fi goal amount inside api/goal.ts
  {
    id: 'no-hardcoded-goal-amount',
    severity: 'error',
    description: 'api/goal.ts reads the live Ko-fi goal dynamically and must not hardcode a target amount.',
    appliesTo: (n) => n === 'api/goal.ts',
    check: ({ name, text }) => {
      const clean = stripComments(text);
      const out: Finding[] = [];
      const m = /\btarget\s*:\s*\d+/.exec(clean);
      if (m) {
        out.push(find(
          'no-hardcoded-goal-amount',
          'error',
          name,
          text,
          m.index,
          `Hardcoded fundraiser amount \`${m[0]}\` found in api/goal.ts.`,
          'Parse `target` dynamically from the Ko-fi goal overlay response and omit it unless `showGoal === "True"`.',
        ));
      }
      return out;
    },
  },

  // 14. CodeRabbit PR#39: Web outgoing pane must use `inert` when hiding focusable content
  {
    id: 'web-hidden-pane-uses-inert',
    severity: 'error',
    description: 'expo-app/src/shell/Pane.tsx must apply `inert` on web so Tab cannot focus elements inside outgoing panes.',
    appliesTo: (n) => n === 'expo-app/src/shell/Pane.tsx',
    check: ({ name, text }) => {
      if (text.includes('aria-hidden') && !text.includes('inert')) {
        return [find(
          'web-hidden-pane-uses-inert',
          'error',
          name,
          text,
          text.indexOf('aria-hidden'),
          'Pane uses `aria-hidden` without `inert` on web; keyboard Tab can still focus outgoing controls.',
          'Set `inert` on the outgoing DOM node on web alongside `aria-hidden`.',
        )];
      }
      return [];
    },
  },
];

export function lintFiles(files: FileInput[]): Finding[] {
  const map = new Map<string, string>(files.map((f) => [f.name, f.text]));
  const findings: Finding[] = [];
  for (const file of files) {
    for (const rule of RULES) {
      if (rule.appliesTo(file.name)) {
        findings.push(...rule.check(file, map));
      }
    }
  }
  return findings;
}

function loadRepoFiles(): { root: string; files: FileInput[] } {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const names = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\0')
    .filter(Boolean)
    .filter((n) => isSource(n) || isWorkflow(n) || n === 'styles.css' || n === 'index.html' || n === 'THIRD-PARTY-NOTICES.md');
  const files: FileInput[] = [];
  for (const name of names) {
    try {
      files.push({ name, text: readFileSync(join(root, name), 'utf8') });
    } catch {
      /* deleted in working tree */
    }
  }
  return { root, files };
}

function main() {
  const { files } = loadRepoFiles();
  const findings = lintFiles(files);

  // Also run the existing SNOMED CT repository guard so `npm run lint` is one command.
  const snomed = trackedSnomed();
  for (const msg of snomed) {
    findings.push({
      rule: 'no-snomed-content',
      severity: 'error',
      file: msg.split(' ')[0] ?? 'repo',
      line: 1,
      message: msg,
      fix: 'Remove SNOMED CT content from this public repository.',
    });
  }

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warn');

  for (const f of findings) {
    const tag = f.severity === 'error' ? 'ERROR' : 'WARN ';
    console.log(`${tag} [${f.rule}] ${f.file}:${f.line} — ${f.message}\n       fix: ${f.fix}`);
  }

  console.log(`\nLint checked ${files.length} files with ${RULES.length + 1} rules: ${errors.length} error(s), ${warnings.length} warning(s).`);
  if (errors.length > 0) process.exit(1);
}

if (process.argv[1]?.endsWith('lint.mts')) {
  main();
}
