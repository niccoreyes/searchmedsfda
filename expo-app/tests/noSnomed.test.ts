import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

test('no SNOMED CT content is in the repository', () => {
  expect(() => execFileSync(process.execPath, [join(__dirname, '../scripts/check-snomed.mts')], { cwd: join(__dirname, '..'), encoding: 'utf8' })).not.toThrow();
});

test('SNOMED CT content is recognised wherever it is put', () => {
  const said = `import { snomedIn } from ${JSON.stringify(join(__dirname, '../scripts/check-snomed.mts'))};
    console.log(JSON.stringify([['a/parents.tsv', 'code\\tparent\\n1\\t2'], ['a/attributes.tsv', 'code\\tattribute\\tvalue\\n1\\tx\\t2'], ['a/sct2_Concept_INT.txt.gz', ''], ['a/der2_x.txt.gz', ''], ['a/other.tsv', 'code\\tname\\n1\\tx']].map(([name, text]) => Boolean(snomedIn(name, text)))));`;
  const answer = execFileSync(process.execPath, ['--input-type=module', '-e', said], { encoding: 'utf8' });
  expect(JSON.parse(answer)).toEqual([true, true, true, true, false]);
});
