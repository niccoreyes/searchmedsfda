import { FieldLabel } from './FieldShell';

/** On phones the field itself carries the spoken label, so this copy is hidden from it. */
export const Label = ({ children }: { children: string; htmlFor: string }) => <FieldLabel>{children}</FieldLabel>;
