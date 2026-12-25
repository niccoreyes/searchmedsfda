import { Platform } from 'react-native';

import { drugClient } from '../../drugs/client';
import type { Drug } from '../../drugs/pack';
import { NO_FILTERS } from '../../drugs/query';
import { observable } from '../../observable';
import type { PrescriptionItem } from '../../prescription';
import { BOUNCE, justAdded } from '../search/useAddDrug';

interface Shown {
  drug: Drug;
  /** Written by hand, or no longer in the list. */
  unlisted?: boolean;
}

export const shown = observable<Shown | undefined>(undefined);
/** When the sheet last opened or closed. The second half of a double tap must do nothing. */
let turned = 0;
export const justTurned = () => Date.now() - turned < BOUNCE;

function show(next: Shown | undefined) {
  turned = Date.now();
  shown.set(next);
}

/** Words being marked to copy them end in a click too. */
const marking = () => Platform.OS === 'web' && getSelection()?.type === 'Range';

export const showDetails = (drug: Drug) => {
  if (!justTurned() && !justAdded()) show({ drug });
};
/** For a tap on the card itself, not on its button. */
export const tapDetails = (drug: Drug) => {
  if (!marking()) showDetails(drug);
};
export const hideDetails = () => {
  if (shown.get()) show(undefined);
};

/** The details of a medicine on the form, which knows less than the list does. */
export async function showItem({ reg, generic, brand, strength, form }: PrescriptionItem) {
  const written: Drug = { reg, generic, brand, strength, form, classification: '', category: '', manufacturer: '', expiry: '' };
  let drug: Drug | undefined;
  if (reg) {
    await drugClient.ready();
    const { rows } = await drugClient.search([generic, brand, strength].join(' '), { ...NO_FILTERS, perPage: 2000 });
    const same = rows.filter((row) => row.reg === reg);
    drug = same.find((row) => row.strength === strength && row.form === form) ?? same[0];
  }
  show(drug ? { drug } : { drug: written, unlisted: true });
}
