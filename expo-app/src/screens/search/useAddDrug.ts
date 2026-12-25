import { useCallback } from 'react';

import type { Drug } from '../../drugs/pack';
import { form, useForm } from '../../form';
import { confirm } from '../../ui/ConfirmSheet';
import { announce } from '../../ui/Snackbar';
import { noteAdded } from '../rx/place';
import { drugTitle } from './drugText';

/** A second tap this soon is one tap that bounced. */
export const BOUNCE = 400;
let last = { reg: '', at: 0 };
export const justAdded = () => Date.now() - last.at < BOUNCE;

/** A medicine reworded on the form is not the one in the list any more. */
export const useAdded = ({ reg }: Drug) => useForm((rx) => reg !== '' && rx.items.some((item) => item.reg === reg));

/** The list and the form show it by themselves, so no message covers them. */
export const useAddDrug = () =>
  useCallback((drug: Drug) => {
    if (drug.reg && drug.reg === last.reg && Date.now() - last.at < BOUNCE) return;
    last = { reg: drug.reg, at: Date.now() };
    form.addDrug(drug);
    noteAdded('rx');
    announce(`Added ${drugTitle(drug)}.`);
  }, []);

/** Takes it off again, and asks first when something was written for it. */
export async function takeOff(drug: Drug) {
  if (drug.reg === last.reg && Date.now() - last.at < BOUNCE) return;
  last = { reg: drug.reg, at: Date.now() };
  const mine = form.get().items.filter(({ reg }) => reg === drug.reg);
  const written = mine.length > 1 || mine.some(({ quantity, sig }) => quantity.trim() || sig.trim());
  const title = drugTitle(drug);
  if (written && !(await confirm({ title: `Remove ${title}?`, message: mine.length > 1 ? `It is on the prescription ${mine.length} times. Quantities and directions go too.` : 'Its quantity and directions go too.', confirm: 'Remove' }))) return;
  for (const { key } of mine) form.removeItem(key);
  announce(`Removed ${title}.`);
}
