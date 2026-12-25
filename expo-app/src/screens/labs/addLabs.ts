import { form } from '../../form';
import { newId } from '../../ids';
import { sameTest, type Asked, type Catalogue, type LabPackage, type LabTest } from '../../labs/catalogue';
import { onRequest } from '../../labs/packages';
import { ask, countUse } from '../../labs/prefs';
import type { ReadLine } from '../../labs/search';
import type { RequestedTest } from '../../prescription';
import { noteAdded } from '../rx/place';
import { showSnackbar } from '../../ui/Snackbar';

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
  const doubts = fresh.filter(({ unsure }) => unsure).length;
  const text = `${fresh.length === 1 ? `Added ${fresh[0]!.name}.` : `Added ${count(fresh.length)}${from && ` of the ${from}`}.`}${doubts ? ` ${doubts} to check.` : ''}`;
  showSnackbar({ text, tone: doubts ? 'info' : 'success', action: { title: 'Undo', onPress: undo } });
}

export function addPackage(pack: LabPackage, tests: LabTest[] = [...pack.tests, ...pack.imaging]) {
  const added = whatCame(() => addLabs(tests.map((test) => ask(test)), { from: pack.name }));
  noteBrought(pack, added);
}

const noteBrought = (pack: LabPackage, lines: RequestedTest[]) => brought.set(pack.id, new Set([...(brought.get(pack.id) ?? []), ...lines.map(({ key }) => key)]));

function whatCame(add: () => void): RequestedTest[] {
  const before = new Set(form.get().tests.map(({ key }) => key));
  add();
  return form.get().tests.filter(({ key }) => !before.has(key));
}

/** Adds a typed list. A test that stands before a package in it does not belong to the package. */
export function addList(lines: ReadLine[]) {
  let came = whatCame(() => addLabs(lines.flatMap(({ asked }) => asked)));
  for (const { pack, asked } of lines) {
    const own = came.filter((line) => asked.some((test) => sameTest(test, line)));
    if (pack) noteBrought(pack, own);
    came = came.filter((line) => !own.includes(line));
  }
}

/** Puts what the doctor meant in the place of a typed line. */
export function settle(line: RequestedTest, tests: LabTest[], pack?: LabPackage) {
  const now = form.get();
  const others = now.tests.filter(({ key }) => key !== line.key);
  const fresh = tests.map((test, at) => ({ ...ask(test, line.optional), key: at ? newId() : line.key })).filter((test) => !others.some((other) => sameTest(other, test)));
  const at = now.tests.findIndex(({ key }) => key === line.key);
  form.setTests([...now.tests.slice(0, at), ...fresh, ...now.tests.slice(at + 1)]);
  countUse(fresh.map(({ test }) => test));
  if (pack) noteBrought(pack, fresh);
  const keys = new Set(fresh.map(({ key }) => key));
  const undo = () => {
    const { id, tests: later } = form.get();
    if (id !== now.id) return;
    const place = later.findIndex(({ key }) => keys.has(key));
    const rest = later.filter(({ key }) => !keys.has(key));
    form.setTests(rest.toSpliced(place < 0 ? Math.min(at, rest.length) : place, 0, line));
  };
  const text = !fresh.length
    ? `${tests.length === 1 ? ask(tests[0]!).name : 'All of these'} ${tests.length === 1 ? 'is' : 'are'} already on the request.`
    : `${fresh.length === 1 ? fresh[0]!.name : count(fresh.length)} in place of “${line.name}”.`;
  showSnackbar({ text, action: { title: 'Undo', onPress: undo } });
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
