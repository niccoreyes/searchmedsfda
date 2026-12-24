import { useCallback } from 'react';

import type { Drug } from '../../drugs/pack';
import { form } from '../../form';
import { showSnackbar } from '../../ui/Snackbar';

export const useAddDrug = () =>
  useCallback((drug: Drug) => {
    form.addDrug(drug);
    showSnackbar({ text: `Added ${drug.generic || drug.brand}.`, tone: 'success' });
  }, []);
