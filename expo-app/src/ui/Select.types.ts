import type { FieldShellProps } from './FieldShell';

export interface SelectProps<T extends string> extends FieldShellProps {
  options: readonly { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
}
