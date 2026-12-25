import { form } from '../../form';
import { sameTest, type Catalogue, type LabPackage, type LabTest } from '../../labs/catalogue';
import { onRequest } from '../../labs/packages';
import { ask, countUse } from '../../labs/prefs';
import type { RequestedTest } from '../../prescription';
import { noteAdded } from '../rx/place';
import { showSnackbar } from '../../ui/Snackbar';

type Asked = Omit<RequestedTest, 'key'>;
const count = (n: number) => `${n} ${n === 1 ? 'test' : 'tests'}`;

/** Lines each package brought to the request, by its id. */
const brought = new Map<string, Set<string>>();

/** Adds what is not on the request yet, and says so unless the list shows it by itself. */
export function addLabs(asked: Asked[], { from = '', quiet = false } = {}) {
  const { tests } = form.get();
  const fresh = asked.filter((test, at) => ![...tests, ...asked.slice(0, at)].some((other) => sameTest(other, test)));
  if (!fresh.length) return showSnackbar({ text: asked.length === 1 ? `${asked[0]!.name} is already on the request.` : 'All of these are already on the request.' });
  const undo = form.addTests(fresh);
  noteAdded('labs');
  countUse(fresh.flatMap(({ test }) => test || []));
  if (quiet) return;
  const text = fresh.length === 1 ? `Added ${fresh[0]!.name}.` : `Added ${count(fresh.length)}${from && ` of the ${from}`}.`;
  showSnackbar({ text, tone: 'success', action: { title: 'Undo', onPress: undo } });
}

export function addPackage(pack: LabPackage, tests: LabTest[] = [...pack.tests, ...pack.imaging]) {
  const before = new Set(form.get().tests.map(({ key }) => key));
  addLabs(tests.map((test) => ask(test)), { from: pack.name });
  const added = form.get().tests.map(({ key }) => key).filter((key) => !before.has(key));
  brought.set(pack.id, new Set([...(brought.get(pack.id) ?? []), ...added]));
}

/**
 * Takes the package off the request, but not the lines that were there before it or that another
 * package needs. Without a record of what it brought, everything of it goes.
 */
export function removePackage(pack: LabPackage, { byId, packages }: Catalogue) {
  const { tests } = form.get();
  const { lines } = onRequest(pack, tests, byId);
  const own = brought.get(pack.id);
  const known = lines.some(({ key }) => own?.has(key));
  const needed = new Set(
    packages.flatMap((other) => {
      if (other === pack || !brought.has(other.id)) return [];
      const rest = onRequest(other, tests, byId);
      // One that brought nothing that is still here was taken off or never counted.
      const here = rest.lines.some(({ key }) => brought.get(other.id)!.has(key));
      return here && !rest.missing.length ? rest.lines : [];
    }),
  );
  const gone = lines.filter((line) => !needed.has(line) && (!known || own!.has(line.key)));
  const stay = lines.filter((line) => !gone.includes(line)).map(({ name }) => name);
  const kept = !stay.length ? '' : stay.length > 3 ? ` ${count(stay.length)} asked for otherwise stay.` : ` Still asked for: ${stay.join(', ')}.`;
  if (!gone.length) return showSnackbar({ text: `All tests of the ${pack.name} are also asked for otherwise, so they stay.` });
  const undo = form.setTests(tests.filter((line) => !gone.includes(line)));
  showSnackbar({ text: `Removed ${count(gone.length)} of the ${pack.name}.${kept}`, action: { title: 'Undo', onPress: undo } });
}
