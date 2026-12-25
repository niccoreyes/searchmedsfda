import { form } from '../../form';
import { sameTest, type LabPackage, type LabTest } from '../../labs/catalogue';
import { ask, countUse } from '../../labs/prefs';
import type { RequestedTest } from '../../prescription';
import { showSnackbar } from '../../ui/Snackbar';

type Asked = Omit<RequestedTest, 'key'>;
const count = (n: number) => `${n} ${n === 1 ? 'test' : 'tests'}`;

/** Adds what is not on the request yet, and says so. */
export function addLabs(asked: Asked[], from = '') {
  const { tests } = form.get();
  const fresh = asked.filter((test, at) => ![...tests, ...asked.slice(0, at)].some((other) => sameTest(other, test)));
  if (!fresh.length) return showSnackbar({ text: asked.length === 1 ? `${asked[0]!.name} is already on the request.` : 'All of these are already on the request.' });
  const undo = form.addTests(fresh);
  countUse(fresh.flatMap(({ test }) => test || []));
  const text = fresh.length === 1 ? `Added ${fresh[0]!.name}.` : `Added ${count(fresh.length)}${from && ` of the ${from}`}.`;
  showSnackbar({ text, tone: 'success', action: { title: 'Undo', onPress: undo } });
}

export const addPackage = (pack: LabPackage, tests: LabTest[] = [...pack.tests, ...pack.imaging]) =>
  addLabs(tests.map((test) => ask(test)), pack.name);
