/** Runs after `expo export`: preloads the drug list and writes the offline worker. */
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const dist = join(root, process.argv[2] ?? 'dist');
// The same app under a second address, which alone may talk to health record servers. See README.md.
const HEALTH_RECORD = 'ehr.html';
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)))
  // Link preview pictures, and what the FHIR extensions mean, are only fetched by others.
  // The fundraiser is for the phone apps: a new amount is not a new version of the website.
  .filter((file) => file !== 'support.json' && file !== 'sw.js' && file !== 'metadata.json' && file !== HEALTH_RECORD && !/^(images|fhir)\//.test(file))
  .sort();

// The terms ask to be delivered with the list.
copyFileSync(join(root, 'sig-shorthand/NLM-TERMS.txt'), join(dist, 'SPECIALIST-NLP-TERMS.txt'));

// The lab tests wait until a lab request is opened.
const drugList = files.filter((file) => /drugs[^/]*\.packgz$/.test(file));
if (drugList.length !== 1) throw new Error(`Expected one drug list, found ${drugList.length}`);
const page = join(dist, 'index.html');
const preload = `<link rel="preload" as="fetch" crossorigin href="/${drugList[0]}" />`;
const html = readFileSync(page, 'utf8');
if (!html.includes(preload)) writeFileSync(page, html.replace('</title>', `</title>\n    ${preload}`));
copyFileSync(page, join(dist, HEALTH_RECORD));
files.push(HEALTH_RECORD);

const entries = files.map((file) => {
  const hash = createHash('sha256').update(readFileSync(join(dist, file))).digest('hex');
  return [`/${file.replace(/\/?index\.html$/, '')}`, hash.slice(0, 16)];
});
const version = createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0, 16);
const worker = readFileSync(join(root, 'scripts/sw.template.js'), 'utf8')
  .replace('__VERSION__', JSON.stringify(version))
  .replace('__FILES__', JSON.stringify(entries.map(([url]) => url)));
writeFileSync(join(dist, 'sw.js'), worker);
console.log(`Offline worker ${version}: ${entries.length} files`);
