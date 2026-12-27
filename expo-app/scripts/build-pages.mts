/** Writes the two pages that need no app: /privacy and /support. The policy is the text that About shows. */
import { mkdirSync, writeFileSync } from 'node:fs';

import { CONTACT, EFFECTIVE, POLICY, SITE, SOURCE, type Part } from '../src/screens/about/policy.ts';

const safe = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const mail = `<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`;

const page = (path: string, title: string, about: string, body: string) => {
  mkdirSync(new URL(`../public/${path}/`, import.meta.url), { recursive: true });
  writeFileSync(
    new URL(`../public/${path}/index.html`, import.meta.url),
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title} · Rx Builder</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${about}">
<meta name="theme-color" content="#0f766e" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#134e4a" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${SITE}/${path}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
:root { color-scheme: light dark; --page: #f8fafc; --ink: #0f172a; --muted: #475569; --line: #cbd5e1; --link: #0f766e; --head: #0f766e; }
@media (prefers-color-scheme: dark) { :root { --page: #0f172a; --ink: #f1f5f9; --muted: #cbd5e1; --line: #475569; --link: #5eead4; --head: #134e4a; } }
body { margin: 0; background: var(--page); color: var(--ink); font: 17px/1.55 system-ui, sans-serif; overflow-wrap: break-word; }
header { background: var(--head); }
header a { display: inline-block; padding: 14px 0; color: #fff; font-weight: 600; text-decoration: none; }
.in { max-width: 42rem; margin: 0 auto; padding: 0 20px; }
main { padding-top: 12px !important; padding-bottom: 48px !important; }
h1 { font-size: 1.75rem; line-height: 1.2; margin: 20px 0 8px; }
h2 { font-size: 1.2rem; margin: 32px 0 8px; }
p, dl { margin: 0 0 14px; }
a { color: var(--link); }
.muted, dd span { color: var(--muted); }
dt { font-weight: 600; margin-top: 14px; }
dd { margin: 0; }
:focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }
</style>
</head>
<body>
<header><div class="in"><a href="/">Rx Builder</a></div></header>
<main class="in">
<h1>${title}</h1>
${body}
</main>
</body>
</html>
`,
  );
};

const part = (part: Part) =>
  typeof part === 'string' ? `<p>${safe(part)}</p>` : `<dl><dt>${safe(part.when)}</dt><dd>${safe(part.what)}.</dd><dd><span>To:</span> ${safe(part.to)}</dd></dl>`;

page(
  'privacy',
  'Privacy policy',
  'What Rx Builder keeps on your device, what leaves it, and when.',
  [
    `<p class="muted">Effective: ${EFFECTIVE} · Contact: ${CONTACT.name}, ${mail}</p>`,
    ...POLICY.flatMap(([title, parts]) => [...(title ? [`<h2>${safe(title)}</h2>`] : []), ...parts.map(part)]),
    '<p><a href="/support">Support</a></p>',
  ].join('\n'),
);

page(
  'support',
  'Support',
  'How to get help with Rx Builder.',
  `<p>Rx Builder is a writing tool for licensed health professionals. For questions, problems or ideas, write to ${CONTACT.name}, ${mail}.</p>
<p><strong>Please do not email patient details.</strong> Leave out names, prescriptions, lab requests, backup files and pictures that show them. Describe what happened with made-up details.</p>
<p>It helps to say which phone or browser you use, and the version shown in About, under “This app”.</p>
<h2>Good to know</h2>
<p>We cannot see or open your saved patients. If you lose the passphrase and your face or fingerprint no longer opens them, only a backup you made can bring them back.</p>
<p>We cannot give medical advice. If you are a patient, ask your doctor.</p>
<h2>More</h2>
<p><a href="/privacy">Privacy policy</a></p>
<p><a href="${SOURCE}">Source code</a></p>
<p><a href="/">Open Rx Builder</a></p>`,
);
console.log('Pages: privacy, support');
