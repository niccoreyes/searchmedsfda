import type { FieldShellProps } from './FieldShell';

export interface SelectProps<T extends string> extends FieldShellProps {
  /** Lower, beside other small controls. Give `hideLabel` too, and options that explain themselves. */
  slim?: boolean;
  options: readonly { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
}
