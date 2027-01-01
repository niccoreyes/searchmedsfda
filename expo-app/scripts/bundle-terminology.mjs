// Trial: puts what the service offers into one FHIR Bundle, which Helios imports.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { load } = await import(join(root, 'server/web.mjs'));
const service = load(readFileSync(join(root, 'server/terminology.json.gz')));
const sets = service.respond({ method: 'GET', path: '/ValueSet', query: new URLSearchParams() }).body.entry.map((entry) => entry.resource);
const resources = [...service.downloads.map((id) => service.whole(id)), ...sets];
// Helios does not filter on a Coding property, so the ingredient is given as a code.
for (const resource of resources) {
  if (resource.resourceType !== 'CodeSystem') continue;
  for (const declared of resource.property ?? []) if (declared.code === 'ingredient') declared.type = 'code';
  for (const concept of resource.concept ?? []) {
    for (const property of concept.property ?? []) {
      if (property.code !== 'ingredient' || !property.valueCoding) continue;
      property.valueCode = property.valueCoding.code;
      delete property.valueCoding;
    }
  }
}
writeFileSync(process.argv[2], JSON.stringify({ resourceType: 'Bundle', type: 'collection', entry: resources.map((resource) => ({ resource })) }));
