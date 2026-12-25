/** Runs after `expo export`: preloads the drug list and writes the offline worker. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const dist = join(root, process.argv[2] ?? 'dist');
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)))
  // Link preview pictures are only fetched by other sites.
  .filter((file) => file !== 'sw.js' && file !== 'metadata.json' && !file.startsWith('images'))
  .sort();

// The lab tests wait until a lab request is opened.
const drugList = files.filter((file) => /drugs[^/]*\.packgz$/.test(file));
if (drugList.length !== 1) throw new Error(`Expected one drug list, found ${drugList.length}`);
const page = join(dist, 'index.html');
const preload = `<link rel="preload" as="fetch" crossorigin href="/${drugList[0]}" />`;
const html = readFileSync(page, 'utf8');
if (!html.includes(preload)) writeFileSync(page, html.replace('</title>', `</title>\n    ${preload}`));

const entries = files.map((file) => {
  const hash = createHash('sha256').update(readFileSync(join(dist, file))).digest('hex');
  return [file === 'index.html' ? '/' : `/${file}`, hash.slice(0, 16)];
});
const version = createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0, 16);
const worker = readFileSync(join(root, 'scripts/sw.template.js'), 'utf8')
  .replace('__VERSION__', JSON.stringify(version))
  .replace('__FILES__', JSON.stringify(entries.map(([url]) => url)));
writeFileSync(join(dist, 'sw.js'), worker);
console.log(`Offline worker ${version}: ${entries.length} files`);
