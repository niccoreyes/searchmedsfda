import { form } from '../../form';
import { sameTest, type LabPackage, type LabTest } from '../../labs/catalogue';
import { onRequest } from '../../labs/packages';
import { ask, countUse } from '../../labs/prefs';
import type { RequestedTest } from '../../prescription';
import { showSnackbar } from '../../ui/Snackbar';

type Asked = Omit<RequestedTest, 'key'>;
const count = (n: number) => `${n} ${n === 1 ? 'test' : 'tests'}`;

/** Adds what is not on the request yet, and says so unless the list shows it by itself. */
export function addLabs(asked: Asked[], { from = '', quiet = false } = {}) {
  const { tests } = form.get();
  const fresh = asked.filter((test, at) => ![...tests, ...asked.slice(0, at)].some((other) => sameTest(other, test)));
  if (!fresh.length) return showSnackbar({ text: asked.length === 1 ? `${asked[0]!.name} is already on the request.` : 'All of these are already on the request.' });
  const undo = form.addTests(fresh);
  countUse(fresh.flatMap(({ test }) => test || []));
  if (quiet) return;
  const text = fresh.length === 1 ? `Added ${fresh[0]!.name}.` : `Added ${count(fresh.length)}${from && ` of the ${from}`}.`;
  showSnackbar({ text, tone: 'success', action: { title: 'Undo', onPress: undo } });
}

export const addPackage = (pack: LabPackage, tests: LabTest[] = [...pack.tests, ...pack.imaging]) =>
  addLabs(tests.map((test) => ask(test)), { from: pack.name });

/** Takes everything of the package off the request. */
export function removePackage(pack: LabPackage, byId: Map<string, LabTest>) {
  const { tests } = form.get();
  const { lines } = onRequest(pack, tests, byId);
  const undo = form.setTests(tests.filter((line) => !lines.includes(line)));
  showSnackbar({ text: `Removed ${count(lines.length)} of the ${pack.name}.`, action: { title: 'Undo', onPress: undo } });
}
