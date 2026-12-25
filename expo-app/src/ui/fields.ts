import type { TextFieldRef } from './TextField';

/** The text fields on screen, by their `id`. */
export const fields = new Map<string, TextFieldRef>();
export const focusField = (id: string) => fields.get(id)?.focus();
