import { useEffect } from 'react';

import { form, useForm } from '../../form';
import { observable } from '../../observable';
import { fields, focusField } from '../../ui/fields';
import { bringUp } from '../../ui/reveal';

/** The field the doctor is being taken to. The part of the form that holds it opens by itself. */
export const target = observable<string | undefined>(undefined);
const needed = observable<{ form: string; field: string; note: string } | undefined>(undefined);

/** Puts the cursor in a field of the form, now or once the form is on screen. `note` stands under it until something is typed. */
export function leadTo(field: string, note?: string) {
  needed.set(note === undefined ? undefined : { form: form.get().id, field, note });
  target.set(field);
}

/** For the form itself. */
export function useArrival() {
  const field = target.use((id) => id);
  useEffect(() => {
    if (!field) return;
    const timer = setTimeout(() => {
      target.set(undefined);
      focusField(field);
      if (fields.has(field)) bringUp(fields.get(field)!);
    });
    return () => clearTimeout(timer);
  }, [field]);
}

export function useNeeded(field: string, filled: boolean): string | undefined {
  const id = useForm((rx) => rx.id);
  const note = needed.use((now) => (now?.field === field && now.form === id ? now.note : undefined));
  useEffect(() => {
    if (note && filled) needed.set(undefined);
  }, [note, filled]);
  return filled ? undefined : note;
}
