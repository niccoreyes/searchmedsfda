/** Widths of the fields in a `FieldGroup`. They wrap when the line or large text leaves too little room. */
/** At most two across. */
export const wide = { flexGrow: 3, flexShrink: 1, flexBasis: 240, minWidth: '34%' } as const;
/** Takes a whole line of the group, for fields that belong on one. */
export const line = { flexBasis: '100%' } as const;
export const narrow = { flexGrow: 1, flexShrink: 1, flexBasis: 96 } as const;
