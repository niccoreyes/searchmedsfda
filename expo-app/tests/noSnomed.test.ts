import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

test('no SNOMED CT content is in the repository', () => {
  expect(() => execFileSync(process.execPath, [join(__dirname, '../scripts/check-snomed.mts')], { cwd: join(__dirname, '..'), encoding: 'utf8' })).not.toThrow();
});
