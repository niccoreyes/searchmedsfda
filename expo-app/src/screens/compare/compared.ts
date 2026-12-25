/** The medicines picked to look at side by side. Kept for this visit only. */
import type { Drug } from '../../drugs/pack';
import { observable } from '../../observable';
import { announce, showSnackbar } from '../../ui/Snackbar';
import { drugTitle } from '../search/drugText';

/** More would not fit side by side. */
export const MOST = 4;

const picked = observable<Drug[]>([]);
const open = observable(false);

/** A registration can cover more than one strength. */
const keyOf = ({ reg, generic, brand, strength, form }: Drug) => [reg, generic, brand, strength, form].join('\n');

export const usePicked = () => picked.use((drugs) => drugs);
export const useIsPicked = (drug: Drug) => picked.use((drugs) => drugs.some((other) => keyOf(other) === keyOf(drug)));

export function togglePicked(drug: Drug) {
  const now = picked.get();
  const others = now.filter((other) => keyOf(other) !== keyOf(drug));
  if (others.length < now.length) {
    picked.set(others);
    if (others.length < 2) hideComparison();
    return announce(`${drugTitle(drug)} is not compared any more.`);
  }
  if (now.length === MOST) return showSnackbar({ text: `${MOST} medicines can be compared at a time. Take one out first.` });
  picked.set([...now, drug]);
  announce(`${drugTitle(drug)} picked to compare, ${now.length + 1} so far.`);
}

export const clearPicked = () => picked.set([]);

export const useComparison = () => open.use((value) => value);
export const showComparison = () => open.set(true);
export const hideComparison = () => {
  if (open.get()) open.set(false);
};
